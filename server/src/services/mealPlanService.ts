import type { DbClient } from '../db/dbClient.js';
import {
  mapPantryRow,
  mapProfileRow,
  mapRecipeRow,
  type KitchenProfileRow,
  type PantryItemRow,
  type RecipeRow,
} from '../db/mappers.js';
import {
  DAYS_OF_WEEK,
  MEAL_TYPES,
  type DayOfWeek,
  type KitchenProfile,
  type MealPlanDish,
  type MealPlanSlotWithRecipe,
  type MealType,
  type RecipeSuggestion,
} from '../types.js';
import {
  buildPantryLookup,
  evaluateRecipe,
  scoreRecipes,
  softenRecipePerishables,
} from './pantryMatchService.js';

interface MealPlanSlotRow {
  id: number;
  household_id: string;
  day_of_week: DayOfWeek;
  meal_type: MealType;
  recipe_id: number | null;
  custom_title: string | null;
  is_locked: number;
  is_cooked: number;
}

interface MealPlanSlotDishRow {
  id: number;
  household_id: string;
  slot_id: number;
  recipe_id: number | null;
  custom_title: string | null;
  is_cooked: number;
  position: number;
}

export interface UpdateProfileInput {
  servings?: number;
  cooking_days?: string[];
  priorities?: string[];
  appliances?: string[];
  dietary?: string[];
  dislikes?: string[];
  cuisines?: string[];
  quick_cook_days?: DayOfWeek[];
  onboarding_completed?: boolean;
}

export interface UpdateMealPlanSlotInput {
  day_of_week: DayOfWeek;
  meal_type: MealType;
  recipe_id?: number | null;
  custom_title?: string | null;
  is_locked?: boolean;
  is_cooked?: boolean;
}

export class RecipeNotFoundError extends Error {
  constructor(recipeId: number) {
    super(`Recipe ${recipeId} not found`);
    this.name = 'RecipeNotFoundError';
  }
}

export class DishNotFoundError extends Error {
  constructor(dishId: number) {
    super(`Meal plan dish ${dishId} not found`);
    this.name = 'DishNotFoundError';
  }
}

async function syncSlotSummaryFromDishes(
  db: DbClient,
  householdId: string,
  slotId: number
): Promise<void> {
  const dishRows = await db.queryAll<MealPlanSlotDishRow>(
    'SELECT * FROM meal_plan_slot_dishes WHERE slot_id = ? AND household_id = ? ORDER BY position ASC, id ASC',
    [slotId, householdId]
  );

  if (dishRows.length === 0) {
    await db.run(
      'UPDATE meal_plan_slots SET recipe_id = NULL, custom_title = NULL, is_cooked = 0 WHERE id = ? AND household_id = ?',
      [slotId, householdId]
    );
    return;
  }

  const first = dishRows[0];
  const allCooked = dishRows.every((d) => d.is_cooked === 1) ? 1 : 0;
  await db.run(
    'UPDATE meal_plan_slots SET recipe_id = ?, custom_title = ?, is_cooked = ? WHERE id = ? AND household_id = ?',
    [first.recipe_id, first.custom_title, allCooked, slotId, householdId]
  );
}

export async function getProfile(db: DbClient, householdId: string): Promise<KitchenProfile> {
  await db.run(
    'INSERT INTO kitchen_profile (household_id) VALUES (?) ON CONFLICT (household_id) DO NOTHING',
    [householdId]
  );
  const row = await db.queryOne<KitchenProfileRow>(
    'SELECT * FROM kitchen_profile WHERE household_id = ?',
    [householdId]
  );
  if (!row) {
    throw new Error(`Kitchen profile missing for household ${householdId}`);
  }
  const profile = mapProfileRow(row);
  const quickRow = await db.queryOne<{ value: string }>(
    `SELECT value FROM app_settings WHERE household_id = ? AND key = 'quick_cook_days'`,
    [householdId]
  );
  if (quickRow?.value) {
    try {
      const parsed = JSON.parse(quickRow.value);
      if (Array.isArray(parsed)) {
        profile.quick_cook_days = parsed.filter((d): d is DayOfWeek =>
          (DAYS_OF_WEEK as readonly string[]).includes(String(d))
        );
      }
    } catch {
      profile.quick_cook_days = [];
    }
  } else {
    profile.quick_cook_days = [];
  }
  return profile;
}

export async function updateProfile(
  db: DbClient,
  householdId: string,
  patch: UpdateProfileInput
): Promise<KitchenProfile> {
  const current = await getProfile(db, householdId);

  const nextServings = patch.servings ?? current.servings;
  const nextCookingDays = patch.cooking_days ?? current.cooking_days;
  const nextPriorities = patch.priorities ?? current.priorities;
  const nextAppliances = patch.appliances ?? current.appliances;
  const nextDietary = patch.dietary ?? current.dietary;
  const nextDislikes = patch.dislikes ?? current.dislikes;
  const nextCuisines = patch.cuisines ?? current.cuisines;
  const nextOnboarding =
    patch.onboarding_completed !== undefined
      ? Number(patch.onboarding_completed)
      : Number(current.onboarding_completed);

  await db.run(
    `UPDATE kitchen_profile
     SET servings = ?,
         cooking_days = ?,
         priorities = ?,
         appliances = ?,
         dietary = ?,
         dislikes = ?,
         cuisines = ?,
         onboarding_completed = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE household_id = ?`,
    [
      nextServings,
      JSON.stringify(nextCookingDays),
      JSON.stringify(nextPriorities),
      JSON.stringify(nextAppliances),
      JSON.stringify(nextDietary),
      JSON.stringify(nextDislikes),
      JSON.stringify(nextCuisines),
      nextOnboarding,
      householdId,
    ]
  );

  if (patch.quick_cook_days !== undefined) {
    await db.run(
      `INSERT INTO app_settings (household_id, key, value)
       VALUES (?, 'quick_cook_days', ?)
       ON CONFLICT (household_id, key) DO UPDATE SET value = excluded.value`,
      [householdId, JSON.stringify(patch.quick_cook_days)]
    );
  }

  return getProfile(db, householdId);
}

export async function ensureMealPlanSlots(db: DbClient, householdId: string): Promise<void> {
  const existingRow = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM meal_plan_slots WHERE household_id = ?',
    [householdId]
  );
  if (Number(existingRow?.cnt ?? 0) >= DAYS_OF_WEEK.length * MEAL_TYPES.length) {
    return;
  }

  const placeholders: string[] = [];
  const params: unknown[] = [];
  for (const day of DAYS_OF_WEEK) {
    for (const mealType of MEAL_TYPES) {
      placeholders.push('(?, ?, ?)');
      params.push(householdId, day, mealType);
    }
  }
  await db.run(
    `INSERT INTO meal_plan_slots (household_id, day_of_week, meal_type)
     VALUES ${placeholders.join(', ')}
     ON CONFLICT (household_id, day_of_week, meal_type) DO NOTHING`,
    params
  );
}

async function hydrateSlots(
  db: DbClient,
  householdId: string,
  rows: MealPlanSlotRow[]
): Promise<MealPlanSlotWithRecipe[]> {
  if (rows.length === 0) return [];

  const pantryRows = await db.queryAll<PantryItemRow>(
    'SELECT * FROM pantry_items WHERE household_id = ?',
    [householdId]
  );
  const pantryMap = buildPantryLookup(pantryRows.map(mapPantryRow));

  const slotIds = rows.map((r) => r.id);
  const slotPlaceholders = slotIds.map(() => '?').join(',');
  const dishRows = await db.queryAll<MealPlanSlotDishRow>(
    `SELECT * FROM meal_plan_slot_dishes
     WHERE household_id = ? AND slot_id IN (${slotPlaceholders})
     ORDER BY position ASC, id ASC`,
    [householdId, ...slotIds]
  );

  const recipeIds = Array.from(
    new Set([
      ...rows.map((r) => r.recipe_id).filter((id): id is number => id !== null),
      ...dishRows.map((d) => d.recipe_id).filter((id): id is number => id !== null),
    ])
  );

  const recipeMap = new Map<number, RecipeSuggestion>();
  if (recipeIds.length > 0) {
    const placeholders = recipeIds.map(() => '?').join(',');
    const recipeRows = await db.queryAll<RecipeRow>(
      `SELECT * FROM recipes WHERE household_id = ? AND id IN (${placeholders})`,
      [householdId, ...recipeIds]
    );
    for (const row of recipeRows) {
      recipeMap.set(row.id, evaluateRecipe(mapRecipeRow(row), pantryMap));
    }
  }

  const dishesBySlot = new Map<number, MealPlanDish[]>();
  for (const d of dishRows) {
    const list = dishesBySlot.get(d.slot_id) ?? [];
    list.push({
      id: d.id,
      slot_id: d.slot_id,
      recipe_id: d.recipe_id,
      custom_title: d.custom_title,
      is_cooked: Boolean(d.is_cooked),
      position: d.position,
      recipe: d.recipe_id !== null ? (recipeMap.get(d.recipe_id) ?? null) : null,
    });
    dishesBySlot.set(d.slot_id, list);
  }

  const dayIndex = new Map<DayOfWeek, number>(DAYS_OF_WEEK.map((d, idx) => [d, idx]));
  const mealIndex = new Map<MealType, number>(MEAL_TYPES.map((m, idx) => [m, idx]));

  const sorted = [...rows].sort((a, b) => {
    const dDiff = (dayIndex.get(a.day_of_week) ?? 0) - (dayIndex.get(b.day_of_week) ?? 0);
    if (dDiff !== 0) return dDiff;
    return (mealIndex.get(a.meal_type) ?? 0) - (mealIndex.get(b.meal_type) ?? 0);
  });

  return sorted.map((row) => {
    const dishes = dishesBySlot.get(row.id) ?? [];
    const primary = dishes[0];
    const primaryRecipeId = primary ? primary.recipe_id : row.recipe_id;
    const primaryCustomTitle = primary ? primary.custom_title : row.custom_title;
    const primaryRecipe =
      primary?.recipe ??
      (primaryRecipeId !== null ? (recipeMap.get(primaryRecipeId) ?? null) : null);

    return {
      id: row.id,
      day_of_week: row.day_of_week,
      meal_type: row.meal_type,
      recipe_id: primaryRecipeId,
      custom_title: primaryCustomTitle,
      is_locked: Boolean(row.is_locked),
      is_cooked: Boolean(row.is_cooked),
      recipe: primaryRecipe,
      dishes,
    };
  });
}

export async function getMealPlan(
  db: DbClient,
  householdId: string
): Promise<MealPlanSlotWithRecipe[]> {
  await ensureMealPlanSlots(db, householdId);
  const rows = await db.queryAll<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE household_id = ?',
    [householdId]
  );
  return hydrateSlots(db, householdId, rows);
}

function scorePlannerCandidate(
  candidate: RecipeSuggestion,
  profile: KitchenProfile,
  usageCount: number,
  prevDayIds: Set<number>,
  sameDayIds: Set<number>
): number {
  let score = candidate.matchPercent * 1.2;
  if (candidate.canCookNow) score += 35;
  score += candidate.usesPerishableCount * 20;

  if (
    profile.cuisines.length > 0 &&
    profile.cuisines.some((c) => c.toLowerCase() === candidate.cuisine.toLowerCase())
  ) {
    score += 150;
  }

  const totalMinutes = candidate.prep_minutes + candidate.cook_minutes;
  const prioritiesLower = profile.priorities.map((p) => p.toLowerCase());
  if (prioritiesLower.some((p) => p.includes('quick'))) {
    if (totalMinutes <= 25) score += 25;
    else if (totalMinutes <= 35) score += 10;
  }
  if (prioritiesLower.some((p) => p.includes('protein'))) {
    if (candidate.protein_grams >= 18) score += 25;
    else if (candidate.protein_grams >= 14) score += 15;
  }
  if (prioritiesLower.some((p) => p.includes('tiffin') || p.includes('dabba'))) {
    if (totalMinutes <= 35) score += 15;
  }
  if (prioritiesLower.some((p) => p.includes('budget') || p.includes('kirana'))) {
    const avgInr =
      candidate.ingredients.reduce((acc, i) => acc + i.estimatedInr, 0) /
      Math.max(1, candidate.ingredients.length);
    if (avgInr <= 75) score += 15;
  }

  if (usageCount === 0) score += 12;
  if (usageCount >= 2) score -= 1000;
  if (prevDayIds.has(candidate.id)) score -= 500;
  if (sameDayIds.has(candidate.id)) score -= 600;

  return score;
}

export async function generateMealPlan(
  db: DbClient,
  householdId: string,
  options: {
    respectLocked?: boolean;
    days?: DayOfWeek[];
    mealTypes?: MealType[];
  } = {}
): Promise<MealPlanSlotWithRecipe[]> {
  const respectLocked = options.respectLocked ?? true;
  const targetDaysSet =
    options.days && options.days.length > 0 ? new Set(options.days) : null;
  const targetMealsSet =
    options.mealTypes && options.mealTypes.length > 0
      ? new Set(options.mealTypes)
      : null;

  await ensureMealPlanSlots(db, householdId);

  const profile = await getProfile(db, householdId);
  const cookingDaysSet = new Set(profile.cooking_days);
  const quickCookDaysSet = new Set(profile.quick_cook_days ?? []);

  const existingRows = await db.queryAll<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE household_id = ?',
    [householdId]
  );
  const slotMap = new Map<string, MealPlanSlotRow>(
    existingRows.map((r) => [`${r.day_of_week}:${r.meal_type}`, r])
  );
  const previousSlotRecipeMap = new Map<string, number>();
  for (const r of existingRows) {
    if (r.recipe_id !== null) {
      previousSlotRecipeMap.set(`${r.day_of_week}:${r.meal_type}`, r.recipe_id);
    }
  }

  const profileSuggestions = (
    await scoreRecipes(db, { respectProfile: true }, householdId)
  ).filter((r) => r.dish_role !== 'side');
  const allSuggestions = (
    await scoreRecipes(db, { respectProfile: false }, householdId)
  ).filter((r) => r.dish_role !== 'side');

  const usageCounts = new Map<number, number>();
  for (const row of existingRows) {
    const isTargetSlot =
      (!targetDaysSet || targetDaysSet.has(row.day_of_week)) &&
      (!targetMealsSet || targetMealsSet.has(row.meal_type));
    const willKeep = !isTargetSlot || (respectLocked && row.is_locked === 1);
    if (willKeep && row.recipe_id !== null) {
      usageCounts.set(row.recipe_id, (usageCounts.get(row.recipe_id) ?? 0) + 1);
    }
  }

  let prevDayRecipeIds = new Set<number>();

  await db.transaction(async (tx) => {
    for (const day of DAYS_OF_WEEK) {
      const currentDayRecipeIds = new Set<number>();
      const daySelected = !targetDaysSet || targetDaysSet.has(day);
      const isCookingDay = targetDaysSet ? daySelected : cookingDaysSet.has(day);

      for (const mealType of MEAL_TYPES) {
        const slot = slotMap.get(`${day}:${mealType}`);
        const mealSelected = !targetMealsSet || targetMealsSet.has(mealType);
        const keepOutsideScope = !daySelected || !mealSelected;
        const keepLocked = respectLocked && slot?.is_locked === 1;

        if ((keepOutsideScope || keepLocked) && slot) {
          if (slot.recipe_id !== null) {
            currentDayRecipeIds.add(slot.recipe_id);
          }
          continue;
        }

        if (!isCookingDay) {
          if (slot) {
            await tx.run(
              'DELETE FROM meal_plan_slot_dishes WHERE slot_id = ? AND household_id = ?',
              [slot.id, householdId]
            );
          }
          await tx.run(
            `UPDATE meal_plan_slots
             SET recipe_id = NULL, custom_title = NULL, is_locked = 0, is_cooked = 0
             WHERE household_id = ? AND day_of_week = ? AND meal_type = ?`,
            [householdId, day, mealType]
          );
          continue;
        }

        let candidates = profileSuggestions.filter((r) =>
          r.meal_types.includes(mealType)
        );
        if (candidates.length === 0) {
          candidates = profileSuggestions;
        }
        if (candidates.length === 0) {
          const dietaryLower = profile.dietary.map((d) => d.toLowerCase());
          candidates = allSuggestions.filter((r) => {
            if (!r.meal_types.includes(mealType)) return false;
            const tags = r.dietary_tags.map((t) => t.toLowerCase());
            if (dietaryLower.includes('jain') && !tags.includes('jain')) return false;
            if (dietaryLower.includes('vegan') && !tags.includes('vegan')) return false;
            if (
              dietaryLower.includes('vegetarian') &&
              !dietaryLower.includes('non-veg') &&
              !dietaryLower.includes('eggetarian') &&
              (tags.includes('non-veg') || tags.includes('eggetarian'))
            ) {
              return false;
            }
            return true;
          });
        }

        if (candidates.length === 0) {
          if (slot) {
            await tx.run(
              'DELETE FROM meal_plan_slot_dishes WHERE slot_id = ? AND household_id = ?',
              [slot.id, householdId]
            );
          }
          await tx.run(
            `UPDATE meal_plan_slots
             SET recipe_id = NULL, custom_title = NULL, is_locked = 0, is_cooked = 0
             WHERE household_id = ? AND day_of_week = ? AND meal_type = ?`,
            [householdId, day, mealType]
          );
          continue;
        }

        if (profile.cuisines.length > 0) {
          const preferredSet = new Set(profile.cuisines.map((c) => c.toLowerCase()));
          const preferredCandidates = candidates.filter((c) =>
            preferredSet.has(c.cuisine.toLowerCase())
          );
          if (preferredCandidates.length > 0) {
            candidates = preferredCandidates;
          }
        }

        if (quickCookDaysSet.has(day)) {
          const quickCandidates = candidates.filter(
            (c) => c.steps.length === 0 || c.prep_minutes + c.cook_minutes <= 20
          );
          if (quickCandidates.length > 0) {
            candidates = quickCandidates;
          }
        }

        const prevSlotRecipeId = previousSlotRecipeMap.get(`${day}:${mealType}`);
        const scoredCandidates = candidates.map((candidate) => {
          const count = usageCounts.get(candidate.id) ?? 0;
          let score = scorePlannerCandidate(
            candidate,
            profile,
            count,
            prevDayRecipeIds,
            currentDayRecipeIds
          );
          if (prevSlotRecipeId === candidate.id) {
            score -= 25;
          }
          return { candidate, score };
        });

        scoredCandidates.sort((a, b) => b.score - a.score);
        const topScore = scoredCandidates[0].score;
        const topBand = scoredCandidates
          .filter((item) => topScore - item.score <= 15)
          .slice(0, 4);
        const best = topBand[Math.floor(Math.random() * topBand.length)].candidate;

        usageCounts.set(best.id, (usageCounts.get(best.id) ?? 0) + 1);
        currentDayRecipeIds.add(best.id);
        await tx.run(
          `UPDATE meal_plan_slots
           SET recipe_id = ?, custom_title = NULL, is_locked = 0, is_cooked = 0
           WHERE household_id = ? AND day_of_week = ? AND meal_type = ?`,
          [best.id, householdId, day, mealType]
        );
        if (slot) {
          await tx.run(
            'DELETE FROM meal_plan_slot_dishes WHERE slot_id = ? AND household_id = ?',
            [slot.id, householdId]
          );
          await tx.run(
            `INSERT INTO meal_plan_slot_dishes (household_id, slot_id, recipe_id, custom_title, is_cooked, position)
             VALUES (?, ?, ?, NULL, 0, 0)`,
            [householdId, slot.id, best.id]
          );
        }
      }

      prevDayRecipeIds = currentDayRecipeIds;
    }
  });

  return getMealPlan(db, householdId);
}

export async function updateMealPlanSlot(
  db: DbClient,
  householdId: string,
  input: UpdateMealPlanSlotInput
): Promise<MealPlanSlotWithRecipe> {
  await ensureMealPlanSlots(db, householdId);

  if (input.recipe_id !== undefined && input.recipe_id !== null) {
    const exists = await db.queryOne<{ id: number }>(
      'SELECT id FROM recipes WHERE id = ? AND household_id = ?',
      [input.recipe_id, householdId]
    );
    if (!exists) {
      throw new RecipeNotFoundError(input.recipe_id);
    }
  }

  const existing = await db.queryOne<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE household_id = ? AND day_of_week = ? AND meal_type = ?',
    [householdId, input.day_of_week, input.meal_type]
  );
  if (!existing) {
    throw new Error(`Meal plan slot not found: ${input.day_of_week} ${input.meal_type}`);
  }

  const nextRecipeId =
    input.recipe_id !== undefined ? input.recipe_id : existing.recipe_id;
  const nextCustomTitle =
    input.custom_title !== undefined ? input.custom_title : existing.custom_title;
  const nextLocked =
    input.is_locked !== undefined ? Number(input.is_locked) : existing.is_locked;
  const nextCooked =
    input.is_cooked !== undefined ? Number(input.is_cooked) : existing.is_cooked;

  const flippedToCooked = existing.is_cooked === 0 && nextCooked === 1;

  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE meal_plan_slots
       SET recipe_id = ?, custom_title = ?, is_locked = ?, is_cooked = ?
       WHERE id = ? AND household_id = ?`,
      [nextRecipeId, nextCustomTitle, nextLocked, nextCooked, existing.id, householdId]
    );

    if (input.recipe_id !== undefined || input.custom_title !== undefined) {
      if (nextRecipeId === null && nextCustomTitle === null) {
        await tx.run(
          'DELETE FROM meal_plan_slot_dishes WHERE slot_id = ? AND household_id = ?',
          [existing.id, householdId]
        );
      } else {
        const firstDish = await tx.queryOne<{ id: number }>(
          'SELECT id FROM meal_plan_slot_dishes WHERE slot_id = ? AND household_id = ? ORDER BY position ASC, id ASC LIMIT 1',
          [existing.id, householdId]
        );
        if (firstDish) {
          await tx.run(
            'UPDATE meal_plan_slot_dishes SET recipe_id = ?, custom_title = ?, is_cooked = ? WHERE id = ? AND household_id = ?',
            [nextRecipeId, nextCustomTitle, nextCooked, firstDish.id, householdId]
          );
        } else {
          await tx.run(
            'INSERT INTO meal_plan_slot_dishes (household_id, slot_id, recipe_id, custom_title, is_cooked, position) VALUES (?, ?, ?, ?, ?, 0)',
            [householdId, existing.id, nextRecipeId, nextCustomTitle, nextCooked]
          );
        }
      }
    } else if (input.is_cooked !== undefined) {
      await tx.run(
        'UPDATE meal_plan_slot_dishes SET is_cooked = ? WHERE slot_id = ? AND household_id = ?',
        [nextCooked, existing.id, householdId]
      );
    }

    if (flippedToCooked && nextRecipeId !== null) {
      const recipeRow = await tx.queryOne<RecipeRow>(
        'SELECT * FROM recipes WHERE id = ? AND household_id = ?',
        [nextRecipeId, householdId]
      );

      if (recipeRow) {
        await softenRecipePerishables(tx, mapRecipeRow(recipeRow), 2, householdId);
      }
    }
  });

  const updatedRow = await db.queryOne<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE id = ? AND household_id = ?',
    [existing.id, householdId]
  );
  if (!updatedRow) {
    throw new Error('Updated slot missing');
  }
  return (await hydrateSlots(db, householdId, [updatedRow]))[0];
}

export async function addDishToMealPlanSlot(
  db: DbClient,
  householdId: string,
  input: {
    day_of_week: DayOfWeek;
    meal_type: MealType;
    recipe_id?: number | null;
    custom_title?: string | null;
  }
): Promise<MealPlanSlotWithRecipe> {
  await ensureMealPlanSlots(db, householdId);

  if (input.recipe_id !== undefined && input.recipe_id !== null) {
    const exists = await db.queryOne<{ id: number }>(
      'SELECT id FROM recipes WHERE id = ? AND household_id = ?',
      [input.recipe_id, householdId]
    );
    if (!exists) {
      throw new RecipeNotFoundError(input.recipe_id);
    }
  }

  const slot = await db.queryOne<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE household_id = ? AND day_of_week = ? AND meal_type = ?',
    [householdId, input.day_of_week, input.meal_type]
  );
  if (!slot) {
    throw new Error(`Meal plan slot not found: ${input.day_of_week} ${input.meal_type}`);
  }

  const maxPosRow = await db.queryOne<{ max_pos: number }>(
    'SELECT COALESCE(MAX(position), -1) AS max_pos FROM meal_plan_slot_dishes WHERE slot_id = ? AND household_id = ?',
    [slot.id, householdId]
  );
  const nextPosition = Number(maxPosRow?.max_pos ?? -1) + 1;

  await db.transaction(async (tx) => {
    await tx.run(
      'INSERT INTO meal_plan_slot_dishes (household_id, slot_id, recipe_id, custom_title, is_cooked, position) VALUES (?, ?, ?, ?, 0, ?)',
      [householdId, slot.id, input.recipe_id ?? null, input.custom_title ?? null, nextPosition]
    );
    await syncSlotSummaryFromDishes(tx, householdId, slot.id);
  });

  const updatedRow = await db.queryOne<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE id = ? AND household_id = ?',
    [slot.id, householdId]
  );
  if (!updatedRow) {
    throw new Error('Updated slot missing');
  }
  return (await hydrateSlots(db, householdId, [updatedRow]))[0];
}

export async function updateMealPlanDish(
  db: DbClient,
  householdId: string,
  dishId: number,
  input: {
    recipe_id?: number | null;
    custom_title?: string | null;
    is_cooked?: boolean;
  }
): Promise<MealPlanSlotWithRecipe> {
  const existing = await db.queryOne<MealPlanSlotDishRow>(
    'SELECT * FROM meal_plan_slot_dishes WHERE id = ? AND household_id = ?',
    [dishId, householdId]
  );
  if (!existing) {
    throw new DishNotFoundError(dishId);
  }

  if (input.recipe_id !== undefined && input.recipe_id !== null) {
    const exists = await db.queryOne<{ id: number }>(
      'SELECT id FROM recipes WHERE id = ? AND household_id = ?',
      [input.recipe_id, householdId]
    );
    if (!exists) {
      throw new RecipeNotFoundError(input.recipe_id);
    }
  }

  const nextRecipeId =
    input.recipe_id !== undefined ? input.recipe_id : existing.recipe_id;
  const nextCustomTitle =
    input.custom_title !== undefined ? input.custom_title : existing.custom_title;
  const nextCooked =
    input.is_cooked !== undefined ? Number(input.is_cooked) : existing.is_cooked;
  const flippedToCooked = existing.is_cooked === 0 && nextCooked === 1;

  await db.transaction(async (tx) => {
    await tx.run(
      'UPDATE meal_plan_slot_dishes SET recipe_id = ?, custom_title = ?, is_cooked = ? WHERE id = ? AND household_id = ?',
      [nextRecipeId, nextCustomTitle, nextCooked, dishId, householdId]
    );
    await syncSlotSummaryFromDishes(tx, householdId, existing.slot_id);

    if (flippedToCooked && nextRecipeId !== null) {
      const recipeRow = await tx.queryOne<RecipeRow>(
        'SELECT * FROM recipes WHERE id = ? AND household_id = ?',
        [nextRecipeId, householdId]
      );
      if (recipeRow) {
        await softenRecipePerishables(tx, mapRecipeRow(recipeRow), 2, householdId);
      }
    }
  });

  const updatedRow = await db.queryOne<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE id = ? AND household_id = ?',
    [existing.slot_id, householdId]
  );
  if (!updatedRow) {
    throw new Error('Updated slot missing');
  }
  return (await hydrateSlots(db, householdId, [updatedRow]))[0];
}

export async function removeDishFromMealPlanSlot(
  db: DbClient,
  householdId: string,
  dishId: number
): Promise<MealPlanSlotWithRecipe> {
  const existing = await db.queryOne<MealPlanSlotDishRow>(
    'SELECT * FROM meal_plan_slot_dishes WHERE id = ? AND household_id = ?',
    [dishId, householdId]
  );
  if (!existing) {
    throw new DishNotFoundError(dishId);
  }

  await db.transaction(async (tx) => {
    await tx.run(
      'DELETE FROM meal_plan_slot_dishes WHERE id = ? AND household_id = ?',
      [dishId, householdId]
    );
    await syncSlotSummaryFromDishes(tx, householdId, existing.slot_id);
  });

  const updatedRow = await db.queryOne<MealPlanSlotRow>(
    'SELECT * FROM meal_plan_slots WHERE id = ? AND household_id = ?',
    [existing.slot_id, householdId]
  );
  if (!updatedRow) {
    throw new Error('Updated slot missing');
  }
  return (await hydrateSlots(db, householdId, [updatedRow]))[0];
}
