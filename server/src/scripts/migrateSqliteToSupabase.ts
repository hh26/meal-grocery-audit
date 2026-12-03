import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { createDatabase, createDbClient } from '../db/database.js';
import { encryptSecret } from '../utils/crypto.js';

/**
 * One-time migration script to copy local SQLite data into Supabase Postgres
 * under a target Supabase user ID (and a newly created or specified household).
 *
 * Usage:
 *   TARGET_USER_ID=<supabase-auth-user-uuid> DATABASE_URL=<postgres-url> npm run migrate:supabase --workspace=server
 * Optional:
 *   TARGET_HOUSEHOLD_ID=<uuid>
 *   HOUSEHOLD_NAME="My Kitchen"
 *   SQLITE_PATH=./server/data/onestopmealprep.db
 */
async function main() {
  const targetUserId = process.env.TARGET_USER_ID?.trim();
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (!targetUserId) {
    throw new Error('TARGET_USER_ID (your Supabase Auth user UUID) is required.');
  }
  if (!databaseUrl) {
    throw new Error('DATABASE_URL (your Supabase Postgres connection string) is required.');
  }

  const sqlitePath =
    process.env.SQLITE_PATH?.trim() ||
    path.resolve(process.cwd(), 'data', 'onestopmealprep.db');
  const householdId = process.env.TARGET_HOUSEHOLD_ID?.trim() || crypto.randomUUID();
  const householdName = process.env.HOUSEHOLD_NAME?.trim() || 'My Kitchen';
  const inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();

  console.log(`Reading SQLite from: ${sqlitePath}`);
  const sqlite = createDatabase(sqlitePath);
  const { client: pg } = createDbClient({ databaseUrl });

  try {
    await pg.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO households (id, name, invite_code, created_by)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [householdId, householdName, inviteCode, targetUserId]
      );
      await tx.run(
        `INSERT INTO household_members (household_id, user_id, role)
         VALUES (?, ?, 'owner')
         ON CONFLICT (household_id, user_id) DO NOTHING`,
        [householdId, targetUserId]
      );

      // 1. Kitchen Profile
      const profile = sqlite
        .prepare('SELECT * FROM kitchen_profile LIMIT 1')
        .get() as Record<string, unknown> | undefined;
      if (profile) {
        await tx.run(
          `INSERT INTO kitchen_profile (
             household_id, servings, cooking_days, priorities, appliances,
             dietary, dislikes, cuisines, onboarding_completed
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id) DO UPDATE SET
             servings = excluded.servings,
             cooking_days = excluded.cooking_days,
             priorities = excluded.priorities,
             appliances = excluded.appliances,
             dietary = excluded.dietary,
             dislikes = excluded.dislikes,
             cuisines = excluded.cuisines,
             onboarding_completed = excluded.onboarding_completed`,
          [
            householdId,
            profile.servings,
            profile.cooking_days,
            profile.priorities,
            profile.appliances,
            profile.dietary,
            profile.dislikes,
            profile.cuisines,
            profile.onboarding_completed,
          ]
        );
      }

      // 2. Pantry Items
      const pantryRows = sqlite
        .prepare('SELECT * FROM pantry_items')
        .all() as Array<Record<string, unknown>>;
      for (const p of pantryRows) {
        await tx.run(
          `INSERT INTO pantry_items (
             household_id, name, normalized_name, search_name, brand, category,
             shop_bucket, status, quantity_label, is_perishable, use_soon,
             is_masala_staple, estimated_inr, default_pack
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id, name) DO NOTHING`,
          [
            householdId,
            p.name,
            p.normalized_name,
            p.search_name ?? '',
            p.brand ?? '',
            p.category,
            p.shop_bucket,
            p.status,
            p.quantity_label ?? '',
            p.is_perishable ?? 0,
            p.use_soon ?? 0,
            p.is_masala_staple ?? 0,
            p.estimated_inr ?? 40,
            p.default_pack ?? '250g',
          ]
        );
      }

      // 3. Recipes (preserve old -> new ID map for meal_plan_slots)
      const recipeIdMap = new Map<number, number>();
      const recipeRows = sqlite
        .prepare('SELECT * FROM recipes')
        .all() as Array<Record<string, unknown>>;
      for (const r of recipeRows) {
        const inserted = await tx.queryOne<{ id: number }>(
          `INSERT INTO recipes (
             household_id, slug, title, cuisine, meal_types, dietary_tags,
             appliances_needed, prep_minutes, cook_minutes, servings,
             protein_grams, calories, dish_role, is_favorite,
             ingredients_json, steps_json, prep_tasks_json
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id, slug) DO UPDATE SET title = excluded.title
           RETURNING id`,
          [
            householdId,
            r.slug,
            r.title,
            r.cuisine,
            r.meal_types,
            r.dietary_tags,
            r.appliances_needed,
            r.prep_minutes,
            r.cook_minutes,
            r.servings ?? 2,
            r.protein_grams ?? 0,
            r.calories ?? 320,
            r.dish_role ?? 'main',
            r.is_favorite ?? 0,
            r.ingredients_json,
            r.steps_json,
            r.prep_tasks_json,
          ]
        );
        if (inserted) {
          recipeIdMap.set(Number(r.id), Number(inserted.id));
        }
      }

      // 4. Meal Plan Slots & Dishes
      const slotRows = sqlite
        .prepare('SELECT * FROM meal_plan_slots')
        .all() as Array<Record<string, unknown>>;
      const slotIdMap = new Map<number, number>();
      for (const s of slotRows) {
        const mappedRecipeId =
          s.recipe_id != null ? (recipeIdMap.get(Number(s.recipe_id)) ?? null) : null;
        const inserted = await tx.queryOne<{ id: number }>(
          `INSERT INTO meal_plan_slots (
             household_id, day_of_week, meal_type, recipe_id, custom_title, is_locked, is_cooked
           ) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id, day_of_week, meal_type) DO UPDATE SET
             recipe_id = excluded.recipe_id,
             custom_title = excluded.custom_title,
             is_locked = excluded.is_locked,
             is_cooked = excluded.is_cooked
           RETURNING id`,
          [
            householdId,
            s.day_of_week,
            s.meal_type,
            mappedRecipeId,
            s.custom_title ?? null,
            s.is_locked ?? 0,
            s.is_cooked ?? 0,
          ]
        );
        if (inserted) {
          slotIdMap.set(Number(s.id), Number(inserted.id));
        }
      }

      const dishRows = sqlite
        .prepare('SELECT * FROM meal_plan_slot_dishes')
        .all() as Array<Record<string, unknown>>;
      for (const d of dishRows) {
        const mappedSlotId = slotIdMap.get(Number(d.slot_id));
        if (!mappedSlotId) continue;
        const mappedRecipeId =
          d.recipe_id != null ? (recipeIdMap.get(Number(d.recipe_id)) ?? null) : null;
        await tx.run(
          `INSERT INTO meal_plan_slot_dishes (
             household_id, slot_id, recipe_id, custom_title, is_cooked, position
           ) VALUES (?, ?, ?, ?, ?, ?)`,
          [
            householdId,
            mappedSlotId,
            mappedRecipeId,
            d.custom_title ?? null,
            d.is_cooked ?? 0,
            d.position ?? 0,
          ]
        );
      }

      // 5. Shopping Checklist & Household Catalog
      const checklistRows = sqlite
        .prepare('SELECT * FROM shopping_checklist')
        .all() as Array<Record<string, unknown>>;
      for (const c of checklistRows) {
        await tx.run(
          `INSERT INTO shopping_checklist (
             household_id, ingredient_name, normalized_name, search_name, brand,
             item_type, shop_bucket, pack_label, estimated_inr, source, is_checked
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id, normalized_name) DO NOTHING`,
          [
            householdId,
            c.ingredient_name,
            c.normalized_name,
            c.search_name ?? '',
            c.brand ?? '',
            c.item_type ?? 'grocery',
            c.shop_bucket,
            c.pack_label ?? '1 pack',
            c.estimated_inr ?? 40,
            c.source ?? 'manual',
            c.is_checked ?? 0,
          ]
        );
      }

      const catalogRows = sqlite
        .prepare('SELECT * FROM household_catalog')
        .all() as Array<Record<string, unknown>>;
      for (const cat of catalogRows) {
        await tx.run(
          `INSERT INTO household_catalog (
             household_id, name, normalized_name, brand, default_pack, estimated_inr, shop_bucket
           ) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id, normalized_name) DO NOTHING`,
          [
            householdId,
            cat.name,
            cat.normalized_name,
            cat.brand ?? '',
            cat.default_pack ?? '1 pack',
            cat.estimated_inr ?? 0,
            cat.shop_bucket ?? 'Supermarket',
          ]
        );
      }

      // 6. Prep Tasks & App Settings
      const prepRows = sqlite
        .prepare('SELECT * FROM prep_tasks')
        .all() as Array<Record<string, unknown>>;
      for (const t of prepRows) {
        await tx.run(
          `INSERT INTO prep_tasks (
             household_id, title, category, lead_time, storage_note, linked_recipes, is_done
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            householdId,
            t.title,
            t.category,
            t.lead_time,
            t.storage_note,
            t.linked_recipes ?? '[]',
            t.is_done ?? 0,
          ]
        );
      }

      const settingRows = sqlite
        .prepare('SELECT * FROM app_settings')
        .all() as Array<Record<string, unknown>>;
      for (const st of settingRows) {
        const key = String(st.key);
        let value = String(st.value);
        if (key === 'gemini_api_key' && value && !value.startsWith('enc:v1:')) {
          value = encryptSecret(value);
        }
        await tx.run(
          `INSERT INTO app_settings (household_id, key, value)
           VALUES (?, ?, ?)
           ON CONFLICT (household_id, key) DO UPDATE SET value = excluded.value`,
          [householdId, key, value]
        );
      }
    });

    console.log(
      `Migration complete! Household "${householdName}" (${householdId}) is ready for user ${targetUserId}.`
    );
  } finally {
    sqlite.close();
    await pg.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
