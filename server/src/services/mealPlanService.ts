import type { DatabaseSync } from 'node:sqlite';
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
  day_of_week: DayOfWeek;
  meal_type: MealType;
  recipe_id: number | null;
  custom_title: string | null;
  is_locked: number;
  is_cooked: number;
}

export interface UpdateProfileInput {
  servings?: number;
  cooking_days?: string[];
  priorities?: string[];
  appliances?: string[];
  dietary?: string[];
  dislikes?: string[];
  cuisines?: string[];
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

export function getProfile(db: DatabaseSync): KitchenProfile {
  db.prepare('INSERT OR IGNORE INTO kitchen_profile (id) VALUES (1)').run();
  const row = db
    .prepare('SELECT * FROM kitchen_profile WHERE id = 1')
    .get() as unknown as KitchenProfileRow;
  return mapProfileRow(row);
}

export function updateProfile(
  db: DatabaseSync,
  patch: UpdateProfileInput
): KitchenProfile {
  const current = getProfile(db);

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

  db.prepare(`
    UPDATE kitchen_profile
    SET servings = ?,
        cooking_days = ?,
        priorities = ?,
        appliances = ?,
        dietary = ?,
        dislikes = ?,
        cuisines = ?,
        onboarding_completed = ?,
        updated_at = datetime('now')
    WHERE id = 1
  `).run(
    nextServings,
    JSON.stringify(nextCookingDays),
    JSON.stringify(nextPriorities),
    JSON.stringify(nextAppliances),
    JSON.stringify(nextDietary),
    JSON.stringify(nextDislikes),
    JSON.stringify(nextCuisines),
    nextOnboarding
  );

  return getProfile(db);
}

export function ensureMealPlanSlots(db: DatabaseSync): void {
  const insertSlot = db.prepare(
    'INSERT OR IGNORE INTO meal_plan_slots (day_of_week, meal_type) VALUES (?, ?)'
  );
  for (const day of DAYS_OF_WEEK) {
    for (const mealType of MEAL_TYPES) {
      insertSlot.run(day, mealType);
    }
  }
}

function hydrateSlots(
  db: DatabaseSync,
  rows: MealPlanSlotRow[]
): MealPlanSlotWithRecipe[] {
  const pantryRows = db
    .prepare('SELECT * FROM pantry_items')
    .all() as unknown as PantryItemRow[];
  const pantryMap = buildPantryLookup(pantryRows.map(mapPantryRow));

  const recipeIds = Array.from(
    new Set(rows.map((r) => r.recipe_id).filter((id): id is number => id !== null))
  );

  const recipeMap = new Map<number, RecipeSuggestion>();
  if (recipeIds.length > 0) {
    const placeholders = recipeIds.map(() => '?').join(',');
    const recipeRows = db
      .prepare(`SELECT * FROM recipes WHERE id IN (${placeholders})`)
      .all(...recipeIds) as unknown as RecipeRow[];
    for (const row of recipeRows) {
      recipeMap.set(row.id, evaluateRecipe(mapRecipeRow(row), pantryMap));
    }
  }

  const dayIndex = new Map<DayOfWeek, number>(DAYS_OF_WEEK.map((d, idx) => [d, idx]));
  const mealIndex = new Map<MealType, number>(MEAL_TYPES.map((m, idx) => [m, idx]));

  const sorted = [...rows].sort((a, b) => {
    const dDiff = (dayIndex.get(a.day_of_week) ?? 0) - (dayIndex.get(b.day_of_week) ?? 0);
    if (dDiff !== 0) return dDiff;
    return (mealIndex.get(a.meal_type) ?? 0) - (mealIndex.get(b.meal_type) ?? 0);
  });

  return sorted.map((row) => ({
    id: row.id,
    day_of_week: row.day_of_week,
    meal_type: row.meal_type,
    recipe_id: row.recipe_id,
    custom_title: row.custom_title,
    is_locked: Boolean(row.is_locked),
    is_cooked: Boolean(row.is_cooked),
    recipe: row.recipe_id !== null ? (recipeMap.get(row.recipe_id) ?? null) : null,
  }));
}

export function getMealPlan(db: DatabaseSync): MealPlanSlotWithRecipe[] {
  ensureMealPlanSlots(db);
  const rows = db
    .prepare('SELECT * FROM meal_plan_slots')
    .all() as unknown as MealPlanSlotRow[];
  return hydrateSlots(db, rows);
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

  // Preferred cuisines boost (strong priority so selecting e.g. South Indian actually picks South Indian)
  if (
    profile.cuisines.length > 0 &&
    profile.cuisines.some((c) => c.toLowerCase() === candidate.cuisine.toLowerCase())
  ) {
    score += 150;
  }

  // Kitchen priorities boost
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

  // Variety & anti-repetition penalties
  if (usageCount === 0) score += 12;
  if (usageCount >= 2) score -= 1000;
  if (prevDayIds.has(candidate.id)) score -= 500;
  if (sameDayIds.has(candidate.id)) score -= 600;

  return score;
}

export function generateMealPlan(
  db: DatabaseSync,
  options: {
    respectLocked?: boolean;
    days?: DayOfWeek[];
    mealTypes?: MealType[];
  } = {}
): MealPlanSlotWithRecipe[] {
  const respectLocked = options.respectLocked ?? true;
  const targetDaysSet =
    options.days && options.days.length > 0 ? new Set(options.days) : null;
  const targetMealsSet =
    options.mealTypes && options.mealTypes.length > 0
      ? new Set(options.mealTypes)
      : null;
  ensureMealPlanSlots(db);

  const profile = getProfile(db);
  const cookingDaysSet = new Set(profile.cooking_days);

  const existingRows = db
    .prepare('SELECT * FROM meal_plan_slots')
    .all() as unknown as MealPlanSlotRow[];
  const slotMap = new Map<string, MealPlanSlotRow>(
    existingRows.map((r) => [`${r.day_of_week}:${r.meal_type}`, r])
  );

  const profileSuggestions = scoreRecipes(db, { respectProfile: true });
  // Fallback pool preserving dietary/dislikes even if an appliance combo lacks a specific mealType
  const allSuggestions = scoreRecipes(db, { respectProfile: false });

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

  db.exec('BEGIN');
  try {
    const updateSlotStmt = db.prepare(`
      UPDATE meal_plan_slots
      SET recipe_id = ?, custom_title = ?, is_locked = ?, is_cooked = ?
      WHERE day_of_week = ? AND meal_type = ?
    `);

    for (const day of DAYS_OF_WEEK) {
      const currentDayRecipeIds = new Set<number>();
      const daySelected = !targetDaysSet || targetDaysSet.has(day);
      // If the user explicitly picked specific days, allow generating for them even if normally Rest/Flex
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
          updateSlotStmt.run(null, null, 0, 0, day, mealType);
          continue;
        }

        // Gather candidates for this mealType
        let candidates = profileSuggestions.filter((r) =>
          r.meal_types.includes(mealType)
        );
        if (candidates.length === 0) {
          candidates = profileSuggestions;
        }
        if (candidates.length === 0) {
          // Last-resort fallback preserving dietary constraints via tag check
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
          updateSlotStmt.run(null, null, 0, 0, day, mealType);
          continue;
        }

        // Strongly prefer candidates matching the user's selected cuisines when available
        if (profile.cuisines.length > 0) {
          const preferredSet = new Set(profile.cuisines.map((c) => c.toLowerCase()));
          const preferredCandidates = candidates.filter((c) =>
            preferredSet.has(c.cuisine.toLowerCase())
          );
          if (preferredCandidates.length > 0) {
            candidates = preferredCandidates;
          }
        }

        let best = candidates[0];
        let bestScore = -Infinity;

        for (const candidate of candidates) {
          const count = usageCounts.get(candidate.id) ?? 0;
          const score = scorePlannerCandidate(
            candidate,
            profile,
            count,
            prevDayRecipeIds,
            currentDayRecipeIds
          );
          if (score > bestScore) {
            bestScore = score;
            best = candidate;
          }
        }

        usageCounts.set(best.id, (usageCounts.get(best.id) ?? 0) + 1);
        currentDayRecipeIds.add(best.id);
        updateSlotStmt.run(best.id, null, 0, 0, day, mealType);
      }

      prevDayRecipeIds = currentDayRecipeIds;
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getMealPlan(db);
}

export function updateMealPlanSlot(
  db: DatabaseSync,
  input: UpdateMealPlanSlotInput
): MealPlanSlotWithRecipe {
  ensureMealPlanSlots(db);

  if (input.recipe_id !== undefined && input.recipe_id !== null) {
    const exists = db
      .prepare('SELECT id FROM recipes WHERE id = ?')
      .get(input.recipe_id) as { id: number } | undefined;
    if (!exists) {
      throw new RecipeNotFoundError(input.recipe_id);
    }
  }

  const existing = db
    .prepare('SELECT * FROM meal_plan_slots WHERE day_of_week = ? AND meal_type = ?')
    .get(input.day_of_week, input.meal_type) as unknown as MealPlanSlotRow;

  const nextRecipeId =
    input.recipe_id !== undefined ? input.recipe_id : existing.recipe_id;
  const nextCustomTitle =
    input.custom_title !== undefined ? input.custom_title : existing.custom_title;
  const nextLocked =
    input.is_locked !== undefined ? Number(input.is_locked) : existing.is_locked;
  const nextCooked =
    input.is_cooked !== undefined ? Number(input.is_cooked) : existing.is_cooked;

  const flippedToCooked = existing.is_cooked === 0 && nextCooked === 1;

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE meal_plan_slots
      SET recipe_id = ?, custom_title = ?, is_locked = ?, is_cooked = ?
      WHERE id = ?
    `).run(nextRecipeId, nextCustomTitle, nextLocked, nextCooked, existing.id);

    if (flippedToCooked && nextRecipeId !== null) {
      const recipeRow = db
        .prepare('SELECT * FROM recipes WHERE id = ?')
        .get(nextRecipeId) as unknown as RecipeRow | undefined;

      if (recipeRow) {
        softenRecipePerishables(db, mapRecipeRow(recipeRow), 2);
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updatedRow = db
    .prepare('SELECT * FROM meal_plan_slots WHERE id = ?')
    .get(existing.id) as unknown as MealPlanSlotRow;
  return hydrateSlots(db, [updatedRow])[0];
}
