import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { PostgresDbClient, SqliteDbClient, type DbClient } from './dbClient.js';

const __filename =
  typeof import.meta !== 'undefined' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : process.cwd();
const __dirname =
  typeof import.meta !== 'undefined' && import.meta.url
    ? path.dirname(__filename)
    : process.cwd();
const serverRoot = path.resolve(__dirname, '../..');

function loadSchemaSql(): string {
  const candidates = [
    path.join(__dirname, 'schema.sql'),
    path.join(serverRoot, 'src', 'db', 'schema.sql'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }
  throw new Error('Could not locate server/src/db/schema.sql');
}

function ensureColumn(db: DatabaseSync, table: string, column: string, defSql: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${defSql};`);
  }
}

/**
 * Opens (or creates) the SQLite database using Node 24's built-in node:sqlite,
 * configures pragmas, applies schema.sql, and runs idempotent column migrations.
 */
export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath ?? process.env.DB_PATH ?? path.join(serverRoot, 'data', 'onestopmealprep.db');
  const isMemory = resolvedPath === ':memory:';

  if (!isMemory) {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  const schemaSql = loadSchemaSql();
  db.exec(schemaSql);

  // Ensure new multi-tenant & feature columns exist on pre-existing local SQLite databases
  const tablesNeedingHousehold = [
    'kitchen_profile',
    'pantry_items',
    'recipes',
    'meal_plan_slots',
    'meal_plan_slot_dishes',
    'shopping_checklist',
    'household_catalog',
    'prep_tasks',
    'app_settings',
    'chat_history',
  ];
  for (const tbl of tablesNeedingHousehold) {
    ensureColumn(db, tbl, 'household_id', "TEXT NOT NULL DEFAULT 'default-household'");
  }

  ensureColumn(db, 'pantry_items', 'search_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'pantry_items', 'brand', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'shopping_checklist', 'search_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'shopping_checklist', 'brand', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(
    db,
    'shopping_checklist',
    'item_type',
    "TEXT NOT NULL DEFAULT 'grocery' CHECK (item_type IN ('grocery','household'))",
  );
  ensureColumn(
    db,
    'recipes',
    'dish_role',
    "TEXT NOT NULL DEFAULT 'main' CHECK (dish_role IN ('main','side'))",
  );
  ensureColumn(db, 'recipes', 'is_favorite', 'INTEGER NOT NULL DEFAULT 0');

  // Migrate legacy kitchen_profile table if it still has CHECK (id = 1)
  const kpSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'kitchen_profile'")
    .get() as { sql?: string } | undefined;
  if (kpSqlRow?.sql && kpSqlRow.sql.includes('CHECK (id = 1)')) {
    db.exec(`
      CREATE TABLE kitchen_profile_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        household_id TEXT NOT NULL UNIQUE DEFAULT 'default-household',
        servings INTEGER NOT NULL DEFAULT 2,
        cooking_days TEXT NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri"]',
        priorities TEXT NOT NULL DEFAULT '["Quick prep","High protein"]',
        appliances TEXT NOT NULL DEFAULT '["Gas Stove","Pressure Cooker","Kadai / Tawa","Mixie"]',
        dietary TEXT NOT NULL DEFAULT '["Vegetarian"]',
        dislikes TEXT NOT NULL DEFAULT '[]',
        cuisines TEXT NOT NULL DEFAULT '["North Indian","South Indian"]',
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO kitchen_profile_new (
        id, household_id, servings, cooking_days, priorities, appliances,
        dietary, dislikes, cuisines, onboarding_completed, updated_at
      )
      SELECT
        id, household_id, servings, cooking_days, priorities, appliances,
        dietary, dislikes, cuisines, onboarding_completed, updated_at
      FROM kitchen_profile;
      DROP TABLE kitchen_profile;
      ALTER TABLE kitchen_profile_new RENAME TO kitchen_profile;
    `);
  }

  // Ensure composite unique indexes exist on pre-existing local SQLite databases
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_kitchen_profile_hid ON kitchen_profile(household_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_pantry_items_hid_name ON pantry_items(household_id, name);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_recipes_hid_slug ON recipes(household_id, slug);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_meal_plan_slots_hid_day_meal ON meal_plan_slots(household_id, day_of_week, meal_type);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_shopping_checklist_hid_norm ON shopping_checklist(household_id, normalized_name);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_household_catalog_hid_norm ON household_catalog(household_id, normalized_name);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_app_settings_hid_key ON app_settings(household_id, key);
  `);

  // Ensure default household exists for local/test SQLite usage
  db.prepare(`
    INSERT OR IGNORE INTO households (id, name, invite_code, created_by)
    VALUES ('default-household', 'My Indian Kitchen', 'LOCALDEV', 'default-user')
  `).run();
  db.prepare(`
    INSERT OR IGNORE INTO household_members (household_id, user_id, role)
    VALUES ('default-household', 'default-user', 'owner')
  `).run();

  // Backfill legacy single-dish meal_plan_slots into meal_plan_slot_dishes
  db.exec(`
    INSERT INTO meal_plan_slot_dishes (household_id, slot_id, recipe_id, custom_title, is_cooked, position)
    SELECT m.household_id, m.id, m.recipe_id, m.custom_title, m.is_cooked, 0
    FROM meal_plan_slots m
    WHERE (m.recipe_id IS NOT NULL OR m.custom_title IS NOT NULL)
      AND NOT EXISTS (
        SELECT 1 FROM meal_plan_slot_dishes d WHERE d.slot_id = m.id
      );
  `);

  return db;
}

export function createDbClient(options?: { dbPath?: string; databaseUrl?: string }): {
  client: DbClient;
  sqlite?: DatabaseSync;
} {
  const dbUrl = options?.databaseUrl ?? (!options?.dbPath ? process.env.DATABASE_URL?.trim() : undefined);
  if (dbUrl) {
    const isLocalhost = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: isLocalhost ? false : { rejectUnauthorized: false },
      max: process.env.VERCEL ? 1 : 10,
      idleTimeoutMillis: process.env.VERCEL ? 5000 : 30000,
    });
    return { client: new PostgresDbClient(pool, true) };
  }

  const sqlite = createDatabase(options?.dbPath);
  return { client: new SqliteDbClient(sqlite), sqlite };
}
