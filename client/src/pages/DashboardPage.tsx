import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  ChefHat,
  Clock,
  Flame,
  Loader2,
  Package,
  Play,
  RefreshCw,
  ShoppingBasket,
  Sparkles,
  Timer,
} from 'lucide-react';
import type {
  ChecklistItem,
  ChecklistResponse,
  DayOfWeek,
  MealPlanSlotWithRecipe,
  PantryItem,
  PantrySummary,
  PrepTask,
  RecipeSuggestion,
} from '../types/api';
import type { ActiveTab } from '../components/LayoutShell';

interface DashboardPageProps {
  householdName?: string;
  loading: boolean;
  searchQuery: string;
  summary: PantrySummary;
  pantryItems: PantryItem[];
  suggestions: RecipeSuggestion[];
  mealPlanSlots: MealPlanSlotWithRecipe[];
  checklistData: ChecklistResponse;
  prepTasks: PrepTask[];
  onNavigate: (tab: ActiveTab) => void;
  onSelectRecipe: (recipe: RecipeSuggestion) => void;
  onStartCookMode: (recipe: RecipeSuggestion) => void;
  onToggleChecklist: (item: ChecklistItem) => Promise<void>;
  onSyncChecklist: () => Promise<number>;
  onTogglePrep: (task: PrepTask) => Promise<void>;
  onOpenCopilot: () => void;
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
  summary,
  pantryItems,
  suggestions,
  mealPlanSlots,
  checklistData,
  prepTasks,
  onNavigate,
  onSelectRecipe,
  onStartCookMode,
  onToggleChecklist,
  onSyncChecklist,
  onTogglePrep,
  onOpenCopilot,
  onJumpToUseSoon,
}: DashboardPageProps) {
  const [syncing, setSyncing] = useState(false);
  const [busyChecklistId, setBusyChecklistId] = useState<number | null>(null);
  const [busyPrepId, setBusyPrepId] = useState<number | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const todayKey = JS_DAY_TO_PLAN_DAY[new Date().getDay()];
  const todayLabel = DAY_FULL_NAME[todayKey];
  const query = searchQuery.trim().toLowerCase();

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

  const pendingPrepTasks = useMemo(() => {
    const base = prepTasks.filter((t) => !t.is_done);
    if (!query) return base;
    return base.filter((t) => t.title.toLowerCase().includes(query));
  }, [prepTasks, query]);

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
    } finally {
      setSyncing(false);
    }
  }

  async function handleToggleShopItem(item: ChecklistItem) {
    setBusyChecklistId(item.id);
    try {
      await onToggleChecklist(item);
    } finally {
      setBusyChecklistId(null);
    }
  }

  async function handleTogglePrepTask(task: PrepTask) {
    setBusyPrepId(task.id);
    try {
      await onTogglePrep(task);
    } finally {
      setBusyPrepId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Editorial Kitchen Overview Hero */}
      <section className="rounded-2xl bg-gradient-to-br from-[#FFFFFF] via-[#FAF7F2] to-[#EEF5DE] border border-[#DCE7C5] p-5 sm:p-6 shadow-[0_2px_14px_rgba(28,26,23,0.05)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#4D7C0F]">
              {todayLabel} · {householdName ? `${householdName} Kitchen` : 'Your Kitchen'}
            </p>
            <h1 className="mt-1 font-display font-semibold text-[26px] sm:text-[30px] leading-tight text-[#1C1A17]">
              {getGreeting()}
            </h1>
            <p className="mt-1 text-[14px] text-[#575148]">
              {loading
                ? 'Loading your kitchen pulse…'
                : `${readyRecipes.length} dishes ready from your pantry · ${uncheckedShopItems.length} items to shop.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenCopilot}
              className="h-10 sm:h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] hover:border-[#4D7C0F] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
              <span>Ask Co-pilot</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cook-now')}
              className="h-10 sm:h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Flame className="w-4 h-4" strokeWidth={1.75} />
              <span>Cook Now</span>
            </button>
          </div>
        </div>

        {/* 4 Compact Stat Tiles */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('cook-now')}
            className="text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#C4E88B] p-3.5 transition-colors"
          >
            <div className="flex items-center justify-between text-[12px] text-[#7A7267]">
              <span>Ready to Cook</span>
              <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
            </div>
            <p className="mt-1 font-mono-data font-semibold text-[22px] text-[#1C1A17]">
              {readyRecipes.length}
            </p>
            <p className="text-[11.5px] text-[#575148]">100% pantry match</p>
          </button>

          <button
            type="button"
            onClick={onJumpToUseSoon}
            className="text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#F5D07A] p-3.5 transition-colors"
          >
            <div className="flex items-center justify-between text-[12px] text-[#7A7267]">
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

          <button
            type="button"
            onClick={() => onNavigate('shop-list')}
            className="text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#C4E88B] p-3.5 transition-colors"
          >
            <div className="flex items-center justify-between text-[12px] text-[#7A7267]">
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

          <button
            type="button"
            onClick={() => onNavigate('meal-prep')}
            className="text-left rounded-xl bg-[#FFFFFF]/90 border border-[#E4DDD0] hover:border-[#C4E88B] p-3.5 transition-colors"
          >
            <div className="flex items-center justify-between text-[12px] text-[#7A7267]">
              <span>Batch Prep</span>
              <Timer className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
            </div>
            <p className="mt-1 font-mono-data font-semibold text-[22px] text-[#1C1A17]">
              {pendingPrepTasks.length}
            </p>
            <p className="text-[11.5px] text-[#575148]">
              {prepTasks.length - pendingPrepTasks.length} of {prepTasks.length} done
            </p>
          </button>
        </div>
      </section>

      {/* Main 2-Column Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Today's Menu + Cook Tonight Picks */}
        <div className="lg:col-span-7 space-y-5">
          {/* Today's Menu */}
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
                  className="mt-2.5 h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors"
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
                          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#7A7267]">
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
                            hasMeal ? 'text-[#1C1A17]' : 'text-[#7A7267] italic'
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

          {/* Cook Tonight — Top Picks */}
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
                        <span className="text-[11.5px] text-[#7A7267]">{recipe.cuisine}</span>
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
                      className="h-9 px-3 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[12.5px] font-medium shrink-0 transition-colors"
                    >
                      Cook Mode
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Use Soon + Shopping + Batch Prep */}
        <div className="lg:col-span-5 space-y-5">
          {/* Use Soon Perishables */}
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-5 shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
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
              <p className="text-[13px] text-[#7A7267]">
                No perishables flagged as Use Soon.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {useSoonItems.slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate('cook-now')}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FEF3C7]/70 border border-[#F5D07A] text-[#92400E] text-[12.5px] font-medium hover:bg-[#FEF3C7] transition-colors"
                  >
                    {item.name}
                    {item.quantity_label ? ` · ${item.quantity_label}` : ''}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Shopping List Snapshot */}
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
              <p className="text-[13px] text-[#7A7267]">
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
                      <span className="text-[11.5px] font-mono-data text-[#7A7267] shrink-0">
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

          {/* Batch Prep Tasks */}
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-5 shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h2 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Pending Prep
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('meal-prep')}
                className="text-[12.5px] font-medium text-[#4D7C0F] hover:text-[#365314]"
              >
                Open Prep
              </button>
            </div>

            {pendingPrepTasks.length === 0 ? (
              <p className="text-[13px] text-[#7A7267]">
                No pending prep tasks.
              </p>
            ) : (
              <div className="space-y-2">
                {pendingPrepTasks.slice(0, 4).map((task) => {
                  const isBusy = busyPrepId === task.id;
                  return (
                    <button
                      key={task.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleTogglePrepTask(task)}
                      className="w-full rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#C4E88B] px-3 py-2 flex items-start gap-2.5 text-left disabled:opacity-60 transition-colors"
                    >
                      <span className="mt-0.5 w-4 h-4 rounded border border-[#D0C6B4] bg-[#FFFFFF] flex items-center justify-center shrink-0">
                        {isBusy ? (
                          <Loader2
                            className="w-3 h-3 animate-spin text-[#4D7C0F]"
                            strokeWidth={2}
                          />
                        ) : (
                          task.is_done && <Check className="w-3 h-3 text-[#4D7C0F]" />
                        )}
                      </span>
                      <span className="text-[13px] text-[#1C1A17] leading-snug">
                        {task.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
