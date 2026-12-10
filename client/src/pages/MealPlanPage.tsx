import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import type {
  DayOfWeek,
  KitchenProfile,
  MealPlanSlotWithRecipe,
  MealType,
  RecipeIngredient,
  RecipeSuggestion,
  UpdateKitchenProfileInput,
  UpdateMealPlanSlotInput,
} from '../types/api';
import { RecipePreviewDrawer } from '../components/RecipePreviewDrawer';

const DAYS_ORDER: readonly DayOfWeek[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
];

const JS_DAY_MAP: readonly DayOfWeek[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

function getTodayDayOfWeek(): DayOfWeek {
  return JS_DAY_MAP[new Date().getDay()] ?? 'Mon';
}

const MEAL_COLUMNS: readonly { key: MealType; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch / Tiffin' },
  { key: 'dinner', label: 'Dinner' },
];

interface MealPlanPageProps {
  profile: KitchenProfile;
  slots: MealPlanSlotWithRecipe[];
  allRecipes: RecipeSuggestion[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  selectedRecipe: RecipeSuggestion | null;
  selectedRecipeLoading: boolean;
  onSelectRecipe: (recipe: RecipeSuggestion) => void;
  onCloseRecipe: () => void;
  onMarkIngredientStocked: (ingredient: RecipeIngredient) => Promise<void>;
  onAddToShopList?: (ingredient: RecipeIngredient) => Promise<void>;
  onStartCookMode?: (recipe: RecipeSuggestion) => void;
  onEditRecipe?: (recipe: RecipeSuggestion) => void;
  onDuplicateRecipe?: (recipe: RecipeSuggestion) => Promise<void>;
  onDeleteRecipe?: (id: number) => Promise<void>;
  onSyncToShopList?: () => Promise<void>;
  onOpenWizard: () => void;
  onRegenerateWeek: (options?: {
    respectLocked?: boolean;
    days?: DayOfWeek[];
    mealTypes?: MealType[];
  }) => Promise<void>;
  onUpdateSlot: (input: UpdateMealPlanSlotInput) => Promise<void>;
  onAddSlotDish: (input: {
    day_of_week: DayOfWeek;
    meal_type: MealType;
    recipe_id?: number | null;
    custom_title?: string | null;
  }) => Promise<void>;
  onUpdateDish: (
    dishId: number,
    patch: { recipe_id?: number | null; custom_title?: string | null; is_cooked?: boolean },
  ) => Promise<void>;
  onRemoveDish: (dishId: number) => Promise<void>;
  onUpdateProfile?: (patch: UpdateKitchenProfileInput) => Promise<void>;
  onRetry: () => void;
}

export function MealPlanPage({
  profile,
  slots,
  allRecipes,
  loading,
  error,
  searchQuery,
  selectedRecipe,
  selectedRecipeLoading,
  onSelectRecipe,
  onCloseRecipe,
  onMarkIngredientStocked,
  onAddToShopList,
  onStartCookMode,
  onEditRecipe,
  onDuplicateRecipe,
  onDeleteRecipe,
  onSyncToShopList,
  onOpenWizard,
  onRegenerateWeek,
  onUpdateSlot,
  onAddSlotDish,
  onUpdateDish,
  onRemoveDish,
  onUpdateProfile,
  onRetry,
}: MealPlanPageProps) {
  const [regenerating, setRegenerating] = useState(false);
  const [regenQuickDays, setRegenQuickDays] = useState<DayOfWeek[]>(
    () => profile.quick_cook_days ?? [],
  );
  const [copySourceDay, setCopySourceDay] = useState<DayOfWeek | null>(null);
  const [copyingDay, setCopyingDay] = useState(false);
  const [copiedWeekMenu, setCopiedWeekMenu] = useState(false);
  const [swapSlotSource, setSwapSlotSource] = useState<{
    day: DayOfWeek;
    mealType: MealType;
    slot: MealPlanSlotWithRecipe;
  } | null>(null);
  const [swappingSlots, setSwappingSlots] = useState(false);
  const [regenMenuOpen, setRegenMenuOpen] = useState(false);
  const [regenDays, setRegenDays] = useState<DayOfWeek[]>(() =>
    profile.cooking_days.length > 0 ? [...profile.cooking_days] : [...DAYS_ORDER],
  );
  const [regenMeals, setRegenMeals] = useState<MealType[]>([
    'breakfast',
    'lunch',
    'dinner',
  ]);
  const [respectLocked, setRespectLocked] = useState(true);
  const regenMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!regenMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRegenMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [regenMenuOpen]);

  const [busySlotKey, setBusySlotKey] = useState<string | null>(null);
  const [swapTarget, setSwapTarget] = useState<{
    day: DayOfWeek;
    mealType: MealType;
    mode: 'add' | 'replace';
    dishId?: number;
  } | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerRoleFilter, setPickerRoleFilter] = useState<'all' | 'main' | 'side'>('all');
  const [pickerBasicOnly, setPickerBasicOnly] = useState(false);
  const [customNote, setCustomNote] = useState('');
  const todayDay = getTodayDayOfWeek();
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(todayDay);
  const visibleDays = viewMode === 'week' ? DAYS_ORDER : [selectedDay];

  const slotMap = useMemo(() => {
    const map = new Map<string, MealPlanSlotWithRecipe>();
    for (const slot of slots) {
      map.set(`${slot.day_of_week}:${slot.meal_type}`, slot);
    }
    return map;
  }, [slots]);

  const cookingDaySet = useMemo(
    () => new Set(profile.cooking_days),
    [profile.cooking_days],
  );

  const pickerRecipes = useMemo(() => {
    if (!swapTarget) return [];
    const q = pickerSearch.trim().toLowerCase();
    return allRecipes
      .filter((recipe) => {
        if (pickerRoleFilter !== 'all' && (recipe.dish_role ?? 'main') !== pickerRoleFilter) {
          return false;
        }
        if (pickerBasicOnly && recipe.steps.length > 0 && recipe.prep_minutes + recipe.cook_minutes > 5) {
          return false;
        }
        if (!q) return true;
        return (
          recipe.title.toLowerCase().includes(q) ||
          recipe.cuisine.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aMatchesMeal = a.meal_types.includes(swapTarget.mealType) ? 1 : 0;
        const bMatchesMeal = b.meal_types.includes(swapTarget.mealType) ? 1 : 0;
        if (aMatchesMeal !== bMatchesMeal) return bMatchesMeal - aMatchesMeal;
        return b.matchPercent - a.matchPercent;
      });
  }, [allRecipes, swapTarget, pickerSearch, pickerRoleFilter, pickerBasicOnly]);

  const recentCarryoverTitle = useMemo(() => {
    if (!swapTarget) return null;
    const dayIdx = DAYS_ORDER.indexOf(swapTarget.day);
    const candidates: Array<{ day: DayOfWeek; meal: MealType }> = [];
    if (swapTarget.mealType === 'lunch' && dayIdx > 0) {
      candidates.push({ day: DAYS_ORDER[dayIdx - 1], meal: 'dinner' });
    } else if (swapTarget.mealType === 'dinner') {
      candidates.push({ day: swapTarget.day, meal: 'lunch' });
      if (dayIdx > 0) candidates.push({ day: DAYS_ORDER[dayIdx - 1], meal: 'dinner' });
    } else if (dayIdx > 0) {
      candidates.push({ day: DAYS_ORDER[dayIdx - 1], meal: 'dinner' });
    }
    for (const c of candidates) {
      const s = slotMap.get(`${c.day}:${c.meal}`);
      const firstDishTitle = s?.dishes?.[0]?.recipe?.title ?? s?.recipe?.title;
      if (firstDishTitle && !firstDishTitle.startsWith('Leftovers')) {
        return firstDishTitle;
      }
    }
    return null;
  }, [swapTarget, slotMap]);

  const plannedDishCount = useMemo(
    () =>
      slots.reduce((acc, s) => {
        if (s.dishes && s.dishes.length > 0) return acc + s.dishes.length;
        return acc + (s.recipe_id !== null || Boolean(s.custom_title) ? 1 : 0);
      }, 0),
    [slots],
  );

  const [syncingShop, setSyncingShop] = useState(false);

  const weekBudgetGap = useMemo(() => {
    const missingMap = new Map<string, number>();
    for (const slot of slots) {
      const recipesToCheck =
        slot.dishes && slot.dishes.length > 0
          ? slot.dishes
              .map((d) => d.recipe)
              .filter((r): r is RecipeSuggestion => Boolean(r))
          : slot.recipe
            ? [slot.recipe]
            : [];

      for (const rec of recipesToCheck) {
        for (const ing of rec.missingIngredients) {
          if (ing.optional) continue;
          if (!missingMap.has(ing.normalizedName)) {
            missingMap.set(ing.normalizedName, ing.estimatedInr || 40);
          }
        }
        for (const ing of rec.lowIngredients) {
          if (ing.optional) continue;
          if (!missingMap.has(ing.normalizedName)) {
            missingMap.set(ing.normalizedName, ing.estimatedInr || 40);
          }
        }
      }
    }
    let totalInr = 0;
    for (const price of missingMap.values()) totalInr += price;
    return { count: missingMap.size, totalInr };
  }, [slots]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        regenMenuRef.current &&
        !regenMenuRef.current.contains(e.target as Node)
      ) {
        setRegenMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    setRegenQuickDays(profile.quick_cook_days ?? []);
  }, [profile.quick_cook_days]);

  async function handleRegenerate(options?: {
    respectLocked?: boolean;
    days?: DayOfWeek[];
    mealTypes?: MealType[];
  }) {
    setRegenerating(true);
    setRegenMenuOpen(false);
    try {
      if (onUpdateProfile) {
        await onUpdateProfile({ quick_cook_days: regenQuickDays });
      }
      await onRegenerateWeek(options);
    } finally {
      setRegenerating(false);
    }
  }

  function toggleRegenDay(day: DayOfWeek) {
    setRegenDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  }

  function toggleRegenMeal(meal: MealType) {
    setRegenMeals((prev) =>
      prev.includes(meal) ? prev.filter((m) => m !== meal) : [...prev, meal],
    );
  }

  async function handleToggleLock(slot: MealPlanSlotWithRecipe) {
    const key = `${slot.day_of_week}:${slot.meal_type}`;
    setBusySlotKey(key);
    try {
      await onUpdateSlot({
        day_of_week: slot.day_of_week,
        meal_type: slot.meal_type,
        is_locked: !slot.is_locked,
      });
    } finally {
      setBusySlotKey(null);
    }
  }


  async function handleToggleCooked(slot: MealPlanSlotWithRecipe) {
    const key = `${slot.day_of_week}:${slot.meal_type}`;
    setBusySlotKey(key);
    try {
      await onUpdateSlot({
        day_of_week: slot.day_of_week,
        meal_type: slot.meal_type,
        is_cooked: !slot.is_cooked,
      });
    } finally {
      setBusySlotKey(null);
    }
  }


  async function handleAssignRecipe(
    recipeId: number | null,
    customTitle?: string | null,
    isLocked?: boolean,
  ) {
    if (!swapTarget) return;
    const target = swapTarget;
    const key = `${target.day}:${target.mealType}`;
    setSwapTarget(null);
    setPickerSearch('');
    setCustomNote('');
    setBusySlotKey(key);
    try {
      if (target.mode === 'add') {
        await onAddSlotDish({
          day_of_week: target.day,
          meal_type: target.mealType,
          recipe_id: recipeId,
          custom_title: customTitle ?? null,
        });
      } else if (target.dishId && (recipeId !== null || customTitle)) {
        await onUpdateDish(target.dishId, {
          recipe_id: recipeId,
          custom_title: customTitle ?? null,
        });
      } else {
        await onUpdateSlot({
          day_of_week: target.day,
          meal_type: target.mealType,
          recipe_id: recipeId,
          custom_title: customTitle ?? null,
          ...(isLocked !== undefined ? { is_locked: isLocked } : {}),
        });
      }
    } finally {
      setBusySlotKey((prev) => (prev === key ? null : prev));
    }
  }


  async function handleToggleDishCooked(
    slot: MealPlanSlotWithRecipe,
    dishId: number,
    currentlyCooked: boolean,
  ) {
    const key = `${slot.day_of_week}:${slot.meal_type}`;
    setBusySlotKey(key);
    try {
      if (dishId > 0) {
        await onUpdateDish(dishId, { is_cooked: !currentlyCooked });
      } else {
        await handleToggleCooked(slot);
      }
    } finally {
      setBusySlotKey(null);
    }
  }


  async function handleRemoveSlotDish(
    slot: MealPlanSlotWithRecipe,
    dishId: number,
  ) {
    const key = `${slot.day_of_week}:${slot.meal_type}`;
    setBusySlotKey(key);
    try {
      if (dishId > 0) {
        await onRemoveDish(dishId);
      } else {
        await onUpdateSlot({
          day_of_week: slot.day_of_week,
          meal_type: slot.meal_type,
          recipe_id: null,
          custom_title: null,
          is_locked: false,
        });
      }
    } finally {
      setBusySlotKey(null);
    }
  }


  async function handleCopyWeekMenu() {
    const lines: string[] = ['*Weekly Meal Plan*', ''];
    for (const day of DAYS_ORDER) {
      const mealParts: string[] = [];
      for (const col of MEAL_COLUMNS) {
        const slot = slotMap.get(`${day}:${col.key}`);
        const dishes =
          slot?.dishes && slot.dishes.length > 0
            ? slot.dishes
            : slot && (slot.recipe_id !== null || slot.custom_title)
              ? [{ recipe: slot.recipe, custom_title: slot.custom_title }]
              : [];
        if (dishes.length > 0) {
          const names = dishes
            .map((d) => d.recipe?.title ?? d.custom_title)
            .filter(Boolean)
            .join(' + ');
          if (names) mealParts.push(`${col.label}: ${names}`);
        }
      }
      if (mealParts.length > 0) {
        lines.push(`*${day}*`);
        for (const p of mealParts) lines.push(`• ${p}`);
        lines.push('');
      }
    }
    const text = lines.join('\n').trim();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWeekMenu(true);
      window.setTimeout(() => setCopiedWeekMenu(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleSwapSlots(
    targetDay: DayOfWeek,
    targetMealType: MealType,
    targetSlot: MealPlanSlotWithRecipe,
  ) {
    if (!swapSlotSource) return;
    if (swapSlotSource.day === targetDay && swapSlotSource.mealType === targetMealType) {
      setSwapSlotSource(null);
      return;
    }
    setSwappingSlots(true);
    try {
      const getDishes = (s: MealPlanSlotWithRecipe) =>
        s.dishes && s.dishes.length > 0
          ? s.dishes.map((d) => ({
              recipe_id: d.recipe_id ?? null,
              custom_title: d.custom_title ?? null,
            }))
          : s.recipe_id !== null || s.custom_title
            ? [{ recipe_id: s.recipe_id, custom_title: s.custom_title }]
            : [];

      const sourceDishes = getDishes(swapSlotSource.slot);
      const targetDishes = getDishes(targetSlot);

      await onUpdateSlot({
        day_of_week: swapSlotSource.day,
        meal_type: swapSlotSource.mealType,
        recipe_id: targetDishes[0]?.recipe_id ?? null,
        custom_title: targetDishes[0]?.custom_title ?? null,
        is_locked: swapSlotSource.slot.is_locked,
      });
      for (let i = 1; i < targetDishes.length; i++) {
        await onAddSlotDish({
          day_of_week: swapSlotSource.day,
          meal_type: swapSlotSource.mealType,
          recipe_id: targetDishes[i].recipe_id,
          custom_title: targetDishes[i].custom_title,
        });
      }

      await onUpdateSlot({
        day_of_week: targetDay,
        meal_type: targetMealType,
        recipe_id: sourceDishes[0]?.recipe_id ?? null,
        custom_title: sourceDishes[0]?.custom_title ?? null,
        is_locked: targetSlot.is_locked,
      });
      for (let i = 1; i < sourceDishes.length; i++) {
        await onAddSlotDish({
          day_of_week: targetDay,
          meal_type: targetMealType,
          recipe_id: sourceDishes[i].recipe_id,
          custom_title: sourceDishes[i].custom_title,
        });
      }

      setSwapSlotSource(null);
    } finally {
      setSwappingSlots(false);
    }
  }

  const normalizedSearch = searchQuery.trim().toLowerCase();

  return (
    <div className="space-y-5">
      {/* Calm Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[28px] leading-tight text-[#1C1A17]">
            Weekly Meal Plan
          </h1>
          <p className="mt-1 text-[14px] text-[#6B6358]">
            {profile.servings} servings · {profile.cooking_days.length} cooking days
            {profile.dietary.length > 0 ? ` · ${profile.dietary.join(', ')}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyWeekMenu()}
            className="h-10 sm:h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
            title="Copy whole week's menu for WhatsApp"
          >
            {copiedWeekMenu ? (
              <Check className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={2} />
            ) : (
              <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            <span>{copiedWeekMenu ? 'Copied Menu!' : 'Copy Menu'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenWizard}
            className="h-10 sm:h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Preferences</span>
          </button>

          <div ref={regenMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setRegenMenuOpen((prev) => !prev)}
              disabled={regenerating}
              className="h-10 sm:h-9 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" strokeWidth={1.75} />
              <span>{regenerating ? 'Generating…' : 'Regenerate'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  regenMenuOpen ? 'rotate-180' : ''
                }`}
                strokeWidth={2}
              />
            </button>

            {regenMenuOpen && (
              <div className="fixed inset-x-4 sm:inset-x-auto sm:absolute sm:right-0 z-40 mt-2 sm:w-[340px] rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_12px_32px_rgba(28,26,23,0.12)] p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-[15px] text-[#1C1A17]">
                    Regenerate Options
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleRegenerate({ respectLocked })
                    }
                    className="text-[12px] font-medium text-[#4D7C0F] hover:underline"
                  >
                    Entire Week
                  </button>
                </div>

                {/* Days selector */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-[#575148]">
                      Days
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRegenDays(
                          regenDays.length === DAYS_ORDER.length
                            ? []
                            : [...DAYS_ORDER],
                        )
                      }
                      className="text-[11px] text-[#4D7C0F] hover:underline"
                    >
                      {regenDays.length === DAYS_ORDER.length
                        ? 'Clear'
                        : 'Select All'}
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {DAYS_ORDER.map((day) => {
                      const active = regenDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleRegenDay(day)}
                          className={`h-8 rounded-md text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-[#4D7C0F] text-[#FAF7F2] border-[#4D7C0F]'
                              : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:border-[#4D7C0F]'
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Meals selector */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-[#575148]">
                      Meals
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRegenMeals(
                          regenMeals.length === MEAL_COLUMNS.length
                            ? []
                            : ['breakfast', 'lunch', 'dinner'],
                        )
                      }
                      className="text-[11px] text-[#4D7C0F] hover:underline"
                    >
                      {regenMeals.length === MEAL_COLUMNS.length
                        ? 'Clear'
                        : 'Select All'}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MEAL_COLUMNS.map((m) => {
                      const active = regenMeals.includes(m.key);
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => toggleRegenMeal(m.key)}
                          className={`h-8 px-2 rounded-md text-[12px] font-medium border transition-colors ${
                            active
                              ? 'bg-[#1C1A17] text-[#FAF7F2] border-[#1C1A17]'
                              : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:border-[#575148]'
                          }`}
                        >
                          {m.key === 'lunch' ? 'Lunch' : m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick-cook days */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-[#575148] inline-flex items-center gap-1">
                      <Zap className="w-3 h-3 text-[#4D7C0F]" strokeWidth={2} />
                      <span>Quick-Cook Days (≤20m / Basic)</span>
                    </span>
                    {regenQuickDays.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRegenQuickDays([])}
                        className="text-[11px] text-[#4D7C0F] hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {DAYS_ORDER.map((day) => {
                      const active = regenQuickDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() =>
                            setRegenQuickDays((prev) =>
                              prev.includes(day)
                                ? prev.filter((d) => d !== day)
                                : [...prev, day],
                            )
                          }
                          aria-pressed={active}
                          className={`h-8 rounded-md text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                              : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:border-[#4D7C0F]'
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Respect locked */}
                <label className="flex items-center gap-2 text-[12px] text-[#575148] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={respectLocked}
                    onChange={(e) => setRespectLocked(e.target.checked)}
                    className="accent-[#4D7C0F] w-4 h-4"
                  />
                  <span>Keep locked meal slots</span>
                </label>

                <button
                  type="button"
                  disabled={regenDays.length === 0 || regenMeals.length === 0}
                  onClick={() =>
                    handleRegenerate({
                      respectLocked,
                      days: regenDays,
                      mealTypes: regenMeals,
                    })
                  }
                  className="w-full h-9 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium disabled:opacity-50 transition-colors"
                >
                  Regenerate Selected ({regenDays.length}d × {regenMeals.length}m)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Weekly Budget Gap Strip */}
      {!loading && plannedDishCount > 0 && weekBudgetGap.count > 0 && (
        <div className="px-4 py-3 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[13px] text-[#1C1A17]">
            <span className="font-semibold">Weekly Grocery Gap: </span>
            <span className="font-mono-data font-semibold text-[#4D7C0F]">
              ~₹{weekBudgetGap.totalInr}
            </span>
            <span className="text-[#575148]">
              {' '}
              across {weekBudgetGap.count} missing or low ingredient
              {weekBudgetGap.count === 1 ? '' : 's'} in this week&apos;s plan
            </span>
          </div>
          {onSyncToShopList && (
            <button
              type="button"
              disabled={syncingShop}
              onClick={async () => {
                setSyncingShop(true);
                try {
                  await onSyncToShopList();
                } finally {
                  setSyncingShop(false);
                }
              }}
              className="h-8 px-3.5 rounded-lg bg-[#1C1A17] hover:bg-[#575148] text-[#FAF7F2] text-[12px] font-medium shrink-0 transition-colors disabled:opacity-60"
            >
              {syncingShop ? 'Syncing…' : 'Sync to Shop List'}
            </button>
          )}
        </div>
      )}

      {/* API Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-[#FEE2E2] border border-[#F5B5B5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-[#7F1D1D]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="h-8 px-3 rounded-lg bg-[#FFFFFF] border border-[#F5B5B5] text-[#991B1B] text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && slots.length === 0 && (
        <div className="space-y-3">
          <div className="h-28 rounded-xl bg-[#F2ECE1]/70 border border-[#E4DDD0] animate-pulse" />
          <div className="h-28 rounded-xl bg-[#F2ECE1]/50 border border-[#E4DDD0] animate-pulse" />
          <div className="h-28 rounded-xl bg-[#F2ECE1]/70 border border-[#E4DDD0] animate-pulse" />
        </div>
      )}

      {/* Empty Plan Prompt */}
      {!loading && plannedDishCount === 0 && !error && (
        <div className="p-7 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] text-center max-w-xl mx-auto">
          <h2 className="font-display font-semibold text-[19px] text-[#1C1A17]">
            Your weekly plan is ready to build
          </h2>
          <p className="mt-1.5 text-[14px] text-[#575148]">
            Run the 6-step Kitchen Wizard or generate a 7-day Indian menu tailored to your pantry stock.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onOpenWizard}
              className="h-9 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[13px] font-medium text-[#1C1A17]"
            >
              Open Kitchen Wizard
            </button>
            <button
              type="button"
              onClick={() => void handleRegenerate()}
              disabled={regenerating}
              className="h-9 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium"
            >
              {regenerating ? 'Generating…' : 'Generate Weekly Plan'}
            </button>
          </div>
        </div>
      )}

      {/* Day Switcher + Whole Week Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className={`grid grid-cols-7 gap-1 sm:flex sm:flex-wrap sm:items-center ${
            viewMode === 'week' ? 'opacity-50 pointer-events-none' : ''
          }`}
          role="group"
          aria-label="Select day"
        >
          {DAYS_ORDER.map((day) => {
            const active = selectedDay === day && viewMode === 'day';
            const isToday = day === todayDay;
            return (
              <button
                key={day}
                type="button"
                onClick={() => {
                  setSelectedDay(day);
                  setViewMode('day');
                }}
                aria-pressed={active}
                className={`h-9 sm:h-8 px-1.5 sm:px-3 rounded-lg sm:rounded-full text-[12px] font-medium border transition-colors inline-flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-[#1C1A17] text-[#FAF7F2] border-[#1C1A17]'
                    : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
                }`}
              >
                <span>{day}</span>
                {isToday && (
                  <span
                    title="Today"
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      active ? 'bg-[#C4E88B]' : 'bg-[#4D7C0F]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div
          className="inline-flex self-start sm:self-auto rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] p-0.5 text-[12px]"
          role="group"
          aria-label="Plan view mode"
        >
          <button
            type="button"
            onClick={() => setViewMode('day')}
            aria-pressed={viewMode === 'day'}
            className={`px-3 py-1.5 sm:py-1 rounded-md font-medium transition-colors ${
              viewMode === 'day'
                ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                : 'text-[#575148] hover:text-[#1C1A17]'
            }`}
          >
            Day View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('week')}
            aria-pressed={viewMode === 'week'}
            className={`px-3 py-1.5 sm:py-1 rounded-md font-medium transition-colors ${
              viewMode === 'week'
                ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                : 'text-[#575148] hover:text-[#1C1A17]'
            }`}
          >
            Whole Week
          </button>
        </div>
      </div>

      {swapSlotSource && (
        <div className="rounded-xl bg-[#ECFCCB] border border-[#BEF264] px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[#365314]">
            Swapping <strong>{swapSlotSource.day} {swapSlotSource.mealType}</strong> — click <strong>Swap Here</strong> on another slot.
          </span>
          <button
            type="button"
            onClick={() => setSwapSlotSource(null)}
            className="h-7 px-2.5 rounded-md bg-[#FFFFFF] border border-[#BEF264] text-[12px] font-medium text-[#365314]"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Schedule Ledger (Current Day or 7-Day Week) */}
      <section className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden divide-y divide-[#E4DDD0]">
        {/* Desktop Column Headers */}
        <div className="hidden lg:grid lg:grid-cols-[124px_1fr_1fr_1fr] bg-[#F2ECE1] text-[12px] font-semibold text-[#575148] divide-x divide-[#E4DDD0]">
          <div className="px-4 py-2.5">Day</div>
          {MEAL_COLUMNS.map((col) => (
            <div key={col.key} className="px-4 py-2.5">
              {col.label}
            </div>
          ))}
        </div>

        {visibleDays.map((day) => {
          const isCookingDay = cookingDaySet.has(day);
          return (
            <div
              key={day}
              className={`grid grid-cols-1 lg:grid-cols-[124px_1fr_1fr_1fr] divide-y lg:divide-y-0 lg:divide-x divide-[#E4DDD0] ${
                isCookingDay ? '' : 'bg-[#FAF7F2]/60'
              }`}
            >
              {/* Day Label Cell */}
              <div className="px-4 py-3.5 bg-[#F2ECE1] flex lg:flex-col items-center lg:items-start justify-between lg:justify-start gap-1.5 relative">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-semibold text-[17px] text-[#1C1A17]">
                    {day}
                  </span>
                  {(profile.quick_cook_days ?? []).includes(day) && (
                    <span
                      title="Quick-cook day (≤20m / Basic)"
                      className="inline-flex items-center text-[#4D7C0F]"
                    >
                      <Zap className="w-3.5 h-3.5" strokeWidth={2} />
                    </span>
                  )}
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                    isCookingDay
                      ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                      : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0]'
                  }`}
                >
                  {isCookingDay ? 'Cooking day' : 'Rest / Flex'}
                </span>
                <button
                  type="button"
                  disabled={copyingDay}
                  onClick={() =>
                    setCopySourceDay((prev) => (prev === day ? null : day))
                  }
                  className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium disabled:opacity-50 ${
                    copySourceDay === day
                      ? 'text-[#B91C1C] hover:text-[#991B1B]'
                      : 'text-[#575148] hover:text-[#1C1A17]'
                  }`}
                >
                  {copySourceDay === day ? (
                    <>
                      <X className="w-3 h-3" strokeWidth={1.75} />
                      <span>Cancel</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" strokeWidth={1.75} />
                      <span>Copy Day</span>
                    </>
                  )}
                </button>
                {copySourceDay === day && (
                  <div className="mt-1 p-2 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] shadow-md z-20 flex flex-wrap gap-1 w-44">
                    <span className="w-full text-[10.5px] font-medium text-[#6B6358]">
                      Copy {day} to:
                    </span>
                    {DAYS_ORDER.filter((d) => d !== day).map((targetDay) => (
                      <button
                        key={targetDay}
                        type="button"
                        disabled={copyingDay}
                        onClick={async () => {
                          setCopyingDay(true);
                          try {
                            for (const col of MEAL_COLUMNS) {
                              const src = slotMap.get(`${day}:${col.key}`);
                              const srcDishes =
                                src?.dishes && src.dishes.length > 0
                                  ? src.dishes
                                  : src?.recipe_id !== null || src?.custom_title
                                    ? [
                                        {
                                          recipe_id: src?.recipe_id ?? null,
                                          custom_title: src?.custom_title ?? null,
                                        },
                                      ]
                                    : [];
                              if (srcDishes.length === 0) {
                                await onUpdateSlot({
                                  day_of_week: targetDay,
                                  meal_type: col.key,
                                  recipe_id: null,
                                  custom_title: null,
                                  is_locked: false,
                                });
                              } else {
                                await onUpdateSlot({
                                  day_of_week: targetDay,
                                  meal_type: col.key,
                                  recipe_id: srcDishes[0].recipe_id,
                                  custom_title: srcDishes[0].custom_title,
                                  is_locked: true,
                                });
                                for (let i = 1; i < srcDishes.length; i += 1) {
                                  await onAddSlotDish({
                                    day_of_week: targetDay,
                                    meal_type: col.key,
                                    recipe_id: srcDishes[i].recipe_id,
                                    custom_title: srcDishes[i].custom_title,
                                  });
                                }
                              }
                            }
                            setCopySourceDay(null);
                            setSelectedDay(targetDay);
                          } finally {
                            setCopyingDay(false);
                          }
                        }}
                        className="px-2 py-1 rounded bg-[#FAF7F2] hover:bg-[#ECFCCB] border border-[#E4DDD0] text-[11px] font-medium text-[#1C1A17]"
                      >
                        {targetDay}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 3 Meal Slots */}
              {MEAL_COLUMNS.map((col) => {
                const slot = slotMap.get(`${day}:${col.key}`) ?? {
                  id: 0,
                  day_of_week: day,
                  meal_type: col.key,
                  recipe_id: null,
                  custom_title: null,
                  is_locked: false,
                  is_cooked: false,
                  recipe: null,
                  dishes: [],
                };
                const key = `${day}:${col.key}`;
                const isBusy = busySlotKey === key;
                const dishes =
                  slot.dishes && slot.dishes.length > 0
                    ? slot.dishes
                    : slot.recipe_id !== null || slot.custom_title
                      ? [
                          {
                            id: 0,
                            slot_id: slot.id,
                            recipe_id: slot.recipe_id,
                            custom_title: slot.custom_title,
                            is_cooked: slot.is_cooked,
                            position: 0,
                            recipe: slot.recipe,
                          },
                        ]
                      : [];

                const matchesSearch =
                  !normalizedSearch ||
                  dishes.some((d) => {
                    const t = d.recipe?.title ?? d.custom_title;
                    return t && t.toLowerCase().includes(normalizedSearch);
                  });

                return (
                  <div
                    key={col.key}
                    className={`p-3.5 flex flex-col justify-between gap-2 transition-opacity ${
                      matchesSearch ? '' : 'opacity-40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="lg:hidden text-[11px] font-semibold text-[#6B6358]">
                          {col.label}
                        </span>
                        {dishes.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#F2ECE1] text-[10px] font-mono-data font-semibold text-[#575148]">
                            {dishes.length} dishes
                          </span>
                        )}
                        {isBusy && (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#4D7C0F]">
                            <RefreshCw className="w-3 h-3 animate-spin" strokeWidth={2} />
                            <span>Syncing…</span>
                          </span>
                        )}
                      </div>

                      {dishes.length > 0 && (
                        <div className="flex items-center gap-1 ml-auto">
                          {swapSlotSource ? (
                            <button
                              type="button"
                              disabled={isBusy || swappingSlots}
                              onClick={() => void handleSwapSlots(day, col.key, slot)}
                              className={`h-8 sm:h-7 px-2 rounded border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                                swapSlotSource.day === day && swapSlotSource.mealType === col.key
                                  ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                                  : 'bg-[#ECFCCB] border-[#BEF264] text-[#365314] hover:bg-[#D9F99D]'
                              }`}
                            >
                              <ArrowLeftRight className="w-3 h-3" strokeWidth={1.75} />
                              <span>
                                {swapSlotSource.day === day && swapSlotSource.mealType === col.key
                                  ? 'Cancel'
                                  : 'Swap Here'}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setSwapSlotSource({ day, mealType: col.key, slot })
                              }
                              aria-label="Move or swap meal slot"
                              title="Move / Swap this slot with another"
                              className="h-7 w-7 rounded border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] inline-flex items-center justify-center transition-colors"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleLock(slot)}
                            aria-pressed={slot.is_locked}
                            aria-label={slot.is_locked ? 'Unlock meal' : 'Lock meal'}
                            title={slot.is_locked ? 'Unlock meal' : 'Lock meal'}
                            className={`h-7 w-7 rounded border inline-flex items-center justify-center transition-colors ${
                              slot.is_locked
                                ? 'bg-[#F2ECE1] border-[#1C1A17] text-[#1C1A17]'
                                : 'bg-[#FFFFFF] border-[#E4DDD0] text-[#575148] hover:text-[#1C1A17]'
                            }`}
                          >
                            {slot.is_locked ? (
                              <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                            ) : (
                              <Unlock className="w-3.5 h-3.5" strokeWidth={1.75} />
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setSwapTarget({
                                day,
                                mealType: col.key,
                                mode: 'add',
                              })
                            }
                            aria-label="Add another dish to this meal"
                            title="Add dish"
                            className="h-7 w-7 rounded border border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#4D7C0F] text-[#4D7C0F] inline-flex items-center justify-center transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                          </button>
                        </div>
                      )}
                    </div>

                    {dishes.length === 0 ? (
                      <div className="flex-1 flex items-center justify-between gap-2 py-1">
                        <span className="text-[13px] text-[#6B6358]">
                          {isCookingDay ? 'Open slot' : 'Rest / Leftovers'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {swapSlotSource && (
                            <button
                              type="button"
                              disabled={swappingSlots}
                              onClick={() => void handleSwapSlots(day, col.key, slot)}
                              className="h-9 sm:h-8 px-2.5 rounded-lg bg-[#ECFCCB] border border-[#BEF264] text-[#365314] text-[12px] font-medium inline-flex items-center gap-1"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Swap Here</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setSwapTarget({
                                day,
                                mealType: col.key,
                                mode: 'add',
                              })
                            }
                            className="h-9 sm:h-8 px-2.5 rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17] inline-flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                            <span>Add Dish</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {dishes.map((dish, dishIdx) => {
                          const dRecipe = dish.recipe;
                          const dTitle = dRecipe?.title ?? dish.custom_title ?? 'Dish';
                          return (
                            <div
                              key={dish.id > 0 ? dish.id : `legacy-${dishIdx}`}
                              className="rounded-xl border border-[#E4DDD0] bg-[#FAF7F2]/80 p-3 space-y-2 shadow-[0_1px_2px_rgba(28,26,23,0.03)]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                {dRecipe ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectRecipe(dRecipe)}
                                    className={`text-left font-medium text-[14px] leading-snug hover:text-[#4D7C0F] transition-colors ${
                                      dish.is_cooked
                                        ? 'line-through text-[#6B6358]'
                                        : 'text-[#1C1A17]'
                                    }`}
                                  >
                                    {dTitle}
                                  </button>
                                ) : (
                                  <span
                                    className={`font-medium text-[14px] leading-snug inline-flex items-center gap-1.5 flex-wrap ${
                                      dish.is_cooked
                                        ? 'line-through text-[#6B6358]'
                                        : 'text-[#1C1A17]'
                                    }`}
                                  >
                                    <span>{dTitle}</span>
                                    {(dTitle === 'Leftovers' || dTitle.startsWith('Leftovers:')) && (
                                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#ECFCCB] text-[#365314] border border-[#C4E88B]">
                                        Carryover
                                      </span>
                                    )}
                                  </span>
                                )}
                              </div>

                              {dRecipe && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                  {dRecipe.dish_role === 'side' && (
                                    <span className="px-1.5 py-0.5 rounded font-medium bg-[#F2ECE1] text-[#575148] border border-[#E4DDD0]">
                                      Side
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1 font-mono-data text-[#575148]">
                                    <Clock className="w-3 h-3" strokeWidth={1.75} />
                                    {dRecipe.prep_minutes + dRecipe.cook_minutes}m
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-medium border ${
                                      dRecipe.canCookNow ||
                                      dRecipe.missingIngredients.length === 0
                                        ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                                        : 'bg-[#FEF3C7] text-[#92400E] border-[#F5D07A]'
                                    }`}
                                  >
                                    {dRecipe.canCookNow ||
                                    dRecipe.missingIngredients.length === 0
                                      ? 'In Pantry'
                                      : `Missing ${dRecipe.missingIngredients.length}`}
                                  </span>
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-1.5 pt-0.5">
                                <div className="flex items-center gap-1">
                                  {dRecipe && onStartCookMode && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => onStartCookMode(dRecipe)}
                                      aria-label={`Cook ${dTitle}`}
                                      title="Start Cook Mode"
                                      className="h-7 w-7 rounded border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#4D7C0F] hover:text-[#4D7C0F] text-[#575148] inline-flex items-center justify-center transition-colors"
                                    >
                                      <Utensils className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setSwapTarget({
                                        day,
                                        mealType: col.key,
                                        mode: 'replace',
                                        dishId: dish.id > 0 ? dish.id : undefined,
                                      })
                                    }
                                    aria-label={`Change ${dTitle}`}
                                    title="Change dish"
                                    className="h-7 w-7 rounded border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] inline-flex items-center justify-center transition-colors"
                                  >
                                    <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRemoveSlotDish(slot, dish.id)}
                                    aria-label={`Remove ${dTitle}`}
                                    title="Remove dish"
                                    className="h-7 w-7 rounded border border-transparent hover:border-[#F5B5B5] hover:bg-[#FEE2E2] text-[#6B6358] hover:text-[#B91C1C] inline-flex items-center justify-center transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleToggleDishCooked(slot, dish.id, dish.is_cooked)
                                  }
                                  aria-pressed={dish.is_cooked}
                                  className={`h-7 px-2.5 rounded border text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 transition-colors ${
                                    dish.is_cooked
                                      ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                                      : 'bg-[#FFFFFF] border-[#E4DDD0] text-[#575148] hover:border-[#4D7C0F] hover:text-[#4D7C0F]'
                                  }`}
                                >
                                  <Check className="w-3 h-3 shrink-0" strokeWidth={2} />
                                  <span>{dish.is_cooked ? 'Cooked' : 'Done'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </section>

      {/* Swap / Add Dish Picker Drawer */}
      {swapTarget && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="swap-picker-title"
        >
          <div
            className="fixed inset-0 bg-[#1C1A17]/30"
            onClick={() => setSwapTarget(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-[460px] h-full bg-[#FFFFFF] border-l border-[#E4DDD0] shadow-[-8px_0_28px_rgba(28,26,23,0.08)] flex flex-col animate-drawer-in">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setSwapTarget(null)}
                  aria-label="Back from dish picker"
                  className="sm:hidden h-10 px-3 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
                  <span>Back</span>
                </button>
                <h2
                  id="swap-picker-title"
                  className="font-display font-semibold text-[18px] sm:text-[20px] text-[#1C1A17] truncate"
                >
                  {swapTarget.mode === 'add' ? 'Add Dish' : 'Swap Dish'} · {swapTarget.day} ({swapTarget.mealType})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                aria-label="Close dish picker"
                className="hidden sm:flex w-8 h-8 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] items-center justify-center text-[#575148] shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-4 border-b border-[#E4DDD0] space-y-3">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#6B6358] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  autoFocus
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search Indian dishes…"
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[14px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] p-0.5 text-[12px]">
                  {(
                    [
                      { key: 'all', label: 'All Dishes' },
                      { key: 'main', label: 'Main Dishes' },
                      { key: 'side', label: 'Sides & Chutneys' },
                    ] as const
                  ).map((role) => (
                    <button
                      key={role.key}
                      type="button"
                      onClick={() => setPickerRoleFilter(role.key)}
                      className={`h-8 px-2.5 rounded-md font-medium transition-colors ${
                        pickerRoleFilter === role.key
                          ? 'bg-[#1C1A17] text-[#FAF7F2]'
                          : 'text-[#575148] hover:text-[#1C1A17]'
                      }`}
                    >
                      {role.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPickerBasicOnly((prev) => !prev)}
                  aria-pressed={pickerBasicOnly}
                  className={`h-9 px-3 rounded-lg border text-[12px] font-medium transition-colors ${
                    pickerBasicOnly
                      ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                      : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:text-[#1C1A17]'
                  }`}
                >
                  Basic / ≤5m
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {recentCarryoverTitle && (
                  <button
                    type="button"
                    onClick={() =>
                      handleAssignRecipe(null, `Leftovers: ${recentCarryoverTitle}`, true)
                    }
                    className="h-9 px-3 rounded-lg border border-[#4D7C0F] bg-[#ECFCCB] hover:bg-[#D9F99D] text-[12px] font-medium text-[#365314] transition-colors shrink-0"
                  >
                    Leftovers: {recentCarryoverTitle}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleAssignRecipe(null, 'Leftovers', true)}
                  className="h-9 px-3 rounded-lg border border-[#C4E88B] bg-[#ECFCCB] hover:bg-[#D9F99D] text-[12px] font-medium text-[#365314] transition-colors shrink-0"
                >
                  Leftovers
                </button>
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Or custom note (e.g. Eating out)"
                  className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!customNote.trim()}
                  onClick={() => handleAssignRecipe(null, customNote.trim(), true)}
                  className="h-9 px-3 rounded-lg bg-[#1C1A17] text-[#FAF7F2] text-[12px] font-medium disabled:opacity-40"
                >
                  Set Note
                </button>
                <button
                  type="button"
                  onClick={() => handleAssignRecipe(null, null, false)}
                  className="h-9 px-3 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[12px] font-medium text-[#575148] hover:text-[#B91C1C]"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#E4DDD0]">
              {pickerRecipes.map((recipe) => (
                <button
                  key={recipe.id}
                  type="button"
                  onClick={() => handleAssignRecipe(recipe.id)}
                  className="w-full px-5 py-3 text-left hover:bg-[#FAF7F2] flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[14px] text-[#1C1A17] truncate">
                      {recipe.title}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#575148] flex items-center gap-2">
                      <span>{recipe.cuisine}</span>
                      <span>·</span>
                      <span className="font-mono-data">
                        {recipe.prep_minutes + recipe.cook_minutes}m
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono-data font-medium border shrink-0 ${
                      recipe.canCookNow
                        ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                        : 'bg-[#FEF3C7] text-[#92400E] border-[#F5D07A]'
                    }`}
                  >
                    {recipe.matchPercent}%
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Recipe Preview Drawer */}
      <RecipePreviewDrawer
        recipe={selectedRecipe}
        loading={selectedRecipeLoading}
        onClose={onCloseRecipe}
        onMarkIngredientStocked={onMarkIngredientStocked}
        onAddToShopList={onAddToShopList}
        onStartCookMode={onStartCookMode}
        onEditRecipe={onEditRecipe}
        onDuplicateRecipe={onDuplicateRecipe}
        onDeleteRecipe={onDeleteRecipe}
      />
    </div>
  );
}
