CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS household_members (
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member')),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (household_id, user_id)
);

CREATE TABLE IF NOT EXISTS kitchen_profile (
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

CREATE TABLE IF NOT EXISTS pantry_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  search_name TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (category IN ('Sabzi & Herbs','Kirana & Grains','Dairy & Paneer','Masala Dabba & Oils','Proteins')),
  shop_bucket TEXT NOT NULL CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce','Supermarket')),
  status TEXT NOT NULL DEFAULT 'plenty' CHECK (status IN ('plenty','low','out')),
  quantity_label TEXT NOT NULL DEFAULT '',
  is_perishable INTEGER NOT NULL DEFAULT 0,
  use_soon INTEGER NOT NULL DEFAULT 0,
  is_masala_staple INTEGER NOT NULL DEFAULT 0,
  estimated_inr INTEGER NOT NULL DEFAULT 40,
  default_pack TEXT NOT NULL DEFAULT '250g',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (household_id, name)
);

CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  slug TEXT NOT NULL,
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
  dish_role TEXT NOT NULL DEFAULT 'main' CHECK (dish_role IN ('main','side')),
  is_favorite INTEGER NOT NULL DEFAULT 0,
  ingredients_json TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  prep_tasks_json TEXT NOT NULL,
  UNIQUE (household_id, slug)
);

CREATE TABLE IF NOT EXISTS meal_plan_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')),
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner')),
  recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
  custom_title TEXT DEFAULT NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  is_cooked INTEGER NOT NULL DEFAULT 0,
  UNIQUE(household_id, day_of_week, meal_type)
);

CREATE TABLE IF NOT EXISTS meal_plan_slot_dishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  slot_id INTEGER NOT NULL REFERENCES meal_plan_slots(id) ON DELETE CASCADE,
  recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
  custom_title TEXT DEFAULT NULL,
  is_cooked INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shopping_checklist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  ingredient_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  search_name TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  item_type TEXT NOT NULL DEFAULT 'grocery' CHECK (item_type IN ('grocery','household')),
  shop_bucket TEXT NOT NULL CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce','Supermarket')),
  pack_label TEXT NOT NULL DEFAULT '1 pack',
  estimated_inr INTEGER NOT NULL DEFAULT 40,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('pantry_low','meal_plan','manual','chat')),
  is_checked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(household_id, normalized_name)
);

CREATE TABLE IF NOT EXISTS household_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  default_pack TEXT NOT NULL DEFAULT '1 pack',
  estimated_inr INTEGER NOT NULL DEFAULT 0,
  shop_bucket TEXT NOT NULL DEFAULT 'Supermarket' CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce','Supermarket')),
  UNIQUE(household_id, normalized_name)
);

CREATE TABLE IF NOT EXISTS prep_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Soaking','Gravy Base','Batter','Chutney & Paste','Chopping')),
  lead_time TEXT NOT NULL,
  storage_note TEXT NOT NULL,
  linked_recipes TEXT NOT NULL DEFAULT '[]',
  is_done INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_settings (
  household_id TEXT NOT NULL DEFAULT 'default-household',
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (household_id, key)
);

CREATE TABLE IF NOT EXISTS chat_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  actions_json TEXT NOT NULL DEFAULT '[]',
  interaction_id TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS household_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Chores' CHECK (category IN ('Chores','Bills & Utilities','Errands','Home Maintenance','Meal Prep')),
  due_date TEXT DEFAULT NULL,
  due_time TEXT DEFAULT NULL,
  last_notified_date TEXT DEFAULT NULL,
  recurrence TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none','daily','weekly','monthly')),
  notes TEXT NOT NULL DEFAULT '',
  is_done INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL DEFAULT 'default-household',
  user_id TEXT NOT NULL DEFAULT '',
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(household_id, endpoint)
);
