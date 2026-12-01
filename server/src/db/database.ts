import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename =
  typeof import.meta !== 'undefined' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : process.cwd();
const __dirname =
  typeof import.meta !== 'undefined' && import.meta.url
    ? path.dirname(__filename)
    : process.cwd();
const serverRoot = path.resolve(__dirname, '../..');

const FALLBACK_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS kitchen_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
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

CREATE TABLE IF NOT EXISTS pantry_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  normalized_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Sabzi & Herbs','Kirana & Grains','Dairy & Paneer','Masala Dabba & Oils','Proteins')),
  shop_bucket TEXT NOT NULL CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce','Supermarket')),
  status TEXT NOT NULL DEFAULT 'plenty' CHECK (status IN ('plenty','low','out')),
  quantity_label TEXT NOT NULL DEFAULT '',
  is_perishable INTEGER NOT NULL DEFAULT 0,
  use_soon INTEGER NOT NULL DEFAULT 0,
  is_masala_staple INTEGER NOT NULL DEFAULT 0,
  estimated_inr INTEGER NOT NULL DEFAULT 40,
  default_pack TEXT NOT NULL DEFAULT '250g',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  cuisine TEXT NOT NULL,
  meal_types TEXT NOT NULL,
  dietary_tags TEXT NOT NULL,
  appliances_needed TEXT NOT NULL,
  prep_minutes INTEGER NOT NULL,
  cook_minutes INTEGER NOT NULL,
  servings INTEGER NOT NULL DEFAULT 2,
  protein_grams INTEGER NOT NULL DEFAULT 0,
  calories INTEGER NOT NULL DEFAULT 320,
  ingredients_json TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  prep_tasks_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meal_plan_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')),
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner')),
  recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
  custom_title TEXT DEFAULT NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  is_cooked INTEGER NOT NULL DEFAULT 0,
  UNIQUE(day_of_week, meal_type)
);

CREATE TABLE IF NOT EXISTS shopping_checklist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ingredient_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  item_type TEXT NOT NULL DEFAULT 'grocery' CHECK (item_type IN ('grocery','household')),
  shop_bucket TEXT NOT NULL CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce','Supermarket')),
  pack_label TEXT NOT NULL DEFAULT '1 pack',
  estimated_inr INTEGER NOT NULL DEFAULT 40,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('pantry_low','meal_plan','manual','chat')),
  is_checked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prep_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Soaking','Gravy Base','Batter','Chutney & Paste','Chopping')),
  lead_time TEXT NOT NULL,
  storage_note TEXT NOT NULL,
  linked_recipes TEXT NOT NULL DEFAULT '[]',
  is_done INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  actions_json TEXT NOT NULL DEFAULT '[]',
  interaction_id TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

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

  return FALLBACK_SCHEMA_SQL;
}

/**
 * Opens (or creates) the SQLite database using Node 24's built-in node:sqlite,
 * configures pragmas, and applies schema.sql.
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

  // Migrate existing shopping_checklist tables lacking item_type or 'Supermarket' bucket
  const checklistMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'shopping_checklist'")
    .get() as { sql?: string } | undefined;
  if (checklistMeta?.sql && !checklistMeta.sql.includes("'Supermarket'")) {
    const hasItemType = checklistMeta.sql.includes('item_type');
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE shopping_checklist_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ingredient_name TEXT NOT NULL,
          normalized_name TEXT NOT NULL UNIQUE,
          item_type TEXT NOT NULL DEFAULT 'grocery' CHECK (item_type IN ('grocery','household')),
          shop_bucket TEXT NOT NULL CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce','Supermarket')),
          pack_label TEXT NOT NULL DEFAULT '1 pack',
          estimated_inr INTEGER NOT NULL DEFAULT 40,
          source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('pantry_low','meal_plan','manual','chat')),
          is_checked INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      if (hasItemType) {
        db.exec(`
          INSERT INTO shopping_checklist_new (id, ingredient_name, normalized_name, item_type, shop_bucket, pack_label, estimated_inr, source, is_checked, created_at)
          SELECT id, ingredient_name, normalized_name, item_type, shop_bucket, pack_label, estimated_inr, source, is_checked, created_at FROM shopping_checklist;
        `);
      } else {
        db.exec(`
          INSERT INTO shopping_checklist_new (id, ingredient_name, normalized_name, shop_bucket, pack_label, estimated_inr, source, is_checked, created_at)
          SELECT id, ingredient_name, normalized_name, shop_bucket, pack_label, estimated_inr, source, is_checked, created_at FROM shopping_checklist;
        `);
      }
      db.exec('DROP TABLE shopping_checklist; ALTER TABLE shopping_checklist_new RENAME TO shopping_checklist;');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } else {
    const cols = db
      .prepare('PRAGMA table_info(shopping_checklist)')
      .all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'item_type')) {
      db.exec(
        "ALTER TABLE shopping_checklist ADD COLUMN item_type TEXT NOT NULL DEFAULT 'grocery' CHECK (item_type IN ('grocery','household'));",
      );
    }
  }

  return db;
}
