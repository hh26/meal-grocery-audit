import type { DatabaseSync } from 'node:sqlite';
import { mapPantryRow, mapRecipeRow, type PantryItemRow, type RecipeRow } from '../db/mappers.js';
import { MASALA_DABBA_STAPLES } from '../db/seed.js';
import {
  DAYS_OF_WEEK,
  MEAL_TYPES,
  PANTRY_CATEGORIES,
  PANTRY_STATUSES,
  SHOP_BUCKETS,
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
import { getMealPlan, getProfile, updateMealPlanSlot } from './mealPlanService.js';
import { INDIAN_INGREDIENT_ALIASES, scoreRecipes } from './pantryMatchService.js';
import {
  addChecklistItem,
  getChecklist,
  inferChecklistItemType,
} from './shopSyncService.js';

export interface ToolContext {
  actions: ChatAction[];
  mutated: ChatMutatedFlags;
  executeTool: (name: string, args: Record<string, unknown>) => unknown;
}

const DAY_ALIASES: Record<string, DayOfWeek> = {
  mon: 'Mon',
  monday: 'Mon',
  tue: 'Tue',
  tues: 'Tue',
  tuesday: 'Tue',
  wed: 'Wed',
  wednesday: 'Wed',
  thu: 'Thu',
  thur: 'Thu',
  thurs: 'Thu',
  thursday: 'Thu',
  fri: 'Fri',
  friday: 'Fri',
  sat: 'Sat',
  saturday: 'Sat',
  sun: 'Sun',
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

export function findPantryRowByName(
  db: DatabaseSync,
  rawName: string
): PantryItemRow | undefined {
  const norm = normalizeName(rawName) || rawName.trim().toLowerCase();
  const alias = INDIAN_INGREDIENT_ALIASES[norm] ?? norm;

  const exact = db
    .prepare(
      'SELECT * FROM pantry_items WHERE normalized_name IN (?, ?) OR LOWER(name) = LOWER(?)'
    )
    .get(norm, alias, rawName.trim()) as unknown as PantryItemRow | undefined;
  if (exact) return exact;

  const fuzzy = db
    .prepare('SELECT * FROM pantry_items WHERE LOWER(name) LIKE ? OR normalized_name LIKE ? LIMIT 1')
    .get(`%${alias}%`, `%${alias}%`) as unknown as PantryItemRow | undefined;
  return fuzzy;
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
    description: 'Swaps or sets a specific day and meal type slot in the weekly meal plan.',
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

export function createToolExecutionContext(db: DatabaseSync): ToolContext {
  const actions: ChatAction[] = [];
  const mutated: ChatMutatedFlags = {
    pantry: false,
    checklist: false,
    mealPlan: false,
    prep: false,
    recipes: false,
  };

  function getKitchenSnapshot() {
    const profile = getProfile(db);
    const allPantry = (
      db.prepare('SELECT * FROM pantry_items').all() as unknown as PantryItemRow[]
    ).map(mapPantryRow);

    const plentyItems = allPantry.filter((i) => i.status === 'plenty').map((i) => i.name);
    const lowItems = allPantry.filter((i) => i.status === 'low').map((i) => i.name);
    const useSoonItems = allPantry
      .filter((i) => i.use_soon && i.status !== 'out')
      .map((i) => i.name);

    const ready = scoreRecipes(db, { filter: 'ready' }).slice(0, 6);
    const checklist = getChecklist(db);
    const plan = getMealPlan(db).filter((s) => s.recipe_id !== null || s.custom_title !== null);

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

  function updatePantryItems(args: Record<string, unknown>) {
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

      const existing = findPantryRowByName(db, rawName);
      if (existing) {
        const nextUseSoon =
          itemInput.use_soon !== undefined
            ? Number(Boolean(itemInput.use_soon))
            : status === 'out'
              ? 0
              : existing.use_soon;

        db.prepare(`
          UPDATE pantry_items
          SET status = ?,
              quantity_label = ?,
              use_soon = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(
          status,
          qtyLabel || (status === 'plenty' ? existing.default_pack : existing.quantity_label),
          nextUseSoon,
          existing.id
        );

        const refreshed = db
          .prepare('SELECT * FROM pantry_items WHERE id = ?')
          .get(existing.id) as unknown as PantryItemRow;
        updated.push(mapPantryRow(refreshed));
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

        const info = db
          .prepare(`
            INSERT INTO pantry_items (
              name, normalized_name, category, shop_bucket, status,
              quantity_label, is_perishable, use_soon, is_masala_staple,
              estimated_inr, default_pack
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 45, ?)
          `)
          .run(
            rawName,
            canonicalNorm,
            category,
            shopBucket,
            status,
            qtyLabel || '1 pack',
            Number(inferred.isPerishable),
            useSoon,
            qtyLabel || '1 pack'
          );

        const created = db
          .prepare('SELECT * FROM pantry_items WHERE id = ?')
          .get(Number(info.lastInsertRowid)) as unknown as PantryItemRow;
        updated.push(mapPantryRow(created));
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

  function addToChecklistTool(args: Record<string, unknown>) {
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
        itemType === 'grocery' ? findPantryRowByName(db, rawName) : undefined;
      const inferred = inferCategoryAndBucket(rawName);
      const shopBucket = SHOP_BUCKETS.includes(entry.shop_bucket as ShopBucket)
        ? (entry.shop_bucket as ShopBucket)
        : (pantryExisting?.shop_bucket ??
          (itemType === 'household' ? 'Supermarket' : inferred.shopBucket));

      const result = addChecklistItem(db, {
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

  function suggestDishesTool(args: Record<string, unknown>) {
    const filter =
      args.filter === 'ready' || args.filter === 'almost' || args.filter === 'all'
        ? args.filter
        : 'all';
    const maxMinutes = typeof args.maxMinutes === 'number' ? args.maxMinutes : undefined;
    const cuisine = typeof args.cuisine === 'string' ? args.cuisine : undefined;
    const mealType = typeof args.mealType === 'string' ? args.mealType : undefined;
    const ingredient = typeof args.ingredient === 'string' ? args.ingredient.trim() : undefined;

    let suggestions = scoreRecipes(db, {
      filter,
      maxMinutes,
      cuisine,
      mealType,
      search: ingredient,
    });

    if (suggestions.length === 0 && ingredient) {
      // Try matching alias
      const alias = INDIAN_INGREDIENT_ALIASES[normalizeName(ingredient)] ?? ingredient;
      suggestions = scoreRecipes(db, {
        filter,
        maxMinutes,
        cuisine,
        mealType,
        search: alias,
      });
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

  function swapMealPlanSlotTool(args: Record<string, unknown>) {
    const rawDay = typeof args.day_of_week === 'string' ? args.day_of_week : '';
    const rawMeal = typeof args.meal_type === 'string' ? args.meal_type : '';
    const rawTitle = typeof args.recipe_title === 'string' ? args.recipe_title.trim() : '';

    const day = normalizeDayOfWeek(rawDay);
    const meal = normalizeMealType(rawMeal);
    if (!day || !meal || !rawTitle) {
      return { error: 'Valid day_of_week, meal_type, and recipe_title are required' };
    }

    const recipeRow =
      (db
        .prepare('SELECT * FROM recipes WHERE LOWER(title) = LOWER(?) OR LOWER(slug) = LOWER(?) LIMIT 1')
        .get(rawTitle, rawTitle) as unknown as RecipeRow | undefined) ??
      (db
        .prepare('SELECT * FROM recipes WHERE LOWER(title) LIKE ? LIMIT 1')
        .get(`%${rawTitle.toLowerCase()}%`) as unknown as RecipeRow | undefined);

    const slot = updateMealPlanSlot(db, {
      day_of_week: day,
      meal_type: meal,
      recipe_id: recipeRow ? recipeRow.id : null,
      custom_title: recipeRow ? null : rawTitle,
    });

    mutated.mealPlan = true;
    actions.push({
      tool: 'swap_meal_plan_slot',
      summary: `Updated ${day} ${meal} to ${recipeRow ? recipeRow.title : rawTitle}`,
      data: { day_of_week: day, meal_type: meal, recipe_id: slot.recipe_id, title: recipeRow?.title ?? rawTitle },
    });

    return { slot };
  }

  function createCustomRecipeTool(args: Record<string, unknown>) {
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title) {
      return { error: 'Recipe title is required' };
    }

    const baseSlug =
      normalizeName(title).replace(/\s+/g, '-') || `custom-recipe-${Date.now()}`;
    const existingSlug = db
      .prepare('SELECT id FROM recipes WHERE slug = ?')
      .get(baseSlug) as { id: number } | undefined;
    const slug = existingSlug ? `${baseSlug}-${Date.now()}` : baseSlug;

    const cuisine = typeof args.cuisine === 'string' && args.cuisine.trim() ? args.cuisine.trim() : 'North Indian';
    const mealTypes = Array.isArray(args.meal_types) && args.meal_types.length > 0
      ? args.meal_types.map(String)
      : ['lunch', 'dinner'];
    const dietaryTags = Array.isArray(args.dietary_tags) && args.dietary_tags.length > 0
      ? args.dietary_tags.map(String)
      : ['Vegetarian'];
    const appliances = Array.isArray(args.appliances_needed) && args.appliances_needed.length > 0
      ? args.appliances_needed.map(String)
      : ['Gas Stove', 'Kadai / Tawa'];
    const prepMinutes = typeof args.prep_minutes === 'number' ? Math.max(1, Math.round(args.prep_minutes)) : 10;
    const cookMinutes = typeof args.cook_minutes === 'number' ? Math.max(1, Math.round(args.cook_minutes)) : 15;
    const servings = typeof args.servings === 'number' ? Math.max(1, Math.round(args.servings)) : 2;
    const proteinGrams = typeof args.protein_grams === 'number' ? Math.max(0, Math.round(args.protein_grams)) : 12;
    const calories = typeof args.calories === 'number' ? Math.max(50, Math.round(args.calories)) : 320;

    const rawIngredients = Array.isArray(args.ingredients) ? args.ingredients : [];
    const ingredients: RecipeIngredient[] = rawIngredients
      .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
      .map((i) => {
        const name = typeof i.name === 'string' ? i.name.trim() : 'Spice Mix';
        const pantryRow = findPantryRowByName(db, name);
        const inferred = inferCategoryAndBucket(name);
        const amount = typeof i.amount === 'number' ? i.amount : 1;
        const unit = typeof i.unit === 'string' && i.unit.trim() ? i.unit.trim() : 'unit';
        return {
          name: pantryRow?.name ?? name,
          normalizedName: pantryRow?.normalized_name ?? (INDIAN_INGREDIENT_ALIASES[normalizeName(name)] ?? normalizeName(name)),
          amount,
          unit,
          metricAmount: amount * 100,
          metricUnit: 'g',
          category: pantryRow?.category ?? inferred.category,
          shopBucket: pantryRow?.shop_bucket ?? inferred.shopBucket,
          packSize: pantryRow?.default_pack ?? '1 pack',
          estimatedInr: pantryRow?.estimated_inr ?? 40,
        };
      });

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

    const info = db
      .prepare(`
        INSERT INTO recipes (
          slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
          prep_minutes, cook_minutes, servings, protein_grams, calories,
          ingredients_json, steps_json, prep_tasks_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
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
        JSON.stringify(prepTasks)
      );

    const createdRow = db
      .prepare('SELECT * FROM recipes WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as unknown as RecipeRow;
    const recipe = mapRecipeRow(createdRow);

    mutated.recipes = true;
    actions.push({
      tool: 'create_custom_recipe',
      summary: `Created custom recipe "${recipe.title}"`,
      data: { id: recipe.id, slug: recipe.slug, title: recipe.title },
    });

    return { recipe };
  }

  function stockMasalaDabbaTool() {
    let updatedCount = 0;
    const updateToPlenty = db.prepare(`
      UPDATE pantry_items
      SET status = 'plenty', is_masala_staple = 1, use_soon = 0, updated_at = datetime('now')
      WHERE normalized_name = ? AND status != 'plenty'
    `);
    for (const staple of MASALA_DABBA_STAPLES) {
      const res = updateToPlenty.run(staple.normalized_name);
      updatedCount += Number(res.changes);
    }
    mutated.pantry = true;
    actions.push({
      tool: 'stock_masala_dabba',
      summary: `Stocked all 14 Masala Dabba staples as plenty (${updatedCount} updated)`,
      data: { updatedCount },
    });
    return { updatedCount };
  }

  function executeTool(name: string, args: Record<string, unknown>): unknown {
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
