export type PantryCategory =
  | 'Sabzi & Herbs'
  | 'Kirana & Grains'
  | 'Dairy & Paneer'
  | 'Masala Dabba & Oils'
  | 'Proteins';

export type ShopBucket =
  | 'Sabzi Mandi'
  | 'Kirana'
  | 'Dairy'
  | 'Quick-Commerce'
  | 'Supermarket';

export type PantryStatus = 'plenty' | 'low' | 'out';

export interface PantryItem {
  id: number;
  name: string;
  normalized_name: string;
  search_name?: string;
  brand?: string;
  category: PantryCategory;
  shop_bucket: ShopBucket;
  status: PantryStatus;
  quantity_label: string;
  is_perishable: number | boolean;
  use_soon: number | boolean;
  is_masala_staple: number | boolean;
  estimated_inr: number;
  default_pack: string;
  updated_at: string;
}

export interface PantrySummary {
  total: number;
  plenty: number;
  low: number;
  out: number;
  useSoon: number;
}

export interface PantryListResponse {
  items: PantryItem[];
  summary: PantrySummary;
}

export interface UpsertPantryInput {
  name: string;
  category: PantryCategory;
  shop_bucket: ShopBucket;
  status?: PantryStatus;
  quantity_label?: string;
  is_perishable?: boolean;
  use_soon?: boolean;
  estimated_inr?: number;
  default_pack?: string;
  brand?: string;
}

export interface PatchPantryInput {
  status?: PantryStatus;
  quantity_label?: string;
  use_soon?: boolean;
  category?: PantryCategory;
  shop_bucket?: ShopBucket;
  estimated_inr?: number;
  default_pack?: string;
  brand?: string;
}

export interface RecipeIngredient {
  name: string;
  normalizedName: string;
  amount: number;
  unit: string;
  metricAmount: number;
  metricUnit: string;
  optional?: boolean;
  swapTip?: string;
  category: string;
  shopBucket: ShopBucket;
  packSize: string;
  estimatedInr: number;
}

export interface RecipeStep {
  order: number;
  instruction: string;
  timerSeconds?: number;
  timerLabel?: string;
}

export interface RecipePrepTask {
  title: string;
  category: 'Soaking' | 'Gravy Base' | 'Batter' | 'Chutney & Paste' | 'Chopping';
  leadTime: string;
  storageNote: string;
}

export interface RecipeSuggestion {
  id: number;
  slug: string;
  title: string;
  cuisine: string;
  meal_types: string[];
  dietary_tags: string[];
  appliances_needed: string[];
  prep_minutes: number;
  cook_minutes: number;
  servings: number;
  protein_grams: number;
  calories: number;
  dish_role?: 'main' | 'side';
  is_favorite?: boolean;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  prep_tasks: RecipePrepTask[];
  matchPercent: number;
  matchedCount: number;
  totalRequired: number;
  canCookNow: boolean;
  usesPerishableCount: number;
  missingIngredients: RecipeIngredient[];
  lowIngredients: RecipeIngredient[];
  matchedIngredients: RecipeIngredient[];
}

export interface HealthResponse {
  ok: boolean;
  name: string;
  version: string;
}

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type MealType = 'breakfast' | 'lunch' | 'dinner';

export interface KitchenProfile {
  id: number;
  servings: number;
  cooking_days: DayOfWeek[];
  priorities: string[];
  appliances: string[];
  dietary: string[];
  dislikes: string[];
  cuisines: string[];
  quick_cook_days?: DayOfWeek[];
  onboarding_completed: boolean;
  updated_at: string;
}

export interface UpdateKitchenProfileInput {
  servings?: number;
  cooking_days?: DayOfWeek[];
  priorities?: string[];
  appliances?: string[];
  dietary?: string[];
  dislikes?: string[];
  cuisines?: string[];
  quick_cook_days?: DayOfWeek[];
  onboarding_completed?: boolean;
}

export interface MealPlanDish {
  id: number;
  slot_id: number;
  recipe_id: number | null;
  custom_title: string | null;
  is_cooked: boolean;
  position: number;
  recipe: RecipeSuggestion | null;
}

export interface MealPlanSlotWithRecipe {
  id: number;
  day_of_week: DayOfWeek;
  meal_type: MealType;
  recipe_id: number | null;
  custom_title: string | null;
  is_locked: boolean;
  is_cooked: boolean;
  recipe: RecipeSuggestion | null;
  dishes?: MealPlanDish[];
}

export interface UpdateMealPlanSlotInput {
  day_of_week: DayOfWeek;
  meal_type: MealType;
  recipe_id?: number | null;
  custom_title?: string | null;
  is_locked?: boolean;
  is_cooked?: boolean;
}

export type ChecklistSource = 'pantry_low' | 'meal_plan' | 'manual' | 'chat';
export type ChecklistItemType = 'grocery' | 'household';

export interface ChecklistItem {
  id: number;
  ingredient_name: string;
  normalized_name: string;
  search_name?: string;
  brand?: string;
  item_type: ChecklistItemType;
  shop_bucket: ShopBucket;
  pack_label: string;
  estimated_inr: number;
  source: ChecklistSource;
  is_checked: boolean;
  created_at: string;
}

export interface ChecklistTotals {
  totalInr: number;
  remainingInr: number;
  totalCount: number;
  checkedCount: number;
  byBucket: Record<string, { count: number; inr: number }>;
}

export interface HouseholdCatalogItem {
  id: number;
  name: string;
  normalized_name: string;
  brand: string;
  default_pack: string;
  estimated_inr: number;
  shop_bucket: ShopBucket;
}

export interface ChecklistResponse {
  items: ChecklistItem[];
  totals: ChecklistTotals;
  householdCatalog?: HouseholdCatalogItem[];
}

export interface AddChecklistItemInput {
  ingredient_name: string;
  brand?: string;
  item_type?: ChecklistItemType;
  shop_bucket?: ShopBucket;
  pack_label?: string;
  estimated_inr?: number;
  source?: ChecklistSource;
}

export interface UpdateChecklistItemInput {
  is_checked?: boolean;
  brand?: string;
  item_type?: ChecklistItemType;
  pack_label?: string;
  shop_bucket?: ShopBucket;
  estimated_inr?: number;
}

export type PrepCategory =
  | 'Soaking'
  | 'Gravy Base'
  | 'Batter'
  | 'Chutney & Paste'
  | 'Chopping';

export interface PrepTask {
  id: number;
  title: string;
  category: PrepCategory;
  lead_time: string;
  storage_note: string;
  linked_recipes: string[];
  is_done: boolean;
}

export interface MarkRecipeCookedInput {
  markLowIds?: number[];
  markOutIds?: number[];
}

export type ShopLabels = Record<ShopBucket, string>;

export type ChatMode = 'gemini' | 'offline';

export interface ChatActionRecipe {
  id: number;
  title: string;
  cuisine?: string;
  matchPercent?: number;
  totalMinutes?: number;
}

export interface ChatAction {
  type: string;
  label: string;
  detail?: string;
  recipeId?: number;
  recipeTitle?: string;
  recipes?: ChatActionRecipe[];
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  actions: ChatAction[];
  interaction_id?: string | null;
  created_at: string;
}

export interface ChatMutatedFlags {
  pantry: boolean;
  checklist: boolean;
  mealPlan: boolean;
  prep: boolean;
  recipes: boolean;
}

export interface ChatHistoryResponse {
  messages: ChatMessage[];
  mode: ChatMode;
}

export interface ChatResponse {
  reply: ChatMessage;
  mode: ChatMode;
  mutated: ChatMutatedFlags;
}

export interface SettingsStatus {
  hasGeminiKey: boolean;
  source: 'env' | 'db' | 'none';
  model: string;
  shopLabels?: ShopLabels;
}

export type TaskCategory =
  | 'Chores'
  | 'Bills & Utilities'
  | 'Errands'
  | 'Home Maintenance'
  | 'Meal Prep';

export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface HouseholdTask {
  id: number;
  title: string;
  category: TaskCategory;
  due_date: string | null;
  due_time: string | null;
  recurrence: TaskRecurrence;
  notes: string;
  is_done: boolean;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface CreateHouseholdTaskInput {
  title: string;
  category?: TaskCategory;
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: TaskRecurrence;
  notes?: string;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
}

export interface UpdateHouseholdTaskInput {
  title?: string;
  category?: TaskCategory;
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: TaskRecurrence;
  notes?: string;
  is_done?: boolean;
  assigned_to?: string | null;
  assigned_to_name?: string | null;
}

export interface ReminderSettings {
  enabled: boolean;
  email: string;
  time: string;
}

export interface MorningDigest {
  date: string;
  weekday: DayOfWeek;
  dueTasks: HouseholdTask[];
  pendingPrepTasks: PrepTask[];
  todaysMeals: Array<{
    meal_type: MealType;
    title: string;
    is_cooked: boolean;
  }>;
  shopSummary: {
    uncheckedCount: number;
    remainingInr: number;
  };
  plainText: string;
  whatsappText: string;
}




