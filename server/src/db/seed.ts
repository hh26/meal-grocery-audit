import type { DatabaseSync } from 'node:sqlite';
import { MASALA_DABBA_STAPLES, SEED_PANTRY_ITEMS, SEED_RECIPES } from './seedData.js';

export { MASALA_DABBA_STAPLES };

/**
 * Seeds default kitchen_profile, 84 Indian pantry_items, and 36 Pan-Indian recipes.
 * Idempotent: skips populating pantry_items or recipes if rows already exist.
 */
export function seedDatabase(db: DatabaseSync): void {
  db.exec('BEGIN');
  try {
    db.prepare('INSERT OR IGNORE INTO kitchen_profile (id) VALUES (1)').run();

    const pantryCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM pantry_items')
      .get() as { cnt: number };

    if (pantryCountRow.cnt === 0) {
      const insertPantry = db.prepare(`
        INSERT INTO pantry_items (
          name, normalized_name, category, shop_bucket, status,
          quantity_label, is_perishable, use_soon, is_masala_staple,
          estimated_inr, default_pack
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of SEED_PANTRY_ITEMS) {
        insertPantry.run(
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
          item.default_pack
        );
      }
    } else {
      // Sync display names of seeded pantry items to English/Tamil labels without touching stock/status
      const updatePantryName = db.prepare(
        'UPDATE pantry_items SET name = ? WHERE normalized_name = ? AND name != ?'
      );
      for (const item of SEED_PANTRY_ITEMS) {
        updatePantryName.run(item.name, item.normalized_name, item.name);
      }
    }

    const insertRecipe = db.prepare(`
      INSERT OR IGNORE INTO recipes (
        slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
        prep_minutes, cook_minutes, servings, protein_grams, calories,
        ingredients_json, steps_json, prep_tasks_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updateRecipeIngredients = db.prepare(
      'UPDATE recipes SET ingredients_json = ? WHERE slug = ?'
    );

    for (const recipe of SEED_RECIPES) {
      const ingJson = JSON.stringify(recipe.ingredients);
      insertRecipe.run(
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
        ingJson,
        JSON.stringify(recipe.steps),
        JSON.stringify(recipe.prep_tasks)
      );
      updateRecipeIngredients.run(ingJson, recipe.slug);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
