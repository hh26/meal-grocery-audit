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
  normalizeName,
  type KitchenProfile,
  type PantryItem,
  type Recipe,
  type RecipeIngredient,
  type RecipeSuggestion,
} from '../types.js';

export interface ScoreRecipesOptions {
  filter?: 'all' | 'ready' | 'almost';
  cuisine?: string;
  mealType?: string;
  maxMinutes?: number;
  search?: string;
  respectProfile?: boolean;
}

export const INDIAN_INGREDIENT_ALIASES: Record<string, string> = {
  spinach: 'palak',
  coriander: 'dhania',
  'coriander leaves': 'dhania',
  cilantro: 'dhania',
  onion: 'pyaz',
  onions: 'pyaz',
  'red onion': 'pyaz',
  tomato: 'tamatar',
  tomatoes: 'tamatar',
  potato: 'aloo',
  potatoes: 'aloo',
  ginger: 'adrak',
  garlic: 'lehsun',
  'green chilli': 'hari mirch',
  'green chillies': 'hari mirch',
  'green chili': 'hari mirch',
  lemon: 'nimbu',
  lemons: 'nimbu',
  lime: 'nimbu',
  'curry leaves': 'kadi patta',
  okra: 'bhindi',
  ladyfinger: 'bhindi',
  cauliflower: 'gobhi',
  peas: 'matar',
  'green peas': 'matar',
  capsicum: 'shimla mirch',
  'bell pepper': 'shimla mirch',
  brinjal: 'baingan',
  eggplant: 'baingan',
  carrot: 'gajar',
  carrots: 'gajar',
  cabbage: 'patta gobhi',
  'bottle gourd': 'lauki',
  mint: 'pudina',
  'mint leaves': 'pudina',
  cucumber: 'kheera',
  paneer: 'amul paneer',
  curd: 'dahi',
  yogurt: 'dahi',
  ghee: 'desi ghee',
  turmeric: 'haldi',
  'turmeric powder': 'haldi',
  cumin: 'jeera',
  'cumin seeds': 'jeera',
  'red chilli powder': 'lal mirch',
  'red chili powder': 'lal mirch',
  salt: 'namak',
  'mustard seeds': 'rai',
  asafoetida: 'hing',
  'black pepper': 'kali mirch',
  'carom seeds': 'ajwain',
  'bay leaf': 'tej patta',
  cardamom: 'elaichi',
  'green cardamom': 'elaichi',
  oil: 'cooking oil',
  'sunflower oil': 'cooking oil',
  'coriander powder': 'dhania powder',
  chickpeas: 'kabuli chana',
  semolina: 'suji',
  rava: 'suji',
  'gram flour': 'besan',
  atta: 'whole wheat atta',
  'wheat flour': 'whole wheat atta',
  rice: 'basmati rice',
  egg: 'eggs',
  cashew: 'cashews',
  peanut: 'peanuts',
  'full cream milk': 'milk',
  'amul butter': 'butter',
};

export function buildPantryLookup(pantryItems: PantryItem[]): Map<string, PantryItem> {
  const map = new Map<string, PantryItem>();
  for (const item of pantryItems) {
    const norm = item.normalized_name || normalizeName(item.name);
    map.set(norm, item);
    const fromName = normalizeName(item.name);
    if (!map.has(fromName)) {
      map.set(fromName, item);
    }
  }
  return map;
}

export function findPantryMatch(
  ing: RecipeIngredient,
  pantryMap: Map<string, PantryItem>
): PantryItem | undefined {
  const directKey = ing.normalizedName || normalizeName(ing.name);
  const direct = pantryMap.get(directKey);
  if (direct) return direct;

  const byName = pantryMap.get(normalizeName(ing.name));
  if (byName) return byName;

  const aliasKey = INDIAN_INGREDIENT_ALIASES[directKey] ?? INDIAN_INGREDIENT_ALIASES[normalizeName(ing.name)];
  if (aliasKey) {
    return pantryMap.get(aliasKey);
  }

  return undefined;
}

export function matchesProfile(recipe: Recipe, profile: KitchenProfile): boolean {
  const dietarySet = new Set(profile.dietary.map((d) => d.toLowerCase()));
  const recipeTags = new Set(recipe.dietary_tags.map((t) => t.toLowerCase()));

  if (dietarySet.has('jain') && !recipeTags.has('jain')) {
    return false;
  }
  if (dietarySet.has('no onion-garlic') || dietarySet.has('no onion / garlic')) {
    const hasOnionGarlic = recipe.ingredients.some(
      (i) => i.normalizedName === 'pyaz' || i.normalizedName === 'lehsun'
    );
    if (hasOnionGarlic) {
      return false;
    }
  }
  if (dietarySet.has('vegan') && !recipeTags.has('vegan')) {
    return false;
  }
  const isVegOnly =
    (dietarySet.has('vegetarian') || dietarySet.has('veg') || dietarySet.has('high-protein veg')) &&
    !dietarySet.has('non-veg') &&
    !dietarySet.has('eggetarian');
  if (isVegOnly) {
    if (recipeTags.has('non-veg') || recipeTags.has('eggetarian')) {
      return false;
    }
    if (!recipeTags.has('vegetarian') && !recipeTags.has('vegan') && !recipeTags.has('jain')) {
      return false;
    }
  } else if (dietarySet.has('eggetarian') && !dietarySet.has('non-veg')) {
    if (recipeTags.has('non-veg')) {
      return false;
    }
  }

  if (profile.appliances.length > 0) {
    const owned = new Set(profile.appliances.map((a) => a.toLowerCase()));
    const hasAllAppliances = recipe.appliances_needed.every((app) =>
      owned.has(app.toLowerCase())
    );
    if (!hasAllAppliances) {
      return false;
    }
  }

  if (profile.dislikes.length > 0) {
    const dislikes = profile.dislikes.map((d) => d.trim().toLowerCase()).filter(Boolean);
    const titleLower = recipe.title.toLowerCase();
    const hasDislike = dislikes.some(
      (dislike) =>
        titleLower.includes(dislike) ||
        recipe.ingredients.some(
          (ing) =>
            ing.name.toLowerCase().includes(dislike) ||
            ing.normalizedName.toLowerCase().includes(dislike)
        )
    );
    if (hasDislike) {
      return false;
    }
  }

  return true;
}

export function evaluateRecipe(
  recipe: Recipe,
  pantryMap: Map<string, PantryItem>
): RecipeSuggestion {
  const nonOptional = recipe.ingredients.filter((i) => !i.optional);
  const required = nonOptional.length > 0 ? nonOptional : recipe.ingredients;

  const matchedIngredients: RecipeIngredient[] = [];
  const lowIngredients: RecipeIngredient[] = [];
  const missingIngredients: RecipeIngredient[] = [];

  let scoreSum = 0;
  let usesPerishableCount = 0;

  for (const ing of required) {
    const match = findPantryMatch(ing, pantryMap);
    if (match && match.status === 'plenty') {
      matchedIngredients.push(ing);
      scoreSum += 1.0;
      if (match.use_soon) usesPerishableCount += 1;
    } else if (match && match.status === 'low') {
      lowIngredients.push(ing);
      scoreSum += 0.6;
      if (match.use_soon) usesPerishableCount += 1;
    } else {
      missingIngredients.push(ing);
    }
  }

  // Optional ingredients marked use_soon still give a perishable-rescue boost when available
  for (const ing of recipe.ingredients) {
    if (!ing.optional) continue;
    const match = findPantryMatch(ing, pantryMap);
    if (match && match.status !== 'out' && match.use_soon) {
      usesPerishableCount += 1;
    }
  }

  const totalRequired = required.length;
  const matchedCount = matchedIngredients.length + lowIngredients.length;
  const canCookNow = missingIngredients.length === 0;
  const matchPercent =
    totalRequired > 0 ? Math.round((scoreSum / totalRequired) * 100) : 100;

  return {
    ...recipe,
    matchPercent,
    matchedCount,
    totalRequired,
    canCookNow,
    usesPerishableCount,
    missingIngredients,
    lowIngredients,
    matchedIngredients,
  };
}

/**
 * Scores and sorts all recipes against current pantry stock and optional profile/query filters.
 */
export function scoreRecipes(
  db: DatabaseSync,
  options: ScoreRecipesOptions = {}
): RecipeSuggestion[] {
  const pantryRows = db
    .prepare('SELECT * FROM pantry_items')
    .all() as unknown as PantryItemRow[];
  const pantryItems = pantryRows.map(mapPantryRow);
  const pantryMap = buildPantryLookup(pantryItems);

  const recipeRows = db
    .prepare('SELECT * FROM recipes ORDER BY id ASC')
    .all() as unknown as RecipeRow[];
  let recipes = recipeRows.map(mapRecipeRow);

  if (options.respectProfile) {
    const profileRow = db
      .prepare('SELECT * FROM kitchen_profile WHERE id = 1')
      .get() as unknown as KitchenProfileRow | undefined;
    if (profileRow) {
      const profile = mapProfileRow(profileRow);
      recipes = recipes.filter((r) => matchesProfile(r, profile));
    }
  }

  if (options.cuisine && options.cuisine.toLowerCase() !== 'all') {
    const target = options.cuisine.toLowerCase();
    recipes = recipes.filter((r) => r.cuisine.toLowerCase() === target);
  }

  if (options.mealType && options.mealType.toLowerCase() !== 'all') {
    const target = options.mealType.toLowerCase();
    recipes = recipes.filter((r) =>
      r.meal_types.some((m) => m.toLowerCase() === target)
    );
  }

  if (typeof options.maxMinutes === 'number' && Number.isFinite(options.maxMinutes)) {
    const maxMins = options.maxMinutes;
    recipes = recipes.filter((r) => r.prep_minutes + r.cook_minutes <= maxMins);
  }

  if (options.search && options.search.trim().length > 0) {
    const q = options.search.trim().toLowerCase();
    recipes = recipes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.cuisine.toLowerCase().includes(q) ||
        r.ingredients.some(
          (ing) =>
            ing.name.toLowerCase().includes(q) ||
            ing.normalizedName.toLowerCase().includes(q)
        )
    );
  }

  let suggestions = recipes.map((r) => evaluateRecipe(r, pantryMap));

  if (options.filter === 'ready') {
    suggestions = suggestions.filter((s) => s.canCookNow);
  } else if (options.filter === 'almost') {
    suggestions = suggestions.filter(
      (s) => !s.canCookNow && (s.missingIngredients.length <= 2 || s.matchPercent >= 70)
    );
  }

  suggestions.sort((a, b) => {
    if (a.canCookNow !== b.canCookNow) {
      return Number(b.canCookNow) - Number(a.canCookNow);
    }
    if (a.usesPerishableCount !== b.usesPerishableCount) {
      return b.usesPerishableCount - a.usesPerishableCount;
    }
    if (a.matchPercent !== b.matchPercent) {
      return b.matchPercent - a.matchPercent;
    }
    return a.prep_minutes + a.cook_minutes - (b.prep_minutes + b.cook_minutes);
  });

  return suggestions;
}

/**
 * Returns a single recipe scored against the current pantry, or null if not found.
 */
export function getRecipeSuggestionById(
  db: DatabaseSync,
  recipeId: number
): RecipeSuggestion | null {
  const recipeRow = db
    .prepare('SELECT * FROM recipes WHERE id = ?')
    .get(recipeId) as unknown as RecipeRow | undefined;
  if (!recipeRow) {
    return null;
  }

  const pantryRows = db
    .prepare('SELECT * FROM pantry_items')
    .all() as unknown as PantryItemRow[];
  const pantryMap = buildPantryLookup(pantryRows.map(mapPantryRow));

  return evaluateRecipe(mapRecipeRow(recipeRow), pantryMap);
}

/**
 * Softens up to `limit` (default 2) plenty perishable ingredients used in `recipe` to 'low' (clearing use_soon).
 * Returns the updated PantryItem rows.
 */
export function softenRecipePerishables(
  db: DatabaseSync,
  recipe: Recipe,
  limit = 2
): PantryItem[] {
  const pantryRows = db
    .prepare('SELECT * FROM pantry_items')
    .all() as unknown as PantryItemRow[];
  const pantryMap = buildPantryLookup(pantryRows.map(mapPantryRow));

  const matchedPlentifulPerishables = recipe.ingredients
    .map((ing) => findPantryMatch(ing, pantryMap))
    .filter(
      (item): item is PantryItem =>
        item !== undefined && item.is_perishable && item.status === 'plenty'
    )
    .sort((a, b) => Number(b.use_soon) - Number(a.use_soon));

  const seenIds = new Set<number>();
  const updatedIds: number[] = [];
  const softenStmt = db.prepare(`
    UPDATE pantry_items
    SET status = 'low', use_soon = 0, updated_at = datetime('now')
    WHERE id = ?
  `);

  for (const item of matchedPlentifulPerishables) {
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    softenStmt.run(item.id);
    updatedIds.push(item.id);
    if (updatedIds.length >= limit) break;
  }

  if (updatedIds.length === 0) return [];
  const placeholders = updatedIds.map(() => '?').join(',');
  const updatedRows = db
    .prepare(`SELECT * FROM pantry_items WHERE id IN (${placeholders})`)
    .all(...updatedIds) as unknown as PantryItemRow[];
  return updatedRows.map(mapPantryRow);
}

/**
 * Marks a recipe as cooked: if markLowIds or markOutIds are provided (non-empty),
 * updates those pantry items to 'low' / 'out'; otherwise softens up to 2 plenty
 * perishable ingredients used by the recipe to 'low'.
 * Returns null if the recipe does not exist.
 */
export function markRecipeCooked(
  db: DatabaseSync,
  recipeId: number,
  options: { markLowIds?: number[]; markOutIds?: number[] } = {}
): PantryItem[] | null {
  const recipeRow = db
    .prepare('SELECT * FROM recipes WHERE id = ?')
    .get(recipeId) as unknown as RecipeRow | undefined;
  if (!recipeRow) {
    return null;
  }

  const markLowIds = Array.from(new Set(options.markLowIds ?? []));
  const markOutIds = Array.from(new Set(options.markOutIds ?? []));
  const hasExplicitIds = markLowIds.length > 0 || markOutIds.length > 0;

  if (!hasExplicitIds) {
    let updated: PantryItem[] = [];
    db.exec('BEGIN');
    try {
      updated = softenRecipePerishables(db, mapRecipeRow(recipeRow), 2);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return updated;
  }

  const touchedIds: number[] = [];
  db.exec('BEGIN');
  try {
    const updateStatusStmt = db.prepare(`
      UPDATE pantry_items
      SET status = ?, use_soon = 0, updated_at = datetime('now')
      WHERE id = ?
    `);

    // Apply markLowIds first, then markOutIds (so markOut wins if an ID appears in both)
    for (const id of markLowIds) {
      const res = updateStatusStmt.run('low', id);
      if (Number(res.changes) > 0) touchedIds.push(id);
    }
    for (const id of markOutIds) {
      const res = updateStatusStmt.run('out', id);
      if (Number(res.changes) > 0) touchedIds.push(id);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const uniqueIds = Array.from(new Set(touchedIds));
  if (uniqueIds.length === 0) return [];
  const placeholders = uniqueIds.map(() => '?').join(',');
  const updatedRows = db
    .prepare(`SELECT * FROM pantry_items WHERE id IN (${placeholders})`)
    .all(...uniqueIds) as unknown as PantryItemRow[];
  return updatedRows.map(mapPantryRow);
}
