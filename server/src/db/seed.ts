import type { DatabaseSync } from 'node:sqlite';
import { SqliteDbClient, type DbClient } from './dbClient.js';
import { MASALA_DABBA_STAPLES, SEED_PANTRY_ITEMS, SEED_RECIPES } from './seedData.js';
import { DAYS_OF_WEEK, MEAL_TYPES, normalizeName } from '../types.js';

export { MASALA_DABBA_STAPLES };

export const SEED_HOUSEHOLD_CATALOG = [
  { name: 'Shampoo', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Detergent Liquid', brand: '', default_pack: '1L', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Dishwash Liquid', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Bath Soap', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Toothpaste', brand: '', default_pack: '250g', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Garbage Bags', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Floor Cleaner', brand: '', default_pack: '1L', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Handwash', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Toilet Paper', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Scrubber', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Fabric Conditioner', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Glass Cleaner', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Kitchen Towel', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Mosquito Refill', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Stain Remover', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Washing Powder', brand: '', default_pack: '1 kg', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Toilet Cleaner (Harpic)', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Steel Scrubber', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Microfiber Cloth', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Dishwashing Gel', brand: '', default_pack: '500ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Body Lotion', brand: '', default_pack: '250ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Face Wash', brand: '', default_pack: '100g', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Hair Oil', brand: '', default_pack: '250ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Sanitary Pads', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Aluminium Foil', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Cling Wrap', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Tissue Box', brand: '', default_pack: '1 pack', estimated_inr: 0, shop_bucket: 'Supermarket' },
  { name: 'Room Freshener', brand: '', default_pack: '250ml', estimated_inr: 0, shop_bucket: 'Supermarket' },
] as const;

async function insertSeedRecipes(db: DbClient, householdId: string): Promise<void> {
  if (SEED_RECIPES.length === 0) return;
  const placeholders = SEED_RECIPES.map(
    () => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).join(', ');
  const params: unknown[] = [];
  for (const recipe of SEED_RECIPES) {
    params.push(
      householdId,
      recipe.slug,
      recipe.title,
      recipe.cuisine,
      JSON.stringify(recipe.meal_types),
      JSON.stringify(recipe.dietary_tags),
      JSON.stringify(recipe.appliances_needed),
      recipe.prep_minutes,
      recipe.cook_minutes,
      recipe.servings,
      recipe.protein_grams,
      recipe.calories,
      recipe.dish_role ?? 'main',
      JSON.stringify(recipe.ingredients),
      JSON.stringify(recipe.steps),
      JSON.stringify(recipe.prep_tasks),
    );
  }
  await db.run(
    `INSERT INTO recipes (
      household_id, slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
      prep_minutes, cook_minutes, servings, protein_grams, calories, dish_role,
      ingredients_json, steps_json, prep_tasks_json
    ) VALUES ${placeholders}
    ON CONFLICT (household_id, slug) DO NOTHING`,
    params,
  );
  await db.run(
    `INSERT INTO app_settings (household_id, key, value)
     VALUES (?, 'recipes_seeded', '1')
     ON CONFLICT (household_id, key) DO UPDATE SET value = '1'`,
    [householdId],
  );
}

/**
 * Heals existing households that were created during an earlier failed seed
 * (0 recipes and no 'recipes_seeded' flag in app_settings).
 */
export async function ensureRecipesSeededIfUnset(
  db: DbClient,
  householdId: string,
): Promise<boolean> {
  const flag = await db.queryOne<{ value: string }>(
    "SELECT value FROM app_settings WHERE household_id = ? AND key = 'recipes_seeded'",
    [householdId],
  );
  if (flag?.value === '1') return false;
  await insertSeedRecipes(db, householdId);
  return true;
}

/**
 * Seeds a household with the default kitchen_profile, 84 Indian pantry staples,
 * 40+ Pan-Indian main & side recipes, 28 household catalog items, and 21 meal slots.
 * Idempotent per household_id; works identically on SQLite and Postgres.
 */
export async function seedHouseholdData(
  db: DbClient,
  householdId = 'default-household',
  options: { seedPantry?: boolean } = {},
): Promise<void> {
  const shouldSeedPantry = options.seedPantry ?? householdId === 'default-household';

  await db.transaction(async (tx) => {
    const existingProfile = await tx.queryOne<{ household_id: string }>(
      'SELECT household_id FROM kitchen_profile WHERE household_id = ?',
      [householdId],
    );
    if (!existingProfile) {
      await tx.run(
        'INSERT INTO kitchen_profile (household_id) VALUES (?) ON CONFLICT (household_id) DO NOTHING',
        [householdId],
      );
    }

    if (shouldSeedPantry) {
      const pantryCountRow = await tx.queryOne<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM pantry_items WHERE household_id = ?',
        [householdId],
      );
      if (Number(pantryCountRow?.cnt ?? 0) === 0 && SEED_PANTRY_ITEMS.length > 0) {
        const placeholders = SEED_PANTRY_ITEMS.map(
          () => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).join(', ');
        const params: unknown[] = [];
        for (const item of SEED_PANTRY_ITEMS) {
          params.push(
            householdId,
            item.name,
            item.normalized_name,
            item.category,
            item.shop_bucket,
            item.status,
            item.quantity_label,
            item.is_perishable,
            item.use_soon,
            item.is_masala_staple,
            item.estimated_inr,
            item.default_pack,
          );
        }
        await tx.run(
          `INSERT INTO pantry_items (
            household_id, name, normalized_name, category, shop_bucket, status,
            quantity_label, is_perishable, use_soon, is_masala_staple,
            estimated_inr, default_pack
          ) VALUES ${placeholders}
          ON CONFLICT (household_id, name) DO NOTHING`,
          params,
        );
      }
    }

    const recipeCountRow = await tx.queryOne<{ cnt: number | string }>(
      'SELECT COUNT(*) AS cnt FROM recipes WHERE household_id = ?',
      [householdId],
    );
    if (Number(recipeCountRow?.cnt ?? 0) === 0 && SEED_RECIPES.length > 0) {
      await insertSeedRecipes(tx, householdId);
    }

    if (SEED_HOUSEHOLD_CATALOG.length > 0) {
      const placeholders = SEED_HOUSEHOLD_CATALOG.map(
        () => '(?, ?, ?, ?, ?, ?, ?)',
      ).join(', ');
      const params: unknown[] = [];
      for (const h of SEED_HOUSEHOLD_CATALOG) {
        params.push(
          householdId,
          h.name,
          normalizeName(h.name) || h.name.toLowerCase(),
          h.brand,
          h.default_pack,
          h.estimated_inr,
          h.shop_bucket,
        );
      }
      await tx.run(
        `INSERT INTO household_catalog (
          household_id, name, normalized_name, brand, default_pack, estimated_inr, shop_bucket
        ) VALUES ${placeholders}
        ON CONFLICT (household_id, normalized_name) DO NOTHING`,
        params,
      );
    }

    const slotPlaceholders: string[] = [];
    const slotParams: unknown[] = [];
    for (const day of DAYS_OF_WEEK) {
      for (const mealType of MEAL_TYPES) {
        slotPlaceholders.push('(?, ?, ?)');
        slotParams.push(householdId, day, mealType);
      }
    }
    await tx.run(
      `INSERT INTO meal_plan_slots (household_id, day_of_week, meal_type)
       VALUES ${slotPlaceholders.join(', ')}
       ON CONFLICT (household_id, day_of_week, meal_type) DO NOTHING`,
      slotParams,
    );
  });
}

/**
 * Synchronous-signature wrapper for existing SQLite tests/startup.
 */
export async function seedDatabase(db: DatabaseSync): Promise<void> {
  await seedHouseholdData(new SqliteDbClient(db), 'default-household');
}
