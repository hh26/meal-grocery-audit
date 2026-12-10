export const PANTRY_CATEGORIES = [
  'Sabzi & Herbs',
  'Kirana & Grains',
  'Dairy & Paneer',
  'Masala Dabba & Oils',
  'Proteins',
] as const;

export type PantryCategory = (typeof PANTRY_CATEGORIES)[number];

export const SHOP_BUCKETS = [
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
  'Supermarket',
] as const;

export type ShopBucket = (typeof SHOP_BUCKETS)[number];

export const PANTRY_STATUSES = ['plenty', 'low', 'out'] as const;
export type PantryStatus = (typeof PANTRY_STATUSES)[number];

export interface PantryItem {
  id: number;
  name: string;
  normalized_name: string;
  search_name: string;
  brand: string;
  category: PantryCategory;
  shop_bucket: ShopBucket;
  status: PantryStatus;
  quantity_label: string;
  is_perishable: boolean;
  use_soon: boolean;
  is_masala_staple: boolean;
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

export interface RecipeIngredient {
  name: string;
  normalizedName: string;
  amount: number;
  unit: string;
  metricAmount: number;
  metricUnit: string;
  optional?: boolean;
  swapTip?: string;
  category: PantryCategory;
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

export interface Recipe {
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
  dish_role: 'main' | 'side';
  is_favorite: boolean;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  prep_tasks: RecipePrepTask[];
}

export interface RecipeSuggestion extends Recipe {
  matchPercent: number;
  matchedCount: number;
  totalRequired: number;
  canCookNow: boolean;
  usesPerishableCount: number;
  missingIngredients: RecipeIngredient[];
  lowIngredients: RecipeIngredient[];
  matchedIngredients: RecipeIngredient[];
}

export interface KitchenProfile {
  id: number;
  servings: number;
  cooking_days: string[];
  priorities: string[];
  appliances: string[];
  dietary: string[];
  dislikes: string[];
  cuisines: string[];
  quick_cook_days?: DayOfWeek[];
  onboarding_completed: boolean;
  updated_at: string;
}

export const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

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
  dishes: MealPlanDish[];
}

export const CHECKLIST_SOURCES = ['pantry_low', 'meal_plan', 'manual', 'chat'] as const;
export type ChecklistSource = (typeof CHECKLIST_SOURCES)[number];

export const CHECKLIST_ITEM_TYPES = ['grocery', 'household'] as const;
export type ChecklistItemType = (typeof CHECKLIST_ITEM_TYPES)[number];

export interface ChecklistItem {
  id: number;
  ingredient_name: string;
  normalized_name: string;
  search_name: string;
  brand: string;
  item_type: ChecklistItemType;
  shop_bucket: ShopBucket;
  pack_label: string;
  estimated_inr: number;
  source: ChecklistSource;
  is_checked: boolean;
  created_at: string;
}

export interface ChecklistBucketTotals {
  count: number;
  inr: number;
}

export interface ChecklistTotals {
  totalInr: number;
  remainingInr: number;
  totalCount: number;
  checkedCount: number;
  byBucket: Record<string, ChecklistBucketTotals>;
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

export const PREP_CATEGORIES = [
  'Soaking',
  'Gravy Base',
  'Batter',
  'Chutney & Paste',
  'Chopping',
] as const;

export type PrepCategory = (typeof PREP_CATEGORIES)[number];

export interface PrepTask {
  id: number;
  title: string;
  category: PrepCategory;
  lead_time: string;
  storage_note: string;
  linked_recipes: string[];
  is_done: boolean;
}

export type ShopLabels = Record<ShopBucket, string>;

export interface SettingsStatus {
  hasGeminiKey: boolean;
  source: 'env' | 'db' | 'none';
  model: 'gemini-4-hydrogen';
  shopLabels: ShopLabels;
}

export interface ChatAction {
  tool: string;
  summary: string;
  data?: unknown;
}

export interface ChatMutatedFlags {
  pantry: boolean;
  checklist: boolean;
  mealPlan: boolean;
  prep: boolean;
  recipes: boolean;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  actions: ChatAction[];
  interaction_id: string | null;
  created_at: string;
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

const INGREDIENT_ALIASES: Record<string, string> = {
  // Vegetables & Herbs (English + Tamil-in-English + phonetic variants)
  spinach: 'palak',
  keerai: 'palak',
  'pasalai keerai': 'palak',
  coriander: 'dhania',
  'coriander leaves': 'dhania',
  kothamalli: 'dhania',
  cilantro: 'dhania',
  onion: 'pyaz',
  'red onion': 'pyaz',
  pyaaz: 'pyaz',
  vengayam: 'pyaz',
  tomato: 'tamatar',
  tomatoes: 'tamatar',
  thakkali: 'tamatar',
  potato: 'aloo',
  potatoes: 'aloo',
  urulaikizhangu: 'aloo',
  ginger: 'adrak',
  inji: 'adrak',
  garlic: 'lehsun',
  poondu: 'lehsun',
  'green chilli': 'hari mirch',
  'green chili': 'hari mirch',
  'pachai milagai': 'hari mirch',
  lemon: 'nimbu',
  lime: 'nimbu',
  elumichai: 'nimbu',
  'curry leaves': 'kadi patta',
  karuveppilai: 'kadi patta',
  kariveppilai: 'kadi patta',
  okra: 'bhindi',
  'ladies finger': 'bhindi',
  vendakkai: 'bhindi',
  cauliflower: 'gobhi',
  gobi: 'gobhi',
  peas: 'matar',
  'green peas': 'matar',
  pattani: 'matar',
  capsicum: 'shimla mirch',
  'bell pepper': 'shimla mirch',
  kudaimilagai: 'shimla mirch',
  brinjal: 'baingan',
  eggplant: 'baingan',
  kathirikkai: 'baingan',
  carrot: 'gajar',
  carrots: 'gajar',
  cabbage: 'patta gobhi',
  muttaikose: 'patta gobhi',
  'bottle gourd': 'lauki',
  sorakkai: 'lauki',
  'fenugreek leaves': 'methi leaves',
  'vendhaya keerai': 'methi leaves',
  mint: 'pudina',
  'mint leaves': 'pudina',
  cucumber: 'kheera',
  vellarikkai: 'kheera',
  moringa: 'drumstick',
  murungakkai: 'drumstick',
  coconut: 'fresh coconut',
  thengai: 'fresh coconut',
  'raw banana': 'kaccha kela',
  vazhakkai: 'kaccha kela',
  // Grains & Pulses
  'flattened rice': 'poha',
  aval: 'poha',
  'whole wheat flour': 'whole wheat atta',
  atta: 'whole wheat atta',
  'godhumai maavu': 'whole wheat atta',
  'thuvaram paruppu': 'toor dal',
  'paasi paruppu': 'moong dal',
  'yellow moong dal': 'moong dal',
  'mysore paruppu': 'masoor dal',
  'red lentils': 'masoor dal',
  'kadalai paruppu': 'chana dal',
  'split chickpeas': 'chana dal',
  ulundhu: 'urad dal',
  'black urad dal': 'urad dal',
  chickpeas: 'kabuli chana',
  'white chickpeas': 'kabuli chana',
  kondakadalai: 'kabuli chana',
  'red kidney beans': 'rajma',
  'black chickpeas': 'kala chana',
  'karuppu kondakadalai': 'kala chana',
  'gram flour': 'besan',
  'kadalai maavu': 'besan',
  semolina: 'suji',
  rava: 'suji',
  sooji: 'suji',
  'rolled oats': 'oats',
  sago: 'sabudana',
  javvarisi: 'sabudana',
  'idli dosa batter': 'idli dosa batter',
  'idli dosai batter': 'idli dosa batter',
  'dosa batter': 'idli dosa batter',
  'dosai batter': 'idli dosa batter',
  tamarind: 'imli',
  puli: 'imli',
  jaggery: 'jaggery',
  vellam: 'jaggery',
  peanuts: 'peanuts',
  peanut: 'peanuts',
  verkadalai: 'peanuts',
  // Dairy
  curd: 'dahi',
  yogurt: 'dahi',
  thayir: 'dahi',
  paal: 'milk',
  'full cream milk': 'milk',
  ghee: 'desi ghee',
  nei: 'desi ghee',
  vennai: 'butter',
  'amul butter': 'butter',
  malai: 'fresh cream',
  mor: 'buttermilk',
  chaas: 'buttermilk',
  paneer: 'amul paneer',
  'cottage cheese': 'amul paneer',
  // Spices & Oils
  turmeric: 'haldi',
  'turmeric powder': 'haldi',
  manjal: 'haldi',
  cumin: 'jeera',
  'cumin seeds': 'jeera',
  seeragam: 'jeera',
  'red chilli powder': 'lal mirch',
  'chilli powder': 'lal mirch',
  'milagai podi': 'lal mirch',
  salt: 'namak',
  uppu: 'namak',
  'coriander powder': 'dhania powder',
  'malli podi': 'dhania powder',
  'mustard seeds': 'rai',
  kadugu: 'rai',
  asafoetida: 'hing',
  perungayam: 'hing',
  'dried fenugreek leaves': 'kasuri methi',
  'black pepper': 'kali mirch',
  pepper: 'kali mirch',
  milagu: 'kali mirch',
  'carom seeds': 'ajwain',
  omam: 'ajwain',
  'bay leaf': 'tej patta',
  'brinji ilai': 'tej patta',
  cardamom: 'elaichi',
  'green cardamom': 'elaichi',
  elakkai: 'elaichi',
  'dry mango powder': 'amchur',
  'chana masala': 'chole masala',
  // Proteins
  egg: 'eggs',
  muttai: 'eggs',
  meen: 'fish',
  'fish fillet': 'fish',
  cashew: 'cashews',
  mundhiri: 'cashews',
  'sprouted moong': 'sprouted moong',
  'mulaikattiya payaru': 'sprouted moong',
};

/**
 * Normalize an ingredient or pantry item name for consistent matching across
 * pantry items, recipe ingredients, checklists, and English/Tamil aliases.
 */
export function normalizeName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, '') // strip parenthetical aliases
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  if (INGREDIENT_ALIASES[cleaned]) {
    return INGREDIENT_ALIASES[cleaned];
  }

  // Also check parenthetical part if the main English word wasn't mapped
  const parenMatch = name.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inner = parenMatch[1]
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
    if (INGREDIENT_ALIASES[inner]) {
      return INGREDIENT_ALIASES[inner];
    }
  }

  return cleaned;
}

const LOCAL_TO_ENGLISH_SEARCH: Record<string, string> = {
  gobhi: 'cauliflower',
  matar: 'green peas',
  kheera: 'cucumber',
  pudina: 'mint leaves',
  hing: 'asafoetida',
  rai: 'mustard seeds',
  'tej patta': 'bay leaf',
  sabudana: 'sago',
  dahi: 'curd',
  rajma: 'red kidney beans',
  'kabuli chana': 'chickpeas',
  palak: 'spinach',
  bhindi: 'okra',
  aloo: 'potato',
  pyaz: 'onion',
  lehsun: 'garlic',
  adrak: 'ginger',
  haldi: 'turmeric',
  jeera: 'cumin seeds',
  dhania: 'coriander',
  methi: 'fenugreek',
  besan: 'gram flour',
  rava: 'semolina',
  sooji: 'semolina',
};

/**
 * Derive a clean common search term for quick-commerce stores, stripping
 * parenthesized local-language aliases (e.g. "Gobhi (Cauliflower)" -> "cauliflower",
 * "Coriander Leaves (Kothamalli)" -> "coriander leaves").
 */
export function deriveSearchName(name: string): string {
  const main = name
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(/\s+/g, ' ');
  const mainLower = main.toLowerCase();

  if (LOCAL_TO_ENGLISH_SEARCH[mainLower]) {
    return LOCAL_TO_ENGLISH_SEARCH[mainLower];
  }

  const parenMatch = name.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const paren = parenMatch[1].trim().replace(/\s+/g, ' ');
    const parenLower = paren.toLowerCase();
    if (INGREDIENT_ALIASES[parenLower] === mainLower) {
      return parenLower;
    }
  }

  return mainLower || normalizeName(name);
}
