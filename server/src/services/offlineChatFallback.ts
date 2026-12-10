import type { DbClient } from '../db/dbClient.js';
import type { ChatAction, ChatMutatedFlags, PantryStatus } from '../types.js';
import {
  createToolExecutionContext,
  normalizeDayOfWeek,
  normalizeMealType,
} from './chatToolExecutor.js';
import { generateMealPlan } from './mealPlanService.js';
import { generatePrepTasks } from './prepService.js';
import { syncChecklistFromPlanAndPantry } from './shopSyncService.js';

export interface OfflineFallbackResult {
  text: string;
  actions: ChatAction[];
  mutated: ChatMutatedFlags;
}

const QTY_PREFIX_RE =
  /^(\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|l|litre|litres|ml|pc|pcs|pack|packs|bunch|bunches|dozen|katori|tbsp|tsp))\s+(.+)$/i;

function parseIngredientList(rawText: string): Array<{ name: string; quantity_label: string }> {
  const cleaned = rawText
    .replace(/\b(?:from|in|into|on|to)\s+(?:the\s+|my\s+)?(?:pantry|fridge|kitchen|checklist|shopping\s+list|list)\b.*$/i, '')
    .replace(/\b(?:left|remaining|today|yesterday)\b\.?$/i, '')
    .replace(/[.!?]+$/, '')
    .trim();

  const parts = cleaned
    .split(/\s*,\s*|\s+and\s+|\s*&\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  return parts.map((part) => {
    const qtyMatch = part.match(QTY_PREFIX_RE);
    if (qtyMatch) {
      return {
        quantity_label: qtyMatch[1].trim(),
        name: qtyMatch[2].trim(),
      };
    }
    return { name: part, quantity_label: '' };
  });
}

function normalizeSlashPrefix(raw: string): string {
  const t = raw.trim();
  if (!t.startsWith('/')) return t;
  if (/^\/cook\b/i.test(t)) return 'What can I cook right now?';
  if (/^\/breakfast\b/i.test(t)) return 'High-protein veg breakfast ideas';
  if (/^\/plan\b/i.test(t)) return 'Generate my weekly meal plan';
  if (/^\/prep\b/i.test(t)) return 'Generate my batch prep tasks';
  if (/^\/sync\b/i.test(t)) return 'Sync my shopping list';
  if (/^\/masala\b/i.test(t)) return 'Stock my masala dabba';
  if (/^\/bought\s+(.+)/i.test(t)) return t.replace(/^\/bought\s+/i, 'I bought ');
  if (/^\/add\s+(.+)/i.test(t)) return t.replace(/^\/add\s+/i, 'Add ');
  if (/^\/low\s+(.+)/i.test(t)) return t.replace(/^\/low\s+/i, 'Running low on ');
  if (/^\/out\s+(.+)/i.test(t)) return t.replace(/^\/out\s+/i, 'Out of ');
  if (/^\/swap\s+(.+)/i.test(t)) return t.replace(/^\/swap\s+/i, 'Swap ');
  return t;
}

export async function runOfflineChatFallback(
  db: DbClient,
  householdId: string,
  message: string
): Promise<OfflineFallbackResult> {
  const trimmed = normalizeSlashPrefix(message);
  const ctx = createToolExecutionContext(db, householdId);

  // 1. Masala Dabba preset
  if (/stock(?:ed)?\s+(?:my\s+)?masala\s*dabba|masala\s*dabba\s*(?:full|preset)/i.test(trimmed)) {
    const res = (await ctx.executeTool('stock_masala_dabba', {})) as { updatedCount: number };
    return {
      text: `Done! Marked all 14 core Masala Dabba staples as Plenty (${res.updatedCount} updated). Your Cook Now suggestions are refreshed.`,
      actions: ctx.actions,
      mutated: ctx.mutated,
    };
  }

  // 2a. Slot-to-slot meal plan swap:
  //   - "swap Tue dinner with Thu lunch" / "swap monday lunch with tueday"
  //   - "swap breakfast in monday to tuesday" / "swap lunch on mon with wed dinner"
  //   - "swap monday and tuesday breakfast"
  const DAY_TOKEN =
    'mon(?:day|dy)?|tue(?:s|sday|day)?|wed(?:s|nesday|nsday|sday)?|thu(?:rs|rsday|rday|sday)?|fri(?:day|dy)?|sat(?:day|urday|urady)?|sun(?:day|dy)?';
  const MEAL_TOKEN = 'breakfast|lunch|dinner';
  const twoSlotDayFirst = trimmed.match(
    new RegExp(
      `(?:swap|switch|exchange|move)\\s+(${DAY_TOKEN})\\s+(${MEAL_TOKEN})\\s+(?:with|and|to|for)\\s+(${DAY_TOKEN})(?:\\s+(${MEAL_TOKEN}))?\\s*[.!?]*$`,
      'i',
    ),
  );
  const twoSlotMealFirst = trimmed.match(
    new RegExp(
      `(?:swap|switch|exchange|move)\\s+(${MEAL_TOKEN})\\s+(?:in|on|for|of)?\\s*(${DAY_TOKEN})\\s+(?:with|and|to|for)\\s+(?:in|on|for|of)?\\s*(${DAY_TOKEN})(?:\\s+(${MEAL_TOKEN}))?\\s*[.!?]*$`,
      'i',
    ),
  );
  const twoSlotDaysBeforeMeal = trimmed.match(
    new RegExp(
      `(?:swap|switch|exchange|move)\\s+(${DAY_TOKEN})\\s+(?:with|and|to|for)\\s+(${DAY_TOKEN})\\s+(${MEAL_TOKEN})\\s*[.!?]*$`,
      'i',
    ),
  );

  const resolvedTwoSlot = twoSlotDayFirst
    ? {
        rawSourceDay: twoSlotDayFirst[1],
        rawSourceMeal: twoSlotDayFirst[2],
        rawTargetDay: twoSlotDayFirst[3],
        rawTargetMeal: twoSlotDayFirst[4] ?? twoSlotDayFirst[2],
      }
    : twoSlotMealFirst
      ? {
          rawSourceDay: twoSlotMealFirst[2],
          rawSourceMeal: twoSlotMealFirst[1],
          rawTargetDay: twoSlotMealFirst[3],
          rawTargetMeal: twoSlotMealFirst[4] ?? twoSlotMealFirst[1],
        }
      : twoSlotDaysBeforeMeal
        ? {
            rawSourceDay: twoSlotDaysBeforeMeal[1],
            rawSourceMeal: twoSlotDaysBeforeMeal[3],
            rawTargetDay: twoSlotDaysBeforeMeal[2],
            rawTargetMeal: twoSlotDaysBeforeMeal[3],
          }
        : null;

  if (resolvedTwoSlot) {
    const sourceDay = normalizeDayOfWeek(resolvedTwoSlot.rawSourceDay);
    const sourceMeal = normalizeMealType(resolvedTwoSlot.rawSourceMeal);
    const targetDay = normalizeDayOfWeek(resolvedTwoSlot.rawTargetDay);
    const targetMeal = normalizeMealType(resolvedTwoSlot.rawTargetMeal);
    if (sourceDay && sourceMeal && targetDay && targetMeal) {
      const res = (await ctx.executeTool('swap_two_meal_plan_slots', {
        source_day: sourceDay,
        source_meal: sourceMeal,
        target_day: targetDay,
        target_meal: targetMeal,
      })) as {
        swapped?: boolean;
        source?: { dishes?: string[] };
        target?: { dishes?: string[] };
      };
      const nowSource = res.source?.dishes?.join(' + ') || 'Open slot';
      const nowTarget = res.target?.dishes?.join(' + ') || 'Open slot';
      return {
        text: `Swapped **${sourceDay} ${sourceMeal}** (now **${nowSource}**) with **${targetDay} ${targetMeal}** (now **${nowTarget}**).`,
        actions: ctx.actions,
        mutated: ctx.mutated,
      };
    }
  }

  // 2b. Meal plan swap: "swap Tue dinner to Dal Tadka"
  const swapMatch = trimmed.match(
    new RegExp(
      `(?:swap|change|set|replace|update)\\s+(${DAY_TOKEN})\\s+(breakfast|lunch|dinner)\\s+(?:to|with|for|as)\\s+(.+)`,
      'i',
    ),
  );
  if (swapMatch) {
    const day = normalizeDayOfWeek(swapMatch[1]);
    const meal = normalizeMealType(swapMatch[2]);
    const recipeTitle = swapMatch[3].replace(/[.!?]+$/, '').trim();
    if (day && meal && recipeTitle) {
      const res = (await ctx.executeTool('swap_meal_plan_slot', {
        day_of_week: day,
        meal_type: meal,
        recipe_title: recipeTitle,
      })) as { slot?: { recipe?: { title: string } | null; custom_title?: string | null } };
      const finalTitle = res.slot?.recipe?.title ?? res.slot?.custom_title ?? recipeTitle;
      return {
        text: `Updated ${day} ${meal} to **${finalTitle}** in your weekly meal plan.`,
        actions: ctx.actions,
        mutated: ctx.mutated,
      };
    }
  }

  // 3. Generate meal plan / prep / checklist sync commands
  if (/(?:generate|build|create|refresh)\s+(?:my\s+)?(?:(?:weekly|meal)\s+)?meal\s*plan|plan\s+my\s+week/i.test(trimmed)) {
    const slots = await generateMealPlan(db, householdId, { respectLocked: true });
    const filled = slots.filter((s) => s.recipe_id !== null).length;
    ctx.mutated.mealPlan = true;
    ctx.actions.push({
      tool: 'generate_meal_plan',
      summary: `Generated weekly meal plan (${filled} meal slots filled)`,
    });
    return {
      text: `Generated your weekly meal plan with ${filled} meals tailored to your kitchen profile and pantry stock.`,
      actions: ctx.actions,
      mutated: ctx.mutated,
    };
  }

  if (/(?:generate|build|refresh)\s+(?:my\s+)?(?:(?:meal|batch)\s+)?prep\s*(?:tasks|plan)?/i.test(trimmed)) {
    const tasks = await generatePrepTasks(db, householdId);
    ctx.mutated.prep = true;
    ctx.actions.push({
      tool: 'generate_prep_tasks',
      summary: `Generated ${tasks.length} Indian batch prep tasks`,
    });
    return {
      text: `Created ${tasks.length} Indian batch prep tasks: ${tasks
        .slice(0, 3)
        .map((t) => t.title)
        .join(', ')}.`,
      actions: ctx.actions,
      mutated: ctx.mutated,
    };
  }

  if (/sync\s+(?:my\s+)?(?:shopping\s+)?(?:list|checklist)/i.test(trimmed)) {
    const res = await syncChecklistFromPlanAndPantry(db, householdId);
    ctx.mutated.checklist = true;
    ctx.actions.push({
      tool: 'sync_checklist',
      summary: `Synced checklist (+${res.addedCount} items, ${res.totals.totalCount} total)`,
    });
    return {
      text: `Synced your Indian Shops checklist (+${res.addedCount} missing/low items added, ${res.totals.totalCount} total items, approx. ₹${res.totals.totalInr}).`,
      actions: ctx.actions,
      mutated: ctx.mutated,
    };
  }

  // 4. Add to checklist
  const checklistMatch =
    trimmed.match(
      /^(?:please\s+)?(?:add|put)\s+(.+?)\s+(?:to|on|in)\s+(?:the\s+|my\s+)?(?:shopping\s+)?(?:list|checklist)\b/i
    ) ??
    trimmed.match(/^(?:please\s+)?(?:add|put)\s+(.+)/i) ??
    trimmed.match(/^(?:need\s+to\s+buy|to\s+buy|need)\s+(.+)/i) ??
    trimmed.match(/^\+\s*(.+)/);

  if (checklistMatch) {
    const parsed = parseIngredientList(checklistMatch[1]);
    if (parsed.length > 0) {
      const res = (await ctx.executeTool('add_to_checklist', {
        items: parsed.map((p) => ({
          ingredient_name: p.name,
          ...(p.quantity_label ? { pack_label: p.quantity_label } : {}),
        })),
      })) as { added: Array<{ ingredient_name: string; pack_label: string; shop_bucket: string }> };

      return {
        text: `Added to your shopping checklist: ${res.added
          .map((i) => `${i.ingredient_name} (${i.pack_label} · ${i.shop_bucket})`)
          .join(', ')}.`,
        actions: ctx.actions,
        mutated: ctx.mutated,
      };
    }
  }

  // 5. Out / Low pantry updates
  const outMatch = trimmed.match(
    /(?:we(?:'re|\s+are)\s+|i(?:'m|\s+am)\s+|ran\s+|just\s+ran\s+)?(?:out\s+of|finished|no\s+more)\s+(.+)/i
  );
  const lowMatch = trimmed.match(
    /(?:running\s+low\s+(?:on|of)|low\s+(?:on|of)|almost\s+out\s+of)\s+(.+)/i
  );

  if (outMatch || lowMatch) {
    const targetStatus: PantryStatus = outMatch ? 'out' : 'low';
    const rawList = (outMatch?.[1] ?? lowMatch?.[1]) || '';
    const parsed = parseIngredientList(rawList);
    if (parsed.length > 0) {
      const res = (await ctx.executeTool('update_pantry_items', {
        items: parsed.map((p) => ({
          name: p.name,
          status: targetStatus,
          ...(p.quantity_label ? { quantity_label: p.quantity_label } : {}),
        })),
      })) as { updated: Array<{ name: string; status: string }> };

      return {
        text: `Updated pantry to **${targetStatus}**: ${res.updated
          .map((u) => u.name)
          .join(', ')}.`,
        actions: ctx.actions,
        mutated: ctx.mutated,
      };
    }
  }

  // 6. Bought / Restocked pantry updates
  const boughtMatch = trimmed.match(
    /^(?:i\s+)?(?:just\s+)?(?:bought|got|restocked|purchased|picked\s+up)\s+(.+)/i
  );
  if (boughtMatch) {
    const parsed = parseIngredientList(boughtMatch[1]);
    if (parsed.length > 0) {
      const res = (await ctx.executeTool('update_pantry_items', {
        items: parsed.map((p) => ({
          name: p.name,
          status: 'plenty',
          ...(p.quantity_label ? { quantity_label: p.quantity_label } : {}),
        })),
      })) as { updated: Array<{ name: string; quantity_label: string }> };

      return {
        text: `Restocked in your pantry as **plenty**: ${res.updated
          .map((u) => (u.quantity_label ? `${u.name} (${u.quantity_label})` : u.name))
          .join(', ')}.`,
        actions: ctx.actions,
        mutated: ctx.mutated,
      };
    }
  }

  // 7. Create custom recipe
  const customRecipeMatch = trimmed.match(/create\s+(?:a\s+)?recipe\s+(?:for\s+)?(.+)/i);
  if (customRecipeMatch) {
    const title = customRecipeMatch[1].replace(/[.!?]+$/, '').trim();
    const res = (await ctx.executeTool('create_custom_recipe', {
      title,
      cuisine: 'North Indian',
      ingredients: [
        { name: 'Pyaz (Red Onion)', amount: 1, unit: 'medium' },
        { name: 'Tamatar (Tomato)', amount: 1, unit: 'medium' },
        { name: 'Jeera (Cumin Seeds)', amount: 1, unit: 'tsp' },
      ],
      steps: [
        { order: 1, instruction: `Prep and temper spices for ${title}.`, timerSeconds: 180, timerLabel: 'Temper spices' },
        { order: 2, instruction: `Simmer and serve ${title} hot.`, timerSeconds: 300, timerLabel: 'Simmer dish' },
      ],
    })) as { recipe: { id: number; title: string } };
    return {
      text: `Created custom recipe **${res.recipe.title}** and saved it to your recipe collection.`,
      actions: ctx.actions,
      mutated: ctx.mutated,
    };
  }

  // 8. Recipe suggestion queries
  if (
    /cook|make|recipe|dish|dinner|lunch|breakfast|protein|quick|min|what\s+can\s+i/i.test(
      trimmed
    )
  ) {
    const timeMatch = trimmed.match(/(\d+)\s*(?:min|mins|minute|minutes)/i);
    const maxMinutes = timeMatch ? Number(timeMatch[1]) : undefined;
    const mealType = /breakfast/i.test(trimmed)
      ? 'breakfast'
      : /lunch/i.test(trimmed)
        ? 'lunch'
        : /dinner/i.test(trimmed)
          ? 'dinner'
          : undefined;
    const isHighProtein = /high[\s-]*protein|protein/i.test(trimmed);

    const withMatch = trimmed.match(/(?:with|using|have)\s+(.+?)[?.!]*$/i);
    let ingredientQuery: string | undefined;
    if (withMatch && !/right now|today|tonight|in my pantry/i.test(withMatch[1])) {
      const firstIng = parseIngredientList(withMatch[1])[0]?.name;
      if (firstIng) ingredientQuery = firstIng;
    }

    const res = (await ctx.executeTool('suggest_dishes_from_pantry', {
      filter: ingredientQuery || maxMinutes || mealType ? 'all' : 'ready',
      maxMinutes,
      mealType,
      ingredient: ingredientQuery,
    })) as {
      suggestions: Array<{
        id: number;
        title: string;
        totalMinutes: number;
        protein_grams: number;
        canCookNow: boolean;
        matchPercent: number;
      }>;
    };

    let list = res.suggestions;
    if (isHighProtein) {
      list = [...list].sort((a, b) => b.protein_grams - a.protein_grams);
    }

    if (list.length === 0) {
      const fallbackRes = (await ctx.executeTool('suggest_dishes_from_pantry', {
        filter: 'all',
      })) as {
        suggestions: typeof list;
      };
      list = fallbackRes.suggestions;
    }

    const formatted = list
      .slice(0, 4)
      .map(
        (r) =>
          `• **${r.title}** (${r.totalMinutes} min · ${r.protein_grams}g protein · ${
            r.canCookNow ? 'Ready now' : `${r.matchPercent}% match`
          })`
      )
      .join('\n');

    return {
      text: `Here are the best matches from your kitchen right now:\n${formatted}`,
      actions: ctx.actions,
      mutated: ctx.mutated,
    };
  }

  // 9. Default snapshot response
  const snap = (await ctx.executeTool('get_kitchen_snapshot', {})) as {
    pantrySummary: { plenty: number; low: number; useSoon: number };
    useSoonItems: string[];
    readyRecipes: Array<{ title: string }>;
  };

  const useSoonNote =
    snap.useSoonItems.length > 0
      ? ` Use-soon perishables: ${snap.useSoonItems.join(', ')}.`
      : '';
  const readyNote =
    snap.readyRecipes.length > 0
      ? ` Ready to cook now: ${snap.readyRecipes
          .slice(0, 3)
          .map((r) => r.title)
          .join(', ')}.`
      : '';

  return {
    text: `You have ${snap.pantrySummary.plenty} plenty and ${snap.pantrySummary.low} low pantry items.${useSoonNote}${readyNote} Try asking: "I bought 250g paneer", "out of dahi", "add 1L milk to list", or "swap Tue dinner to Dal Tadka".`,
    actions: ctx.actions,
    mutated: ctx.mutated,
  };
}
