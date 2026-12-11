import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Loader2, Sparkles, X } from 'lucide-react';
import { AuthPage } from './components/AuthPage';
import { ResetPasswordPage } from './components/ResetPasswordPage';
import type { BulkUploadMode } from './components/BulkUploadModal';
import { FloatingCopilotBubble } from './components/FloatingCopilotBubble';
import { LayoutShell, type ActiveTab } from './components/LayoutShell';

const AddRecipeModal = lazy(() =>
  import('./components/AddRecipeModal').then((m) => ({ default: m.AddRecipeModal })),
);
const BulkUploadModal = lazy(() =>
  import('./components/BulkUploadModal').then((m) => ({ default: m.BulkUploadModal })),
);
const ChatCopilotPanel = lazy(() =>
  import('./components/ChatCopilotPanel').then((m) => ({ default: m.ChatCopilotPanel })),
);
const CookModeModal = lazy(() =>
  import('./components/CookModeModal').then((m) => ({ default: m.CookModeModal })),
);
const HouseholdModal = lazy(() =>
  import('./components/HouseholdModal').then((m) => ({ default: m.HouseholdModal })),
);
const OnboardingWizard = lazy(() =>
  import('./components/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard })),
);
const RecipePreviewDrawer = lazy(() =>
  import('./components/RecipePreviewDrawer').then((m) => ({ default: m.RecipePreviewDrawer })),
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
import { useToast } from './components/ToastProvider';
import {
  ChecklistPage,
  type ChecklistBucketFilter,
} from './pages/ChecklistPage';
import {
  CookNowPage,
  type CookFilterKey,
} from './pages/CookNowPage';
import { DashboardPage } from './pages/DashboardPage';
import { MealPlanPage } from './pages/MealPlanPage';
import { PantryPage, type PantryStatusFilter } from './pages/PantryPage';
import { TasksPage } from './pages/TasksPage';
import {
  ApiError,
  api,
  remoteApi,
  getActiveHouseholdId,
  loadCachedBootstrap,
  saveCachedBootstrap,
  setActiveHouseholdId,
  setAuthTokenProvider,
  setOnUnauthorized,
  setPendingInviteCode,
  type BootstrapPayload,
  type HouseholdInfo,
  type HouseholdMember,
} from './lib/api';
import {
  clearGuestWorkspace,
  hasGuestWorkspaceData,
  isGuestModeEnabled,
  localGuestStore,
  setGuestModeEnabled,
} from './lib/localGuestStore';
import {
  applyTheme,
  getStoredAmbientEnabled,
  getStoredTheme,
  setStoredAmbientEnabled,
  setStoredTheme,
  type ThemeId,
} from './lib/theme';
import {
  loadEnabledFeatures,
  saveEnabledFeatures,
  type EnabledFeatures,
} from './lib/features';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  enqueueOfflineMutation,
  loadOfflineQueue,
  saveOfflineQueue,
  type OfflineMutation,
} from './lib/offlineQueue';
import type {
  AddChecklistItemInput,
  ChatMessage,
  ChatMode,
  ChecklistResponse,
  CreateHouseholdTaskInput,
  DayOfWeek,
  HouseholdTask,
  KitchenProfile,
  MarkRecipeCookedInput,
  MealPlanSlotWithRecipe,
  MealType,
  PantryCategory,
  PantryItem,
  PantrySummary,
  PatchPantryInput,
  PrepTask,
  RecipeIngredient,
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
} from './types/api';
import {
  loadCachedShopLabels,
  normalizeShopLabels,
  saveCachedShopLabels,
} from './utils/shopLabels';

const EMPTY_SUMMARY: PantrySummary = {
  total: 0,
  plenty: 0,
  low: 0,
  out: 0,
  useSoon: 0,
};

const EMPTY_CHECKLIST: ChecklistResponse = {
  items: [],
  totals: {
    totalInr: 0,
    remainingInr: 0,
    totalCount: 0,
    checkedCount: 0,
    byBucket: {},
  },
};

const DEFAULT_PROFILE: KitchenProfile = {
  id: 1,
  servings: 2,
  cooking_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  priorities: ['Quick prep', 'High protein'],
  appliances: ['Gas Stove', 'Pressure Cooker', 'Kadai / Tawa', 'Mixie'],
  dietary: ['Vegetarian'],
  dislikes: [],
  cuisines: ['North Indian', 'South Indian'],
  onboarding_completed: false,
  updated_at: '',
};

const DEFAULT_SETTINGS_STATUS: SettingsStatus = {
  hasGeminiKey: false,
  source: 'none',
  model: 'gemini-4-hydrogen',
};

function computeSummary(items: PantryItem[]): PantrySummary {
  let plenty = 0;
  let low = 0;
  let out = 0;
  let useSoon = 0;
  for (const item of items) {
    if (item.status === 'plenty') plenty += 1;
    else if (item.status === 'low') low += 1;
    else if (item.status === 'out') out += 1;
    if (Boolean(item.use_soon)) useSoon += 1;
  }
  return { total: items.length, plenty, low, out, useSoon };
}

const VALID_CATEGORIES: ReadonlySet<PantryCategory> = new Set([
  'Sabzi & Herbs',
  'Kirana & Grains',
  'Dairy & Paneer',
  'Masala Dabba & Oils',
  'Proteins',
]);

function coerceCategory(raw: string): PantryCategory {
  return VALID_CATEGORIES.has(raw as PantryCategory)
    ? (raw as PantryCategory)
    : 'Kirana & Grains';
}

export function App() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [enabledFeatures, setEnabledFeatures] = useState<EnabledFeatures>(() =>
    loadEnabledFeatures(),
  );
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [syncingWorkspace, setSyncingWorkspace] = useState(false);

  // Pantry state
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [summary, setSummary] = useState<PantrySummary>(EMPTY_SUMMARY);
  const [pantryLoading, setPantryLoading] = useState(true);
  const [pantryError, setPantryError] = useState<string | null>(null);
  const [pantryCategory, setPantryCategory] = useState<'All' | PantryCategory>('All');
  const [pantryStatus, setPantryStatus] = useState<PantryStatusFilter>('all');

  // Cook Now state
  const [suggestions, setSuggestions] = useState<RecipeSuggestion[]>([]);
  const [allRecipes, setAllRecipes] = useState<RecipeSuggestion[]>([]);
  const [recipesLoading, setRecipesLoading] = useState(true);
  const [recipesError, setRecipesError] = useState<string | null>(null);
  const [cookFilter, setCookFilter] = useState<CookFilterKey>('all');
  const [cookCuisine, setCookCuisine] = useState<string>('All');
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeSuggestion | null>(null);
  const [selectedRecipeLoading, setSelectedRecipeLoading] = useState(false);

  // V2 Profile, Onboarding Wizard & Meal Plan state
  const [profile, setProfile] = useState<KitchenProfile>(DEFAULT_PROFILE);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardBannerDismissed, setWizardBannerDismissed] = useState(false);
  const [mealPlanSlots, setMealPlanSlots] = useState<MealPlanSlotWithRecipe[]>([]);
  const [mealPlanLoading, setMealPlanLoading] = useState(true);
  const [mealPlanError, setMealPlanError] = useState<string | null>(null);

  // V3 Checklist state
  const [checklistData, setChecklistData] = useState<ChecklistResponse>(EMPTY_CHECKLIST);
  const [checklistLoading, setChecklistLoading] = useState(true);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [checklistBucket, setChecklistBucket] =
    useState<ChecklistBucketFilter>('All Shops');

  // V4 Meal Prep, Household Tasks & Cook Mode state
  const [prepTasks, setPrepTasks] = useState<PrepTask[]>([]);
  const [prepLoading, setPrepLoading] = useState(true);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [householdTasks, setHouseholdTasks] = useState<HouseholdTask[]>([]);
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>({
    enabled: false,
    email: '',
    time: '07:30',
  });
  const [cookModeRecipe, setCookModeRecipe] = useState<RecipeSuggestion | null>(null);

  // V5 AI Co-pilot, Settings & Custom Shop Names state
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatMode, setChatMode] = useState<ChatMode>('offline');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatLoaded, setChatLoaded] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsStatus, setSettingsStatus] = useState<SettingsStatus>(
    DEFAULT_SETTINGS_STATUS,
  );
  const [shopLabels, setShopLabels] = useState<ShopLabels>(() =>
    loadCachedShopLabels(),
  );

  // Auth & Household state
  const [session, setSession] = useState<Session | null>(null);
  const [guestMode, setGuestMode] = useState<boolean>(() => isGuestModeEnabled());
  const [authInitialMode, setAuthInitialMode] = useState<'signin' | 'signup'>('signin');
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [passwordRecovery, setPasswordRecovery] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery'),
  );
  const [households, setHouseholds] = useState<HouseholdInfo[]>([]);
  const [householdMembers, setHouseholdMembers] = useState<HouseholdMember[]>([]);
  const [activeHouseholdId, setActiveHouseholdIdState] = useState<string | null>(() => {
    const stored = getActiveHouseholdId();
    if (isSupabaseConfigured && stored === 'default-household') {
      setActiveHouseholdId(null);
      return null;
    }
    return stored;
  });
  const [householdModalOpen, setHouseholdModalOpen] = useState(false);

  // Add / Edit Recipe & Bulk Upload modal state
  const [addRecipeOpen, setAddRecipeOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<RecipeSuggestion | null>(null);
  const [bulkUploadTab, setBulkUploadTab] = useState<BulkUploadMode | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineMutation[]>(() =>
    loadOfflineQueue(),
  );
  const [themeId, setThemeId] = useState<ThemeId>(() => getStoredTheme());
  const [ambientEnabled, setAmbientEnabled] = useState<boolean>(() =>
    getStoredAmbientEnabled(),
  );

  function handleChangeTheme(next: ThemeId) {
    setThemeId(next);
    setStoredTheme(next);
    applyTheme(next);
  }

  function handleToggleAmbient(enabled: boolean) {
    setAmbientEnabled(enabled);
    setStoredAmbientEnabled(enabled);
  }

  useEffect(() => {
    if (!supabase) {
      setAuthTokenProvider(null);
      setAuthLoading(false);
      return;
    }

    setAuthTokenProvider(async () => {
      const { data } = await supabase!.auth.getSession();
      return data.session?.access_token ?? null;
    });

    setOnUnauthorized(() => {
      void supabase!.auth.signOut();
      setSession(null);
    });

    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      setSession(nextSession ?? null);
      setAuthLoading(false);
    });

    return () => {
      sub.subscription.unsubscribe();
      setAuthTokenProvider(null);
      setOnUnauthorized(null);
    };
  }, []);

  // Migrate local guest data to cloud when user signs in / signs up
  useEffect(() => {
    if (!session || !hasGuestWorkspaceData()) return;
    let cancelled = false;
    setGuestModeEnabled(false);
    setGuestMode(false);
    void (async () => {
      try {
        const res = await localGuestStore.migrateToCloud(remoteApi);
        if (cancelled) return;
        clearGuestWorkspace();
        showToast(
          `Synced local data to cloud (${res.pantryCount} pantry, ${res.checklistCount} shop, ${res.taskCount} tasks).`,
          'success',
        );
        await loadAllWorkspaceData();
      } catch {
        // Keep local guest data intact if migration fails so nothing is lost
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  const refreshHouseholds = useCallback(async () => {
    try {
      const res = await api.getHouseholds();
      setHouseholds(res.households);
      if (res.activeHouseholdId) {
        setActiveHouseholdId(res.activeHouseholdId);
        setActiveHouseholdIdState(res.activeHouseholdId);
        try {
          const mRes = await api.getHouseholdMembers(res.activeHouseholdId);
          setHouseholdMembers(mRes.members);
        } catch {
          // Ignore member fetch errors
        }
      }
    } catch {
      // Ignore if offline
    }
  }, []);

  const refreshPantry = useCallback(async () => {
    setPantryLoading(true);
    try {
      const res = await api.getPantry();
      setPantryItems(res.items);
      setSummary(res.summary);
      setPantryError(null);
      setApiConnected(true);
    } catch (err) {
      setPantryError(
        err instanceof Error ? err.message : 'Failed to load pantry items.',
      );
      setApiConnected(false);
    } finally {
      setPantryLoading(false);
    }
  }, []);

  const refreshAllRecipes = useCallback(async () => {
    try {
      const res = await api.getRecipeSuggestions({ filter: 'all' });
      setAllRecipes(res.suggestions);
    } catch {
      // Handled by main suggestions / meal plan error states
    }
  }, []);

  const refreshSuggestions = useCallback(async () => {
    setRecipesLoading(true);
    try {
      const res = await api.getRecipeSuggestions({ filter: 'all' });
      setSuggestions(res.suggestions);
      setAllRecipes(res.suggestions);
      setRecipesError(null);
      setApiConnected(true);
    } catch (err) {
      setRecipesError(
        err instanceof Error
          ? err.message
          : 'Failed to load recipe suggestions.',
      );
      setApiConnected(false);
    } finally {
      setRecipesLoading(false);
    }
  }, []);

  const filteredSuggestions = useMemo(() => {
    let list = suggestions;
    if (cookFilter === 'ready') {
      list = list.filter((r) => r.canCookNow);
    } else if (cookFilter === 'almost') {
      list = list.filter(
        (r) => !r.canCookNow && (r.missingIngredients.length <= 2 || r.matchPercent >= 70),
      );
    } else if (cookFilter === 'under20') {
      list = list.filter((r) => r.prep_minutes + r.cook_minutes <= 20);
    } else if (cookFilter === 'highProtein') {
      list = list.filter(
        (r) =>
          r.protein_grams >= 15 ||
          r.dietary_tags.some((t) => t.toLowerCase().includes('high protein')),
      );
    } else if (cookFilter === 'basic') {
      list = list.filter(
        (r) => r.steps.length === 0 || r.prep_minutes + r.cook_minutes <= 5,
      );
    }

    if (cookCuisine && cookCuisine.toLowerCase() !== 'all') {
      const target = cookCuisine.toLowerCase();
      list = list.filter((r) => r.cuisine.toLowerCase() === target);
    }

    if (activeTab === 'cook-now' && searchQuery.trim().length > 0) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q) ||
          r.ingredients.some(
            (ing) =>
              ing.name.toLowerCase().includes(q) ||
              ing.normalizedName.toLowerCase().includes(q),
          ),
      );
    }
    return list;
  }, [suggestions, cookFilter, cookCuisine, searchQuery, activeTab]);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await api.getProfile();
      setProfile(res.profile);
      setProfileLoaded(true);
    } catch {
      // Keep default profile until API is available
    }
  }, []);

  const refreshMealPlan = useCallback(async () => {
    setMealPlanLoading(true);
    try {
      const res = await api.getMealPlan();
      setMealPlanSlots(res.slots);
      setMealPlanError(null);
    } catch (err) {
      setMealPlanError(
        err instanceof Error ? err.message : 'Failed to load weekly meal plan.',
      );
    } finally {
      setMealPlanLoading(false);
    }
  }, []);

  const refreshChecklist = useCallback(async () => {
    setChecklistLoading(true);
    try {
      const res = await api.getChecklist();
      setChecklistData(res);
      setChecklistError(null);
    } catch (err) {
      setChecklistError(
        err instanceof Error ? err.message : 'Failed to load shopping checklist.',
      );
    } finally {
      setChecklistLoading(false);
    }
  }, []);

  const refreshPrepTasks = useCallback(async () => {
    setPrepLoading(true);
    try {
      const res = await api.getPrepTasks();
      setPrepTasks(res.tasks);
      setPrepError(null);
    } catch (err) {
      setPrepError(
        err instanceof Error ? err.message : 'Failed to load meal prep tasks.',
      );
    } finally {
      setPrepLoading(false);
    }
  }, []);

  const refreshChatHistory = useCallback(async () => {
    setChatLoading(true);
    try {
      const res = await api.getChatHistory();
      setChatMessages(res.messages);
      setChatMode(res.mode);
      setChatError(null);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Failed to load AI Co-pilot history.',
      );
    } finally {
      setChatLoading(false);
    }
  }, []);

  const refreshSettingsStatus = useCallback(async () => {
    try {
      const res = await api.getSettingsStatus();
      setSettingsStatus(res);
      if (res.shopLabels) {
        const normalized = normalizeShopLabels(res.shopLabels);
        setShopLabels(normalized);
        saveCachedShopLabels(normalized);
      }
    } catch {
      // Keep defaults if settings endpoint unavailable
    }
  }, []);

  const canLoadData = !isSupabaseConfigured || Boolean(session) || guestMode;

  const applyBootstrapPayload = useCallback((boot: BootstrapPayload) => {
    setHouseholds(boot.households);
    if (boot.activeHouseholdId) {
      setActiveHouseholdId(boot.activeHouseholdId);
      setActiveHouseholdIdState(boot.activeHouseholdId);
      setPendingInviteCode(null);
      void api
        .getHouseholdMembers(boot.activeHouseholdId)
        .then((mRes) => setHouseholdMembers(mRes.members))
        .catch(() => {});
    }
    setPantryItems(boot.pantry.items);
    setSummary(boot.pantry.summary);
    setPantryError(null);
    setSuggestions(boot.suggestions);
    setAllRecipes(boot.suggestions);
    setRecipesError(null);
    setProfile(boot.profile);
    setProfileLoaded(true);
    setMealPlanSlots(boot.mealPlan);
    setMealPlanError(null);
    setChecklistData(boot.checklist);
    setChecklistError(null);
    setPrepTasks(boot.prep);
    setPrepError(null);
    setHouseholdTasks(boot.tasks);
    setReminderSettings(boot.reminderSettings);
    setSettingsStatus(boot.settings);
    if (boot.settings.shopLabels) {
      const normalized = normalizeShopLabels(boot.settings.shopLabels);
      setShopLabels(normalized);
      saveCachedShopLabels(normalized);
    }
  }, []);

  const lastBootstrapAtRef = useRef<number>(0);

  const loadAllWorkspaceData = useCallback(async () => {
    lastBootstrapAtRef.current = Date.now();
    const cached = loadCachedBootstrap();
    const hasCache = Boolean(cached);

    if (cached) {
      applyBootstrapPayload(cached);
      setPantryLoading(false);
      setRecipesLoading(false);
      setMealPlanLoading(false);
      setChecklistLoading(false);
      setPrepLoading(false);
    } else {
      setPantryLoading(true);
      setRecipesLoading(true);
      setMealPlanLoading(true);
      setChecklistLoading(true);
      setPrepLoading(true);
    }

    setSyncingWorkspace(true);
    setChatLoaded(false);

    try {
      const boot = await api.getBootstrap();
      applyBootstrapPayload(boot);
      saveCachedBootstrap(boot);
      setApiConnected(true);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to load kitchen workspace.';
      if (!hasCache) {
        setPantryError(msg);
        setRecipesError(msg);
        setMealPlanError(msg);
        setChecklistError(msg);
        setPrepError(msg);
      }
      setApiConnected(false);
      showToast(msg, 'error');
    } finally {
      setPantryLoading(false);
      setRecipesLoading(false);
      setMealPlanLoading(false);
      setChecklistLoading(false);
      setPrepLoading(false);
      setSyncingWorkspace(false);
    }
  }, [applyBootstrapPayload, showToast]);

  useEffect(() => {
    if (!canLoadData) return;
    void loadAllWorkspaceData();
  }, [canLoadData, loadAllWorkspaceData]);

  useEffect(() => {
    if (!canLoadData || !copilotOpen || chatLoaded) return;
    setChatLoaded(true);
    void refreshChatHistory();
  }, [canLoadData, copilotOpen, chatLoaded, refreshChatHistory]);

  async function syncAfterPantryChange() {
    await Promise.all([
      refreshPantry(),
      refreshSuggestions(),
      refreshAllRecipes(),
      refreshMealPlan(),
    ]);
  }

  async function handleSelectRecipe(recipe: RecipeSuggestion) {
    setSelectedRecipe(recipe);
    setSelectedRecipeLoading(true);
    try {
      const res = await api.getRecipeById(recipe.id);
      setSelectedRecipe(res.recipe);
    } catch {
      // Keep already-loaded suggestion data
    } finally {
      setSelectedRecipeLoading(false);
    }
  }

  async function handleStartCookMode(recipe: RecipeSuggestion) {
    setSelectedRecipe(null);
    setCookModeRecipe(recipe);
    try {
      const res = await api.getRecipeById(recipe.id);
      setCookModeRecipe(res.recipe);
    } catch {
      // Keep passed recipe data if fetch fails
    }
  }

  async function handleFinishCook(
    recipeId: number,
    payload: MarkRecipeCookedInput,
  ) {
    await api.markRecipeCooked(recipeId, payload);
    await syncAfterPantryChange();
  }

  async function handleUpsertPantryItem(input: UpsertPantryInput) {
    const res = await api.upsertPantryItem(input);
    setPantryItems((prev) => {
      const idx = prev.findIndex((i) => i.id === res.item.id);
      const next =
        idx >= 0
          ? prev.map((i) => (i.id === res.item.id ? res.item : i))
          : [res.item, ...prev];
      setSummary(computeSummary(next));
      return next;
    });
    await syncAfterPantryChange();
  }

  async function handleUpdatePantryItem(id: number, patch: PatchPantryInput) {
    setPantryItems((prev) => {
      const next = prev.map((item) => {
        if (item.id !== id) return item;
        return {
          ...item,
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.quantity_label !== undefined
            ? { quantity_label: patch.quantity_label }
            : {}),
          ...(patch.use_soon !== undefined
            ? { use_soon: patch.use_soon ? 1 : 0 }
            : {}),
        };
      });
      setSummary(computeSummary(next));
      return next;
    });

    try {
      await api.updatePantryItem(id, patch);
      await syncAfterPantryChange();
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setOfflineQueue(
          enqueueOfflineMutation({ kind: 'updatePantry', itemId: id, patch }),
        );
        return;
      }
      await refreshPantry();
      throw err;
    }
  }

  async function handleDeletePantryItem(id: number) {
    setPantryItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      setSummary(computeSummary(next));
      return next;
    });

    try {
      await api.deletePantryItem(id);
      await syncAfterPantryChange();
    } catch (err) {
      await refreshPantry();
      throw err;
    }
  }

  async function handleStockMasalaDabba(): Promise<number> {
    const res = await api.stockMasalaDabba();
    await syncAfterPantryChange();
    return res.updatedCount;
  }

  async function handleMarkIngredientStocked(ing: RecipeIngredient) {
    await api.upsertPantryItem({
      name: ing.name,
      category: coerceCategory(ing.category),
      shop_bucket: ing.shopBucket,
      status: 'plenty',
      quantity_label: ing.packSize || '1 pack',
      default_pack: ing.packSize || '1 pack',
      estimated_inr: ing.estimatedInr || 40,
      is_perishable:
        ing.shopBucket === 'Sabzi Mandi' || ing.shopBucket === 'Dairy',
    });

    await syncAfterPantryChange();
    if (selectedRecipe) {
      try {
        const updated = await api.getRecipeById(selectedRecipe.id);
        setSelectedRecipe(updated.recipe);
      } catch {
        // Ignore if drawer closed
      }
    }
  }

  async function handleAddIngredientToShopList(ing: RecipeIngredient) {
    await api.addChecklistItem({
      ingredient_name: ing.name,
      shop_bucket: ing.shopBucket,
      pack_label: ing.packSize || '1 pack',
      estimated_inr: ing.estimatedInr || 40,
      source: 'meal_plan',
    });
    await refreshChecklist();
  }

  async function handleCompleteWizard(profileUpdate: UpdateKitchenProfileInput) {
    const res = await api.updateProfile({
      ...profileUpdate,
      onboarding_completed: true,
    });
    setProfile(res.profile);
    setProfileLoaded(true);

    const planRes = await api.generateMealPlan({ respectLocked: false });
    setMealPlanSlots(planRes.slots);
    setMealPlanError(null);
    setWizardOpen(false);
    setWizardBannerDismissed(true);
    setActiveTab('meal-plan');
    await Promise.all([refreshPantry(), refreshSuggestions(), refreshAllRecipes()]);
  }

  async function handleRegenerateWeek(options?: {
    respectLocked?: boolean;
    days?: DayOfWeek[];
    mealTypes?: MealType[];
  }) {
    const res = await api.generateMealPlan({
      respectLocked: options?.respectLocked ?? true,
      days: options?.days,
      mealTypes: options?.mealTypes,
    });
    setMealPlanSlots(res.slots);
    setMealPlanError(null);
  }

  function applyUpdatedSlot(updatedSlot: MealPlanSlotWithRecipe) {
    setMealPlanSlots((prev) => {
      const idx = prev.findIndex(
        (s) =>
          s.day_of_week === updatedSlot.day_of_week &&
          s.meal_type === updatedSlot.meal_type,
      );
      if (idx >= 0) {
        return prev.map((s, i) => (i === idx ? updatedSlot : s));
      }
      return [...prev, updatedSlot];
    });
  }

  async function handleUpdateSlot(input: UpdateMealPlanSlotInput) {
    const prevSlots = mealPlanSlots;
    const matchedRecipe =
      input.recipe_id !== undefined && input.recipe_id !== null
        ? (allRecipes.find((r) => r.id === input.recipe_id) ?? null)
        : null;

    setMealPlanSlots((prev) => {
      const idx = prev.findIndex(
        (s) => s.day_of_week === input.day_of_week && s.meal_type === input.meal_type,
      );
      const existing = idx >= 0 ? prev[idx] : null;
      const nextRecipeId = input.recipe_id !== undefined ? input.recipe_id : (existing?.recipe_id ?? null);
      const nextCustomTitle =
        input.custom_title !== undefined ? input.custom_title : (existing?.custom_title ?? null);
      const nextRecipe =
        input.recipe_id !== undefined
          ? matchedRecipe
          : (existing?.recipe ?? null);
      const nextIsCooked =
        input.is_cooked !== undefined ? input.is_cooked : (existing?.is_cooked ?? false);
      const nextIsLocked =
        input.is_locked !== undefined ? input.is_locked : (existing?.is_locked ?? false);
      const clearing = input.recipe_id === null && (input.custom_title === null || input.custom_title === undefined);
      const optimisticSlot: MealPlanSlotWithRecipe = {
        id: existing?.id ?? 0,
        day_of_week: input.day_of_week,
        meal_type: input.meal_type,
        recipe_id: nextRecipeId,
        custom_title: nextCustomTitle,
        is_locked: nextIsLocked,
        is_cooked: nextIsCooked,
        recipe: nextRecipe,
        dishes: clearing
          ? []
          : nextRecipeId !== null || nextCustomTitle
            ? [
                {
                  id: existing?.dishes?.[0]?.id ?? -Date.now(),
                  slot_id: existing?.id ?? 0,
                  recipe_id: nextRecipeId,
                  custom_title: nextCustomTitle,
                  is_cooked: nextIsCooked,
                  position: 0,
                  recipe: nextRecipe,
                },
              ]
            : (existing?.dishes ?? []),
      };
      if (idx >= 0) return prev.map((s, i) => (i === idx ? optimisticSlot : s));
      return [...prev, optimisticSlot];
    });

    try {
      const res = await api.updateMealPlanSlot(input);
      applyUpdatedSlot(res.slot);
    } catch (err) {
      setMealPlanSlots(prevSlots);
      showToast(err instanceof Error ? err.message : 'Could not update meal slot.', 'error');
      throw err;
    }
  }

  async function handleAddSlotDish(input: {
    day_of_week: DayOfWeek;
    meal_type: MealType;
    recipe_id?: number | null;
    custom_title?: string | null;
  }) {
    const prevSlots = mealPlanSlots;
    const matchedRecipe =
      input.recipe_id !== undefined && input.recipe_id !== null
        ? (allRecipes.find((r) => r.id === input.recipe_id) ?? null)
        : null;

    setMealPlanSlots((prev) => {
      const idx = prev.findIndex(
        (s) => s.day_of_week === input.day_of_week && s.meal_type === input.meal_type,
      );
      const existing = idx >= 0 ? prev[idx] : null;
      const existingDishes =
        existing?.dishes && existing.dishes.length > 0
          ? existing.dishes
          : existing && (existing.recipe_id !== null || existing.custom_title)
            ? [
                {
                  id: -Date.now() - 1,
                  slot_id: existing.id,
                  recipe_id: existing.recipe_id,
                  custom_title: existing.custom_title,
                  is_cooked: existing.is_cooked,
                  position: 0,
                  recipe: existing.recipe,
                },
              ]
            : [];
      const newDish = {
        id: -Date.now(),
        slot_id: existing?.id ?? 0,
        recipe_id: input.recipe_id ?? null,
        custom_title: input.custom_title ?? null,
        is_cooked: false,
        position: existingDishes.length,
        recipe: matchedRecipe,
      };
      const optimisticSlot: MealPlanSlotWithRecipe = {
        id: existing?.id ?? 0,
        day_of_week: input.day_of_week,
        meal_type: input.meal_type,
        recipe_id: existing?.recipe_id ?? newDish.recipe_id,
        custom_title: existing?.custom_title ?? newDish.custom_title,
        is_locked: existing?.is_locked ?? false,
        is_cooked: existing?.is_cooked ?? false,
        recipe: existing?.recipe ?? matchedRecipe,
        dishes: [...existingDishes, newDish],
      };
      if (idx >= 0) return prev.map((s, i) => (i === idx ? optimisticSlot : s));
      return [...prev, optimisticSlot];
    });

    try {
      const res = await api.addDishToMealPlanSlot(input);
      applyUpdatedSlot(res.slot);
      showToast('Dish added to meal plan.', 'success');
    } catch (err) {
      setMealPlanSlots(prevSlots);
      showToast(err instanceof Error ? err.message : 'Could not add dish to meal plan.', 'error');
      throw err;
    }
  }

  async function handleUpdateDish(
    dishId: number,
    patch: { recipe_id?: number | null; custom_title?: string | null; is_cooked?: boolean },
  ) {
    const prevSlots = mealPlanSlots;
    const matchedRecipe =
      patch.recipe_id !== undefined && patch.recipe_id !== null
        ? (allRecipes.find((r) => r.id === patch.recipe_id) ?? null)
        : undefined;

    setMealPlanSlots((prev) =>
      prev.map((slot) => {
        if (!slot.dishes?.some((d) => d.id === dishId)) return slot;
        const nextDishes = slot.dishes.map((d) =>
          d.id === dishId
            ? {
                ...d,
                ...(patch.recipe_id !== undefined ? { recipe_id: patch.recipe_id } : {}),
                ...(patch.custom_title !== undefined ? { custom_title: patch.custom_title } : {}),
                ...(patch.is_cooked !== undefined ? { is_cooked: patch.is_cooked } : {}),
                ...(matchedRecipe !== undefined ? { recipe: matchedRecipe } : {}),
              }
            : d,
        );
        return { ...slot, dishes: nextDishes };
      }),
    );

    try {
      const res = await api.updateMealPlanDish(dishId, patch);
      applyUpdatedSlot(res.slot);
    } catch (err) {
      setMealPlanSlots(prevSlots);
      showToast(err instanceof Error ? err.message : 'Could not update dish.', 'error');
      throw err;
    }
  }

  async function handleRemoveDish(dishId: number) {
    const prevSlots = mealPlanSlots;
    setMealPlanSlots((prev) =>
      prev.map((slot) => {
        if (!slot.dishes?.some((d) => d.id === dishId)) return slot;
        const nextDishes = slot.dishes.filter((d) => d.id !== dishId);
        return {
          ...slot,
          dishes: nextDishes,
          ...(nextDishes.length === 0
            ? { recipe_id: null, custom_title: null, recipe: null, is_cooked: false }
            : {}),
        };
      }),
    );

    try {
      const res = await api.removeMealPlanDish(dishId);
      applyUpdatedSlot(res.slot);
    } catch (err) {
      setMealPlanSlots(prevSlots);
      showToast(err instanceof Error ? err.message : 'Could not remove dish.', 'error');
      throw err;
    }
  }

  async function handleToggleFavoriteRecipe(recipe: RecipeSuggestion) {
    try {
      const res = await api.toggleFavoriteRecipe(recipe.id);
      if (selectedRecipe?.id === recipe.id) {
        setSelectedRecipe(res.recipe);
      }
      await refreshSuggestions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update favorite.', 'error');
      throw err;
    }
  }

  async function handleAddChecklistItem(input: AddChecklistItemInput) {
    try {
      await api.addChecklistItem(input);
      await refreshChecklist();
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setOfflineQueue(
          enqueueOfflineMutation({ kind: 'addChecklist', input }),
        );
        return;
      }
      throw err;
    }
  }

  async function handleUpdateChecklistItem(
    id: number,
    patch: UpdateChecklistItemInput,
  ) {
    if (patch.is_checked !== undefined) {
      setChecklistData((prev) => {
        const nextItems = prev.items.map((item) =>
          item.id === id ? { ...item, is_checked: Boolean(patch.is_checked) } : item,
        );
        const checkedCount = nextItems.filter((i) => i.is_checked).length;
        const remainingInr = nextItems
          .filter((i) => !i.is_checked)
          .reduce((acc, i) => acc + i.estimated_inr, 0);
        return {
          items: nextItems,
          totals: {
            ...prev.totals,
            checkedCount,
            remainingInr,
          },
        };
      });
    }

    try {
      await api.updateChecklistItem(id, patch);
      await refreshChecklist();
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setOfflineQueue(
          enqueueOfflineMutation({ kind: 'updateChecklist', itemId: id, patch }),
        );
        return;
      }
      await refreshChecklist();
      throw err;
    }
  }

  async function handleDeleteChecklistItem(id: number) {
    await api.deleteChecklistItem(id);
    await refreshChecklist();
  }

  async function handleSyncChecklist(): Promise<number> {
    const res = await api.syncChecklist();
    await refreshChecklist();
    return res.addedCount;
  }

  async function handleCompleteChecklistPurchase(): Promise<number> {
    const res = await api.completeChecklistPurchase();
    await Promise.all([
      refreshChecklist(),
      refreshPantry(),
      refreshSuggestions(),
      refreshAllRecipes(),
      refreshMealPlan(),
    ]);
    return res.restockedCount;
  }

  async function handleToggleAllChecklist(input: {
    is_checked: boolean;
    shop_bucket?: ShopBucket;
    item_type?: 'grocery' | 'household';
  }) {
    const res = await api.toggleAllChecklistItems(input);
    setChecklistData(res);
  }

  async function handleGetWhatsAppText(): Promise<string> {
    const res = await api.getChecklistWhatsAppText();
    return res.text;
  }

  async function handleGeneratePrepPlan() {
    const res = await api.generatePrepTasks();
    setPrepTasks(res.tasks);
    setPrepError(null);
  }

  async function handleTogglePrepTask(id: number, isDone: boolean) {
    setPrepTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, is_done: isDone } : t)),
    );
    try {
      const res = await api.updatePrepTask(id, isDone);
      setPrepTasks((prev) => prev.map((t) => (t.id === id ? res.task : t)));
    } catch (err) {
      if ((err instanceof ApiError && err.status === 0) || !navigator.onLine) {
        setOfflineQueue(
          enqueueOfflineMutation({ kind: 'togglePrep', itemId: id, isDone }),
        );
        showToast('Saved offline — will sync when online.', 'info');
        return;
      }
      await refreshPrepTasks();
      throw err;
    }
  }

  async function refreshTasks() {
    try {
      const res = await api.getTasks();
      setHouseholdTasks(res.tasks);
    } catch {
      // keep existing tasks
    }
  }

  async function handleCreateTask(input: CreateHouseholdTaskInput) {
    const res = await api.createTask(input);
    setHouseholdTasks((prev) => [res.task, ...prev]);
    showToast('Task added.', 'success');
  }

  async function handleUpdateTask(id: number, patch: UpdateHouseholdTaskInput) {
    setHouseholdTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    );
    try {
      const res = await api.updateTask(id, patch);
      setHouseholdTasks((prev) => {
        const mapped = prev.map((t) => (t.id === id ? res.task : t));
        return res.nextTask ? [res.nextTask, ...mapped] : mapped;
      });
      if (res.nextTask) {
        showToast(`Scheduled next occurrence for ${res.nextTask.due_date}.`, 'info');
      }
    } catch (err) {
      if ((err instanceof ApiError && err.status === 0) || !navigator.onLine) {
        setOfflineQueue(
          enqueueOfflineMutation({ kind: 'updateTask', itemId: id, patch }),
        );
        showToast('Saved offline — will sync when online.', 'info');
        return;
      }
      await refreshTasks();
      throw err;
    }
  }

  async function handleDeleteTask(id: number) {
    await api.deleteTask(id);
    setHouseholdTasks((prev) => prev.filter((t) => t.id !== id));
    showToast('Task deleted.', 'info');
  }

  async function handleBulkDeleteTasks(ids: number[]) {
    const res = await api.bulkDeleteTasks(ids);
    const idSet = new Set(ids);
    setHouseholdTasks((prev) => prev.filter((t) => !idSet.has(t.id)));
    showToast(`Deleted ${res.deletedCount} task(s).`, 'info');
  }

  async function handleClearCompletedPrepTasks() {
    const res = await api.clearCompletedPrepTasks();
    setPrepTasks((prev) => prev.filter((t) => !t.is_done));
    showToast(`Cleared ${res.deletedCount} completed prep task(s).`, 'info');
  }

  async function handleSaveReminderSettings(patch: Partial<ReminderSettings>) {
    const updated = await api.updateReminderSettings(patch);
    setReminderSettings(updated);
    showToast('Morning digest settings saved.', 'success');
  }

  function handleOpenRecipeByTitle(recipeTitle: string) {
    const lower = recipeTitle.trim().toLowerCase();
    const match = allRecipes.find(
      (r) =>
        r.title.toLowerCase() === lower ||
        r.slug.toLowerCase() === lower ||
        r.title.toLowerCase().includes(lower),
    );
    if (match) {
      void handleSelectRecipe(match);
    } else {
      setActiveTab('cook-now');
      setSearchQuery(recipeTitle);
    }
  }

  async function handleSendChatMessage(message: string) {
    const tempId = Date.now();
    const optimisticUser: ChatMessage = {
      id: tempId,
      role: 'user',
      content: message,
      actions: [],
      created_at: new Date().toISOString(),
    };

    setChatMessages((prev) => [...prev, optimisticUser]);
    setChatSending(true);
    setChatError(null);

    try {
      const res = await api.sendChatMessage(message);
      setChatMode(res.mode);
      setChatMessages((prev) => [...prev, res.reply]);

      // Immediately refresh any workspace data mutated by the AI Co-pilot
      const tasks: Promise<unknown>[] = [];
      if (res.mutated.pantry) tasks.push(refreshPantry());
      if (res.mutated.recipes || res.mutated.pantry) {
        tasks.push(refreshSuggestions(), refreshAllRecipes());
      }
      if (res.mutated.checklist) tasks.push(refreshChecklist());
      if (res.mutated.mealPlan || res.mutated.pantry) {
        tasks.push(refreshMealPlan());
      }
      if (res.mutated.prep) tasks.push(refreshPrepTasks());

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Failed to send message.',
      );
    } finally {
      setChatSending(false);
    }
  }

  async function handleClearChatHistory() {
    await api.clearChatHistory();
    setChatMessages([]);
    setChatError(null);
  }

  async function handleSaveApiKey(apiKey: string) {
    await api.saveApiKey(apiKey);
    await Promise.all([refreshSettingsStatus(), refreshChatHistory()]);
  }

  async function handleSaveShopLabels(nextLabels: ShopLabels) {
    const normalized = normalizeShopLabels(nextLabels);
    setShopLabels(normalized);
    saveCachedShopLabels(normalized);
    try {
      const res = await api.saveShopLabels(normalized);
      if (res.shopLabels) {
        const synced = normalizeShopLabels(res.shopLabels);
        setShopLabels(synced);
        saveCachedShopLabels(synced);
      }
    } catch (err) {
      // Keep local shop labels even if offline; surface non-404 errors
      if (err instanceof Error && !err.message.includes('404')) {
        throw err;
      }
    }
  }


  async function handleCreateRecipe(body: Parameters<typeof api.createRecipe>[0]) {
    const res = await api.createRecipe(body);
    await Promise.all([refreshSuggestions(), refreshAllRecipes()]);
    return res;
  }

  async function handleUpdateRecipe(id: number, body: Parameters<typeof api.createRecipe>[0]) {
    const res = await api.updateRecipe(id, body);
    await Promise.all([refreshSuggestions(), refreshAllRecipes(), refreshMealPlan()]);
    setSelectedRecipe(res.recipe);
    return res;
  }

  function handleOpenEditRecipe(recipe: RecipeSuggestion) {
    setEditingRecipe(recipe);
    setAddRecipeOpen(true);
  }

  async function handleDuplicateRecipe(recipe: RecipeSuggestion) {
    const res = await api.createRecipe({
      title: `${recipe.title} (Copy)`,
      cuisine: recipe.cuisine,
      meal_types: recipe.meal_types,
      dietary_tags: recipe.dietary_tags,
      appliances_needed: recipe.appliances_needed,
      prep_minutes: recipe.prep_minutes,
      cook_minutes: recipe.cook_minutes,
      servings: recipe.servings,
      protein_grams: recipe.protein_grams,
      calories: recipe.calories,
      ingredients: recipe.ingredients,
      steps: recipe.steps,
      prep_tasks: recipe.prep_tasks,
    });
    await Promise.all([refreshSuggestions(), refreshAllRecipes()]);
    setSelectedRecipe(res.recipe);
  }

  async function handleDeleteRecipe(id: number) {
    await api.deleteRecipe(id);
    setSelectedRecipe(null);
    await Promise.all([refreshSuggestions(), refreshAllRecipes(), refreshMealPlan()]);
  }

  async function handleBulkDeletePantry(ids: number[]) {
    await api.bulkDeletePantry(ids);
    await syncAfterPantryChange();
  }

  async function handleBulkDeleteRecipes(ids: number[]) {
    await api.bulkDeleteRecipes(ids);
    setSelectedRecipe(null);
    await Promise.all([refreshSuggestions(), refreshAllRecipes(), refreshMealPlan()]);
  }

  async function handleBulkDeleteChecklist(ids: number[]) {
    await api.bulkDeleteChecklist(ids);
    await refreshChecklist();
  }

  async function handleSwitchHousehold(id: string) {
    setActiveHouseholdId(id);
    setActiveHouseholdIdState(id);
    await loadAllWorkspaceData();
    setHouseholdModalOpen(false);
  }

  async function handleCreateHousehold(name: string) {
    const res = await api.createHousehold(name);
    setActiveHouseholdId(res.household.id);
    setActiveHouseholdIdState(res.household.id);
    await loadAllWorkspaceData();
    setHouseholdModalOpen(false);
    setWizardBannerDismissed(false);
    setWizardOpen(true);
  }

  async function handleJoinHousehold(inviteCode: string) {
    const res = await api.joinHousehold(inviteCode);
    setActiveHouseholdId(res.household.id);
    setActiveHouseholdIdState(res.household.id);
    await loadAllWorkspaceData();
    setHouseholdModalOpen(false);
  }

  async function handleRotateInvite(id: string) {
    await api.rotateHouseholdInvite(id);
    await refreshHouseholds();
  }

  async function handleDeleteHousehold(id: string) {
    await api.deleteHousehold(id);
    await refreshHouseholds();
  }

  async function handleRenameHousehold(id: string, name: string) {
    await api.renameHousehold(id, name);
    await refreshHouseholds();
    showToast('Household renamed.', 'success');
  }

  async function handleUpdateMemberName(id: string, name: string) {
    await api.updateMemberName(id, name);
    const mRes = await api.getHouseholdMembers(id);
    setHouseholdMembers(mRes.members);
    await refreshTasks();
    showToast('Display name updated.', 'success');
  }

  async function handleSignOut() {
    if (guestMode) {
      setGuestModeEnabled(false);
      setGuestMode(false);
      setAuthInitialMode('signin');
    }
    if (supabase && session) {
      await supabase.auth.signOut();
    }
    setActiveHouseholdId(null);
    setActiveHouseholdIdState(null);
    setSession(null);
  }

  const flushOfflineQueue = useCallback(async () => {
    const queue = loadOfflineQueue();
    if (queue.length === 0) return;
    const remaining: OfflineMutation[] = [];
    for (const item of queue) {
      try {
        if (item.kind === 'updatePantry') {
          await api.updatePantryItem(item.itemId, item.patch);
        } else if (item.kind === 'updateChecklist') {
          await api.updateChecklistItem(item.itemId, item.patch);
        } else if (item.kind === 'addChecklist') {
          await api.addChecklistItem(item.input);
        } else if (item.kind === 'updateTask') {
          await api.updateTask(item.itemId, item.patch);
        } else if (item.kind === 'togglePrep') {
          await api.updatePrepTask(item.itemId, item.isDone);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          remaining.push(item);
        }
      }
    }
    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    if (remaining.length < queue.length) {
      await Promise.all([
        refreshPantry(),
        refreshChecklist(),
        refreshSuggestions(),
        refreshTasks(),
        refreshPrepTasks(),
      ]);
    }
  }, [refreshPantry, refreshChecklist, refreshSuggestions]);

  useEffect(() => {
    function onOnline() {
      void flushOfflineQueue();
    }
    function onFocusOrVisible() {
      if (document.visibilityState !== 'visible') return;
      if (!navigator.onLine) return;
      if (Date.now() - lastBootstrapAtRef.current < 30_000) return;
      lastBootstrapAtRef.current = Date.now();
      api
        .getBootstrap()
        .then((boot) => {
          applyBootstrapPayload(boot);
          saveCachedBootstrap(boot);
          setApiConnected(true);
        })
        .catch(() => {
          // silent background sync
        });
    }
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [flushOfflineQueue]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.key === 'n' || e.key === 'N') && !e.shiftKey) {
        if (
          (activeTab === 'pantry' && enabledFeatures.pantry) ||
          (activeTab === 'shop-list' && enabledFeatures['shop-list']) ||
          (activeTab === 'tasks' && enabledFeatures.tasks)
        ) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('osmp:quick-add'));
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, enabledFeatures]);

  useEffect(() => {
    if (activeTab !== 'home' && !enabledFeatures[activeTab]) {
      setActiveTab('home');
    }
    if (!enabledFeatures.copilot && copilotOpen) {
      setCopilotOpen(false);
    }
  }, [activeTab, enabledFeatures, copilotOpen]);

  function handleChangeFeatures(next: EnabledFeatures) {
    setEnabledFeatures(next);
    saveEnabledFeatures(next);
  }
  function handleJumpToUseSoon() {
    setActiveTab('pantry');
    setPantryCategory('All');
    setPantryStatus('use_soon');
  }

  const showOnboardingPrompt =
    profileLoaded &&
    !profile.onboarding_completed &&
    !wizardBannerDismissed &&
    (activeTab === 'cook-now' || activeTab === 'meal-plan');

  const shopRemainingCount = Math.max(
    0,
    checklistData.totals.totalCount - checklistData.totals.checkedCount,
  );
  const prepRemainingCount =
    prepTasks.filter((t) => !t.is_done).length +
    householdTasks.filter((t) => !t.is_done).length;
  const activeHousehold =
    households.find((h) => h.id === activeHouseholdId) ?? households[0];

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center text-[#575148] text-[14px]">
        Loading your kitchen…
      </div>
    );
  }

  if (isSupabaseConfigured && !session && !guestMode) {
    return (
      <AuthPage
        initialMode={authInitialMode}
        onContinueAsGuest={() => {
          setGuestModeEnabled(true);
          setGuestMode(true);
        }}
      />
    );
  }

  function handleOpenAuthFromGuest(mode: 'signin' | 'signup' = 'signup') {
    setGuestModeEnabled(false);
    setGuestMode(false);
    setAuthInitialMode(mode);
  }

  if (isSupabaseConfigured && session && passwordRecovery) {
    return <ResetPasswordPage onComplete={() => setPasswordRecovery(false)} />;
  }

  return (
    <LayoutShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      summary={summary}
      shopRemainingCount={shopRemainingCount}
      prepRemainingCount={prepRemainingCount}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      onJumpToUseSoon={handleJumpToUseSoon}
      apiConnected={apiConnected}
      syncingWorkspace={syncingWorkspace}
      offlineQueueCount={offlineQueue.length}
      onFlushOfflineQueue={() => void flushOfflineQueue()}
      copilotOpen={copilotOpen}
      onToggleCopilot={() => setCopilotOpen((prev) => !prev)}
      onOpenSettings={() => setSettingsOpen(true)}
      onOpenHousehold={() => setHouseholdModalOpen(true)}
      householdName={activeHousehold?.name}
      userEmail={session?.user?.email ?? null}
      onSignOut={isSupabaseConfigured ? () => void handleSignOut() : undefined}
      ambientEnabled={ambientEnabled}
      enabledFeatures={enabledFeatures}
      isGuestMode={guestMode}
      onOpenAuthFromGuest={() => handleOpenAuthFromGuest('signup')}
      rightPanel={
        enabledFeatures.copilot ? (
          <>
            <FloatingCopilotBubble
              open={copilotOpen}
              onOpen={() => setCopilotOpen(true)}
            />
            <Suspense fallback={null}>
              <ChatCopilotPanel
                open={copilotOpen}
                messages={chatMessages}
                mode={chatMode}
                loading={chatLoading}
                sending={chatSending}
                error={chatError}
                allRecipes={allRecipes}
                onClose={() => setCopilotOpen(false)}
                onOpenSettings={() => setSettingsOpen(true)}
                onSendMessage={handleSendChatMessage}
                onClearHistory={handleClearChatHistory}
                onOpenRecipe={(recipe) => {
                  void handleSelectRecipe(recipe);
                }}
                onStartCookMode={(recipe) => {
                  void handleStartCookMode(recipe);
                }}
              />
            </Suspense>
          </>
        ) : null
      }
    >
      {/* Non-blocking Personalization Prompt Banner */}
      {showOnboardingPrompt && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-[#ECFCCB] border border-[#C4E88B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <Sparkles
              className="w-4 h-4 text-[#4D7C0F] shrink-0 mt-0.5 sm:mt-0"
              strokeWidth={1.75}
            />
            <span className="text-[13px] font-medium text-[#1C1A17]">
              Personalize your Indian kitchen & weekly plan — pick cooking days, appliances, and regional cuisines in 6 quick steps.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="h-8 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[12px] font-medium transition-colors"
            >
              Launch Kitchen Wizard
            </button>
            <button
              type="button"
              onClick={() => setWizardBannerDismissed(true)}
              aria-label="Dismiss personalization prompt"
              className="w-8 h-8 rounded-lg text-[#365314] hover:bg-[#C4E88B]/40 flex items-center justify-center"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {pantryLoading &&
        recipesLoading &&
        allRecipes.length === 0 &&
        pantryItems.length === 0 && (
          <div className="mb-6 rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-8 flex flex-col items-center justify-center gap-3 shadow-[0_2px_12px_rgba(28,26,23,0.04)]">
            <Loader2 className="w-8 h-8 animate-spin text-[#4D7C0F]" strokeWidth={2} />
            <div className="text-center">
              <p className="font-display font-semibold text-[16px] text-[#1C1A17]">
                Loading your house data…
              </p>
              <p className="text-[13px] text-[#6B6358]">
                Fetching pantry, meal plan, tasks, and shopping list
              </p>
            </div>
          </div>
        )}

      {activeTab === 'home' && (
        <DashboardPage
          householdName={activeHousehold?.name}
          loading={pantryLoading || recipesLoading || mealPlanLoading}
          searchQuery={searchQuery}
          enabledFeatures={enabledFeatures}
          summary={summary}
          pantryItems={pantryItems}
          suggestions={allRecipes}
          mealPlanSlots={mealPlanSlots}
          checklistData={checklistData}
          prepTasks={prepTasks}
          householdTasks={householdTasks}
          onNavigate={setActiveTab}
          onSelectRecipe={handleSelectRecipe}
          onStartCookMode={handleStartCookMode}
          onToggleChecklist={async (item) => {
            await handleUpdateChecklistItem(item.id, { is_checked: !item.is_checked });
          }}
          onSyncChecklist={handleSyncChecklist}
          onTogglePrep={(task) => handleTogglePrepTask(task.id, !task.is_done)}
          onToggleHouseholdTask={(task) => handleUpdateTask(task.id, { is_done: !task.is_done })}
          onLoadMorningDigest={() => api.getMorningDigest()}
          onJumpToUseSoon={handleJumpToUseSoon}
        />
      )}

      {activeTab === 'cook-now' && (
        <CookNowPage
          suggestions={filteredSuggestions}
          pantryItems={pantryItems}
          summary={summary}
          loading={recipesLoading}
          error={recipesError}
          activeFilter={cookFilter}
          onFilterChange={setCookFilter}
          activeCuisine={cookCuisine}
          onCuisineChange={setCookCuisine}
          selectedRecipe={selectedRecipe}
          selectedRecipeLoading={selectedRecipeLoading}
          onSelectRecipe={handleSelectRecipe}
          onCloseRecipe={() => setSelectedRecipe(null)}
          onMarkIngredientStocked={handleMarkIngredientStocked}
          onAddToShopList={handleAddIngredientToShopList}
          onStartCookMode={handleStartCookMode}
          onEditRecipe={handleOpenEditRecipe}
          onDuplicateRecipe={handleDuplicateRecipe}
          onDeleteRecipe={handleDeleteRecipe}
          onToggleFavorite={handleToggleFavoriteRecipe}
          onGoToPantry={() => setActiveTab('pantry')}
          onRetry={() => {
            void refreshPantry();
            void refreshSuggestions();
          }}
          onAddRecipe={() => setAddRecipeOpen(true)}
          onBulkUpload={() => setBulkUploadTab('recipes')}
          onBulkDelete={handleBulkDeleteRecipes}
        />
      )}

      {activeTab === 'pantry' && (
        <PantryPage
          items={pantryItems}
          allRecipes={allRecipes}
          shopLabels={shopLabels}
          summary={summary}
          loading={pantryLoading}
          error={pantryError}
          activeCategory={pantryCategory}
          onCategoryChange={setPantryCategory}
          activeStatus={pantryStatus}
          onStatusChange={setPantryStatus}
          searchQuery={searchQuery}
          onUpsertItem={handleUpsertPantryItem}
          onUpdateItem={handleUpdatePantryItem}
          onDeleteItem={handleDeletePantryItem}
          onBulkDelete={handleBulkDeletePantry}
          onStockMasalaDabba={handleStockMasalaDabba}
          onAddToShopList={async (item) => {
            await handleAddChecklistItem({
              ingredient_name: item.name,
              item_type: 'grocery',
              shop_bucket: item.shop_bucket,
              pack_label: item.quantity_label || item.default_pack || '1 pack',
              estimated_inr: item.estimated_inr || 40,
              source: 'manual',
            });
          }}
          onRetry={() => {
            void refreshPantry();
          }}
          onBulkUpload={() => setBulkUploadTab('ingredients')}
        />
      )}

      {activeTab === 'meal-plan' && (
        <MealPlanPage
          profile={profile}
          slots={mealPlanSlots}
          allRecipes={allRecipes}
          loading={mealPlanLoading}
          error={mealPlanError}
          searchQuery={searchQuery}
          selectedRecipe={selectedRecipe}
          selectedRecipeLoading={selectedRecipeLoading}
          onSelectRecipe={handleSelectRecipe}
          onCloseRecipe={() => setSelectedRecipe(null)}
          onMarkIngredientStocked={handleMarkIngredientStocked}
          onAddToShopList={handleAddIngredientToShopList}
          onStartCookMode={handleStartCookMode}
          onEditRecipe={handleOpenEditRecipe}
          onDuplicateRecipe={handleDuplicateRecipe}
          onDeleteRecipe={handleDeleteRecipe}
          onSyncToShopList={async () => {
            await handleSyncChecklist();
            setActiveTab('shop-list');
          }}
          onOpenWizard={() => setWizardOpen(true)}
          onRegenerateWeek={handleRegenerateWeek}
          onUpdateSlot={handleUpdateSlot}
          onAddSlotDish={handleAddSlotDish}
          onUpdateDish={handleUpdateDish}
          onRemoveDish={handleRemoveDish}
          onUpdateProfile={async (patch) => {
            const res = await api.updateProfile(patch);
            setProfile(res.profile);
          }}
          onRetry={() => {
            void refreshProfile();
            void refreshMealPlan();
          }}
        />
      )}

      {activeTab === 'shop-list' && (
        <ChecklistPage
          data={checklistData}
          pantryItems={pantryItems}
          allRecipes={allRecipes}
          shopLabels={shopLabels}
          loading={checklistLoading}
          error={checklistError}
          searchQuery={searchQuery}
          activeBucket={checklistBucket}
          onBucketChange={setChecklistBucket}
          onSaveShopLabels={handleSaveShopLabels}
          onAddItem={handleAddChecklistItem}
          onUpdateItem={handleUpdateChecklistItem}
          onDeleteItem={handleDeleteChecklistItem}
          onSyncChecklist={handleSyncChecklist}
          onCompletePurchase={handleCompleteChecklistPurchase}
          onBulkDelete={handleBulkDeleteChecklist}
          onToggleAll={handleToggleAllChecklist}
          onGetWhatsAppText={handleGetWhatsAppText}
          onRetry={() => {
            void refreshChecklist();
          }}
        />
      )}

      {activeTab === 'tasks' && (
        <TasksPage
          householdTasks={householdTasks}
          prepTasks={prepTasks}
          members={householdMembers}
          loading={prepLoading}
          error={prepError}
          searchQuery={searchQuery}
          onCreateTask={handleCreateTask}
          onUpdateTask={handleUpdateTask}
          onDeleteTask={handleDeleteTask}
          onBulkDeleteTasks={handleBulkDeleteTasks}
          onGeneratePrepPlan={handleGeneratePrepPlan}
          onTogglePrepTask={handleTogglePrepTask}
          onClearCompletedPrepTasks={handleClearCompletedPrepTasks}
          onOpenRecipeByTitle={handleOpenRecipeByTitle}
          onRetry={() => {
            void refreshPrepTasks();
            void refreshTasks();
          }}
        />
      )}

      <Suspense fallback={null}>
        {(activeTab === 'home' ||
          activeTab === 'pantry' ||
          activeTab === 'shop-list' ||
          activeTab === 'tasks') && (
          <RecipePreviewDrawer
            recipe={selectedRecipe}
            loading={selectedRecipeLoading}
            onClose={() => setSelectedRecipe(null)}
            onMarkIngredientStocked={handleMarkIngredientStocked}
            onAddToShopList={handleAddIngredientToShopList}
            onStartCookMode={handleStartCookMode}
            onEditRecipe={handleOpenEditRecipe}
            onDuplicateRecipe={handleDuplicateRecipe}
            onDeleteRecipe={handleDeleteRecipe}
          />
        )}

        {wizardOpen && (
          <OnboardingWizard
            initialProfile={profile}
            onComplete={handleCompleteWizard}
            onSkip={() => setWizardOpen(false)}
          />
        )}

        <CookModeModal
          recipe={cookModeRecipe}
          pantryItems={pantryItems}
          onClose={() => setCookModeRecipe(null)}
          onFinishCook={handleFinishCook}
          onAddPantryItemToShopList={async (item) => {
            await api.addChecklistItem({
              ingredient_name: item.name,
              item_type: 'grocery',
              shop_bucket: item.shop_bucket,
              pack_label: item.quantity_label || '1 pack',
              source: 'pantry_low',
            });
            await refreshChecklist();
          }}
        />

        <SettingsModal
          open={settingsOpen}
          status={settingsStatus}
          reminderSettings={reminderSettings}
          themeId={themeId}
          ambientEnabled={ambientEnabled}
          enabledFeatures={enabledFeatures}
          isGuestMode={guestMode}
          onChangeTheme={handleChangeTheme}
          onToggleAmbient={handleToggleAmbient}
          onChangeFeatures={handleChangeFeatures}
          onUpgradeFromGuest={() => handleOpenAuthFromGuest('signup')}
          onImportGuestBackup={async () => {
            await loadAllWorkspaceData();
          }}
          onClose={() => setSettingsOpen(false)}
          onSaveApiKey={handleSaveApiKey}
          onSaveReminderSettings={handleSaveReminderSettings}
        />

        <AddRecipeModal
          open={addRecipeOpen}
          editingRecipe={editingRecipe}
          pantryItems={pantryItems}
          allRecipes={allRecipes}
          shopLabels={shopLabels}
          onClose={() => {
            setAddRecipeOpen(false);
            setEditingRecipe(null);
          }}
          onSave={(recipe) => {
            void handleSelectRecipe(recipe);
          }}
          onCreateRecipe={handleCreateRecipe}
          onUpdateRecipe={handleUpdateRecipe}
        />

        <BulkUploadModal
          open={bulkUploadTab !== null}
          initialTab={bulkUploadTab ?? 'ingredients'}
          existingPantry={pantryItems}
          existingRecipes={allRecipes}
          onClose={() => setBulkUploadTab(null)}
          onSuccess={async (tab) => {
            if (tab === 'ingredients') {
              await syncAfterPantryChange();
            } else {
              await Promise.all([
                refreshSuggestions(),
                refreshAllRecipes(),
                refreshMealPlan(),
              ]);
            }
          }}
        />

        <HouseholdModal
          open={householdModalOpen}
          onClose={() => setHouseholdModalOpen(false)}
          households={households}
          members={householdMembers}
          activeHouseholdId={activeHousehold?.id ?? activeHouseholdId}
          onSwitchHousehold={handleSwitchHousehold}
          onCreateHousehold={handleCreateHousehold}
          onJoinHousehold={handleJoinHousehold}
          onRotateInvite={handleRotateInvite}
          onRenameHousehold={handleRenameHousehold}
          onUpdateMemberName={handleUpdateMemberName}
          onDeleteHousehold={handleDeleteHousehold}
        />
      </Suspense>
    </LayoutShell>
  );
}

export default App;
