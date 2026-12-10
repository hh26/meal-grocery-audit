import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckSquare,
  ChefHat,
  Clock,
  Copy,
  Flame,
  Loader2,
  Package,
  Play,
  RefreshCw,
  ShoppingBasket,
  Sun,
  X,
} from 'lucide-react';
import type {
  ChecklistItem,
  ChecklistResponse,
  DayOfWeek,
  HouseholdTask,
  MealPlanSlotWithRecipe,
  MorningDigest,
  PantryItem,
  PantrySummary,
  PrepTask,
  RecipeSuggestion,
} from '../types/api';
import type { ActiveTab } from '../components/LayoutShell';
import { useToast } from '../components/ToastProvider';
import { DEFAULT_ENABLED_FEATURES, type EnabledFeatures } from '../lib/features';
import { getLocalDateIso } from '../utils/date';

interface DashboardPageProps {
  householdName?: string;
  loading: boolean;
  searchQuery: string;
  enabledFeatures?: EnabledFeatures;
  summary: PantrySummary;
  pantryItems: PantryItem[];
  suggestions: RecipeSuggestion[];
  mealPlanSlots: MealPlanSlotWithRecipe[];
  checklistData: ChecklistResponse;
  prepTasks: PrepTask[];
  householdTasks: HouseholdTask[];
  onNavigate: (tab: ActiveTab) => void;
  onSelectRecipe: (recipe: RecipeSuggestion) => void;
  onStartCookMode: (recipe: RecipeSuggestion) => void;
  onToggleChecklist: (item: ChecklistItem) => Promise<void>;
  onSyncChecklist: () => Promise<number>;
  onTogglePrep: (task: PrepTask) => Promise<void>;
  onToggleHouseholdTask: (task: HouseholdTask) => Promise<void>;
  onLoadMorningDigest: () => Promise<MorningDigest>;
  onJumpToUseSoon: () => void;
}

const JS_DAY_TO_PLAN_DAY: DayOfWeek[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

const DAY_FULL_NAME: Record<DayOfWeek, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function DashboardPage({
  householdName,
  loading,
  searchQuery,
  enabledFeatures = DEFAULT_ENABLED_FEATURES,
  summary,
  pantryItems,
  suggestions,
  mealPlanSlots,
  checklistData,
  prepTasks,
  householdTasks,
  onNavigate,
  onSelectRecipe,
  onStartCookMode,
  onToggleChecklist,
  onSyncChecklist,
  onTogglePrep,
  onToggleHouseholdTask,
  onLoadMorningDigest,
  onJumpToUseSoon,
}: DashboardPageProps) {
  const [syncing, setSyncing] = useState(false);
  const [busyChecklistId, setBusyChecklistId] = useState<number | null>(null);
  const [busyPrepId, setBusyPrepId] = useState<number | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [digestOpen, setDigestOpen] = useState(false);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digest, setDigest] = useState<MorningDigest | null>(null);
  const [copiedMode, setCopiedMode] = useState<'wa' | 'plain' | null>(null);

  const todayKey = JS_DAY_TO_PLAN_DAY[new Date().getDay()];
  const todayLabel = DAY_FULL_NAME[todayKey];
  const todayIso = getLocalDateIso();
  const query = searchQuery.trim().toLowerCase();
  const { showToast } = useToast();

  useEffect(() => {
    if (!digestOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setDigestOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [digestOpen]);

  const recipeById = useMemo(() => {
    const map = new Map<number, RecipeSuggestion>();
    for (const r of suggestions) {
      map.set(r.id, r);
    }
    return map;
  }, [suggestions]);

  const todaysSlots = useMemo(() => {
    const order = { breakfast: 0, lunch: 1, dinner: 2 };
    return mealPlanSlots
      .filter((s) => s.day_of_week === todayKey)
      .sort((a, b) => order[a.meal_type] - order[b.meal_type]);
  }, [mealPlanSlots, todayKey]);

  const readyRecipes = useMemo(() => {
    const base = suggestions.filter((r) => r.canCookNow);
    if (!query) return base;
    return base.filter(
      (r) =>
        r.title.toLowerCase().includes(query) ||
        r.cuisine.toLowerCase().includes(query) ||
        r.ingredients.some((i) => i.name.toLowerCase().includes(query)),
    );
  }, [suggestions, query]);

  const topPicks = useMemo(() => readyRecipes.slice(0, 3), [readyRecipes]);

  const useSoonItems = useMemo(() => {
    const base = pantryItems.filter((i) => i.use_soon && i.status !== 'out');
    if (!query) return base;
    return base.filter((i) => i.name.toLowerCase().includes(query));
  }, [pantryItems, query]);

  const lowStockItems = useMemo(
    () => pantryItems.filter((i) => i.status === 'low'),
    [pantryItems],
  );

  const uncheckedShopItems = useMemo(() => {
    const base = checklistData.items.filter((i) => !i.is_checked);
    if (!query) return base;
    return base.filter((i) => i.ingredient_name.toLowerCase().includes(query));
  }, [checklistData.items, query]);

  const dueHouseholdTasks = useMemo(() => {
    const base = householdTasks.filter(
      (t) => !t.is_done && (!t.due_date || t.due_date <= todayIso),
    );
    if (!query) return base;
    return base.filter((t) => t.title.toLowerCase().includes(query));
  }, [householdTasks, query, todayIso]);

  const pendingPrepTasks = useMemo(() => {
    const base = prepTasks.filter((t) => !t.is_done);
    if (!query) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(query) ||
        t.linked_recipes.some((r) => r.toLowerCase().includes(query)),
    );
  }, [prepTasks, query]);

  const tomorrowPlannedDishes = useMemo(() => {
    const tomorrowKey = JS_DAY_TO_PLAN_DAY[(new Date().getDay() + 1) % 7];
    const titles: string[] = [];
    for (const s of mealPlanSlots) {
      if (s.day_of_week !== tomorrowKey) continue;
      if (s.dishes && s.dishes.length > 0) {
        for (const d of s.dishes) {
          const title = d.recipe?.title ?? d.custom_title;
          if (title && !title.startsWith('Leftovers')) titles.push(title);
        }
      } else {
        const title = s.recipe?.title ?? s.custom_title;
        if (title && !title.startsWith('Leftovers')) titles.push(title);
      }
    }
    return titles;
  }, [mealPlanSlots]);

  const totalDueOrPrepCount = dueHouseholdTasks.length + pendingPrepTasks.length;

  async function handleSync() {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const added = await onSyncChecklist();
      setSyncMessage(
        added > 0
          ? `Added ${added} item${added === 1 ? '' : 's'} to your Shop List.`
          : 'Shop List is already up to date.',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not sync Shop List.', 'error');
    } finally {
      setSyncing(false);
    }
  }

  async function handleToggleShopItem(item: ChecklistItem) {
    setBusyChecklistId(item.id);
    try {
      await onToggleChecklist(item);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update shopping item.', 'error');
    } finally {
      setBusyChecklistId(null);
    }
  }

  async function handleTogglePrepTask(task: PrepTask) {
    setBusyPrepId(task.id);
    try {
      await onTogglePrep(task);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update prep task.', 'error');
    } finally {
      setBusyPrepId(null);
    }
  }

  async function handleToggleTask(task: HouseholdTask) {
    setBusyTaskId(task.id);
    try {
      await onToggleHouseholdTask(task);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update task.', 'error');
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleOpenDigest() {
    setDigestOpen(true);
    setDigestLoading(true);
    setCopiedMode(null);
    try {
      const data = await onLoadMorningDigest();
      setDigest(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load Morning Digest.', 'error');
      setDigestOpen(false);
    } finally {
      setDigestLoading(false);
    }
  }

  async function handleCopyDigest(mode: 'wa' | 'plain') {
    if (!digest) return;
    const text = mode === 'wa' ? digest.whatsappText : digest.plainText;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="space-y-6">
      {/* Editorial Kitchen Overview Hero */}
      <section
        className="rounded-2xl border border-[#DCE7C5] p-5 sm:p-6 shadow-[0_2px_14px_rgba(28,26,23,0.05)]"
        style={{
          background: 'linear-gradient(135deg, var(--hero-from), var(--hero-to))',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#4D7C0F]">
              {todayLabel} · {householdName || 'Your House'}
            </p>
            <h1 className="mt-1 font-display font-semibold text-[26px] sm:text-[30px] leading-tight text-[#1C1A17]">
              {getGreeting()}
            </h1>
            <p className="mt-1 text-[14px] text-[#575148]">
              {loading
                ? 'Loading your kitchen pulse…'
                : (() => {
                    const parts: string[] = [];
                    if (enabledFeatures['cook-now']) parts.push(`${readyRecipes.length} dishes ready`);
                    if (enabledFeatures.tasks) parts.push(`${totalDueOrPrepCount} tasks & prep due`);
                    if (enabledFeatures['shop-list']) parts.push(`${uncheckedShopItems.length} to shop`);
                    return parts.length > 0 ? `${parts.join(' · ')}.` : 'Your streamlined workspace.';
                  })()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(enabledFeatures['meal-plan'] || enabledFeatures.tasks || enabledFeatures['shop-list']) && (
              <button
                type="button"
                onClick={() => void handleOpenDigest()}
                className="h-10 sm:h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] hover:border-[#4D7C0F] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Sun className="w-4 h-4 text-[#B45309]" strokeWidth={1.75} />
                <span>Morning Digest</span>
              </button>
            )}
            {enabledFeatures['cook-now'] && (
              <button
                type="button"
                onClick={() => onNavigate('cook-now')}
                className="h-10 sm:h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Flame className="w-4 h-4" strokeWidth={1.75} />
                <span>Cook Now</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Stat Tiles (scales cleanly to visible count) */}
        {(() => {
          const visibleTiles = [
            enabledFeatures['cook-now'] ? 'cook-now' : null,
            enabledFeatures.pantry ? 'pantry' : null,
            enabledFeatures['shop-list'] ? 'shop-list' : null,
            enabledFeatures.tasks ? 'tasks' : null,
          ].filter(Boolean) as Array<'cook-now' | 'pantry' | 'shop-list' | 'tasks'>;
          const tileCount = visibleTiles.length;
          if (tileCount === 0) return null;
          const lastTile = visibleTiles[tileCount - 1];
          const gridClass =
            tileCount === 1
              ? 'grid-cols-1 sm:max-w-xs'
              : tileCount === 2
                ? 'grid-cols-2'
                : tileCount === 3
                  ? 'grid-cols-2 lg:grid-cols-3'
                  : 'grid-cols-2 lg:grid-cols-4';
          const spanClass = (key: string) =>
            tileCount === 3 && key === lastTile ? 'col-span-2 lg:col-span-1' : '';
          return (
        <div className={`mt-5 grid ${gridClass} gap-3`}>
          {enabledFeatures['cook-now'] && (
          <button
            type="button"
            onClick={() => onNavigate('cook-now')}
            className={`text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#C4E88B] p-3.5 transition-colors ${spanClass('cook-now')}`}
          >
            <div className="flex items-center justify-between text-[12px] text-[#6B6358]">
              <span>Ready to Cook</span>
              <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
            </div>
            <p className="mt-1 font-mono-data font-semibold text-[22px] text-[#1C1A17]">
              {readyRecipes.length}
            </p>
            <p className="text-[11.5px] text-[#575148]">100% pantry match</p>
          </button>
          )}

          {enabledFeatures.pantry && (
          <button
            type="button"
            onClick={onJumpToUseSoon}
            className={`text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#F5D07A] p-3.5 transition-colors ${spanClass('pantry')}`}
          >
            <div className="flex items-center justify-between text-[12px] text-[#6B6358]">
              <span>Pantry Watch</span>
              <Package className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} />
            </div>
            <p className="mt-1 font-mono-data font-semibold text-[22px] text-[#1C1A17]">
              {summary.useSoon}
            </p>
            <p className="text-[11.5px] text-[#575148]">
              Use soon · {lowStockItems.length} low
            </p>
          </button>
          )}

          {enabledFeatures['shop-list'] && (
          <button
            type="button"
            onClick={() => onNavigate('shop-list')}
            className={`text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#C4E88B] p-3.5 transition-colors ${spanClass('shop-list')}`}
          >
            <div className="flex items-center justify-between text-[12px] text-[#6B6358]">
              <span>Shop List</span>
              <ShoppingBasket className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
            </div>
            <p className="mt-1 font-mono-data font-semibold text-[22px] text-[#1C1A17]">
              {uncheckedShopItems.length}
            </p>
            <p className="text-[11.5px] text-[#575148]">
              ~₹{checklistData.totals.remainingInr} remaining
            </p>
          </button>
          )}

          {enabledFeatures.tasks && (
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className={`text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#C4E88B] p-3.5 transition-colors ${spanClass('tasks')}`}
          >
            <div className="flex items-center justify-between text-[12px] text-[#6B6358]">
              <span>Tasks &amp; Prep</span>
              <CheckSquare className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
            </div>
            <p className="mt-1 font-mono-data font-semibold text-[22px] text-[#1C1A17]">
              {totalDueOrPrepCount}
            </p>
            <p className="text-[11.5px] text-[#575148]">
              {dueHouseholdTasks.length} tasks · {pendingPrepTasks.length} prep
            </p>
          </button>
          )}
        </div>
          );
        })()}
      </section>

      {/* Main Dashboard Grid (scales cleanly for any card count) */}
      {(() => {
        const showLeftCol = enabledFeatures['meal-plan'] || enabledFeatures['cook-now'];
        const showRightCol =
          enabledFeatures.tasks || enabledFeatures.pantry || enabledFeatures['shop-list'];
        const leftCount = Number(enabledFeatures['meal-plan']) + Number(enabledFeatures['cook-now']);
        const rightCount =
          Number(enabledFeatures.tasks) + Number(enabledFeatures.pantry) + Number(enabledFeatures['shop-list']);

        if (!showLeftCol && !showRightCol) {
          return (
            <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-8 text-center">
              <p className="text-[14px] font-medium text-[#1C1A17]">
                All kitchen modules are currently hidden.
              </p>
              <p className="mt-1 text-[13px] text-[#6B6358]">
                Open <strong>Settings → Features</strong> anytime to enable the tabs and cards you want.
              </p>
            </section>
          );
        }
        return (
      <div
        className={`grid grid-cols-1 gap-5 ${
          showLeftCol && showRightCol ? 'lg:grid-cols-12' : ''
        }`}
      >
        {/* Left Column: Today's Menu + Cook Tonight Picks */}
        {showLeftCol && (
        <div
          className={`${
            showRightCol
              ? 'lg:col-span-7 space-y-5'
              : leftCount === 2
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-start'
                : 'space-y-5'
          }`}
        >
          {/* Today's Menu */}
          {enabledFeatures['meal-plan'] && (
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-5 shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h2 className="font-display font-semibold text-[18px] text-[#1C1A17]">
                  Today&apos;s Menu ({todayLabel})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('meal-plan')}
                className="text-[12.5px] font-medium text-[#4D7C0F] hover:text-[#365314] inline-flex items-center gap-1"
              >
                <span>Full week</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {todaysSlots.length === 0 ||
            todaysSlots.every(
              (s) => !s.recipe && (!s.dishes || s.dishes.length === 0) && !s.custom_title,
            ) ? (
              <div className="rounded-xl bg-[#FAF7F2] border border-dashed border-[#D0C6B4] p-4 text-center">
                <p className="text-[13.5px] text-[#575148]">
                  Nothing scheduled for {todayLabel} yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('meal-plan')}
                  className="mt-2.5 h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <CalendarDays className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Plan This Week</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {todaysSlots.map((slot) => {
                  const dishes = slot.dishes ?? [];
                  const primaryDish = dishes[0];
                  const linkedRecipe =
                    (primaryDish?.recipe_id ? recipeById.get(primaryDish.recipe_id) : undefined) ??
                    (slot.recipe_id ? recipeById.get(slot.recipe_id) : undefined);
                  const title =
                    dishes.length > 0
                      ? dishes
                          .map((d) => d.recipe?.title || d.custom_title || 'Custom dish')
                          .join(' + ')
                      : slot.recipe?.title || slot.custom_title || 'Unplanned';
                  const hasMeal = Boolean(
                    dishes.length > 0 || slot.recipe || slot.custom_title,
                  );

                  return (
                    <div
                      key={slot.id}
                      className="rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] px-3.5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#6B6358]">
                            {slot.meal_type}
                          </span>
                          {slot.is_cooked && (
                            <span className="px-1.5 py-0.5 rounded bg-[#ECFCCB] text-[#365314] text-[10.5px] font-medium">
                              Cooked
                            </span>
                          )}
                        </div>
                        <p
                          className={`mt-0.5 text-[14px] font-medium truncate ${
                            hasMeal ? 'text-[#1C1A17]' : 'text-[#6B6358] italic'
                          }`}
                        >
                          {title}
                        </p>
                      </div>

                      {linkedRecipe && (
                        <button
                          type="button"
                          onClick={() => onStartCookMode(linkedRecipe)}
                          className="h-8 px-2.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] hover:border-[#4D7C0F] text-[#1C1A17] text-[12px] font-medium inline-flex items-center gap-1 shrink-0 transition-colors"
                        >
                          <Play className="w-3 h-3 text-[#4D7C0F]" strokeWidth={2} />
                          <span>Cook</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          )}

          {/* Cook Tonight — Top Picks */}
          {enabledFeatures['cook-now'] && (
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-5 shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <ChefHat className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h2 className="font-display font-semibold text-[18px] text-[#1C1A17]">
                  Ready to Cook Now
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('cook-now')}
                className="text-[12.5px] font-medium text-[#4D7C0F] hover:text-[#365314] inline-flex items-center gap-1"
              >
                <span>All {readyRecipes.length} ready</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {topPicks.length === 0 ? (
              <div className="rounded-xl bg-[#FAF7F2] border border-dashed border-[#D0C6B4] p-4 text-center">
                <p className="text-[13.5px] text-[#575148]">
                  No 100% ready dishes match right now. Update your pantry or check Missing 1–2.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('pantry')}
                  className="mt-2.5 h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] text-[#1C1A17] text-[12.5px] font-medium inline-flex items-center gap-1.5"
                >
                  <span>Update Pantry</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {topPicks.map((recipe, idx) => (
                  <div
                    key={recipe.id}
                    className="rounded-xl border border-[#E4DDD0] hover:border-[#C4E88B] bg-[#FAF7F2]/60 p-3.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRecipe(recipe)}
                      className="min-w-0 text-left flex-1"
                    >
                      <div className="flex items-center gap-2">
                        {idx === 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#4D7C0F] text-[#FAF7F2] text-[10.5px] font-semibold">
                            Top Pick
                          </span>
                        )}
                        <span className="text-[11.5px] text-[#6B6358]">{recipe.cuisine}</span>
                      </div>
                      <p className="mt-0.5 font-display font-semibold text-[15px] text-[#1C1A17] truncate">
                        {recipe.title}
                      </p>
                      <div className="mt-1 flex items-center gap-3 text-[12px] text-[#575148] font-mono-data">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" strokeWidth={1.75} />
                          {recipe.prep_minutes + recipe.cook_minutes}m
                        </span>
                        <span>{recipe.protein_grams}g protein</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartCookMode(recipe)}
                      className="h-9 px-3 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[12.5px] font-medium shrink-0 transition-colors"
                    >
                      Cook Mode
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
          )}
        </div>
        )}

        {/* Right Column: Tasks Due + Use Soon + Shopping */}
        {showRightCol && (
        <div
          className={`${
            showLeftCol
              ? 'lg:col-span-5 space-y-5'
              : rightCount >= 2
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-start'
                : 'space-y-5'
          }`}
        >
          {/* Tasks Due & Pending Prep */}
          {enabledFeatures.tasks && (
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-5 shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h2 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Tasks &amp; Prep Due
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-[12.5px] font-medium text-[#4D7C0F] hover:text-[#365314]"
              >
                Open Tasks
              </button>
            </div>

            {totalDueOrPrepCount === 0 ? (
              <p className="text-[13px] text-[#6B6358]">
                All caught up — no tasks or prep due today.
              </p>
            ) : (
              <div className="space-y-2">
                {dueHouseholdTasks.slice(0, 3).map((task) => {
                  const isBusy = busyTaskId === task.id;
                  return (
                    <button
                      key={`ht-${task.id}`}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleTask(task)}
                      className="w-full rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#C4E88B] px-3 py-2 flex items-center justify-between gap-2 text-left disabled:opacity-60 transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="w-4 h-4 rounded border border-[#D0C6B4] bg-[#FFFFFF] flex items-center justify-center shrink-0">
                          {isBusy ? (
                            <Loader2
                              className="w-3 h-3 animate-spin text-[#4D7C0F]"
                              strokeWidth={2}
                            />
                          ) : (
                            task.is_done && <Check className="w-3 h-3 text-[#4D7C0F]" />
                          )}
                        </span>
                        <span className="text-[13px] text-[#1C1A17] truncate">
                          {task.title}
                        </span>
                      </span>
                      <span className="text-[11px] text-[#6B6358] shrink-0 inline-flex items-center gap-1.5">
                        {task.assigned_to_name && (
                          <span className="px-1.5 py-0.5 rounded bg-[#ECFCCB] text-[#365314] font-medium">
                            @{task.assigned_to_name}
                          </span>
                        )}
                        <span>
                          {task.due_time ? `${task.due_time} · ` : ''}{task.category}
                        </span>
                      </span>
                    </button>
                  );
                })}
                {pendingPrepTasks.slice(0, 3).map((task) => {
                  const isBusy = busyPrepId === task.id;
                  return (
                    <button
                      key={`prep-${task.id}`}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleTogglePrepTask(task)}
                      className="w-full rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#C4E88B] px-3 py-2 flex items-center justify-between gap-2 text-left disabled:opacity-60 transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="w-4 h-4 rounded border border-[#D0C6B4] bg-[#FFFFFF] flex items-center justify-center shrink-0">
                          {isBusy ? (
                            <Loader2
                              className="w-3 h-3 animate-spin text-[#4D7C0F]"
                              strokeWidth={2}
                            />
                          ) : (
                            task.is_done && <Check className="w-3 h-3 text-[#4D7C0F]" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] text-[#1C1A17] truncate">
                            {task.title}
                          </span>
                          {(task.lead_time || task.linked_recipes.length > 0) && (
                            <span className="block text-[11px] text-[#6B6358] truncate">
                              {[
                                task.lead_time,
                                task.linked_recipes.slice(0, 2).join(', '),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-[11px] font-medium text-[#4D7C0F] shrink-0">
                        {task.category}
                      </span>
                    </button>
                  );
                })}
                {pendingPrepTasks.length === 0 && tomorrowPlannedDishes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="w-full rounded-lg bg-[#ECFCCB]/60 border border-[#C4E88B] hover:bg-[#ECFCCB] px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <span className="text-[12px] text-[#365314] truncate">
                      Tomorrow: {tomorrowPlannedDishes.slice(0, 2).join(', ')}
                    </span>
                    <span className="text-[11.5px] font-medium text-[#4D7C0F] shrink-0">
                      Plan Prep →
                    </span>
                  </button>
                )}
              </div>
            )}
          </section>
          )}

          {/* Use Soon Perishables */}
          {enabledFeatures.pantry && (
          <section
            className={`rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-5 shadow-[0_1px_6px_rgba(28,26,23,0.04)] ${
              !showLeftCol && rightCount === 3 ? 'lg:col-span-2' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B45309]" strokeWidth={1.75} />
                <h2 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Use Soon
                </h2>
              </div>
              <button
                type="button"
                onClick={onJumpToUseSoon}
                className="text-[12.5px] font-medium text-[#4D7C0F] hover:text-[#365314]"
              >
                Manage
              </button>
            </div>

            {useSoonItems.length === 0 ? (
              <p className="text-[13px] text-[#6B6358]">
                No perishables flagged as Use Soon.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {useSoonItems.slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      enabledFeatures['cook-now'] ? onNavigate('cook-now') : onJumpToUseSoon()
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#FEF3C7]/70 border border-[#F5D07A] text-[#92400E] text-[12.5px] font-medium hover:bg-[#FEF3C7] transition-colors"
                  >
                    {item.name}
                    {item.quantity_label ? ` · ${item.quantity_label}` : ''}
                  </button>
                ))}
              </div>
            )}
          </section>
          )}

          {/* Shopping List Snapshot */}
          {enabledFeatures['shop-list'] && (
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-5 shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <ShoppingBasket className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h2 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Shopping Queue
                </h2>
              </div>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSync()}
                className="h-8 px-2.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17] inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F]" strokeWidth={1.75} />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                )}
                <span>{syncing ? 'Syncing…' : 'Sync'}</span>
              </button>
            </div>

            {syncMessage && (
              <p className="mb-2.5 text-[12px] text-[#365314] bg-[#ECFCCB] border border-[#BEF264] rounded-lg px-2.5 py-1.5">
                {syncMessage}
              </p>
            )}

            {uncheckedShopItems.length === 0 ? (
              <p className="text-[13px] text-[#6B6358]">
                All caught up — nothing pending on your Shop List.
              </p>
            ) : (
              <div className="space-y-2">
                {uncheckedShopItems.slice(0, 4).map((item) => {
                  const isBusy = busyChecklistId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleShopItem(item)}
                      className="w-full rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#C4E88B] px-3 py-2 flex items-center justify-between gap-2 text-left disabled:opacity-60 transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="w-4 h-4 rounded border border-[#D0C6B4] bg-[#FFFFFF] flex items-center justify-center shrink-0">
                          {isBusy && (
                            <Loader2
                              className="w-3 h-3 animate-spin text-[#4D7C0F]"
                              strokeWidth={2}
                            />
                          )}
                        </span>
                        <span className="text-[13px] font-medium text-[#1C1A17] truncate">
                          {item.ingredient_name}
                        </span>
                      </span>
                      <span className="text-[11.5px] font-mono-data text-[#6B6358] shrink-0">
                        {item.pack_label || item.shop_bucket}
                      </span>
                    </button>
                  );
                })}
                {uncheckedShopItems.length > 4 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('shop-list')}
                    className="w-full pt-1 text-[12.5px] font-medium text-[#4D7C0F] hover:text-[#365314] inline-flex items-center justify-center gap-1"
                  >
                    <span>View all {uncheckedShopItems.length} items</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            )}
          </section>
          )}
        </div>
        )}
      </div>
        );
      })()}

      {/* Morning Digest Preview Modal */}
      {digestOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1A17]/35 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="morning-digest-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDigestOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-[#B45309]" strokeWidth={1.75} />
                <h2 id="morning-digest-title" className="font-display font-semibold text-[18px] text-[#1C1A17]">
                  Morning Digest Preview
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDigestOpen(false)}
                aria-label="Close digest preview"
                className="w-8 h-8 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] flex items-center justify-center text-[#575148]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {digestLoading || !digest ? (
                <div className="py-8 flex items-center justify-center gap-2 text-[13.5px] text-[#6B6358]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#4D7C0F]" />
                  <span>Building today&apos;s digest…</span>
                </div>
              ) : (
                <>
                  <pre className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] text-[12.5px] text-[#1C1A17] font-mono-data whitespace-pre-wrap max-h-[50dvh] overflow-y-auto">
                    {digest.whatsappText}
                  </pre>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyDigest('plain')}
                      className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] text-[13px] font-medium text-[#1C1A17] inline-flex items-center gap-1.5"
                    >
                      {copiedMode === 'plain' ? (
                        <Check className="w-3.5 h-3.5 text-[#4D7C0F]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#575148]" />
                      )}
                      <span>{copiedMode === 'plain' ? 'Copied!' : 'Copy Plain Text'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyDigest('wa')}
                      className="h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5"
                    >
                      {copiedMode === 'wa' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedMode === 'wa' ? 'Copied WhatsApp!' : 'Copy for WhatsApp'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
