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
  DayOfWeek,
  HealthResponse,
  KitchenProfile,
  MarkRecipeCookedInput,
  MealPlanSlotWithRecipe,
  MealType,
  PantryItem,
  PantryListResponse,
  PatchPantryInput,
  PrepCategory,
  PrepTask,
  RecipeIngredient,
  RecipePrepTask,
  RecipeStep,
  RecipeSuggestion,
  SettingsStatus,
  ShopBucket,
  ShopLabels,
  UpdateChecklistItemInput,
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

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      'Unable to reach the OneStopMealPrep kitchen API. Make sure the local server is running on port 3001.',
      0,
    );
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
  };
}

function normalizeChecklistItem(raw: Record<string, unknown>): ChecklistItem {
  return {
    id: Number(raw.id ?? 0),
    ingredient_name: String(raw.ingredient_name ?? ''),
    normalized_name: String(raw.normalized_name ?? ''),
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

export const api = {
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

  async getChecklist(bucket?: string): Promise<ChecklistResponse> {
    const query = new URLSearchParams();
    if (bucket && bucket !== 'All Shops') {
      query.set('bucket', bucket);
    }
    const qs = query.toString();
    const raw = await requestJson<{
      items: Record<string, unknown>[];
      totals: ChecklistResponse['totals'];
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
};
