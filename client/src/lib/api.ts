import { isGuestModeEnabled, localGuestStore } from './localGuestStore';
import type {
  AddChecklistItemInput,
  ChatAction,
  ChatHistoryResponse,
  ChatMessage,
  ChatMode,
  ChatResponse,
  ChecklistItem,
  ChecklistResponse,
  ChecklistSource,
  CreateHouseholdTaskInput,
  DayOfWeek,
  HealthResponse,
  HouseholdTask,
  KitchenProfile,
  MarkRecipeCookedInput,
  MealPlanSlotWithRecipe,
  MealType,
  MorningDigest,
  PantryItem,
  PantryListResponse,
  PatchPantryInput,
  PrepCategory,
  PrepTask,
  RecipeIngredient,
  RecipePrepTask,
  RecipeStep,
  RecipeSuggestion,
  ReminderSettings,
  SettingsStatus,
  ShopBucket,
  ShopLabels,
  UpdateChecklistItemInput,
  UpdateHouseholdTaskInput,
  UpdateKitchenProfileInput,
  UpdateMealPlanSlotInput,
  UpsertPantryInput,
} from '../types/api';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export interface HouseholdInfo {
  id: string;
  name: string;
  invite_code: string;
  role: 'owner' | 'member';
  joined_at: string;
}

export interface HouseholdMember {
  user_id: string;
  role: 'owner' | 'member';
  name: string;
  email: string | null;
  joined_at: string;
  is_current_user: boolean;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL?.trim() || '').replace(/\/+$/, '');
const HOUSEHOLD_STORAGE_KEY = 'osmp_household_id';
const PENDING_INVITE_STORAGE_KEY = 'osmp_pending_invite_code';

export function getPendingInviteCode(): string | null {
  try {
    return window.localStorage.getItem(PENDING_INVITE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setPendingInviteCode(code: string | null): void {
  try {
    const clean = code?.trim().toUpperCase();
    if (clean) {
      window.localStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

let authTokenProvider: (() => Promise<string | null>) | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthTokenProvider(provider: (() => Promise<string | null>) | null): void {
  authTokenProvider = provider;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

export function getActiveHouseholdId(): string | null {
  try {
    return window.localStorage.getItem(HOUSEHOLD_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setActiveHouseholdId(householdId: string | null): void {
  try {
    if (householdId) {
      window.localStorage.setItem(HOUSEHOLD_STORAGE_KEY, householdId);
    } else {
      window.localStorage.removeItem(HOUSEHOLD_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const fullUrl = API_BASE_URL && url.startsWith('/api') ? `${API_BASE_URL}${url}` : url;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };

  if (authTokenProvider) {
    const token = await authTokenProvider();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const householdId = getActiveHouseholdId();
  if (householdId) {
    headers['X-Household-Id'] = householdId;
  }
  const pendingInvite = getPendingInviteCode();
  if (pendingInvite) {
    headers['X-Invite-Code'] = pendingInvite;
  }

  const timeoutMs = url.startsWith('/api/chat') ? 30_000 : 15_000;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(fullUrl, {
      ...init,
      headers,
      signal: init?.signal ?? controller.signal,
    });
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    throw new ApiError(
      isAbort
        ? 'The kitchen server took too long to respond. Please try again.'
        : 'Unable to reach the OneStopMealPrep kitchen API. You appear to be offline or the server is unreachable.',
      0,
    );
  } finally {
    window.clearTimeout(timer);
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    const errObj = payload as { error?: string; details?: unknown } | null;
    throw new ApiError(
      errObj?.error || `Request failed with status ${response.status}`,
      response.status,
      errObj?.details,
    );
  }

  return payload as T;
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) {
    return raw as T[];
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeRecipe(raw: Record<string, unknown>): RecipeSuggestion {
  const ingredients = parseJsonArray<RecipeIngredient>(
    raw.ingredients ?? raw.ingredients_json,
  );
  const steps = parseJsonArray<RecipeStep>(raw.steps ?? raw.steps_json);
  const prepTasks = parseJsonArray<RecipePrepTask>(
    raw.prep_tasks ?? raw.prep_tasks_json,
  );

  return {
    id: Number(raw.id),
    slug: String(raw.slug ?? ''),
    title: String(raw.title ?? ''),
    cuisine: String(raw.cuisine ?? ''),
    meal_types: parseJsonArray<string>(raw.meal_types),
    dietary_tags: parseJsonArray<string>(raw.dietary_tags),
    appliances_needed: parseJsonArray<string>(raw.appliances_needed),
    prep_minutes: Number(raw.prep_minutes ?? 0),
    cook_minutes: Number(raw.cook_minutes ?? 0),
    servings: Number(raw.servings ?? 2),
    protein_grams: Number(raw.protein_grams ?? 0),
    calories: Number(raw.calories ?? 0),
    dish_role: raw.dish_role === 'side' ? 'side' : 'main',
    is_favorite: Boolean(raw.is_favorite),
    ingredients,
    steps,
    prep_tasks: prepTasks,
    matchPercent: Number(raw.matchPercent ?? 0),
    matchedCount: Number(raw.matchedCount ?? 0),
    totalRequired: Number(raw.totalRequired ?? ingredients.length),
    canCookNow: Boolean(raw.canCookNow),
    usesPerishableCount: Number(raw.usesPerishableCount ?? 0),
    missingIngredients: parseJsonArray<RecipeIngredient>(raw.missingIngredients),
    lowIngredients: parseJsonArray<RecipeIngredient>(raw.lowIngredients),
    matchedIngredients: parseJsonArray<RecipeIngredient>(raw.matchedIngredients),
  };
}

function normalizeProfile(raw: Record<string, unknown>): KitchenProfile {
  return {
    id: Number(raw.id ?? 1),
    servings: Number(raw.servings ?? 2),
    cooking_days: parseJsonArray<DayOfWeek>(raw.cooking_days),
    priorities: parseJsonArray<string>(raw.priorities),
    appliances: parseJsonArray<string>(raw.appliances),
    dietary: parseJsonArray<string>(raw.dietary),
    dislikes: parseJsonArray<string>(raw.dislikes),
    cuisines: parseJsonArray<string>(raw.cuisines),
    onboarding_completed: Boolean(raw.onboarding_completed),
    updated_at: String(raw.updated_at ?? ''),
  };
}

function normalizeSlot(raw: Record<string, unknown>): MealPlanSlotWithRecipe {
  const rawRecipe =
    raw.recipe && typeof raw.recipe === 'object'
      ? (raw.recipe as Record<string, unknown>)
      : null;

  const rawDishes = Array.isArray(raw.dishes)
    ? (raw.dishes as Array<Record<string, unknown>>)
    : [];
  const dishes = rawDishes.map((d) => {
    const dRecipe =
      d.recipe && typeof d.recipe === 'object'
        ? normalizeRecipe(d.recipe as Record<string, unknown>)
        : null;
    return {
      id: Number(d.id ?? 0),
      slot_id: Number(d.slot_id ?? raw.id ?? 0),
      recipe_id:
        d.recipe_id === null || d.recipe_id === undefined
          ? null
          : Number(d.recipe_id),
      custom_title:
        d.custom_title === null || d.custom_title === undefined
          ? null
          : String(d.custom_title),
      is_cooked: Boolean(d.is_cooked),
      position: Number(d.position ?? 0),
      recipe: dRecipe,
    };
  });

  return {
    id: Number(raw.id ?? 0),
    day_of_week: String(raw.day_of_week) as DayOfWeek,
    meal_type: String(raw.meal_type) as MealType,
    recipe_id:
      raw.recipe_id === null || raw.recipe_id === undefined
        ? null
        : Number(raw.recipe_id),
    custom_title:
      raw.custom_title === null || raw.custom_title === undefined
        ? null
        : String(raw.custom_title),
    is_locked: Boolean(raw.is_locked),
    is_cooked: Boolean(raw.is_cooked),
    recipe: rawRecipe ? normalizeRecipe(rawRecipe) : null,
    dishes,
  };
}

function normalizeChecklistItem(raw: Record<string, unknown>): ChecklistItem {
  return {
    id: Number(raw.id ?? 0),
    ingredient_name: String(raw.ingredient_name ?? ''),
    normalized_name: String(raw.normalized_name ?? ''),
    search_name: raw.search_name ? String(raw.search_name) : undefined,
    brand: raw.brand ? String(raw.brand) : '',
    item_type: raw.item_type === 'household' ? 'household' : 'grocery',
    shop_bucket: String(raw.shop_bucket ?? 'Kirana') as ShopBucket,
    pack_label: String(raw.pack_label ?? '1 pack'),
    estimated_inr: Number(raw.estimated_inr ?? 40),
    source: String(raw.source ?? 'manual') as ChecklistSource,
    is_checked: Boolean(raw.is_checked),
    created_at: String(raw.created_at ?? ''),
  };
}

function normalizePrepTask(raw: Record<string, unknown>): PrepTask {
  return {
    id: Number(raw.id ?? 0),
    title: String(raw.title ?? ''),
    category: String(raw.category ?? 'Chopping') as PrepCategory,
    lead_time: String(raw.lead_time ?? 'Morning / Tiffin Prep'),
    storage_note: String(raw.storage_note ?? ''),
    linked_recipes: parseJsonArray<string>(raw.linked_recipes),
    is_done: Boolean(raw.is_done),
  };
}

function normalizeChatMessage(raw: Record<string, unknown>): ChatMessage {
  const rawActions = parseJsonArray<Record<string, unknown>>(
    raw.actions ?? raw.actions_json,
  );
  const actions: ChatAction[] = rawActions.map((a) => ({
    type: String(a.type ?? 'action'),
    label: String(a.label ?? a.summary ?? a.type ?? 'Updated'),
    detail: a.detail ? String(a.detail) : undefined,
    recipeId: a.recipeId !== undefined ? Number(a.recipeId) : undefined,
    recipeTitle: a.recipeTitle ? String(a.recipeTitle) : undefined,
    recipes: Array.isArray(a.recipes)
      ? (a.recipes as ChatAction['recipes'])
      : undefined,
  }));

  return {
    id: Number(raw.id ?? Date.now()),
    role: raw.role === 'user' ? 'user' : 'assistant',
    content: String(raw.content ?? ''),
    actions,
    interaction_id:
      raw.interaction_id === null || raw.interaction_id === undefined
        ? null
        : String(raw.interaction_id),
    created_at: String(raw.created_at ?? ''),
  };
}

export interface CreateRecipeInput {
  title: string;
  cuisine?: string;
  meal_types?: string[];
  dietary_tags?: string[];
  appliances_needed?: string[];
  prep_minutes?: number;
  cook_minutes?: number;
  servings?: number;
  protein_grams?: number;
  calories?: number;
  dish_role?: 'main' | 'side';
  ingredients?: Array<{
    name: string;
    normalizedName?: string;
    amount?: number;
    unit?: string;
    metricAmount?: number;
    metricUnit?: string;
    optional?: boolean;
    category?: string;
    shopBucket?: string;
    packSize?: string;
    estimatedInr?: number;
  }>;
  steps?: Array<{
    order: number;
    instruction: string;
    timerSeconds?: number;
    timerLabel?: string;
  }>;
  prep_tasks?: Array<{
    title: string;
    category?: string;
    leadTime?: string;
    storageNote?: string;
  }>;
}

export interface BootstrapPayload {
  activeHouseholdId: string;
  households: HouseholdInfo[];
  pantry: PantryListResponse;
  suggestions: RecipeSuggestion[];
  profile: KitchenProfile;
  mealPlan: MealPlanSlotWithRecipe[];
  checklist: ChecklistResponse;
  prep: PrepTask[];
  tasks: HouseholdTask[];
  reminderSettings: ReminderSettings;
  settings: SettingsStatus;
}

const BOOTSTRAP_CACHE_PREFIX = 'osmp_bootstrap_cache_v1:';

export function loadCachedBootstrap(householdId?: string | null): BootstrapPayload | null {
  try {
    const key = `${BOOTSTRAP_CACHE_PREFIX}${householdId || getActiveHouseholdId() || 'default'}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as BootstrapPayload;
  } catch {
    return null;
  }
}

export function saveCachedBootstrap(payload: BootstrapPayload): void {
  try {
    const key = `${BOOTSTRAP_CACHE_PREFIX}${payload.activeHouseholdId || 'default'}`;
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export const remoteApi = {
  async getBootstrap(): Promise<BootstrapPayload> {
    const raw = await requestJson<{
      activeHouseholdId: string;
      households: HouseholdInfo[];
      pantry: { items: PantryItem[]; summary: PantryListResponse['summary'] };
      suggestions: Record<string, unknown>[];
      profile: Record<string, unknown>;
      mealPlan: Record<string, unknown>[];
      checklist: {
        items: Record<string, unknown>[];
        totals: ChecklistResponse['totals'];
        householdCatalog?: ChecklistResponse['householdCatalog'];
      };
      prep: Record<string, unknown>[];
      tasks?: HouseholdTask[];
      reminderSettings?: ReminderSettings;
      settings: SettingsStatus;
    }>('/api/bootstrap');

    return {
      activeHouseholdId: raw.activeHouseholdId,
      households: raw.households ?? [],
      pantry: {
        items: raw.pantry?.items ?? [],
        summary: raw.pantry?.summary ?? {
          total: 0,
          plenty: 0,
          low: 0,
          out: 0,
          useSoon: 0,
        },
      },
      suggestions: (raw.suggestions ?? []).map(normalizeRecipe),
      profile: normalizeProfile(raw.profile ?? {}),
      mealPlan: (raw.mealPlan ?? []).map(normalizeSlot),
      checklist: {
        items: (raw.checklist?.items ?? []).map(normalizeChecklistItem),
        totals: raw.checklist?.totals ?? {
          totalInr: 0,
          remainingInr: 0,
          totalCount: 0,
          checkedCount: 0,
          byBucket: {},
        },
        householdCatalog: raw.checklist?.householdCatalog ?? [],
      },
      prep: (raw.prep ?? []).map(normalizePrepTask),
      tasks: raw.tasks ?? [],
      reminderSettings: raw.reminderSettings ?? { enabled: false, email: '', time: '07:30' },
      settings: raw.settings ?? {
        hasGeminiKey: false,
        source: 'none',
        model: 'gemini-4-hydrogen',
      },
    };
  },

  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/health');
  },

  getPantry(params?: {
    category?: string;
    search?: string;
    status?: string;
  }): Promise<PantryListResponse> {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'All') {
      query.set('category', params.category);
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim());
    }
    if (params?.status && params.status !== 'all') {
      query.set('status', params.status);
    }
    const qs = query.toString();
    return requestJson<PantryListResponse>(`/api/pantry${qs ? `?${qs}` : ''}`);
  },

  upsertPantryItem(body: UpsertPantryInput): Promise<{ item: PantryItem }> {
    return requestJson<{ item: PantryItem }>('/api/pantry', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  bulkUploadPantry(body: {
    items: UpsertPantryInput[];
    mode?: 'upsert' | 'skip_duplicates' | 'strict';
  }): Promise<{
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    items: PantryItem[];
  }> {
    return requestJson('/api/pantry/bulk', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updatePantryItem(id: number, body: PatchPantryInput): Promise<{ item: PantryItem }> {
    return requestJson<{ item: PantryItem }>(`/api/pantry/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  deletePantryItem(id: number): Promise<{ deleted: true; id: number }> {
    return requestJson<{ deleted: true; id: number }>(`/api/pantry/${id}`, {
      method: 'DELETE',
    });
  },

  stockMasalaDabba(): Promise<{ updatedCount: number; items: PantryItem[] }> {
    return requestJson<{ updatedCount: number; items: PantryItem[] }>(
      '/api/pantry/masala-dabba-preset',
      { method: 'POST' },
    );
  },

  async getRecipeSuggestions(params?: {
    filter?: 'all' | 'ready' | 'almost';
    cuisine?: string;
    mealType?: string;
    maxMinutes?: number;
    search?: string;
    respectProfile?: boolean;
  }): Promise<{ suggestions: RecipeSuggestion[] }> {
    const query = new URLSearchParams();
    if (params?.filter) {
      query.set('filter', params.filter);
    }
    if (params?.cuisine && params.cuisine !== 'All') {
      query.set('cuisine', params.cuisine);
    }
    if (params?.mealType) {
      query.set('mealType', params.mealType);
    }
    if (params?.maxMinutes !== undefined) {
      query.set('maxMinutes', String(params.maxMinutes));
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim());
    }
    if (params?.respectProfile !== undefined) {
      query.set('respectProfile', String(params.respectProfile));
    }
    const qs = query.toString();
    const raw = await requestJson<{ suggestions: Record<string, unknown>[] }>(
      `/api/recipes/suggestions${qs ? `?${qs}` : ''}`,
    );
    return {
      suggestions: (raw.suggestions ?? []).map(normalizeRecipe),
    };
  },

  async getRecipeById(id: number): Promise<{ recipe: RecipeSuggestion }> {
    const raw = await requestJson<{ recipe: Record<string, unknown> }>(
      `/api/recipes/${id}`,
    );
    return {
      recipe: normalizeRecipe(raw.recipe),
    };
  },

  async getProfile(): Promise<{ profile: KitchenProfile }> {
    const raw = await requestJson<{ profile: Record<string, unknown> }>(
      '/api/profile',
    );
    return { profile: normalizeProfile(raw.profile) };
  },

  async updateProfile(
    body: UpdateKitchenProfileInput,
  ): Promise<{ profile: KitchenProfile }> {
    const raw = await requestJson<{ profile: Record<string, unknown> }>(
      '/api/profile',
      {
        method: 'PUT',
        body: JSON.stringify(body),
      },
    );
    return { profile: normalizeProfile(raw.profile) };
  },

  async getMealPlan(): Promise<{ slots: MealPlanSlotWithRecipe[] }> {
    const raw = await requestJson<{ slots: Record<string, unknown>[] }>(
      '/api/meal-plan',
    );
    return { slots: (raw.slots ?? []).map(normalizeSlot) };
  },

  async generateMealPlan(
    body: {
      respectLocked?: boolean;
      days?: DayOfWeek[];
      mealTypes?: MealType[];
    } = { respectLocked: true },
  ): Promise<{ slots: MealPlanSlotWithRecipe[] }> {
    const raw = await requestJson<{ slots: Record<string, unknown>[] }>(
      '/api/meal-plan/generate',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return { slots: (raw.slots ?? []).map(normalizeSlot) };
  },

  async updateMealPlanSlot(
    body: UpdateMealPlanSlotInput,
  ): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const raw = await requestJson<{ slot: Record<string, unknown> }>(
      '/api/meal-plan/slot',
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
    return { slot: normalizeSlot(raw.slot) };
  },

  async addDishToMealPlanSlot(body: {
    day_of_week: DayOfWeek;
    meal_type: MealType;
    recipe_id?: number | null;
    custom_title?: string | null;
  }): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const raw = await requestJson<{ slot: Record<string, unknown> }>(
      '/api/meal-plan/slot/dishes',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return { slot: normalizeSlot(raw.slot) };
  },

  async updateMealPlanDish(
    dishId: number,
    body: {
      recipe_id?: number | null;
      custom_title?: string | null;
      is_cooked?: boolean;
    },
  ): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const raw = await requestJson<{ slot: Record<string, unknown> }>(
      `/api/meal-plan/dish/${dishId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
    return { slot: normalizeSlot(raw.slot) };
  },

  async removeMealPlanDish(
    dishId: number,
  ): Promise<{ slot: MealPlanSlotWithRecipe }> {
    const raw = await requestJson<{ slot: Record<string, unknown> }>(
      `/api/meal-plan/dish/${dishId}`,
      {
        method: 'DELETE',
      },
    );
    return { slot: normalizeSlot(raw.slot) };
  },

  async getChecklist(bucket?: string): Promise<ChecklistResponse> {
    const query = new URLSearchParams();
    if (bucket && bucket !== 'All Shops') {
      query.set('bucket', bucket);
    }
    const qs = query.toString();
    const raw = await requestJson<{
      items: Record<string, unknown>[];
      totals: ChecklistResponse['totals'];
      householdCatalog?: ChecklistResponse['householdCatalog'];
    }>(`/api/checklist${qs ? `?${qs}` : ''}`);
    return {
      items: (raw.items ?? []).map(normalizeChecklistItem),
      totals: raw.totals ?? {
        totalInr: 0,
        remainingInr: 0,
        totalCount: 0,
        checkedCount: 0,
        byBucket: {},
      },
      householdCatalog: raw.householdCatalog ?? [],
    };
  },

  async toggleAllChecklistItems(body: {
    is_checked: boolean;
    shop_bucket?: string;
    item_type?: 'grocery' | 'household';
  }): Promise<ChecklistResponse> {
    const raw = await requestJson<{
      items: Record<string, unknown>[];
      totals: ChecklistResponse['totals'];
      householdCatalog?: ChecklistResponse['householdCatalog'];
    }>('/api/checklist/toggle-all', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return {
      items: (raw.items ?? []).map(normalizeChecklistItem),
      totals: raw.totals ?? {
        totalInr: 0,
        remainingInr: 0,
        totalCount: 0,
        checkedCount: 0,
        byBucket: {},
      },
      householdCatalog: raw.householdCatalog ?? [],
    };
  },

  async toggleFavoriteRecipe(
    id: number,
    is_favorite?: boolean,
  ): Promise<{ recipe: RecipeSuggestion; is_favorite: boolean }> {
    const raw = await requestJson<{
      recipe: Record<string, unknown>;
      is_favorite: boolean;
    }>(`/api/recipes/${id}/favorite`, {
      method: 'PATCH',
      body: JSON.stringify(
        is_favorite !== undefined ? { is_favorite } : {},
      ),
    });
    return {
      recipe: normalizeRecipe(raw.recipe),
      is_favorite: Boolean(raw.is_favorite),
    };
  },

  async addChecklistItem(
    body: AddChecklistItemInput,
  ): Promise<{ item: ChecklistItem }> {
    const raw = await requestJson<{ item: Record<string, unknown> }>(
      '/api/checklist',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return { item: normalizeChecklistItem(raw.item) };
  },

  async updateChecklistItem(
    id: number,
    body: UpdateChecklistItemInput,
  ): Promise<{ item: ChecklistItem }> {
    const raw = await requestJson<{ item: Record<string, unknown> }>(
      `/api/checklist/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
    return { item: normalizeChecklistItem(raw.item) };
  },

  deleteChecklistItem(id: number): Promise<{ deleted: true; id: number }> {
    return requestJson<{ deleted: true; id: number }>(`/api/checklist/${id}`, {
      method: 'DELETE',
    });
  },

  bulkDeleteChecklist(ids: number[]): Promise<{ deletedCount: number }> {
    return requestJson<{ deletedCount: number }>('/api/checklist/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  async syncChecklist(): Promise<{ addedCount: number; items: ChecklistItem[] }> {
    const raw = await requestJson<{
      addedCount: number;
      items: Record<string, unknown>[];
    }>('/api/checklist/sync', {
      method: 'POST',
    });
    return {
      addedCount: Number(raw.addedCount ?? 0),
      items: (raw.items ?? []).map(normalizeChecklistItem),
    };
  },

  async completeChecklistPurchase(): Promise<{
    restockedCount: number;
    items: ChecklistItem[];
  }> {
    const raw = await requestJson<{
      restockedCount: number;
      items: Record<string, unknown>[];
    }>('/api/checklist/complete-purchase', {
      method: 'POST',
    });
    return {
      restockedCount: Number(raw.restockedCount ?? 0),
      items: (raw.items ?? []).map(normalizeChecklistItem),
    };
  },

  getChecklistWhatsAppText(): Promise<{ text: string }> {
    return requestJson<{ text: string }>('/api/checklist/whatsapp-text');
  },

  async getPrepTasks(): Promise<{ tasks: PrepTask[] }> {
    const raw = await requestJson<{ tasks: Record<string, unknown>[] }>(
      '/api/prep',
    );
    return { tasks: (raw.tasks ?? []).map(normalizePrepTask) };
  },

  async generatePrepTasks(): Promise<{ tasks: PrepTask[] }> {
    const raw = await requestJson<{ tasks: Record<string, unknown>[] }>(
      '/api/prep/generate',
      { method: 'POST' },
    );
    return { tasks: (raw.tasks ?? []).map(normalizePrepTask) };
  },

  async updatePrepTask(
    id: number,
    is_done: boolean,
  ): Promise<{ task: PrepTask }> {
    const raw = await requestJson<{ task: Record<string, unknown> }>(
      `/api/prep/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ is_done }),
      },
    );
    return { task: normalizePrepTask(raw.task) };
  },

  clearCompletedPrepTasks(): Promise<{ deletedCount: number }> {
    return requestJson<{ deletedCount: number }>('/api/prep/completed', {
      method: 'DELETE',
    });
  },

  markRecipeCooked(
    id: number,
    payload: MarkRecipeCookedInput = {},
  ): Promise<{ updatedPantry: PantryItem[] }> {
    return requestJson<{ updatedPantry: PantryItem[] }>(
      `/api/recipes/${id}/cooked`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async getChatHistory(): Promise<ChatHistoryResponse> {
    const raw = await requestJson<{
      messages: Record<string, unknown>[];
      mode: ChatMode;
    }>('/api/chat');
    return {
      messages: (raw.messages ?? []).map(normalizeChatMessage),
      mode: raw.mode === 'gemini' ? 'gemini' : 'offline',
    };
  },

  async sendChatMessage(message: string): Promise<ChatResponse> {
    const raw = await requestJson<{
      reply: Record<string, unknown>;
      mode: ChatMode;
      mutated: ChatResponse['mutated'];
    }>('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    return {
      reply: normalizeChatMessage(raw.reply),
      mode: raw.mode === 'gemini' ? 'gemini' : 'offline',
      mutated: raw.mutated ?? {
        pantry: false,
        checklist: false,
        mealPlan: false,
        prep: false,
        recipes: false,
      },
    };
  },

  clearChatHistory(): Promise<{ cleared: true }> {
    return requestJson<{ cleared: true }>('/api/chat', {
      method: 'DELETE',
    });
  },

  getSettingsStatus(): Promise<SettingsStatus> {
    return requestJson<SettingsStatus>('/api/settings/status');
  },

  saveApiKey(
    apiKey: string,
  ): Promise<{ hasGeminiKey: boolean; source: string }> {
    return requestJson<{ hasGeminiKey: boolean; source: string }>(
      '/api/settings/api-key',
      {
        method: 'POST',
        body: JSON.stringify({ apiKey }),
      },
    );
  },

  async saveShopLabels(
    shopLabels: ShopLabels,
  ): Promise<{ shopLabels: ShopLabels }> {
    // Server expects flat keys at root: { 'Sabzi Mandi': '...', Kirana: '...', ... }
    return requestJson<{ shopLabels: ShopLabels }>(
      '/api/settings/shop-labels',
      {
        method: 'PUT',
        body: JSON.stringify(shopLabels),
      },
    );
  },

  async createRecipe(
    body: CreateRecipeInput,
  ): Promise<{ recipe: RecipeSuggestion }> {
    const raw = await requestJson<{ recipe: Record<string, unknown> }>(
      '/api/recipes',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return { recipe: normalizeRecipe(raw.recipe) };
  },

  async updateRecipe(
    id: number,
    body: CreateRecipeInput,
  ): Promise<{ recipe: RecipeSuggestion }> {
    const raw = await requestJson<{ recipe: Record<string, unknown> }>(
      `/api/recipes/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      },
    );
    return { recipe: normalizeRecipe(raw.recipe) };
  },

  deleteRecipe(id: number): Promise<{ deleted: true; id: number }> {
    return requestJson<{ deleted: true; id: number }>(`/api/recipes/${id}`, {
      method: 'DELETE',
    });
  },

  async bulkUploadRecipes(body: {
    recipes: CreateRecipeInput[];
    mode?: 'skip_duplicates' | 'strict';
  }): Promise<{
    createdCount: number;
    skippedCount: number;
    skippedTitles: string[];
    recipes: RecipeSuggestion[];
  }> {
    const raw = await requestJson<{
      createdCount: number;
      skippedCount: number;
      skippedTitles: string[];
      recipes: Record<string, unknown>[];
    }>('/api/recipes/bulk', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return {
      createdCount: Number(raw.createdCount ?? 0),
      skippedCount: Number(raw.skippedCount ?? 0),
      skippedTitles: raw.skippedTitles ?? [],
      recipes: (raw.recipes ?? []).map(normalizeRecipe),
    };
  },

  bulkDeletePantry(ids: number[]): Promise<{ deletedCount: number }> {
    return requestJson<{ deletedCount: number }>('/api/pantry/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  getPantryCatalog(): Promise<{ items: UpsertPantryInput[] }> {
    return requestJson<{ items: UpsertPantryInput[] }>('/api/pantry/catalog');
  },

  bulkDeleteRecipes(ids: number[]): Promise<{ deletedCount: number }> {
    return requestJson<{ deletedCount: number }>('/api/recipes/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  getHouseholds(): Promise<{
    activeHouseholdId: string;
    households: HouseholdInfo[];
  }> {
    return requestJson<{
      activeHouseholdId: string;
      households: HouseholdInfo[];
    }>('/api/households');
  },

  createHousehold(name: string): Promise<{ household: HouseholdInfo }> {
    return requestJson<{ household: HouseholdInfo }>('/api/households', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  joinHousehold(invite_code: string): Promise<{ household: HouseholdInfo }> {
    return requestJson<{ household: HouseholdInfo }>('/api/households/join', {
      method: 'POST',
      body: JSON.stringify({ invite_code }),
    });
  },

  rotateHouseholdInvite(id: string): Promise<{ invite_code: string }> {
    return requestJson<{ invite_code: string }>(`/api/households/${id}/rotate-invite`, {
      method: 'POST',
    });
  },

  deleteHousehold(id: string): Promise<{ deleted: true; id: string }> {
    return requestJson<{ deleted: true; id: string }>(`/api/households/${id}`, {
      method: 'DELETE',
    });
  },

  renameHousehold(id: string, name: string): Promise<{ id: string; name: string }> {
    return requestJson<{ id: string; name: string }>(`/api/households/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  },

  getHouseholdMembers(id: string): Promise<{ members: HouseholdMember[] }> {
    return requestJson<{ members: HouseholdMember[] }>(`/api/households/${id}/members`);
  },

  updateMemberName(
    id: string,
    name: string,
  ): Promise<{ member: { user_id: string; name: string; email?: string } }> {
    return requestJson<{ member: { user_id: string; name: string; email?: string } }>(
      `/api/households/${id}/member-name`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      },
    );
  },

  getTasks(): Promise<{ tasks: HouseholdTask[] }> {
    return requestJson<{ tasks: HouseholdTask[] }>('/api/tasks');
  },

  createTask(input: CreateHouseholdTaskInput): Promise<{ task: HouseholdTask }> {
    return requestJson<{ task: HouseholdTask }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateTask(
    id: number,
    patch: UpdateHouseholdTaskInput,
  ): Promise<{ task: HouseholdTask; nextTask: HouseholdTask | null }> {
    return requestJson<{ task: HouseholdTask; nextTask: HouseholdTask | null }>(
      `/api/tasks/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  },

  deleteTask(id: number): Promise<{ deleted: true }> {
    return requestJson<{ deleted: true }>(`/api/tasks/${id}`, {
      method: 'DELETE',
    });
  },

  bulkDeleteTasks(ids: number[]): Promise<{ deletedCount: number }> {
    return requestJson<{ deletedCount: number }>('/api/tasks/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  getMorningDigest(date?: string): Promise<MorningDigest> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : '';
    return requestJson<MorningDigest>(`/api/reminders/digest${qs}`);
  },

  updateReminderSettings(patch: Partial<ReminderSettings>): Promise<ReminderSettings> {
    return requestJson<ReminderSettings>('/api/reminders/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  getVapidPublicKey(): Promise<{ configured: boolean; publicKey: string | null }> {
    return requestJson<{ configured: boolean; publicKey: string | null }>(
      '/api/reminders/vapid-public-key',
    );
  },

  subscribePush(sub: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }): Promise<{ subscribed: true }> {
    return requestJson<{ subscribed: true }>('/api/reminders/subscribe', {
      method: 'POST',
      body: JSON.stringify(sub),
    });
  },

  unsubscribePush(endpoint: string): Promise<{ removed: boolean }> {
    return requestJson<{ removed: boolean }>('/api/reminders/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    });
  },

  sendTestPush(): Promise<{ sentCount: number; removedCount: number }> {
    return requestJson<{ sentCount: number; removedCount: number }>(
      '/api/reminders/test-push',
      {
        method: 'POST',
      },
    );
  },
};

export const api: typeof remoteApi = new Proxy(remoteApi, {
  get(target, prop, receiver) {
    if (isGuestModeEnabled() && typeof prop === 'string' && prop in localGuestStore) {
      const fn = (localGuestStore as Record<string, unknown>)[prop];
      if (typeof fn === 'function') {
        return (...args: unknown[]) => fn.apply(localGuestStore, args);
      }
    }
    return Reflect.get(target, prop, receiver);
  },
});
