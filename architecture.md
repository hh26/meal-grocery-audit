# OneStopMealPrep — System Architecture & API Contracts

## 1. Directory Scopes & Engineering Squad Boundaries

- `/client` (`@frontend-engineer`): React 19 + TypeScript + Vite + Tailwind CSS v4 + `lucide-react` PWA frontend. Never edits `/server` or `/tests`.
- `/server` (`@backend-engineer`): Node 24 + Express + TypeScript + `node:sqlite` (`DatabaseSync`) + `zod` + `@google/genai` backend API. Never edits `/client` or `/tests`.
- `/tests` (`@qa-engineer`): `node:test` + `supertest` automated unit/integration suite (`v1.test.ts` .. `v5.test.ts`). Read-only on `/client` and `/server`.

---

## 2. Database Schema (`server/src/db/schema.sql`)

SQLite file path: `process.env.DB_PATH || path.join(serverRoot, 'data', 'onestopmealprep.db')`. Foreign keys enabled (`PRAGMA foreign_keys = ON;`), WAL mode enabled (`PRAGMA journal_mode = WAL;`).

```sql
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
  shop_bucket TEXT NOT NULL CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce')),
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
  meal_types TEXT NOT NULL,        -- JSON string[] e.g. ["breakfast","lunch","dinner"]
  dietary_tags TEXT NOT NULL,      -- JSON string[] e.g. ["Vegetarian","High Protein","Jain"]
  appliances_needed TEXT NOT NULL, -- JSON string[] e.g. ["Gas Stove","Pressure Cooker"]
  prep_minutes INTEGER NOT NULL,
  cook_minutes INTEGER NOT NULL,
  servings INTEGER NOT NULL DEFAULT 2,
  protein_grams INTEGER NOT NULL DEFAULT 0,
  calories INTEGER NOT NULL DEFAULT 320,
  ingredients_json TEXT NOT NULL,  -- JSON RecipeIngredient[]
  steps_json TEXT NOT NULL,        -- JSON RecipeStep[]
  prep_tasks_json TEXT NOT NULL    -- JSON RecipePrepTask[]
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
  shop_bucket TEXT NOT NULL CHECK (shop_bucket IN ('Sabzi Mandi','Kirana','Dairy','Quick-Commerce')),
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
  linked_recipes TEXT NOT NULL DEFAULT '[]', -- JSON string[]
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
```

### Shared JSON Shapes

- **RecipeIngredient:**
  `{ name: string; normalizedName: string; amount: number; unit: string; metricAmount: number; metricUnit: string; optional?: boolean; swapTip?: string; category: string; shopBucket: 'Sabzi Mandi'|'Kirana'|'Dairy'|'Quick-Commerce'; packSize: string; estimatedInr: number }`
- **RecipeStep:**
  `{ order: number; instruction: string; timerSeconds?: number; timerLabel?: string }`
- **RecipePrepTask:**
  `{ title: string; category: 'Soaking'|'Gravy Base'|'Batter'|'Chutney & Paste'|'Chopping'; leadTime: string; storageNote: string }`

---

## 3. Exact REST API Contracts

All endpoints under `/api` return JSON. Validation errors return `400 { error: string, details?: unknown }`. Not found returns `404 { error: string }`. Server errors return `500 { error: string }`.

### Health
- `GET /api/health` → `200 { ok: true, name: 'OneStopMealPrep', version: string }`

### Pantry (`/api/pantry`) — V1
- `GET /api/pantry?category=&search=&status=` → `200 { items: PantryItem[], summary: { total: number, plenty: number, low: number, out: number, useSoon: number } }`
- `POST /api/pantry`
  - Body: `{ name: string, category, shop_bucket, status?: 'plenty'|'low'|'out', quantity_label?: string, is_perishable?: boolean, use_soon?: boolean, estimated_inr?: number, default_pack?: string }`
  - `201 { item: PantryItem }` (upserts by normalized_name if already exists, returning `200 { item }`)
- `PATCH /api/pantry/:id`
  - Body: partial `{ status, quantity_label, use_soon, category, shop_bucket, estimated_inr, default_pack }`
  - `200 { item: PantryItem }`
- `DELETE /api/pantry/:id` → `200 { deleted: true, id: number }`
- `POST /api/pantry/masala-dabba-preset` → marks all 14 core Indian Masala Dabba staples as `plenty` (inserting any missing ones). Returns `200 { updatedCount: number, items: PantryItem[] }`.

### Recipes & Cook-Now Suggester (`/api/recipes`) — V1 (extended in V4)
- `GET /api/recipes/suggestions?filter=all|ready|almost&cuisine=&mealType=&maxMinutes=&search=&respectProfile=true|false`
  - Returns `200 { suggestions: RecipeSuggestion[] }` sorted by: `canCookNow DESC`, `usesPerishableSoon DESC`, `matchPercent DESC`, `prep_minutes + cook_minutes ASC`.
  - `RecipeSuggestion`: `{ ...Recipe, matchPercent: number, matchedCount: number, totalRequired: number, canCookNow: boolean, usesPerishableCount: number, missingIngredients: RecipeIngredient[], lowIngredients: RecipeIngredient[], matchedIngredients: RecipeIngredient[] }`
- `GET /api/recipes/:id` → `200 { recipe: RecipeSuggestion }`
- `POST /api/recipes/:id/cooked` (V4) → Marks primary perishables/key ingredients used or updates pantry statuses passed in `{ markLowIds?: number[], markOutIds?: number[] }`, returns `200 { updatedPantry: PantryItem[] }`.

### Kitchen Profile & Weekly Meal Planner — V2
- `GET /api/profile` → `200 { profile: KitchenProfile }`
- `PUT /api/profile` → Body: `{ servings?, cooking_days?, priorities?, appliances?, dietary?, dislikes?, cuisines?, onboarding_completed? }` → `200 { profile: KitchenProfile }`
- `GET /api/meal-plan` → `200 { slots: MealPlanSlotWithRecipe[] }`
- `POST /api/meal-plan/generate` → Body: `{ respectLocked?: boolean }` → Generates 7-day (`Mon`–`Sun` × `breakfast`, `lunch`, `dinner`) plan tailored to `kitchen_profile` and maximizing current `plenty` pantry stock. Returns `200 { slots: MealPlanSlotWithRecipe[] }`.
- `PATCH /api/meal-plan/slot` → Body: `{ day_of_week, meal_type, recipe_id?: number | null, custom_title?: string | null, is_locked?: boolean, is_cooked?: boolean }` → `200 { slot: MealPlanSlotWithRecipe }`

### Indian Shops Checklist (`/api/checklist`) — V3
- `GET /api/checklist?bucket=` → `200 { items: ChecklistItem[], totals: { totalInr: number, remainingInr: number, totalCount: number, checkedCount: number, byBucket: Record<string, { count: number, inr: number }> } }`
- `POST /api/checklist` → Body: `{ ingredient_name, shop_bucket?, pack_label?, estimated_inr?, source? }` → `201 { item: ChecklistItem }`
- `PATCH /api/checklist/:id` → Body: `{ is_checked?, pack_label?, shop_bucket?, estimated_inr? }` → `200 { item: ChecklistItem }`
- `DELETE /api/checklist/:id` → `200 { deleted: true, id: number }`
- `POST /api/checklist/sync` → Diffs `meal_plan_slots` + `low/out` pantry items against `plenty` pantry items, inserts missing items grouped by Indian shop bucket with pack sizes & approx INR. Returns `200 { addedCount: number, items: ChecklistItem[] }`
- `POST /api/checklist/complete-purchase` → Moves all `is_checked = 1` items into `pantry_items` (`status = 'plenty'`, `use_soon = 0`) and removes them from checklist. Returns `200 { restockedCount: number, items: ChecklistItem[] }`
- `GET /api/checklist/whatsapp-text` → `200 { text: string }`

### Meal Prep Planner (`/api/prep`) — V4
- `GET /api/prep` → `200 { tasks: PrepTask[] }`
- `POST /api/prep/generate` → Consolidates batch prep tasks from current `meal_plan_slots` and available pantry items. Returns `200 { tasks: PrepTask[] }`.
- `PATCH /api/prep/:id` → Body: `{ is_done: boolean }` → `200 { task: PrepTask }`

### AI Chat Co-pilot & Settings (`/api/chat`, `/api/settings`) — V5
- `GET /api/chat` → `200 { messages: ChatMessage[], mode: 'gemini' | 'offline' }`
- `POST /api/chat` → Body: `{ message: string }` → Runs Gemini 4 Hydrogen (`@google/genai` `ai.interactions.create` + tool loop) or offline deterministic parser fallback, executes mutations directly on SQLite, saves message + actions, returns `200 { reply: ChatMessage, mode: 'gemini' | 'offline', mutated: { pantry: boolean, checklist: boolean, mealPlan: boolean, prep: boolean, recipes: boolean } }`.
- `DELETE /api/chat` → Clears chat history (`200 { cleared: true }`).
- `GET /api/settings/status` → `200 { hasGeminiKey: boolean, source: 'env' | 'db' | 'none', model: 'gemini-4-hydrogen' }`
- `POST /api/settings/api-key` → Body: `{ apiKey: string }` → Saves in `app_settings` (never echoes key back; returns `200 { hasGeminiKey: boolean, source: string }`).

---

## 4. UX & Visual Standards (Impeccable + Taste Skill)

- **Design Tokens:**
  - Canvas: `#FAF7F2` (warm unbleached linen), Rail/Panel: `#F2ECE1`, Elevated Card: `#FFFFFF`, Hairline Border: `#E4DDD0`
  - Ink: `#1C1A17` (primary), `#575148` (secondary), `#7A7267` (muted) — `#000000` strictly banned
  - Primary Accent: `#4D7C0F` (Curry Leaf Green) / `#65A30D` hover / `#ECFCCB` soft tint (<80% saturation, never neon)
  - Status Tokens: Plenty `#4D7C0F`, Running Low `#B45309`, Out `#B91C1C`, Use Soon `#C2410C`
- **Typography:**
  - Display Headings: `'Bricolage Grotesque'`, sans-serif (`tracking-[-0.025em]`)
  - UI & Body: `'Geist'`, system-ui, sans-serif (`14px–16px`, body measure ≤70ch)
  - Measurements, INR, Timers: `'JetBrains Mono'`, monospace (`font-variant-numeric: tabular-nums`)
- **Structure & Anti-Slop Discipline:**
  - Single-viewport app shell (`min-h-[100dvh]`) with left nav rail (desktop) / bottom nav bar (mobile), main workspace, and collapsible right AI co-pilot panel (V5).
  - Zero eyebrow kickers above section headings, zero decorative gradients or glassmorphism, zero nested cards-inside-cards, consistent `lucide-react` 1.75px stroke icons (never emoji UI icons).
