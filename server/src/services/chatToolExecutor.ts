import type { DbClient } from '../db/dbClient.js';
import { mapPantryRow, mapRecipeRow, type PantryItemRow, type RecipeRow } from '../db/mappers.js';
import { MASALA_DABBA_STAPLES } from '../db/seed.js';
import {
  DAYS_OF_WEEK,
  MEAL_TYPES,
  PANTRY_CATEGORIES,
  PANTRY_STATUSES,
  SHOP_BUCKETS,
  deriveSearchName,
  normalizeName,
  type ChatAction,
  type ChatMutatedFlags,
  type DayOfWeek,
  type MealType,
  type PantryCategory,
  type PantryItem,
  type PantryStatus,
  type RecipeIngredient,
  type RecipePrepTask,
  type RecipeStep,
  type ShopBucket,
} from '../types.js';
import { addDishToMealPlanSlot, getMealPlan, getProfile, updateMealPlanSlot } from './mealPlanService.js';
import { INDIAN_INGREDIENT_ALIASES, scoreRecipes } from './pantryMatchService.js';
import {
  addChecklistItem,
  getChecklist,
  inferChecklistItemType,
} from './shopSyncService.js';

export interface ToolContext {
  actions: ChatAction[];
  mutated: ChatMutatedFlags;
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

const DAY_ALIASES: Record<string, DayOfWeek> = {
  mon: 'Mon',
  monday: 'Mon',
  mondy: 'Mon',
  tue: 'Tue',
  tues: 'Tue',
  tueday: 'Tue',
  tuesday: 'Tue',
  wed: 'Wed',
  weds: 'Wed',
  wednsday: 'Wed',
  wedsday: 'Wed',
  wednesday: 'Wed',
  thu: 'Thu',
  thur: 'Thu',
  thurs: 'Thu',
  thurday: 'Thu',
  thrusday: 'Thu',
  thursday: 'Thu',
  fri: 'Fri',
  fridy: 'Fri',
  friday: 'Fri',
  sat: 'Sat',
  satday: 'Sat',
  saturady: 'Sat',
  saturday: 'Sat',
  sun: 'Sun',
  sundy: 'Sun',
  sunday: 'Sun',
};

export function normalizeDayOfWeek(raw: string): DayOfWeek | null {
  return DAY_ALIASES[raw.trim().toLowerCase()] ?? null;
}

export function normalizeMealType(raw: string): MealType | null {
  const lower = raw.trim().toLowerCase();
  if (lower === 'breakfast' || lower === 'lunch' || lower === 'dinner') {
    return lower;
  }
  return null;
}

function inferCategoryAndBucket(name: string): {
  category: PantryCategory;
  shopBucket: ShopBucket;
  isPerishable: boolean;
} {
  const lower = name.toLowerCase();
  if (
    /milk|dahi|curd|paneer|butter|ghee|cream|cheese|chaas|buttermilk/.test(lower)
  ) {
    return { category: 'Dairy & Paneer', shopBucket: 'Dairy', isPerishable: true };
  }
  if (/egg|chicken|fish|mutton|prawn|tofu|soya|sprout/.test(lower)) {
    return {
      category: 'Proteins',
      shopBucket: /egg/.test(lower) ? 'Dairy' : 'Quick-Commerce',
      isPerishable: !/soya/.test(lower),
    };
  }
  if (
    /haldi|mirch|jeera|rai|hing|garam masala|dhania powder|kasuri|ajwain|tej patta|elaichi|amchur|oil|masala|sauce|salt|namak/.test(
      lower
    )
  ) {
    return {
      category: 'Masala Dabba & Oils',
      shopBucket: /sauce/.test(lower) ? 'Quick-Commerce' : 'Kirana',
      isPerishable: false,
    };
  }
  if (
    /rice|dal|atta|poha|besan|suji|rava|oats|sabudana|rajma|chana|chole|peanut|noodle|bread|batter|imli|jaggery/.test(
      lower
    )
  ) {
    return {
      category: 'Kirana & Grains',
      shopBucket: /bread|batter|oats|noodle/.test(lower) ? 'Quick-Commerce' : 'Kirana',
      isPerishable: /bread|batter/.test(lower),
    };
  }
  return { category: 'Sabzi & Herbs', shopBucket: 'Sabzi Mandi', isPerishable: true };
}

export async function findPantryRowByName(
  db: DbClient,
  householdId: string,
  rawName: string
): Promise<PantryItemRow | undefined> {
  const norm = normalizeName(rawName) || rawName.trim().toLowerCase();
  const alias = INDIAN_INGREDIENT_ALIASES[norm] ?? norm;

  const exact = await db.queryOne<PantryItemRow>(
    `SELECT * FROM pantry_items
     WHERE household_id = ? AND (normalized_name IN (?, ?) OR LOWER(name) = LOWER(?))`,
    [householdId, norm, alias, rawName.trim()]
  );
  if (exact) return exact;

  return db.queryOne<PantryItemRow>(
    `SELECT * FROM pantry_items
     WHERE household_id = ? AND (LOWER(name) LIKE ? OR normalized_name LIKE ?)
     LIMIT 1`,
    [householdId, `%${alias}%`, `%${alias}%`]
  );
}

export const GEMINI_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_kitchen_snapshot',
    description:
      'Returns the user kitchen profile, pantry stock summary, use-soon perishables, ready-to-cook recipes, checklist count, and current meal plan summary.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'update_pantry_items',
    description:
      'Updates or inserts Indian pantry items with status plenty, low, or out, and optional quantity_label.',
    parameters: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              status: { type: 'string', enum: [...PANTRY_STATUSES] },
              quantity_label: { type: 'string' },
              category: { type: 'string', enum: [...PANTRY_CATEGORIES] },
              shop_bucket: { type: 'string', enum: [...SHOP_BUCKETS] },
              use_soon: { type: 'boolean' },
            },
            required: ['name', 'status'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    type: 'function' as const,
    name: 'add_to_checklist',
    description: 'Adds grocery items to the Indian shops restock checklist.',
    parameters: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ingredient_name: { type: 'string' },
              shop_bucket: { type: 'string', enum: [...SHOP_BUCKETS] },
              pack_label: { type: 'string' },
              estimated_inr: { type: 'integer' },
            },
            required: ['ingredient_name'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    type: 'function' as const,
    name: 'suggest_dishes_from_pantry',
    description:
      'Searches and scores Indian recipes against current pantry inventory, optionally filtered by maxMinutes, cuisine, mealType, filter (ready|almost|all), or ingredient.',
    parameters: {
      type: 'object',
      properties: {
        maxMinutes: { type: 'integer' },
        cuisine: { type: 'string' },
        mealType: { type: 'string' },
        filter: { type: 'string', enum: ['ready', 'almost', 'all'] },
        ingredient: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'swap_meal_plan_slot',
    description:
      'Sets or replaces a single day and meal type slot with a specific recipe or custom dish name. Do NOT use this to swap two existing meal slots with each other; use swap_two_meal_plan_slots instead.',
    parameters: {
      type: 'object',
      properties: {
        day_of_week: { type: 'string', enum: [...DAYS_OF_WEEK] },
        meal_type: { type: 'string', enum: [...MEAL_TYPES] },
        recipe_title: { type: 'string' },
      },
      required: ['day_of_week', 'meal_type', 'recipe_title'],
    },
  },
  {
    type: 'function' as const,
    name: 'swap_two_meal_plan_slots',
    description: 'Swaps the planned dishes between two day/meal slots in the weekly meal plan.',
    parameters: {
      type: 'object',
      properties: {
        source_day: { type: 'string', enum: [...DAYS_OF_WEEK] },
        source_meal: { type: 'string', enum: [...MEAL_TYPES] },
        target_day: { type: 'string', enum: [...DAYS_OF_WEEK] },
        target_meal: { type: 'string', enum: [...MEAL_TYPES] },
      },
      required: ['source_day', 'source_meal', 'target_day', 'target_meal'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_custom_recipe',
    description:
      'Creates and saves a new custom Indian recipe in the database so the user can view it in Cook Mode or add it to their meal plan.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        cuisine: { type: 'string' },
        meal_types: { type: 'array', items: { type: 'string' } },
        dietary_tags: { type: 'array', items: { type: 'string' } },
        appliances_needed: { type: 'array', items: { type: 'string' } },
        prep_minutes: { type: 'integer' },
        cook_minutes: { type: 'integer' },
        servings: { type: 'integer' },
        protein_grams: { type: 'integer' },
        calories: { type: 'integer' },
        ingredients: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              amount: { type: 'number' },
              unit: { type: 'string' },
            },
            required: ['name'],
          },
        },
        steps: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              order: { type: 'integer' },
              instruction: { type: 'string' },
              timerSeconds: { type: 'integer' },
              timerLabel: { type: 'string' },
            },
            required: ['instruction'],
          },
        },
      },
      required: ['title', 'ingredients', 'steps'],
    },
  },
];

export function createToolExecutionContext(
  db: DbClient,
  householdId: string
): ToolContext {
  const actions: ChatAction[] = [];
  const mutated: ChatMutatedFlags = {
    pantry: false,
    checklist: false,
    mealPlan: false,
    prep: false,
    recipes: false,
  };

  async function getKitchenSnapshot() {
    const profile = await getProfile(db, householdId);
    const allPantry = (
      await db.queryAll<PantryItemRow>(
        'SELECT * FROM pantry_items WHERE household_id = ?',
        [householdId]
      )
    ).map(mapPantryRow);

    const plentyItems = allPantry.filter((i) => i.status === 'plenty').map((i) => i.name);
    const lowItems = allPantry.filter((i) => i.status === 'low').map((i) => i.name);
    const useSoonItems = allPantry
      .filter((i) => i.use_soon && i.status !== 'out')
      .map((i) => i.name);

    const ready = (await scoreRecipes(db, { filter: 'ready' }, householdId)).slice(0, 6);
    const checklist = await getChecklist(db, householdId);
    const plan = (await getMealPlan(db, householdId)).filter(
      (s) => s.recipe_id !== null || s.custom_title !== null
    );

    return {
      profile,
      pantrySummary: {
        total: allPantry.length,
        plenty: plentyItems.length,
        low: lowItems.length,
        out: allPantry.length - plentyItems.length - lowItems.length,
        useSoon: useSoonItems.length,
      },
      plentyItems,
      lowItems,
      useSoonItems,
      readyRecipes: ready.map((r) => ({
        id: r.id,
        title: r.title,
        cuisine: r.cuisine,
        totalMinutes: r.prep_minutes + r.cook_minutes,
        protein_grams: r.protein_grams,
      })),
      checklistTotals: checklist.totals,
      mealPlanFilledSlots: plan.length,
    };
  }

  async function updatePantryItems(args: Record<string, unknown>) {
    const rawItems = Array.isArray(args.items) ? args.items : [];
    const updated: PantryItem[] = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const itemInput = raw as Record<string, unknown>;
      const rawName = typeof itemInput.name === 'string' ? itemInput.name.trim() : '';
      if (!rawName) continue;

      const statusRaw = typeof itemInput.status === 'string' ? itemInput.status : 'plenty';
      const status: PantryStatus = PANTRY_STATUSES.includes(statusRaw as PantryStatus)
        ? (statusRaw as PantryStatus)
        : 'plenty';
      const qtyLabel =
        typeof itemInput.quantity_label === 'string' ? itemInput.quantity_label.trim() : '';

      const existing = await findPantryRowByName(db, householdId, rawName);
      if (existing) {
        const nextUseSoon =
          itemInput.use_soon !== undefined
            ? Number(Boolean(itemInput.use_soon))
            : status === 'out'
              ? 0
              : existing.use_soon;

        await db.run(
          `UPDATE pantry_items
           SET status = ?,
               quantity_label = ?,
               use_soon = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND household_id = ?`,
          [
            status,
            qtyLabel || (status === 'plenty' ? existing.default_pack : existing.quantity_label),
            nextUseSoon,
            existing.id,
            householdId,
          ]
        );

        const refreshed = await db.queryOne<PantryItemRow>(
          'SELECT * FROM pantry_items WHERE id = ? AND household_id = ?',
          [existing.id, householdId]
        );
        if (refreshed) updated.push(mapPantryRow(refreshed));
      } else {
        const inferred = inferCategoryAndBucket(rawName);
        const category = PANTRY_CATEGORIES.includes(itemInput.category as PantryCategory)
          ? (itemInput.category as PantryCategory)
          : inferred.category;
        const shopBucket = SHOP_BUCKETS.includes(itemInput.shop_bucket as ShopBucket)
          ? (itemInput.shop_bucket as ShopBucket)
          : inferred.shopBucket;
        const norm = normalizeName(rawName) || rawName.toLowerCase();
        const canonicalNorm = INDIAN_INGREDIENT_ALIASES[norm] ?? norm;
        const useSoon = status === 'out' ? 0 : Number(Boolean(itemInput.use_soon));
        const searchName = deriveSearchName(rawName);

        const inserted = await db.queryOne<{ id: number }>(
          `INSERT INTO pantry_items (
             household_id, name, normalized_name, search_name, category, shop_bucket, status,
             quantity_label, is_perishable, use_soon, is_masala_staple,
             estimated_inr, default_pack
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 45, ?)
           RETURNING id`,
          [
            householdId,
            rawName,
            canonicalNorm,
            searchName,
            category,
            shopBucket,
            status,
            qtyLabel || '1 pack',
            Number(inferred.isPerishable),
            useSoon,
            qtyLabel || '1 pack',
          ]
        );

        const created = await db.queryOne<PantryItemRow>(
          'SELECT * FROM pantry_items WHERE id = ? AND household_id = ?',
          [inserted!.id, householdId]
        );
        if (created) updated.push(mapPantryRow(created));
      }
    }

    if (updated.length > 0) {
      mutated.pantry = true;
      actions.push({
        tool: 'update_pantry_items',
        summary: `Updated ${updated.length} pantry item(s): ${updated
          .map((u) => `${u.name} → ${u.status}`)
          .join(', ')}`,
        data: updated.map((u) => ({ id: u.id, name: u.name, status: u.status })),
      });
    }

    return { updated };
  }

  async function addToChecklistTool(args: Record<string, unknown>) {
    const rawItems = Array.isArray(args.items) ? args.items : [];
    const added = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const entry = raw as Record<string, unknown>;
      const rawName =
        typeof entry.ingredient_name === 'string' ? entry.ingredient_name.trim() : '';
      if (!rawName) continue;

      const itemType =
        entry.item_type === 'household' || entry.item_type === 'grocery'
          ? entry.item_type
          : inferChecklistItemType(rawName);
      const pantryExisting =
        itemType === 'grocery'
          ? await findPantryRowByName(db, householdId, rawName)
          : undefined;
      const inferred = inferCategoryAndBucket(rawName);
      const shopBucket = SHOP_BUCKETS.includes(entry.shop_bucket as ShopBucket)
        ? (entry.shop_bucket as ShopBucket)
        : (pantryExisting?.shop_bucket ??
          (itemType === 'household' ? 'Supermarket' : inferred.shopBucket));

      const result = await addChecklistItem(db, householdId, {
        ingredient_name: pantryExisting?.name ?? rawName,
        item_type: itemType,
        shop_bucket: shopBucket,
        pack_label:
          typeof entry.pack_label === 'string' && entry.pack_label.trim()
            ? entry.pack_label.trim()
            : pantryExisting?.default_pack ?? '1 pack',
        estimated_inr:
          typeof entry.estimated_inr === 'number' && entry.estimated_inr >= 0
            ? Math.round(entry.estimated_inr)
            : pantryExisting?.estimated_inr ?? (itemType === 'household' ? 120 : 40),
        source: 'chat',
      });
      added.push(result.item);
    }

    if (added.length > 0) {
      mutated.checklist = true;
      actions.push({
        tool: 'add_to_checklist',
        summary: `Added ${added.length} item(s) to checklist: ${added
          .map((i) => `${i.ingredient_name} (${i.pack_label})`)
          .join(', ')}`,
        data: added.map((i) => ({ id: i.id, name: i.ingredient_name, bucket: i.shop_bucket })),
      });
    }

    return { added };
  }

  async function suggestDishesTool(args: Record<string, unknown>) {
    const filter =
      args.filter === 'ready' || args.filter === 'almost' || args.filter === 'all'
        ? args.filter
        : 'all';
    const maxMinutes = typeof args.maxMinutes === 'number' ? args.maxMinutes : undefined;
    const cuisine = typeof args.cuisine === 'string' ? args.cuisine : undefined;
    const mealType = typeof args.mealType === 'string' ? args.mealType : undefined;
    const ingredient = typeof args.ingredient === 'string' ? args.ingredient.trim() : undefined;

    let suggestions = await scoreRecipes(
      db,
      {
        filter,
        maxMinutes,
        cuisine,
        mealType,
        search: ingredient,
      },
      householdId
    );

    if (suggestions.length === 0 && ingredient) {
      const alias = INDIAN_INGREDIENT_ALIASES[normalizeName(ingredient)] ?? ingredient;
      suggestions = await scoreRecipes(
        db,
        {
          filter,
          maxMinutes,
          cuisine,
          mealType,
          search: alias,
        },
        householdId
      );
    }

    const top = suggestions.slice(0, 6).map((r) => ({
      id: r.id,
      title: r.title,
      cuisine: r.cuisine,
      meal_types: r.meal_types,
      totalMinutes: r.prep_minutes + r.cook_minutes,
      protein_grams: r.protein_grams,
      canCookNow: r.canCookNow,
      matchPercent: r.matchPercent,
      missingIngredients: r.missingIngredients.map((m) => m.name),
    }));

    actions.push({
      tool: 'suggest_dishes_from_pantry',
      summary: `Found ${top.length} matching recipe(s)`,
      data: top.map((t) => ({ id: t.id, title: t.title, matchPercent: t.matchPercent })),
    });

    return { suggestions: top };
  }

  async function swapMealPlanSlotTool(args: Record<string, unknown>) {
    const rawDay = typeof args.day_of_week === 'string' ? args.day_of_week : '';
    const rawMeal = typeof args.meal_type === 'string' ? args.meal_type : '';
    const rawTitle = typeof args.recipe_title === 'string' ? args.recipe_title.trim() : '';

    const day = normalizeDayOfWeek(rawDay);
    const meal = normalizeMealType(rawMeal);
    if (!day || !meal || !rawTitle) {
      return { error: 'Valid day_of_week, meal_type, and recipe_title are required' };
    }

    const recipeRow =
      (await db.queryOne<RecipeRow>(
        'SELECT * FROM recipes WHERE household_id = ? AND (LOWER(title) = LOWER(?) OR LOWER(slug) = LOWER(?)) LIMIT 1',
        [householdId, rawTitle, rawTitle]
      )) ??
      (await db.queryOne<RecipeRow>(
        'SELECT * FROM recipes WHERE household_id = ? AND LOWER(title) LIKE ? LIMIT 1',
        [householdId, `%${rawTitle.toLowerCase()}%`]
      ));

    const slot = await updateMealPlanSlot(db, householdId, {
      day_of_week: day,
      meal_type: meal,
      recipe_id: recipeRow ? recipeRow.id : null,
      custom_title: recipeRow ? null : rawTitle,
    });

    mutated.mealPlan = true;
    actions.push({
      tool: 'swap_meal_plan_slot',
      summary: `Updated ${day} ${meal} to ${recipeRow ? recipeRow.title : rawTitle}`,
      data: {
        day_of_week: day,
        meal_type: meal,
        recipe_id: slot.recipe_id,
        title: recipeRow?.title ?? rawTitle,
      },
    });

    return { slot };
  }

  async function swapTwoMealPlanSlotsTool(args: Record<string, unknown>) {
    const sourceDay = normalizeDayOfWeek(typeof args.source_day === 'string' ? args.source_day : '');
    const sourceMeal = normalizeMealType(typeof args.source_meal === 'string' ? args.source_meal : '');
    const targetDay = normalizeDayOfWeek(typeof args.target_day === 'string' ? args.target_day : '');
    const targetMeal = normalizeMealType(typeof args.target_meal === 'string' ? args.target_meal : '');

    if (!sourceDay || !sourceMeal || !targetDay || !targetMeal) {
      return { error: 'Valid source_day, source_meal, target_day, and target_meal are required' };
    }

    if (sourceDay === targetDay && sourceMeal === targetMeal) {
      return { swapped: false, message: 'Source and target slots are the same.' };
    }

    const allSlots = await getMealPlan(db, householdId);
    const sourceSlot = allSlots.find((s) => s.day_of_week === sourceDay && s.meal_type === sourceMeal);
    const targetSlot = allSlots.find((s) => s.day_of_week === targetDay && s.meal_type === targetMeal);

    const extractDishes = (slot: typeof sourceSlot) => {
      if (!slot) return [] as Array<{ recipe_id: number | null; custom_title: string | null; title: string }>;
      if (slot.dishes && slot.dishes.length > 0) {
        return slot.dishes.map((d) => ({
          recipe_id: d.recipe_id ?? null,
          custom_title: d.custom_title ?? null,
          title: d.recipe?.title ?? d.custom_title ?? 'Dish',
        }));
      }
      if (slot.recipe_id !== null || slot.custom_title) {
        return [
          {
            recipe_id: slot.recipe_id,
            custom_title: slot.custom_title,
            title: slot.recipe?.title ?? slot.custom_title ?? 'Dish',
          },
        ];
      }
      return [];
    };

    const sourceDishes = extractDishes(sourceSlot);
    const targetDishes = extractDishes(targetSlot);

    // Clear both slots first so multi-dish slots never leave stale dishes behind
    await updateMealPlanSlot(db, householdId, {
      day_of_week: sourceDay,
      meal_type: sourceMeal,
      recipe_id: null,
      custom_title: null,
    });
    if (targetDishes.length > 0) {
      await updateMealPlanSlot(db, householdId, {
        day_of_week: sourceDay,
        meal_type: sourceMeal,
        recipe_id: targetDishes[0].recipe_id,
        custom_title: targetDishes[0].custom_title,
      });
      for (let i = 1; i < targetDishes.length; i++) {
        await addDishToMealPlanSlot(db, householdId, {
          day_of_week: sourceDay,
          meal_type: sourceMeal,
          recipe_id: targetDishes[i].recipe_id,
          custom_title: targetDishes[i].custom_title,
        });
      }
    }

    await updateMealPlanSlot(db, householdId, {
      day_of_week: targetDay,
      meal_type: targetMeal,
      recipe_id: null,
      custom_title: null,
    });
    if (sourceDishes.length > 0) {
      await updateMealPlanSlot(db, householdId, {
        day_of_week: targetDay,
        meal_type: targetMeal,
        recipe_id: sourceDishes[0].recipe_id,
        custom_title: sourceDishes[0].custom_title,
      });
      for (let i = 1; i < sourceDishes.length; i++) {
        await addDishToMealPlanSlot(db, householdId, {
          day_of_week: targetDay,
          meal_type: targetMeal,
          recipe_id: sourceDishes[i].recipe_id,
          custom_title: sourceDishes[i].custom_title,
        });
      }
    }

    mutated.mealPlan = true;
    const sourceLabel = sourceDishes.map((d) => d.title).join(' + ') || 'Open slot';
    const targetLabel = targetDishes.map((d) => d.title).join(' + ') || 'Open slot';
    actions.push({
      tool: 'swap_two_meal_plan_slots',
      summary: `Swapped ${sourceDay} ${sourceMeal} (${sourceLabel}) with ${targetDay} ${targetMeal} (${targetLabel})`,
      data: {
        source_day: sourceDay,
        source_meal: sourceMeal,
        target_day: targetDay,
        target_meal: targetMeal,
      },
    });

    return {
      swapped: true,
      source: { day: sourceDay, meal: sourceMeal, dishes: targetDishes.map((d) => d.title) },
      target: { day: targetDay, meal: targetMeal, dishes: sourceDishes.map((d) => d.title) },
    };
  }

  async function createCustomRecipeTool(args: Record<string, unknown>) {
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title) {
      return { error: 'Recipe title is required' };
    }

    const baseSlug =
      normalizeName(title).replace(/\s+/g, '-') || `custom-recipe-${Date.now()}`;
    const existingSlug = await db.queryOne<{ id: number }>(
      'SELECT id FROM recipes WHERE household_id = ? AND slug = ?',
      [householdId, baseSlug]
    );
    const slug = existingSlug ? `${baseSlug}-${Date.now()}` : baseSlug;

    const cuisine =
      typeof args.cuisine === 'string' && args.cuisine.trim()
        ? args.cuisine.trim()
        : 'North Indian';
    const mealTypes =
      Array.isArray(args.meal_types) && args.meal_types.length > 0
        ? args.meal_types.map(String)
        : ['lunch', 'dinner'];
    const dietaryTags =
      Array.isArray(args.dietary_tags) && args.dietary_tags.length > 0
        ? args.dietary_tags.map(String)
        : ['Vegetarian'];
    const appliances =
      Array.isArray(args.appliances_needed) && args.appliances_needed.length > 0
        ? args.appliances_needed.map(String)
        : ['Gas Stove', 'Kadai / Tawa'];
    const prepMinutes =
      typeof args.prep_minutes === 'number' ? Math.max(1, Math.round(args.prep_minutes)) : 10;
    const cookMinutes =
      typeof args.cook_minutes === 'number' ? Math.max(1, Math.round(args.cook_minutes)) : 15;
    const servings =
      typeof args.servings === 'number' ? Math.max(1, Math.round(args.servings)) : 2;
    const proteinGrams =
      typeof args.protein_grams === 'number' ? Math.max(0, Math.round(args.protein_grams)) : 12;
    const calories =
      typeof args.calories === 'number' ? Math.max(50, Math.round(args.calories)) : 320;

    const rawIngredients = Array.isArray(args.ingredients) ? args.ingredients : [];
    const ingredients: RecipeIngredient[] = [];
    for (const i of rawIngredients) {
      if (!i || typeof i !== 'object') continue;
      const item = i as Record<string, unknown>;
      const name = typeof item.name === 'string' ? item.name.trim() : 'Spice Mix';
      const pantryRow = await findPantryRowByName(db, householdId, name);
      const inferred = inferCategoryAndBucket(name);
      const amount = typeof item.amount === 'number' ? item.amount : 1;
      const unit = typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim() : 'unit';
      ingredients.push({
        name: pantryRow?.name ?? name,
        normalizedName:
          pantryRow?.normalized_name ??
          (INDIAN_INGREDIENT_ALIASES[normalizeName(name)] ?? normalizeName(name)),
        amount,
        unit,
        metricAmount: amount * 100,
        metricUnit: 'g',
        category: pantryRow?.category ?? inferred.category,
        shopBucket: pantryRow?.shop_bucket ?? inferred.shopBucket,
        packSize: pantryRow?.default_pack ?? '1 pack',
        estimatedInr: pantryRow?.estimated_inr ?? 40,
      });
    }

    const rawSteps = Array.isArray(args.steps) ? args.steps : [];
    const steps: RecipeStep[] = rawSteps
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s, idx) => ({
        order: typeof s.order === 'number' ? s.order : idx + 1,
        instruction: typeof s.instruction === 'string' ? s.instruction : 'Cook until done.',
        ...(typeof s.timerSeconds === 'number' ? { timerSeconds: s.timerSeconds } : {}),
        ...(typeof s.timerLabel === 'string' ? { timerLabel: s.timerLabel } : {}),
      }));

    const prepTasks: RecipePrepTask[] = [];

    const inserted = await db.queryOne<{ id: number }>(
      `INSERT INTO recipes (
         household_id, slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
         prep_minutes, cook_minutes, servings, protein_grams, calories,
         ingredients_json, steps_json, prep_tasks_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
      [
        householdId,
        slug,
        title,
        cuisine,
        JSON.stringify(mealTypes),
        JSON.stringify(dietaryTags),
        JSON.stringify(appliances),
        prepMinutes,
        cookMinutes,
        servings,
        proteinGrams,
        calories,
        JSON.stringify(ingredients),
        JSON.stringify(steps),
        JSON.stringify(prepTasks),
      ]
    );

    const createdRow = await db.queryOne<RecipeRow>(
      'SELECT * FROM recipes WHERE id = ? AND household_id = ?',
      [inserted!.id, householdId]
    );
    const recipe = mapRecipeRow(createdRow!);

    mutated.recipes = true;
    actions.push({
      tool: 'create_custom_recipe',
      summary: `Created custom recipe "${recipe.title}"`,
      data: { id: recipe.id, slug: recipe.slug, title: recipe.title },
    });

    return { recipe };
  }

  async function stockMasalaDabbaTool() {
    let updatedCount = 0;
    for (const staple of MASALA_DABBA_STAPLES) {
      const res = await db.run(
        `UPDATE pantry_items
         SET status = 'plenty', is_masala_staple = 1, use_soon = 0, updated_at = CURRENT_TIMESTAMP
         WHERE household_id = ? AND normalized_name = ? AND status != 'plenty'`,
        [householdId, staple.normalized_name]
      );
      updatedCount += res.changes;
    }
    mutated.pantry = true;
    actions.push({
      tool: 'stock_masala_dabba',
      summary: `Stocked all 14 Masala Dabba staples as plenty (${updatedCount} updated)`,
      data: { updatedCount },
    });
    return { updatedCount };
  }

  async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'get_kitchen_snapshot':
        return getKitchenSnapshot();
      case 'update_pantry_items':
        return updatePantryItems(args);
      case 'add_to_checklist':
        return addToChecklistTool(args);
      case 'suggest_dishes_from_pantry':
        return suggestDishesTool(args);
      case 'swap_meal_plan_slot':
        return swapMealPlanSlotTool(args);
      case 'swap_two_meal_plan_slots':
        return swapTwoMealPlanSlotsTool(args);
      case 'create_custom_recipe':
        return createCustomRecipeTool(args);
      case 'stock_masala_dabba':
        return stockMasalaDabbaTool();
      default:
        return { error: `Unknown tool: ${name}` };
    }
  }

  return { actions, mutated, executeTool };
}
