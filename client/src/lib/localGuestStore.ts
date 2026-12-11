import { getLocalDateIso } from '../utils/date';
import type {
  AddChecklistItemInput,
  ChatAction,
  ChatHistoryResponse,
  ChatMessage,
  ChatMutatedFlags,
  ChatResponse,
  ChecklistItem,
  ChecklistItemType,
  ChecklistResponse,
  CreateHouseholdTaskInput,
  DayOfWeek,
  HouseholdTask,
  KitchenProfile,
  MarkRecipeCookedInput,
  MealPlanDish,
  MealPlanSlotWithRecipe,
  MealType,
  MorningDigest,
  PantryCategory,
  PantryItem,
  PantryListResponse,
  PantrySummary,
  PatchPantryInput,
  PrepCategory,
  PrepTask,
  RecipeIngredient,
  RecipeStep,
  RecipeSuggestion,
  ReminderSettings,
  SettingsStatus,
  ShopBucket,
  ShopLabels,
  TaskRecurrence,
  UpdateChecklistItemInput,
  UpdateHouseholdTaskInput,
  UpdateKitchenProfileInput,
  UpdateMealPlanSlotInput,
  UpsertPantryInput,
} from '../types/api';
import type { BootstrapPayload, CreateRecipeInput, HouseholdInfo } from './api';

const GUEST_MODE_KEY = 'onestopmealprep:guestMode';
const GUEST_DATA_KEY = 'onestopmealprep:guestWorkspace:v1';

const DAYS_OF_WEEK: readonly DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MEAL_TYPES: readonly MealType[] = ['breakfast', 'lunch', 'dinner'];
const SHOP_BUCKETS: readonly ShopBucket[] = [
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
  'Supermarket',
];

const DEFAULT_SHOP_LABELS: ShopLabels = {
  'Sabzi Mandi': 'Sabzi Mandi',
  Kirana: 'Kirana',
  Dairy: 'Dairy',
  'Quick-Commerce': 'Quick-Commerce',
  Supermarket: 'Supermarket',
};

const DEFAULT_PROFILE: KitchenProfile = {
  id: 1,
  servings: 2,
  cooking_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  quick_cook_days: [],
  priorities: ['Quick prep', 'High protein'],
  appliances: ['Gas Stove', 'Pressure Cooker', 'Mixer / Grinder'],
  dietary: ['Vegetarian'],
  dislikes: [],
  cuisines: ['South Indian', 'North Indian'],
  onboarding_completed: false,
  updated_at: new Date().toISOString(),
};

const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  email: '',
  time: '07:30',
};

interface StoredRecipe {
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
  prep_tasks: Array<{ title: string; category: PrepCategory; leadTime: string; storageNote: string }>;
}

interface StoredDish {
  id: number;
  slot_id: number;
  recipe_id: number | null;
  custom_title: string | null;
  is_cooked: boolean;
  position: number;
}

interface StoredSlot {
  id: number;
  day_of_week: DayOfWeek;
  meal_type: MealType;
  recipe_id: number | null;
  custom_title: string | null;
  is_locked: boolean;
  is_cooked: boolean;
  dishes: StoredDish[];
}

export interface GuestWorkspace {
  version: 1;
  nextId: number;
  pantryItems: PantryItem[];
  recipes: StoredRecipe[];
  profile: KitchenProfile;
  mealPlanSlots: StoredSlot[];
  checklistItems: ChecklistItem[];
  prepTasks: PrepTask[];
  householdTasks: HouseholdTask[];
  shopLabels: ShopLabels;
  chatMessages: ChatMessage[];
  reminderSettings: ReminderSettings;
}

const GUEST_HOUSEHOLD: HouseholdInfo = {
  id: 'local-guest',
  name: 'Local Kitchen',
  invite_code: 'LOCAL-ONLY',
  role: 'owner',
  joined_at: new Date().toISOString(),
};

function normalizeName(input: string): string {
  return input
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGuestModeEnabled(): boolean {
  try {
    return window.localStorage.getItem(GUEST_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setGuestModeEnabled(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(GUEST_MODE_KEY, 'true');
      void requestPersistentStorage();
    } else {
      window.localStorage.removeItem(GUEST_MODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasGuestWorkspaceData(): boolean {
  try {
    return Boolean(window.localStorage.getItem(GUEST_DATA_KEY));
  } catch {
    return false;
  }
}

export function clearGuestWorkspace(): void {
  try {
    window.localStorage.removeItem(GUEST_DATA_KEY);
    window.localStorage.removeItem(GUEST_MODE_KEY);
  } catch {
    // Ignore
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported browsers
  }
  return false;
}

function loadRawWorkspace(): GuestWorkspace | null {
  try {
    const raw = window.localStorage.getItem(GUEST_DATA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestWorkspace;
    if (!parsed || parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveWorkspace(ws: GuestWorkspace): void {
  try {
    window.localStorage.setItem(GUEST_DATA_KEY, JSON.stringify(ws));
  } catch {
    // Ignore quota errors
  }
}

async function ensureGuestWorkspace(): Promise<GuestWorkspace> {
  const existing = loadRawWorkspace();
  if (existing) return existing;

  const { SEED_PANTRY_ITEMS, SEED_RECIPES } = await import('./guestSeedData');
  const now = new Date().toISOString();
  let nextId = 1;

  const pantryItems: PantryItem[] = SEED_PANTRY_ITEMS.map((item) => ({
    id: nextId++,
    name: item.name,
    normalized_name: item.normalized_name,
    category: item.category,
    shop_bucket: item.shop_bucket,
    status: item.status,
    quantity_label: item.quantity_label,
    is_perishable: Boolean(item.is_perishable),
    use_soon: Boolean(item.use_soon),
    is_masala_staple: Boolean(item.is_masala_staple),
    estimated_inr: item.estimated_inr,
    default_pack: item.default_pack,
    updated_at: now,
  }));

  const recipes: StoredRecipe[] = SEED_RECIPES.map((r) => ({
    id: nextId++,
    slug: r.slug,
    title: r.title,
    cuisine: r.cuisine,
    meal_types: [...r.meal_types],
    dietary_tags: [...r.dietary_tags],
    appliances_needed: [...r.appliances_needed],
    prep_minutes: r.prep_minutes,
    cook_minutes: r.cook_minutes,
    servings: r.servings,
    protein_grams: r.protein_grams,
    calories: r.calories,
    dish_role: r.dish_role ?? 'main',
    is_favorite: false,
    ingredients: r.ingredients.map((i) => ({ ...i })),
    steps: r.steps.map((s) => ({ ...s })),
    prep_tasks: r.prep_tasks.map((p) => ({
      title: p.title,
      category: (p.category as PrepCategory) || 'Chopping',
      leadTime: p.leadTime,
      storageNote: p.storageNote,
    })),
  }));

  const mealPlanSlots: StoredSlot[] = [];
  for (const day of DAYS_OF_WEEK) {
    for (const meal of MEAL_TYPES) {
      mealPlanSlots.push({
        id: nextId++,
        day_of_week: day,
        meal_type: meal,
        recipe_id: null,
        custom_title: null,
        is_locked: false,
        is_cooked: false,
        dishes: [],
      });
    }
  }

  const ws: GuestWorkspace = {
    version: 1,
    nextId,
    pantryItems,
    recipes,
    profile: { ...DEFAULT_PROFILE, updated_at: now },
    mealPlanSlots,
    checklistItems: [],
    prepTasks: [],
    householdTasks: [],
    shopLabels: { ...DEFAULT_SHOP_LABELS },
    chatMessages: [],
    reminderSettings: { ...DEFAULT_REMINDER_SETTINGS },
  };

  saveWorkspace(ws);
  return ws;
}

function computePantrySummary(items: PantryItem[]): PantrySummary {
  const summary: PantrySummary = { total: items.length, plenty: 0, low: 0, out: 0, useSoon: 0 };
  for (const item of items) {
    if (item.status === 'plenty') summary.plenty += 1;
    else if (item.status === 'low') summary.low += 1;
    else summary.out += 1;
    if (item.use_soon && item.status !== 'out') summary.useSoon += 1;
  }
  return summary;
}

function scoreRecipeAgainstPantry(recipe: StoredRecipe, pantryItems: PantryItem[]): RecipeSuggestion {
  const pantryMap = new Map<string, PantryItem>();
  for (const p of pantryItems) {
    pantryMap.set(normalizeName(p.normalized_name || p.name), p);
    pantryMap.set(normalizeName(p.name), p);
  }

  const matched: RecipeIngredient[] = [];
  const low: RecipeIngredient[] = [];
  const missing: RecipeIngredient[] = [];
  let useSoonHits = 0;

  const nonOptional = recipe.ingredients.filter((i) => !i.optional);
  for (const ing of recipe.ingredients) {
    const key = normalizeName(ing.normalizedName || ing.name);
    const p = pantryMap.get(key);
    if (!p || p.status === 'out') {
      if (!ing.optional) missing.push(ing);
    } else if (p.status === 'low') {
      low.push(ing);
      if (p.use_soon) useSoonHits += 1;
    } else {
      matched.push(ing);
      if (p.use_soon) useSoonHits += 1;
    }
  }

  const denom = Math.max(1, nonOptional.length);
  const availCount = nonOptional.length - missing.length;
  const matchPercent = Math.round((availCount / denom) * 100);
  const canCookNow = missing.length === 0;

  return {
    id: recipe.id,
    slug: recipe.slug,
    title: recipe.title,
    cuisine: recipe.cuisine,
    meal_types: recipe.meal_types,
    dietary_tags: recipe.dietary_tags,
    appliances_needed: recipe.appliances_needed,
    prep_minutes: recipe.prep_minutes,
    cook_minutes: recipe.cook_minutes,
    servings: recipe.servings,
    protein_grams: recipe.protein_grams,
    calories: recipe.calories,
    dish_role: recipe.dish_role,
    is_favorite: recipe.is_favorite,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    prep_tasks: recipe.prep_tasks,
    matchPercent,
    matchedCount: availCount,
    totalRequired: nonOptional.length,
    canCookNow,
    usesPerishableCount: useSoonHits,
    matchedIngredients: matched,
    lowIngredients: low,
    missingIngredients: missing,
  };
}

function getSuggestionRankScore(r: RecipeSuggestion): number {
  return r.matchPercent + r.usesPerishableCount * 12 + (r.canCookNow ? 20 : 0);
}

function hydrateSlot(slot: StoredSlot, recipeMap: Map<number, RecipeSuggestion>): MealPlanSlotWithRecipe {
  const dishes: MealPlanDish[] = slot.dishes.map((d) => ({
    id: d.id,
    slot_id: d.slot_id,
    recipe_id: d.recipe_id,
    custom_title: d.custom_title,
    is_cooked: d.is_cooked,
    position: d.position,
    recipe: d.recipe_id !== null ? (recipeMap.get(d.recipe_id) ?? null) : null,
  }));

  const primaryRecipe =
    slot.recipe_id !== null
      ? (recipeMap.get(slot.recipe_id) ?? null)
      : (dishes[0]?.recipe ?? null);

  return {
    id: slot.id,
    day_of_week: slot.day_of_week,
    meal_type: slot.meal_type,
    recipe_id: slot.recipe_id,
    custom_title: slot.custom_title,
    is_locked: slot.is_locked,
    is_cooked: slot.is_cooked,
    recipe: primaryRecipe,
    dishes,
  };
}

function buildChecklistResponse(ws: GuestWorkspace, bucket?: string): ChecklistResponse {
  const filtered =
    bucket && bucket !== 'All Shops'
      ? ws.checklistItems.filter((i) => i.shop_bucket === bucket)
      : ws.checklistItems;

  const byBucket = {} as ChecklistResponse['totals']['byBucket'];
  for (const b of SHOP_BUCKETS) {
    byBucket[b] = { count: 0, inr: 0 };
  }

  let totalInr = 0;
  let remainingInr = 0;
  let checkedCount = 0;

  for (const item of ws.checklistItems) {
    const entry = byBucket[item.shop_bucket] ?? { count: 0, inr: 0 };
    entry.count += 1;
    entry.inr += item.estimated_inr || 0;
    if (item.is_checked) {
      checkedCount += 1;
    } else {
      remainingInr += item.estimated_inr || 0;
    }
    totalInr += item.estimated_inr || 0;
    byBucket[item.shop_bucket] = entry;
  }

  return {
    items: filtered,
    totals: {
      totalCount: ws.checklistItems.length,
      checkedCount,
      totalInr,
      remainingInr,
      byBucket,
    },
  };
}

function computeNextRecurrenceDate(currentDate: string | null, recurrence: TaskRecurrence): string {
  const base = currentDate && /^\d{4}-\d{2}-\d{2}$/.test(currentDate) ? currentDate : getLocalDateIso();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (recurrence === 'daily') dt.setDate(dt.getDate() + 1);
  else if (recurrence === 'weekly') dt.setDate(dt.getDate() + 7);
  else if (recurrence === 'monthly') dt.setMonth(dt.getMonth() + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export const localGuestStore = {
  async exportBackupJson(): Promise<string> {
    const ws = await ensureGuestWorkspace();
    return JSON.stringify(ws, null, 2);
  },

  async importBackupJson(raw: string): Promise<GuestWorkspace> {
    const parsed = JSON.parse(raw) as Partial<GuestWorkspace>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.pantryItems) || !Array.isArray(parsed.recipes)) {
      throw new Error('Invalid OneStopMealPrep backup file.');
    }
    const base = await ensureGuestWorkspace();
    const merged: GuestWorkspace = {
      ...base,
      ...parsed,
      version: 1,
    };
    saveWorkspace(merged);
    return merged;
  },

  async getBootstrap(): Promise<BootstrapPayload> {
    const ws = await ensureGuestWorkspace();
    const suggestions = ws.recipes.map((r) => scoreRecipeAgainstPantry(r, ws.pantryItems));
    const recipeMap = new Map(suggestions.map((r) => [r.id, r]));
    return {
      activeHouseholdId: GUEST_HOUSEHOLD.id,
      households: [GUEST_HOUSEHOLD],
      pantry: {
        items: ws.pantryItems,
        summary: computePantrySummary(ws.pantryItems),
      },
      suggestions,
      profile: ws.profile,
      mealPlan: ws.mealPlanSlots.map((s) => hydrateSlot(s, recipeMap)),
      checklist: buildChecklistResponse(ws),
      prep: ws.prepTasks,
      tasks: ws.householdTasks,
      reminderSettings: ws.reminderSettings,
      settings: {
        hasGeminiKey: false,
        source: 'none',
        model: 'offline-smart',
        shopLabels: ws.shopLabels,
      },
    };
  },

  async getPantry(params?: { category?: string; status?: string; search?: string }): Promise<PantryListResponse> {
    const ws = await ensureGuestWorkspace();
    let items = ws.pantryItems;
    if (params?.category && params.category !== 'All') {
      items = items.filter((i) => i.category === params.category);
    }
    if (params?.status && params.status !== 'all') {
      if (params.status === 'use_soon') items = items.filter((i) => i.use_soon && i.status !== 'out');
      else items = items.filter((i) => i.status === params.status);
    }
    if (params?.search) {
      const q = params.search.trim().toLowerCase();
      items = items.filter((i) => i.name.toLowerCase().includes(q));
    }
    return { items, summary: computePantrySummary(ws.pantryItems) };
  },

  async upsertPantryItem(body: UpsertPantryInput): Promise<{ item: PantryItem }> {
    const ws = await ensureGuestWorkspace();
    const norm = normalizeName(body.name);
    const ALIAS_MAP: Record<string, string> = {
      tomato: 'tamatar', thakkali: 'tamatar',
      onion: 'pyaz', 'red onion': 'pyaz', vengayam: 'pyaz',
      potato: 'aloo', urulaikizhangu: 'aloo',
      spinach: 'palak', keerai: 'palak',
      coriander: 'dhania', kothamalli: 'dhania',
      curd: 'dahi', yogurt: 'dahi', thayir: 'dahi',
      milk: 'doodh', paal: 'doodh',
      garlic: 'lehsun', poondu: 'lehsun',
      ginger: 'adrak', inji: 'adrak',
      lemon: 'nimbu', elumichai: 'nimbu',
      okra: 'bhindi', vendakkai: 'bhindi',
      peas: 'matar', pattani: 'matar',
    };
    const canonicalNorm = ALIAS_MAP[norm] ?? norm;
    const now = new Date().toISOString();
    const existing =
      ws.pantryItems.find(
        (i) =>
          normalizeName(i.normalized_name) === canonicalNorm ||
          normalizeName(i.normalized_name) === norm ||
          normalizeName(i.name) === norm ||
          normalizeName(i.name.replace(/\([^)]*\)/g, '')) === norm,
      ) ??
      (norm.length >= 4
        ? ws.pantryItems.find((i) => normalizeName(i.name).includes(norm))
        : undefined);
    if (existing) {
      existing.status = body.status ?? existing.status;
      if (body.quantity_label !== undefined && body.quantity_label !== '') {
        existing.quantity_label = body.quantity_label;
      }
      if (body.is_perishable !== undefined) existing.is_perishable = body.is_perishable;
      if (body.use_soon !== undefined) existing.use_soon = body.use_soon;
      if (body.estimated_inr !== undefined) existing.estimated_inr = body.estimated_inr;
      if (body.default_pack !== undefined) existing.default_pack = body.default_pack;
      existing.updated_at = now;
      saveWorkspace(ws);
      return { item: existing };
    }
    const created: PantryItem = {
      id: ws.nextId++,
      name: body.name.trim(),
      normalized_name: canonicalNorm,
      category: body.category,
      shop_bucket: body.shop_bucket,
      status: body.status ?? 'plenty',
      quantity_label: body.quantity_label ?? '',
      is_perishable: Boolean(body.is_perishable),
      use_soon: Boolean(body.use_soon),
      is_masala_staple: false,
      estimated_inr: body.estimated_inr ?? 40,
      default_pack: body.default_pack ?? (body.quantity_label || '1 pack'),
      updated_at: now,
    };
    ws.pantryItems.push(created);
    saveWorkspace(ws);
    return { item: created };
  },

  async bulkUploadPantry(body: {
    items: UpsertPantryInput[];
    mode?: 'upsert' | 'skip_duplicates';
  }): Promise<{ createdCount: number; updatedCount: number; skippedCount: number }> {
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const ws = await ensureGuestWorkspace();
    for (const item of body.items) {
      const norm = normalizeName(item.name);
      const exists = ws.pantryItems.find((i) => normalizeName(i.normalized_name || i.name) === norm);
      if (exists && body.mode === 'skip_duplicates') {
        skippedCount += 1;
        continue;
      }
      await this.upsertPantryItem(item);
      if (exists) updatedCount += 1;
      else createdCount += 1;
    }
    return { createdCount, updatedCount, skippedCount };
  },

  async updatePantryItem(id: number, body: PatchPantryInput): Promise<{ item: PantryItem }> {
    const ws = await ensureGuestWorkspace();
    const item = ws.pantryItems.find((i) => i.id === id);
    if (!item) throw new Error('Pantry item not found');
    Object.assign(item, body, { updated_at: new Date().toISOString() });
    saveWorkspace(ws);
    return { item };
  },

  async deletePantryItem(id: number): Promise<{ deleted: true; id: number }> {
    const ws = await ensureGuestWorkspace();
    ws.pantryItems = ws.pantryItems.filter((i) => i.id !== id);
    saveWorkspace(ws);
    return { deleted: true, id };
  },

  async bulkDeletePantry(ids: number[]): Promise<{ deletedCount: number }> {
    const ws = await ensureGuestWorkspace();
    const idSet = new Set(ids);
    const before = ws.pantryItems.length;
    ws.pantryItems = ws.pantryItems.filter((i) => !idSet.has(i.id));
    saveWorkspace(ws);
    return { deletedCount: before - ws.pantryItems.length };
  },

  async stockMasalaDabba(): Promise<{ updatedCount: number; items: PantryItem[] }> {
    const ws = await ensureGuestWorkspace();
    const { MASALA_DABBA_STAPLES } = await import('./guestSeedData');
    let updatedCount = 0;
    const touched: PantryItem[] = [];
    for (const staple of MASALA_DABBA_STAPLES) {
      const existing = ws.pantryItems.find((i) => normalizeName(i.normalized_name || i.name) === normalizeName(staple.normalized_name));
      if (existing) {
        if (existing.status !== 'plenty') {
          existing.status = 'plenty';
          existing.updated_at = new Date().toISOString();
          updatedCount += 1;
        }
        touched.push(existing);
      } else {
        const res = await this.upsertPantryItem({
          name: staple.name,
          category: 'Masala Dabba & Oils',
          shop_bucket: 'Kirana',
          status: 'plenty',
          quantity_label: '100g',
          is_perishable: false,
          estimated_inr: 45,
        });
        updatedCount += 1;
        touched.push(res.item);
      }
    }
    saveWorkspace(ws);
    return { updatedCount, items: touched };
  },

  async getPantryCatalog(): Promise<{ items: UpsertPantryInput[] }> {
    const { SEED_PANTRY_ITEMS } = await import('./guestSeedData');
    return {
      items: SEED_PANTRY_ITEMS.map((i) => ({
        name: i.name,
        category: i.category,
        shop_bucket: i.shop_bucket,
        status: i.status,
        quantity_label: i.quantity_label,
        is_perishable: Boolean(i.is_perishable),
        use_soon: Boolean(i.use_soon),
        estimated_inr: i.estimated_inr,
        default_pack: i.default_pack,
      })),
    };
  },

  async getRecipeSuggestions(params?: {
    filter?: string;
    cuisine?: string;
    mealType?: string;
    search?: string;
  }): Promise<{ suggestions: RecipeSuggestion[] }> {
    const ws = await ensureGuestWorkspace();
    let list = ws.recipes.map((r) => scoreRecipeAgainstPantry(r, ws.pantryItems));
    if (params?.cuisine && params.cuisine !== 'All') {
      list = list.filter((r) => r.cuisine === params.cuisine);
    }
    if (params?.mealType && params.mealType !== 'all') {
      list = list.filter((r) => r.meal_types.includes(params.mealType!));
    }
    if (params?.filter === 'ready') list = list.filter((r) => r.canCookNow);
    else if (params?.filter === 'quick') list = list.filter((r) => r.prep_minutes + r.cook_minutes <= 20);
    else if (params?.filter === 'favorites') list = list.filter((r) => r.is_favorite);
    if (params?.search) {
      const q = params.search.trim().toLowerCase();
      list = list.filter((r) => r.title.toLowerCase().includes(q));
    }
    list.sort((a, b) => getSuggestionRankScore(b) - getSuggestionRankScore(a));
    return { suggestions: list };
  },

  async getRecipeById(id: number): Promise<{ recipe: RecipeSuggestion }> {
    const ws = await ensureGuestWorkspace();
    const r = ws.recipes.find((rec) => rec.id === id);
    if (!r) throw new Error('Recipe not found');
    return { recipe: scoreRecipeAgainstPantry(r, ws.pantryItems) };
  },

  async createRecipe(body: CreateRecipeInput): Promise<{ recipe: RecipeSuggestion }> {
    const ws = await ensureGuestWorkspace();
    const created: StoredRecipe = {
      id: ws.nextId++,
      slug: normalizeName(body.title).replace(/\s+/g, '-') + '-' + ws.nextId,
      title: body.title.trim(),
      cuisine: body.cuisine ?? 'Indian',
      meal_types: body.meal_types ?? ['lunch'],
      dietary_tags: body.dietary_tags ?? ['Vegetarian'],
      appliances_needed: body.appliances_needed ?? ['Gas Stove'],
      prep_minutes: body.prep_minutes ?? 10,
      cook_minutes: body.cook_minutes ?? 15,
      servings: body.servings ?? 2,
      protein_grams: body.protein_grams ?? 10,
      calories: body.calories ?? 280,
      dish_role: 'main',
      is_favorite: false,
      ingredients: (body.ingredients ?? []).map((i) => ({
        name: i.name,
        normalizedName: normalizeName(i.normalizedName || i.name),
        amount: i.amount ?? 1,
        unit: i.unit ?? 'unit',
        metricAmount: i.metricAmount ?? i.amount ?? 1,
        metricUnit: i.metricUnit ?? i.unit ?? 'unit',
        category: (i.category as PantryCategory) ?? 'Sabzi & Herbs',
        shopBucket: (i.shopBucket as ShopBucket) ?? 'Kirana',
        packSize: i.packSize ?? '1 pack',
        estimatedInr: i.estimatedInr ?? 40,
        optional: Boolean(i.optional),
      })),
      steps: (body.steps ?? []).map((s, idx) => ({
        order: idx + 1,
        instruction: s.instruction,
        timerSeconds: s.timerSeconds,
        timerLabel: s.timerLabel,
      })),
      prep_tasks: (body.prep_tasks ?? []).map((p) => ({
        title: p.title,
        category: (p.category as PrepCategory) || 'Chopping',
        leadTime: p.leadTime ?? 'Morning / Tiffin Prep',
        storageNote: p.storageNote ?? '',
      })),
    };
    ws.recipes.push(created);
    saveWorkspace(ws);
    return { recipe: scoreRecipeAgainstPantry(created, ws.pantryItems) };
  },

  async updateRecipe(id: number, body: Partial<CreateRecipeInput>): Promise<{ recipe: RecipeSuggestion }> {
    const ws = await ensureGuestWorkspace();
    const r = ws.recipes.find((rec) => rec.id === id);
    if (!r) throw new Error('Recipe not found');
    if (body.title !== undefined) r.title = body.title.trim();
    if (body.cuisine !== undefined) r.cuisine = body.cuisine;
    if (body.meal_types !== undefined) r.meal_types = body.meal_types;
    if (body.dietary_tags !== undefined) r.dietary_tags = body.dietary_tags;
    if (body.appliances_needed !== undefined) r.appliances_needed = body.appliances_needed;
    if (body.prep_minutes !== undefined) r.prep_minutes = body.prep_minutes;
    if (body.cook_minutes !== undefined) r.cook_minutes = body.cook_minutes;
    if (body.servings !== undefined) r.servings = body.servings;
    if (body.protein_grams !== undefined) r.protein_grams = body.protein_grams;
    if (body.calories !== undefined) r.calories = body.calories;
    if (body.ingredients !== undefined) {
      r.ingredients = body.ingredients.map((i) => ({
        name: i.name,
        normalizedName: normalizeName(i.normalizedName || i.name),
        amount: i.amount ?? 1,
        unit: i.unit ?? 'unit',
        metricAmount: i.metricAmount ?? i.amount ?? 1,
        metricUnit: i.metricUnit ?? i.unit ?? 'unit',
        category: (i.category as PantryCategory) ?? 'Sabzi & Herbs',
        shopBucket: (i.shopBucket as ShopBucket) ?? 'Kirana',
        packSize: i.packSize ?? '1 pack',
        estimatedInr: i.estimatedInr ?? 40,
        optional: Boolean(i.optional),
      }));
    }
    if (body.steps !== undefined) {
      r.steps = body.steps.map((s, idx) => ({
        order: idx + 1,
        instruction: s.instruction,
        timerSeconds: s.timerSeconds,
        timerLabel: s.timerLabel,
      }));
    }
    saveWorkspace(ws);
    return { recipe: scoreRecipeAgainstPantry(r, ws.pantryItems) };
  },

  async deleteRecipe(id: number): Promise<{ deleted: true; id: number }> {
    const ws = await ensureGuestWorkspace();
    ws.recipes = ws.recipes.filter((r) => r.id !== id);
    saveWorkspace(ws);
    return { deleted: true, id };
  },

  async bulkUploadRecipes(body: {
    recipes: CreateRecipeInput[];
    mode?: 'upsert' | 'skip_duplicates';
  }): Promise<{ createdCount: number; updatedCount: number; skippedCount: number }> {
    let createdCount = 0;
    let skippedCount = 0;
    const ws = await ensureGuestWorkspace();
    for (const r of body.recipes) {
      const exists = ws.recipes.find((ex) => ex.title.toLowerCase() === r.title.trim().toLowerCase());
      if (exists) {
        skippedCount += 1;
        continue;
      }
      await this.createRecipe(r);
      createdCount += 1;
    }
    return { createdCount, updatedCount: 0, skippedCount };
  },

  async bulkDeleteRecipes(ids: number[]): Promise<{ deletedCount: number }> {
    const ws = await ensureGuestWorkspace();
    const idSet = new Set(ids);
    const before = ws.recipes.length;
    ws.recipes = ws.recipes.filter((r) => !idSet.has(r.id));
    saveWorkspace(ws);
    return { deletedCount: before - ws.recipes.length };
  },

  async toggleFavoriteRecipe(id: number): Promise<{ recipe: RecipeSuggestion; is_favorite: boolean }> {
    const ws = await ensureGuestWorkspace();
    const r = ws.recipes.find((rec) => rec.id === id);
    if (!r) throw new Error('Recipe not found');
    r.is_favorite = !r.is_favorite;
    saveWorkspace(ws);
    return { recipe: scoreRecipeAgainstPantry(r, ws.pantryItems), is_favorite: r.is_favorite };
  },

  async markRecipeCooked(id: number, payload: MarkRecipeCookedInput = {}): Promise<{ updatedPantry: PantryItem[] }> {
    const ws = await ensureGuestWorkspace();
    const r = ws.recipes.find((rec) => rec.id === id);
    if (!r) throw new Error('Recipe not found');
    const now = new Date().toISOString();
    const updated: PantryItem[] = [];
    if (payload.markLowIds?.length || payload.markOutIds?.length) {
      const lowSet = new Set(payload.markLowIds ?? []);
      const outSet = new Set(payload.markOutIds ?? []);
      for (const item of ws.pantryItems) {
        if (outSet.has(item.id)) {
          item.status = 'out';
          item.use_soon = false;
          item.updated_at = now;
          updated.push(item);
        } else if (lowSet.has(item.id)) {
          item.status = 'low';
          item.updated_at = now;
          updated.push(item);
        }
      }
    } else {
      let softened = 0;
      for (const ing of r.ingredients) {
        if (softened >= 2) break;
        const p = ws.pantryItems.find(
          (i) => normalizeName(i.normalized_name || i.name) === normalizeName(ing.normalizedName || ing.name),
        );
        if (p && p.is_perishable && p.status === 'plenty') {
          p.status = 'low';
          p.updated_at = now;
          updated.push(p);
          softened += 1;
        }
      }
    }
    saveWorkspace(ws);
    return { updatedPantry: updated };
  },

  async getProfile(): Promise<{ profile: KitchenProfile }> {
    const ws = await ensureGuestWorkspace();
    return { profile: ws.profile };
  },

  async updateProfile(body: UpdateKitchenProfileInput): Promise<{ profile: KitchenProfile }> {
    const ws = await ensureGuestWorkspace();
    ws.profile = { ...ws.profile, ...body, updated_at: new Date().toISOString() };
    saveWorkspace(ws);
    return { profile: ws.profile };
  },

  async getMealPlan(): Promise<{ slots: MealPlanSlotWithRecipe[] }> {
    const ws = await ensureGuestWorkspace();
    const suggestions = ws.recipes.map((r) => scoreRecipeAgainstPantry(r, ws.pantryItems));
    const recipeMap = new Map(suggestions.map((r) => [r.id, r]));
    return { slots: ws.mealPlanSlots.map((s) => hydrateSlot(s, recipeMap)) };
  },

  async generateMealPlan(options: {
    respectLocked?: boolean;
    days?: DayOfWeek[];
    mealTypes?: MealType[];
  } = {}): Promise<{ slots: MealPlanSlotWithRecipe[] }> {
    const ws = await ensureGuestWorkspace();
    const targetDays = new Set(options.days && options.days.length > 0 ? options.days : ws.profile.cooking_days);
    const targetMeals = new Set(options.mealTypes && options.mealTypes.length > 0 ? options.mealTypes : MEAL_TYPES);
    const quickDays = new Set(ws.profile.quick_cook_days ?? []);
    const respectLocked = options.respectLocked !== false;

    const scored = ws.recipes
      .filter((r) => r.dish_role !== 'side')
      .map((r) => scoreRecipeAgainstPantry(r, ws.pantryItems))
      .sort((a, b) => getSuggestionRankScore(b) - getSuggestionRankScore(a));

    const usedRecently = new Set<number>();

    for (const slot of ws.mealPlanSlots) {
      if (!targetDays.has(slot.day_of_week) || !targetMeals.has(slot.meal_type)) continue;
      if (respectLocked && slot.is_locked) continue;

      const isQuickDay = quickDays.has(slot.day_of_week);
      const candidates = scored.filter(
        (r) =>
          r.meal_types.includes(slot.meal_type) &&
          (!isQuickDay || r.prep_minutes + r.cook_minutes <= 25),
      );
      const pool = candidates.length > 0 ? candidates : scored.filter((r) => r.meal_types.includes(slot.meal_type));
      const freshPool = pool.filter((r) => !usedRecently.has(r.id));
      const pickFrom = freshPool.length > 0 ? freshPool : pool;
      if (pickFrom.length === 0) continue;

      const pick = pickFrom[Math.floor(Math.random() * Math.min(8, pickFrom.length))];
      usedRecently.add(pick.id);
      slot.recipe_id = pick.id;
      slot.custom_title = null;
      slot.is_cooked = false;
      slot.dishes = [
        {
          id: ws.nextId++,
          slot_id: slot.id,
          recipe_id: pick.id,
          custom_title: null,
          is_cooked: false,
          position: 0,
        },
      ];
    }

    saveWorkspace(ws);
    return this.getMealPlan();
  },

  async updateMealPlanSlot(body: UpdateMealPlanSlotInput): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const ws = await ensureGuestWorkspace();
    const slot = ws.mealPlanSlots.find(
      (s) => s.day_of_week === body.day_of_week && s.meal_type === body.meal_type,
    );
    if (!slot) throw new Error('Meal plan slot not found');

    if (body.is_locked !== undefined) slot.is_locked = body.is_locked;
    if (body.is_cooked !== undefined) slot.is_cooked = body.is_cooked;
    if (body.recipe_id !== undefined || body.custom_title !== undefined) {
      const nextRecipeId = body.recipe_id !== undefined ? body.recipe_id : slot.recipe_id;
      const nextCustom = body.custom_title !== undefined ? body.custom_title : slot.custom_title;
      slot.recipe_id = nextRecipeId;
      slot.custom_title = nextCustom;
      if (nextRecipeId === null && !nextCustom) {
        slot.dishes = [];
      } else {
        slot.dishes = [
          {
            id: slot.dishes[0]?.id ?? ws.nextId++,
            slot_id: slot.id,
            recipe_id: nextRecipeId,
            custom_title: nextCustom,
            is_cooked: slot.is_cooked,
            position: 0,
          },
        ];
      }
    }
    saveWorkspace(ws);
    const { slots } = await this.getMealPlan();
    return { slot: slots.find((s) => s.id === slot.id)! };
  },

  async addDishToMealPlanSlot(body: {
    day_of_week: DayOfWeek;
    meal_type: MealType;
    recipe_id?: number | null;
    custom_title?: string | null;
  }): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const ws = await ensureGuestWorkspace();
    const slot = ws.mealPlanSlots.find(
      (s) => s.day_of_week === body.day_of_week && s.meal_type === body.meal_type,
    );
    if (!slot) throw new Error('Meal plan slot not found');
    const dish: StoredDish = {
      id: ws.nextId++,
      slot_id: slot.id,
      recipe_id: body.recipe_id ?? null,
      custom_title: body.custom_title ?? null,
      is_cooked: false,
      position: slot.dishes.length,
    };
    slot.dishes.push(dish);
    if (slot.dishes.length === 1) {
      slot.recipe_id = dish.recipe_id;
      slot.custom_title = dish.custom_title;
    }
    saveWorkspace(ws);
    const { slots } = await this.getMealPlan();
    return { slot: slots.find((s) => s.id === slot.id)! };
  },

  async updateMealPlanDish(
    dishId: number,
    body: { recipe_id?: number | null; custom_title?: string | null; is_cooked?: boolean },
  ): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const ws = await ensureGuestWorkspace();
    const slot = ws.mealPlanSlots.find((s) => s.dishes.some((d) => d.id === dishId));
    if (!slot) throw new Error('Dish not found');
    const dish = slot.dishes.find((d) => d.id === dishId)!;
    if (body.recipe_id !== undefined) dish.recipe_id = body.recipe_id;
    if (body.custom_title !== undefined) dish.custom_title = body.custom_title;
    if (body.is_cooked !== undefined) dish.is_cooked = body.is_cooked;
    if (slot.dishes[0]?.id === dishId) {
      slot.recipe_id = dish.recipe_id;
      slot.custom_title = dish.custom_title;
      slot.is_cooked = dish.is_cooked;
    }
    saveWorkspace(ws);
    const { slots } = await this.getMealPlan();
    return { slot: slots.find((s) => s.id === slot.id)! };
  },

  async removeMealPlanDish(dishId: number): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const ws = await ensureGuestWorkspace();
    const slot = ws.mealPlanSlots.find((s) => s.dishes.some((d) => d.id === dishId));
    if (!slot) throw new Error('Dish not found');
    slot.dishes = slot.dishes.filter((d) => d.id !== dishId);
    slot.recipe_id = slot.dishes[0]?.recipe_id ?? null;
    slot.custom_title = slot.dishes[0]?.custom_title ?? null;
    saveWorkspace(ws);
    const { slots } = await this.getMealPlan();
    return { slot: slots.find((s) => s.id === slot.id)! };
  },

  async getChecklist(bucket?: string): Promise<ChecklistResponse> {
    const ws = await ensureGuestWorkspace();
    return buildChecklistResponse(ws, bucket);
  },

  async addChecklistItem(body: AddChecklistItemInput): Promise<{ item: ChecklistItem }> {
    const ws = await ensureGuestWorkspace();
    const norm = normalizeName(body.ingredient_name);
    const existing = ws.checklistItems.find((i) => i.normalized_name === norm);
    if (existing) {
      existing.is_checked = false;
      if (body.pack_label) existing.pack_label = body.pack_label;
      if (body.estimated_inr !== undefined) existing.estimated_inr = body.estimated_inr;
      saveWorkspace(ws);
      return { item: existing };
    }
    const created: ChecklistItem = {
      id: ws.nextId++,
      ingredient_name: body.ingredient_name.trim(),
      search_name: body.ingredient_name.replace(/\([^)]*\)/g, '').trim(),
      normalized_name: norm,
      item_type: body.item_type ?? 'grocery',
      brand: body.brand ?? '',
      shop_bucket: body.shop_bucket ?? 'Kirana',
      pack_label: body.pack_label ?? '1 pack',
      estimated_inr: body.estimated_inr ?? 40,
      is_checked: false,
      source: body.source ?? 'manual',
      created_at: new Date().toISOString(),
    };
    ws.checklistItems.push(created);
    saveWorkspace(ws);
    return { item: created };
  },

  async updateChecklistItem(id: number, body: UpdateChecklistItemInput): Promise<{ item: ChecklistItem }> {
    const ws = await ensureGuestWorkspace();
    const item = ws.checklistItems.find((i) => i.id === id);
    if (!item) throw new Error('Checklist item not found');
    Object.assign(item, body);
    saveWorkspace(ws);
    return { item };
  },

  async deleteChecklistItem(id: number): Promise<{ deleted: true; id: number }> {
    const ws = await ensureGuestWorkspace();
    ws.checklistItems = ws.checklistItems.filter((i) => i.id !== id);
    saveWorkspace(ws);
    return { deleted: true, id };
  },

  async bulkDeleteChecklist(ids: number[]): Promise<{ deletedCount: number }> {
    const ws = await ensureGuestWorkspace();
    const idSet = new Set(ids);
    const before = ws.checklistItems.length;
    ws.checklistItems = ws.checklistItems.filter((i) => !idSet.has(i.id));
    saveWorkspace(ws);
    return { deletedCount: before - ws.checklistItems.length };
  },

  async toggleAllChecklistItems(body: {
    is_checked: boolean;
    shop_bucket?: ShopBucket;
    item_type?: ChecklistItemType;
  }): Promise<{ updatedCount: number }> {
    const ws = await ensureGuestWorkspace();
    let updatedCount = 0;
    for (const item of ws.checklistItems) {
      if (body.shop_bucket && item.shop_bucket !== body.shop_bucket) continue;
      if (body.item_type && item.item_type !== body.item_type) continue;
      item.is_checked = body.is_checked;
      updatedCount += 1;
    }
    saveWorkspace(ws);
    return { updatedCount };
  },

  async syncChecklist(): Promise<{ addedCount: number; items: ChecklistItem[] }> {
    const ws = await ensureGuestWorkspace();
    const recipeMap = new Map(ws.recipes.map((r) => [r.id, r]));
    const pantryMap = new Map(ws.pantryItems.map((p) => [normalizeName(p.normalized_name || p.name), p]));
    const existingSet = new Set(ws.checklistItems.map((i) => i.normalized_name));
    let addedCount = 0;

    for (const slot of ws.mealPlanSlots) {
      const recipeIds = slot.dishes.length > 0 ? slot.dishes.map((d) => d.recipe_id) : [slot.recipe_id];
      for (const rid of recipeIds) {
        if (!rid) continue;
        const r = recipeMap.get(rid);
        if (!r) continue;
        for (const ing of r.ingredients) {
          if (ing.optional) continue;
          const norm = normalizeName(ing.normalizedName || ing.name);
          const p = pantryMap.get(norm);
          if (!p || p.status !== 'plenty') {
            if (!existingSet.has(norm)) {
              await this.addChecklistItem({
                ingredient_name: ing.name,
                item_type: 'grocery',
                shop_bucket: ing.shopBucket ?? 'Kirana',
                pack_label: ing.packSize ?? '1 pack',
                estimated_inr: ing.estimatedInr ?? 40,
                source: 'meal_plan',
              });
              existingSet.add(norm);
              addedCount += 1;
            }
          }
        }
      }
    }

    for (const p of ws.pantryItems) {
      if (p.status === 'low' || p.status === 'out') {
        const norm = normalizeName(p.normalized_name || p.name);
        if (!existingSet.has(norm)) {
          await this.addChecklistItem({
            ingredient_name: p.name,
            item_type: 'grocery',
            shop_bucket: p.shop_bucket,
            pack_label: p.default_pack || p.quantity_label || '1 pack',
            estimated_inr: p.estimated_inr || 40,
            source: 'pantry_low',
          });
          existingSet.add(norm);
          addedCount += 1;
        }
      }
    }

    const updatedWs = await ensureGuestWorkspace();
    return { addedCount, items: updatedWs.checklistItems };
  },

  async completeChecklistPurchase(): Promise<{ restockedCount: number; clearedCount: number; items: ChecklistItem[] }> {
    const ws = await ensureGuestWorkspace();
    const checked = ws.checklistItems.filter((i) => i.is_checked);
    let restockedCount = 0;
    const now = new Date().toISOString();
    for (const item of checked) {
      if (item.item_type === 'grocery') {
        const p = ws.pantryItems.find((pi) => normalizeName(pi.normalized_name || pi.name) === item.normalized_name);
        if (p) {
          p.status = 'plenty';
          p.use_soon = false;
          p.updated_at = now;
        } else {
          ws.pantryItems.push({
            id: ws.nextId++,
            name: item.ingredient_name,
            normalized_name: item.normalized_name,
            category: 'Kirana & Grains',
            shop_bucket: item.shop_bucket,
            status: 'plenty',
            quantity_label: item.pack_label,
            is_perishable: item.shop_bucket === 'Sabzi Mandi' || item.shop_bucket === 'Dairy',
            use_soon: false,
            is_masala_staple: false,
            estimated_inr: item.estimated_inr,
            default_pack: item.pack_label,
            updated_at: now,
          });
        }
        restockedCount += 1;
      }
    }
    ws.checklistItems = ws.checklistItems.filter((i) => !i.is_checked);
    saveWorkspace(ws);
    return { restockedCount, clearedCount: checked.length, items: ws.checklistItems };
  },

  async getChecklistWhatsAppText(): Promise<{ text: string }> {
    const ws = await ensureGuestWorkspace();
    const unchecked = ws.checklistItems.filter((i) => !i.is_checked);
    if (unchecked.length === 0) return { text: 'Shopping checklist is empty!' };
    const lines: string[] = ['*OneStopMealPrep Shop List*', ''];
    for (const b of SHOP_BUCKETS) {
      const group = unchecked.filter((i) => i.shop_bucket === b);
      if (group.length === 0) continue;
      lines.push(`*${ws.shopLabels[b] || b}*`);
      for (const item of group) {
        lines.push(`• ${item.ingredient_name} (${item.pack_label}) ~₹${item.estimated_inr}`);
      }
      lines.push('');
    }
    const total = unchecked.reduce((acc, i) => acc + (i.estimated_inr || 0), 0);
    lines.push(`*Approx. Total:* ₹${total}`);
    return { text: lines.join('\n').trim() };
  },

  async getPrepTasks(): Promise<{ tasks: PrepTask[] }> {
    const ws = await ensureGuestWorkspace();
    return { tasks: ws.prepTasks };
  },

  async generatePrepTasks(): Promise<{ tasks: PrepTask[] }> {
    const ws = await ensureGuestWorkspace();
    const recipeMap = new Map(ws.recipes.map((r) => [r.id, r]));
    const doneMap = new Map(ws.prepTasks.map((t) => [normalizeName(t.title), t.is_done]));
    const grouped = new Map<string, PrepTask>();

    for (const slot of ws.mealPlanSlots) {
      const recipeIds = slot.dishes.length > 0 ? slot.dishes.map((d) => d.recipe_id) : [slot.recipe_id];
      for (const rid of recipeIds) {
        if (!rid) continue;
        const r = recipeMap.get(rid);
        if (!r) continue;
        for (const pt of r.prep_tasks) {
          const key = normalizeName(pt.title);
          const existing = grouped.get(key);
          if (existing) {
            if (!existing.linked_recipes.includes(r.title)) existing.linked_recipes.push(r.title);
          } else {
            grouped.set(key, {
              id: ws.nextId++,
              title: pt.title,
              category: pt.category,
              lead_time: pt.leadTime,
              storage_note: pt.storageNote,
              linked_recipes: [r.title],
              is_done: doneMap.get(key) ?? false,
            });
          }
        }
      }
    }

    ws.prepTasks = Array.from(grouped.values());
    saveWorkspace(ws);
    return { tasks: ws.prepTasks };
  },

  async updatePrepTask(id: number, is_done: boolean): Promise<{ task: PrepTask }> {
    const ws = await ensureGuestWorkspace();
    const t = ws.prepTasks.find((p) => p.id === id);
    if (!t) throw new Error('Prep task not found');
    t.is_done = is_done;
    saveWorkspace(ws);
    return { task: t };
  },

  async clearCompletedPrepTasks(): Promise<{ deletedCount: number }> {
    const ws = await ensureGuestWorkspace();
    const before = ws.prepTasks.length;
    ws.prepTasks = ws.prepTasks.filter((p) => !p.is_done);
    saveWorkspace(ws);
    return { deletedCount: before - ws.prepTasks.length };
  },

  async getTasks(): Promise<{ tasks: HouseholdTask[] }> {
    const ws = await ensureGuestWorkspace();
    return { tasks: ws.householdTasks };
  },

  async createTask(input: CreateHouseholdTaskInput): Promise<{ task: HouseholdTask }> {
    const ws = await ensureGuestWorkspace();
    const now = new Date().toISOString();
    const task: HouseholdTask = {
      id: ws.nextId++,
      title: input.title.trim(),
      category: input.category ?? 'Chores',
      due_date: input.due_date ?? null,
      due_time: input.due_time ?? null,
      recurrence: input.recurrence ?? 'none',
      notes: input.notes ?? '',
      assigned_to: input.assigned_to ?? null,
      assigned_to_name: input.assigned_to_name ?? null,
      is_done: false,
      completed_at: null,
      created_at: now,
    };
    ws.householdTasks.unshift(task);
    saveWorkspace(ws);
    return { task };
  },

  async updateTask(id: number, patch: UpdateHouseholdTaskInput): Promise<{ task: HouseholdTask; nextTask?: HouseholdTask | null }> {
    const ws = await ensureGuestWorkspace();
    const task = ws.householdTasks.find((t) => t.id === id);
    if (!task) throw new Error('Task not found');
    const wasDone = task.is_done;
    Object.assign(task, patch, {
      updated_at: new Date().toISOString(),
      ...(patch.is_done !== undefined
        ? { completed_at: patch.is_done ? new Date().toISOString() : null }
        : {}),
    });

    let nextTask: HouseholdTask | null = null;
    if (!wasDone && patch.is_done === true && task.recurrence !== 'none') {
      const created = await this.createTask({
        title: task.title,
        category: task.category,
        due_date: computeNextRecurrenceDate(task.due_date, task.recurrence),
        due_time: task.due_time,
        recurrence: task.recurrence,
        notes: task.notes,
        assigned_to: task.assigned_to,
        assigned_to_name: task.assigned_to_name,
      });
      nextTask = created.task;
    }

    saveWorkspace(ws);
    return { task, nextTask };
  },

  async deleteTask(id: number): Promise<{ deleted: true }> {
    const ws = await ensureGuestWorkspace();
    ws.householdTasks = ws.householdTasks.filter((t) => t.id !== id);
    saveWorkspace(ws);
    return { deleted: true };
  },

  async bulkDeleteTasks(ids: number[]): Promise<{ deletedCount: number }> {
    const ws = await ensureGuestWorkspace();
    const idSet = new Set(ids);
    const before = ws.householdTasks.length;
    ws.householdTasks = ws.householdTasks.filter((t) => !idSet.has(t.id));
    saveWorkspace(ws);
    return { deletedCount: before - ws.householdTasks.length };
  },

  async getMorningDigest(date?: string): Promise<MorningDigest> {
    const ws = await ensureGuestWorkspace();
    const today = date || getLocalDateIso();
    const jsDays: DayOfWeek[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weekday = jsDays[new Date().getDay()];
    const recipeMap = new Map(ws.recipes.map((r) => [r.id, r]));

    const todaysMeals = ws.mealPlanSlots
      .filter((s) => s.day_of_week === weekday)
      .map((s) => ({
        meal_type: s.meal_type,
        title: (s.recipe_id ? recipeMap.get(s.recipe_id)?.title : s.custom_title) || 'Open slot',
        is_cooked: s.is_cooked,
      }));
    const dueTasks = ws.householdTasks.filter((t) => !t.is_done && (!t.due_date || t.due_date <= today));
    const pendingPrepTasks = ws.prepTasks.filter((p) => !p.is_done);
    const checklist = buildChecklistResponse(ws);

    const plainText = [
      `Morning Digest (${weekday}, ${today})`,
      '',
      `TODAY'S MEALS`,
      ...todaysMeals.map((m) => `- ${m.meal_type.toUpperCase()}: ${m.title}`),
      '',
      `TASKS DUE (${dueTasks.length})`,
      ...(dueTasks.length > 0 ? dueTasks.map((t) => `- [${t.category}] ${t.title}`) : ['- All caught up!']),
      '',
      `SHOP LIST: ${checklist.totals.totalCount - checklist.totals.checkedCount} item(s) (~Rs. ${checklist.totals.remainingInr})`,
    ].join('\n');

    const whatsappText = [
      `*Morning Kitchen & Home Digest (${weekday}, ${today})*`,
      '',
      `*Today's Meals:*`,
      ...todaysMeals.map((m) => `• ${m.meal_type}: ${m.title}${m.is_cooked ? ' ✓' : ''}`),
      '',
      `*Tasks (${dueTasks.length}):*`,
      ...(dueTasks.length > 0 ? dueTasks.slice(0, 6).map((t) => `• ${t.title}`) : ['• All caught up!']),
      '',
      `*Shop List:* ${checklist.totals.totalCount - checklist.totals.checkedCount} item(s) (~₹${checklist.totals.remainingInr})`,
    ].join('\n');

    return {
      date: today,
      weekday,
      plainText,
      whatsappText,
      todaysMeals,
      dueTasks,
      pendingPrepTasks,
      shopSummary: {
        uncheckedCount: checklist.totals.totalCount - checklist.totals.checkedCount,
        remainingInr: checklist.totals.remainingInr,
      },
    };
  },

  async getChatHistory(): Promise<ChatHistoryResponse> {
    const ws = await ensureGuestWorkspace();
    return { messages: ws.chatMessages, mode: 'offline' };
  },

  async sendChatMessage(message: string): Promise<ChatResponse> {
    const initialWs = await ensureGuestWorkspace();
    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: initialWs.nextId++,
      role: 'user',
      content: message,
      actions: [],
      created_at: now,
    };

    const mutated: ChatMutatedFlags = {
      pantry: false,
      recipes: false,
      mealPlan: false,
      checklist: false,
      prep: false,
    };
    const actions: ChatAction[] = [];
    let replyText = '';

    // Expand slash commands consistently with smartText / server offline fallback
    const raw = message.trim();
    const expanded = /^\/cook\b/i.test(raw)
      ? 'What can I cook right now?'
      : /^\/breakfast\b/i.test(raw)
        ? 'High-protein veg breakfast ideas'
        : /^\/plan\b/i.test(raw)
          ? 'Generate my weekly meal plan'
          : /^\/prep\b/i.test(raw)
            ? 'Generate my batch prep tasks'
            : /^\/sync\b/i.test(raw)
              ? 'Sync my shopping list'
              : /^\/masala\b/i.test(raw)
                ? 'Stock my masala dabba'
                : /^\/bought\s+(.+)/i.test(raw)
                  ? raw.replace(/^\/bought\s+/i, 'I bought ')
                  : /^\/add\s+(.+)/i.test(raw)
                    ? raw.replace(/^\/add\s+/i, 'Add ')
                    : /^\/low\s+(.+)/i.test(raw)
                      ? raw.replace(/^\/low\s+/i, 'Running low on ')
                      : /^\/out\s+(.+)/i.test(raw)
                        ? raw.replace(/^\/out\s+/i, 'Out of ')
                        : /^\/swap\s+(.+)/i.test(raw)
                          ? raw.replace(/^\/swap\s+/i, 'Swap ')
                          : raw;

    const parseItemList = (text: string) =>
      text
        .split(/,|&|\band\b/i)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((part) => {
          const m = part.match(/^(\d+(?:\.\d+)?\s*(?:kg|g|ml|l|pcs?|bunch(?:es)?|packs?|packets?|dozen))\s+(.+)$/i);
          return m ? { quantity_label: m[1].trim(), name: m[2].trim() } : { quantity_label: '', name: part };
        });

    const DAY_MAP: Record<string, DayOfWeek> = {
      mon: 'Mon', monday: 'Mon', mondy: 'Mon',
      tue: 'Tue', tues: 'Tue', tueday: 'Tue', tuesday: 'Tue',
      wed: 'Wed', weds: 'Wed', wednsday: 'Wed', wedsday: 'Wed', wednesday: 'Wed',
      thu: 'Thu', thur: 'Thu', thurs: 'Thu', thurday: 'Thu', thrusday: 'Thu', thursday: 'Thu',
      fri: 'Fri', fridy: 'Fri', friday: 'Fri',
      sat: 'Sat', satday: 'Sat', saturady: 'Sat', saturday: 'Sat',
      sun: 'Sun', sundy: 'Sun', sunday: 'Sun',
    };
    const DAY_TOKEN =
      'mon(?:day|dy)?|tue(?:s|sday|day)?|wed(?:s|nesday|nsday|sday)?|thu(?:rs|rsday|rday|sday)?|fri(?:day|dy)?|sat(?:day|urday|urady)?|sun(?:day|dy)?';
    const MEAL_TOKEN = 'breakfast|lunch|dinner';

    const twoDayFirst = expanded.match(
      new RegExp(`(?:swap|switch|exchange|move)\\s+(${DAY_TOKEN})\\s+(${MEAL_TOKEN})\\s+(?:with|and|to|for)\\s+(${DAY_TOKEN})(?:\\s+(${MEAL_TOKEN}))?\\s*[.!?]*$`, 'i'),
    );
    const twoMealFirst = expanded.match(
      new RegExp(`(?:swap|switch|exchange|move)\\s+(${MEAL_TOKEN})\\s+(?:in|on|for|of)?\\s*(${DAY_TOKEN})\\s+(?:with|and|to|for)\\s+(?:in|on|for|of)?\\s*(${DAY_TOKEN})(?:\\s+(${MEAL_TOKEN}))?\\s*[.!?]*$`, 'i'),
    );
    const twoDaysBefore = expanded.match(
      new RegExp(`(?:swap|switch|exchange|move)\\s+(${DAY_TOKEN})\\s+(?:with|and|to|for)\\s+(${DAY_TOKEN})\\s+(${MEAL_TOKEN})\\s*[.!?]*$`, 'i'),
    );
    const singleSwap = expanded.match(
      new RegExp(`(?:swap|change|set|replace|update)\\s+(${DAY_TOKEN})\\s+(${MEAL_TOKEN})\\s+(?:to|with|for|as)\\s+(.+)`, 'i'),
    );

    if (/stock(?:ed)?\s+(?:my\s+)?masala\s*dabba|masala\s*dabba/i.test(expanded)) {
      const res = await this.stockMasalaDabba();
      mutated.pantry = true;
      actions.push({ type: 'stock_masala_dabba', label: `Stocked ${res.updatedCount} Masala Dabba staples` });
      replyText = `Done! Marked all 14 core Masala Dabba staples as Plenty (${res.updatedCount} updated).`;
    } else if (twoDayFirst || twoMealFirst || twoDaysBefore) {
      const srcDay = DAY_MAP[(twoDayFirst ? twoDayFirst[1] : twoMealFirst ? twoMealFirst[2] : twoDaysBefore![1]).toLowerCase()];
      const srcMeal = (twoDayFirst ? twoDayFirst[2] : twoMealFirst ? twoMealFirst[1] : twoDaysBefore![3]).toLowerCase() as MealType;
      const tgtDay = DAY_MAP[(twoDayFirst ? twoDayFirst[3] : twoMealFirst ? twoMealFirst[3] : twoDaysBefore![2]).toLowerCase()];
      const tgtMeal = ((twoDayFirst ? twoDayFirst[4] : twoMealFirst ? twoMealFirst[4] : twoDaysBefore![3]) ?? srcMeal).toLowerCase() as MealType;

      const { slots } = await this.getMealPlan();
      const sSlot = slots.find((s) => s.day_of_week === srcDay && s.meal_type === srcMeal);
      const tSlot = slots.find((s) => s.day_of_week === tgtDay && s.meal_type === tgtMeal);
      const sDishes = sSlot?.dishes?.length ? sSlot.dishes : sSlot?.recipe_id || sSlot?.custom_title ? [{ recipe_id: sSlot.recipe_id, custom_title: sSlot.custom_title, recipe: sSlot.recipe }] : [];
      const tDishes = tSlot?.dishes?.length ? tSlot.dishes : tSlot?.recipe_id || tSlot?.custom_title ? [{ recipe_id: tSlot.recipe_id, custom_title: tSlot.custom_title, recipe: tSlot.recipe }] : [];

      await this.updateMealPlanSlot({ day_of_week: srcDay, meal_type: srcMeal, recipe_id: tDishes[0]?.recipe_id ?? null, custom_title: tDishes[0]?.custom_title ?? null });
      for (let i = 1; i < tDishes.length; i++) {
        await this.addDishToMealPlanSlot({ day_of_week: srcDay, meal_type: srcMeal, recipe_id: tDishes[i].recipe_id, custom_title: tDishes[i].custom_title });
      }
      await this.updateMealPlanSlot({ day_of_week: tgtDay, meal_type: tgtMeal, recipe_id: sDishes[0]?.recipe_id ?? null, custom_title: sDishes[0]?.custom_title ?? null });
      for (let i = 1; i < sDishes.length; i++) {
        await this.addDishToMealPlanSlot({ day_of_week: tgtDay, meal_type: tgtMeal, recipe_id: sDishes[i].recipe_id, custom_title: sDishes[i].custom_title });
      }
      mutated.mealPlan = true;
      const nowS = tDishes.map((d) => d.recipe?.title ?? d.custom_title ?? 'Dish').join(' + ') || 'Open slot';
      const nowT = sDishes.map((d) => d.recipe?.title ?? d.custom_title ?? 'Dish').join(' + ') || 'Open slot';
      actions.push({ type: 'swap_two_meal_plan_slots', label: `Swapped ${srcDay} ${srcMeal} with ${tgtDay} ${tgtMeal}` });
      replyText = `Swapped **${srcDay} ${srcMeal}** (now **${nowS}**) with **${tgtDay} ${tgtMeal}** (now **${nowT}**).`;
    } else if (singleSwap) {
      const day = DAY_MAP[singleSwap[1].toLowerCase()];
      const meal = singleSwap[2].toLowerCase() as MealType;
      const rawTitle = singleSwap[3].replace(/[.!?]+$/, '').trim();
      const wsNow = await ensureGuestWorkspace();
      const match = wsNow.recipes.find((r) => r.title.toLowerCase() === rawTitle.toLowerCase())
        ?? wsNow.recipes.find((r) => r.title.toLowerCase().includes(rawTitle.toLowerCase()));
      await this.updateMealPlanSlot({
        day_of_week: day,
        meal_type: meal,
        recipe_id: match ? match.id : null,
        custom_title: match ? null : rawTitle,
      });
      mutated.mealPlan = true;
      const finalTitle = match?.title ?? rawTitle;
      actions.push({ type: 'swap_meal_plan_slot', label: `Updated ${day} ${meal} to ${finalTitle}` });
      replyText = `Updated ${day} ${meal} to **${finalTitle}** in your weekly meal plan.`;
    } else if (/(?:generate|build|create|refresh)\s+(?:my\s+)?(?:(?:weekly|meal)\s+)?meal\s*plan|plan\s+my\s+week/i.test(expanded)) {
      await this.generateMealPlan({ respectLocked: true });
      mutated.mealPlan = true;
      actions.push({ type: 'generate_meal_plan', label: 'Generated weekly meal plan' });
      replyText = 'Generated a fresh weekly meal plan in Local Mode!';
    } else if (/(?:generate|build|refresh)\s+(?:my\s+)?(?:(?:meal|batch)\s+)?prep/i.test(expanded)) {
      const { tasks } = await this.generatePrepTasks();
      mutated.prep = true;
      actions.push({ type: 'generate_prep_tasks', label: `Generated ${tasks.length} batch prep tasks` });
      replyText = tasks.length > 0
        ? `Generated ${tasks.length} batch prep tasks: ${tasks.slice(0, 4).map((t) => t.title).join(', ')}.`
        : 'Add dishes to your Meal Plan first, then run `/prep` to generate batch prep tasks.';
    } else if (/sync\s+(?:my\s+)?(?:shop|shopping|checklist|grocery)/i.test(expanded)) {
      const res = await this.syncChecklist();
      mutated.checklist = true;
      actions.push({ type: 'sync_checklist', label: `Synced ${res.addedCount} item(s) to Shop List` });
      replyText = res.addedCount > 0
        ? `Synced ${res.addedCount} missing/low item(s) to your Shopping List.`
        : 'Your Shopping List is already up to date!';
    } else if (/^(?:i\s+)?bought\s+(.+)/i.test(expanded)) {
      const rest = expanded.match(/^(?:i\s+)?bought\s+(.+)/i)![1];
      const parts = parseItemList(rest);
      const updatedNames: string[] = [];
      for (const p of parts) {
        const res = await this.upsertPantryItem({
          name: p.name,
          category: 'Sabzi & Herbs',
          shop_bucket: 'Kirana',
          status: 'plenty',
          quantity_label: p.quantity_label,
        });
        updatedNames.push(res.item.name);
      }
      mutated.pantry = true;
      actions.push({ type: 'update_pantry', label: `Marked ${updatedNames.join(', ')} as Plenty` });
      replyText = `Updated Pantry (Plenty): **${updatedNames.join('**, **')}**.`;
    } else if (/^(?:running\s+low\s+on|low\s+on)\s+(.+)/i.test(expanded)) {
      const rest = expanded.match(/^(?:running\s+low\s+on|low\s+on)\s+(.+)/i)![1];
      const parts = parseItemList(rest);
      const updatedNames: string[] = [];
      for (const p of parts) {
        const res = await this.upsertPantryItem({
          name: p.name,
          category: 'Kirana & Grains',
          shop_bucket: 'Kirana',
          status: 'low',
          quantity_label: p.quantity_label,
        });
        updatedNames.push(res.item.name);
      }
      mutated.pantry = true;
      actions.push({ type: 'update_pantry', label: `Marked ${updatedNames.join(', ')} as Low` });
      replyText = `Marked as Running Low: **${updatedNames.join('**, **')}**.`;
    } else if (/^(?:out\s+of|finished)\s+(.+)/i.test(expanded)) {
      const rest = expanded.match(/^(?:out\s+of|finished)\s+(.+)/i)![1];
      const parts = parseItemList(rest);
      const updatedNames: string[] = [];
      for (const p of parts) {
        const res = await this.upsertPantryItem({
          name: p.name,
          category: 'Kirana & Grains',
          shop_bucket: 'Kirana',
          status: 'out',
          quantity_label: p.quantity_label,
        });
        updatedNames.push(res.item.name);
      }
      mutated.pantry = true;
      actions.push({ type: 'update_pantry', label: `Marked ${updatedNames.join(', ')} as Out` });
      replyText = `Marked as Out of Stock: **${updatedNames.join('**, **')}**.`;
    } else if (/^(?:\+|add\s+)(.+?)(?:\s+to\s+(?:shop|list|checklist))?$/i.test(expanded)) {
      const rest = expanded.match(/^(?:\+|add\s+)(.+?)(?:\s+to\s+(?:shop|list|checklist))?$/i)![1];
      const parts = parseItemList(rest);
      const addedNames: string[] = [];
      for (const p of parts) {
        await this.addChecklistItem({
          ingredient_name: p.name,
          item_type: 'grocery',
          shop_bucket: 'Kirana',
          pack_label: p.quantity_label || '1 pack',
          estimated_inr: 40,
          source: 'chat',
        });
        addedNames.push(p.quantity_label ? `${p.name} (${p.quantity_label})` : p.name);
      }
      mutated.checklist = true;
      actions.push({ type: 'add_checklist_item', label: `Added ${addedNames.join(', ')} to Shop List` });
      replyText = `Added to your shopping list: **${addedNames.join('**, **')}**.`;
    } else {
      const isBreakfast = /breakfast/i.test(expanded);
      const isHighProtein = /protein/i.test(expanded);
      const { suggestions: recipes } = await this.getRecipeSuggestions({
        filter: 'ready',
        ...(isBreakfast ? { mealType: 'breakfast' } : {}),
      });
      const sorted = isHighProtein
        ? [...recipes].sort((a, b) => b.protein_grams - a.protein_grams)
        : recipes;
      const top = sorted.slice(0, 4);
      actions.push({
        type: 'suggest_recipes',
        label: `Found ${top.length} matching recipe(s)`,
        recipes: top.map((r) => ({
          id: r.id,
          title: r.title,
          cuisine: r.cuisine,
          matchPercent: r.matchPercent,
          totalMinutes: r.prep_minutes + r.cook_minutes,
        })),
      });
      replyText =
        top.length > 0
          ? `Here are the best matches from your kitchen right now:\n${top.map((r) => `• **${r.title}** (${r.prep_minutes + r.cook_minutes}m · ${r.protein_grams}g protein · ${r.matchPercent}% match)`).join('\n')}`
          : 'No matching recipes found. Try `/masala` or `/bought 1kg tomato, 250g paneer`.';
    }

    const latestWs = await ensureGuestWorkspace();
    const reply: ChatMessage = {
      id: latestWs.nextId++,
      role: 'assistant',
      content: replyText,
      actions,
      created_at: new Date().toISOString(),
    };
    latestWs.chatMessages.push(userMsg, reply);
    saveWorkspace(latestWs);
    return { reply, mode: 'offline', mutated };
  },

  async clearChatHistory(): Promise<{ cleared: true }> {
    const ws = await ensureGuestWorkspace();
    ws.chatMessages = [];
    saveWorkspace(ws);
    return { cleared: true };
  },

  async getSettingsStatus(): Promise<SettingsStatus> {
    const ws = await ensureGuestWorkspace();
    return { hasGeminiKey: false, source: 'none', model: 'offline-smart', shopLabels: ws.shopLabels };
  },

  async saveShopLabels(labels: ShopLabels): Promise<{ shopLabels: ShopLabels }> {
    const ws = await ensureGuestWorkspace();
    ws.shopLabels = { ...labels };
    saveWorkspace(ws);
    return { shopLabels: ws.shopLabels };
  },

  async getHouseholdMembers(): Promise<{ members: Array<{ user_id: string; name: string; role: 'owner' | 'member'; joined_at: string }> }> {
    return { members: [] };
  },

  async getVapidPublicKey(): Promise<{ configured: boolean; publicKey: string | null }> {
    return { configured: false, publicKey: null };
  },

  async updateReminderSettings(patch: Partial<ReminderSettings>): Promise<ReminderSettings> {
    const ws = await ensureGuestWorkspace();
    ws.reminderSettings = { ...ws.reminderSettings, ...patch };
    saveWorkspace(ws);
    return ws.reminderSettings;
  },

  /**
   * Migrates local guest workspace data into the currently signed-in cloud account.
   */
  async migrateToCloud(cloudApi: {
    bulkUploadPantry: (b: { items: UpsertPantryInput[]; mode?: 'upsert' | 'skip_duplicates' }) => Promise<unknown>;
    updateProfile: (b: UpdateKitchenProfileInput) => Promise<unknown>;
    addChecklistItem: (b: AddChecklistItemInput) => Promise<unknown>;
    createTask: (b: CreateHouseholdTaskInput) => Promise<unknown>;
    saveShopLabels: (b: ShopLabels) => Promise<unknown>;
  }): Promise<{ pantryCount: number; checklistCount: number; taskCount: number }> {
    const ws = loadRawWorkspace();
    if (!ws) return { pantryCount: 0, checklistCount: 0, taskCount: 0 };

    // Upload non-default pantry items / statuses
    const pantryInputs: UpsertPantryInput[] = ws.pantryItems.map((i) => ({
      name: i.name,
      category: i.category,
      shop_bucket: i.shop_bucket,
      status: i.status,
      quantity_label: i.quantity_label,
      is_perishable: Boolean(i.is_perishable),
      use_soon: Boolean(i.use_soon),
      estimated_inr: i.estimated_inr,
      default_pack: i.default_pack,
    }));
    if (pantryInputs.length > 0) {
      await cloudApi.bulkUploadPantry({ items: pantryInputs, mode: 'upsert' });
    }

    await cloudApi.updateProfile({
      servings: ws.profile.servings,
      cooking_days: ws.profile.cooking_days,
      quick_cook_days: ws.profile.quick_cook_days,
      priorities: ws.profile.priorities,
      appliances: ws.profile.appliances,
      dietary: ws.profile.dietary,
      dislikes: ws.profile.dislikes,
      cuisines: ws.profile.cuisines,
      onboarding_completed: ws.profile.onboarding_completed,
    });

    await cloudApi.saveShopLabels(ws.shopLabels);

    for (const item of ws.checklistItems) {
      await cloudApi.addChecklistItem({
        ingredient_name: item.ingredient_name,
        item_type: item.item_type,
        brand: item.brand,
        shop_bucket: item.shop_bucket,
        pack_label: item.pack_label,
        estimated_inr: item.estimated_inr,
        source: item.source,
      });
    }

    for (const t of ws.householdTasks) {
      await cloudApi.createTask({
        title: t.title,
        category: t.category,
        due_date: t.due_date,
        due_time: t.due_time,
        recurrence: t.recurrence,
        notes: t.notes,
      });
    }

    return {
      pantryCount: pantryInputs.length,
      checklistCount: ws.checklistItems.length,
      taskCount: ws.householdTasks.length,
    };
  },
};
