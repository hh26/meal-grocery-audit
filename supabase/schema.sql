-- OneStopMealPrep — Supabase Postgres Schema with Shared Households & Row-Level Security (RLS)
-- Run this entire script in your Supabase Project -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Households & Membership
CREATE TABLE IF NOT EXISTS households (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS household_members (
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, user_id)
);

-- Helper for RLS policies
CREATE OR REPLACE FUNCTION public.is_household_member(hid UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.household_members
    WHERE household_id = hid AND user_id = auth.uid()
  );
$$;

-- 2. Kitchen Profile (1 per household)
CREATE TABLE IF NOT EXISTS kitchen_profile (
  household_id UUID PRIMARY KEY REFERENCES households(id) ON DELETE CASCADE,
  servings INTEGER NOT NULL DEFAULT 2,
  cooking_days TEXT NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri"]',
  priorities TEXT NOT NULL DEFAULT '["Quick prep","High protein"]',
  appliances TEXT NOT NULL DEFAULT '["Gas Stove","Pressure Cooker","Kadai / Tawa","Mixie"]',
  dietary TEXT NOT NULL DEFAULT '["Vegetarian"]',
  dislikes TEXT NOT NULL DEFAULT '[]',
  cuisines TEXT NOT NULL DEFAULT '["North Indian","South Indian"]',
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Pantry Items
CREATE TABLE IF NOT EXISTS pantry_items (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (household_id, name)
);

-- 4. Recipes
CREATE TABLE IF NOT EXISTS recipes (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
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

-- 5. Meal Plan Slots & Multi-Dish Rows
CREATE TABLE IF NOT EXISTS meal_plan_slots (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')),
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner')),
  recipe_id BIGINT REFERENCES recipes(id) ON DELETE SET NULL,
  custom_title TEXT DEFAULT NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  is_cooked INTEGER NOT NULL DEFAULT 0,
  UNIQUE (household_id, day_of_week, meal_type)
);

CREATE TABLE IF NOT EXISTS meal_plan_slot_dishes (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  slot_id BIGINT NOT NULL REFERENCES meal_plan_slots(id) ON DELETE CASCADE,
  recipe_id BIGINT REFERENCES recipes(id) ON DELETE SET NULL,
  custom_title TEXT DEFAULT NULL,
  is_cooked INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);

-- 6. Shopping Checklist & Household Catalog
CREATE TABLE IF NOT EXISTS shopping_checklist (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (household_id, normalized_name)
);

CREATE TABLE IF NOT EXISTS household_catalog (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  default_pack TEXT NOT NULL DEFAULT '1 pack',
  estimated_inr INTEGER NOT NULL DEFAULT 0,
  shop_bucket TEXT NOT NULL DEFAULT 'Supermarket' CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce','Supermarket')),
  UNIQUE (household_id, normalized_name)
);

-- 7. Prep Tasks, App Settings, Chat History
CREATE TABLE IF NOT EXISTS prep_tasks (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Soaking','Gravy Base','Batter','Chutney & Paste','Chopping')),
  lead_time TEXT NOT NULL,
  storage_note TEXT NOT NULL,
  linked_recipes TEXT NOT NULL DEFAULT '[]',
  is_done INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_settings (
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (household_id, key)
);

CREATE TABLE IF NOT EXISTS chat_history (
  id BIGSERIAL PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  actions_json TEXT NOT NULL DEFAULT '[]',
  interaction_id TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row-Level Security on ALL tables
ALTER TABLE households ENABLE ROW LEVEL SECURITY;
ALTER TABLE household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE kitchen_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE pantry_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_plan_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_plan_slot_dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE shopping_checklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE household_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE prep_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_history ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS household_tasks (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Chores'
    CHECK (category IN ('Chores','Bills & Utilities','Errands','Home Maintenance','Meal Prep')),
  due_date TEXT DEFAULT NULL,
  due_time TEXT DEFAULT NULL,
  last_notified_date TEXT DEFAULT NULL,
  recurrence TEXT NOT NULL DEFAULT 'none'
    CHECK (recurrence IN ('none','daily','weekly','monthly')),
  notes TEXT NOT NULL DEFAULT '',
  is_done INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_household_tasks_household ON household_tasks(household_id);
ALTER TABLE household_tasks ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id UUID DEFAULT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(household_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_household ON push_subscriptions(household_id);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Policies
DROP POLICY IF EXISTS households_member_read ON households;
CREATE POLICY households_member_read ON households
  FOR SELECT USING (public.is_household_member(id));

DROP POLICY IF EXISTS household_members_self_read ON household_members;
CREATE POLICY household_members_self_read ON household_members
  FOR SELECT USING (user_id = auth.uid() OR public.is_household_member(household_id));

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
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
    'household_tasks',
    'push_subscriptions'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_household_isolation ON %I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_household_isolation ON %I FOR ALL USING (public.is_household_member(household_id)) WITH CHECK (public.is_household_member(household_id))',
      tbl, tbl
    );
  END LOOP;
END $$;
