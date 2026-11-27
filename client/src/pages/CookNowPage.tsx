import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChefHat,
  Clock,
  Flame,
  PackagePlus,
  Plus,
  RefreshCw,
  Upload,
  Utensils,
} from 'lucide-react';
import type {
  PantryItem,
  PantrySummary,
  RecipeIngredient,
  RecipeSuggestion,
} from '../types/api';
import { RecipePreviewDrawer } from '../components/RecipePreviewDrawer';

export type CookFilterKey =
  | 'all'
  | 'ready'
  | 'almost'
  | 'under20'
  | 'highProtein';

export const CUISINE_OPTIONS = [
  'All',
  'North Indian',
  'South Indian',
  'West Indian',
  'East Indian',
  'Indo-Chinese',
] as const;

interface CookNowPageProps {
  suggestions: RecipeSuggestion[];
  pantryItems: PantryItem[];
  summary: PantrySummary;
  loading: boolean;
  error: string | null;
  activeFilter: CookFilterKey;
  onFilterChange: (filter: CookFilterKey) => void;
  activeCuisine: string;
  onCuisineChange: (cuisine: string) => void;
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
  onGoToPantry: () => void;
  onStockMasalaDabba: () => Promise<void>;
  onRetry: () => void;
  onAddRecipe?: () => void;
  onBulkUpload?: () => void;
}

const FILTER_PILLS: { key: CookFilterKey; label: string }[] = [
  { key: 'all', label: 'All Dishes' },
  { key: 'ready', label: '100% Ready' },
  { key: 'almost', label: 'Missing 1–2' },
  { key: 'under20', label: 'Under 20m' },
  { key: 'highProtein', label: 'High Protein' },
];

function getMatchSummaryText(recipe: RecipeSuggestion): string {
  if (recipe.canCookNow && recipe.missingIngredients.length === 0) {
    return '100% Ready';
  }
  if (recipe.missingIngredients.length === 1) {
    return `Missing 1: ${recipe.missingIngredients[0].name}`;
  }
  if (recipe.missingIngredients.length > 1) {
    return `Missing ${recipe.missingIngredients.length} items`;
  }
  if (recipe.lowIngredients.length > 0) {
    return `Low on ${recipe.lowIngredients[0].name}`;
  }
  return `${recipe.matchPercent}% Match`;
}

export function CookNowPage({
  suggestions,
  pantryItems,
  summary,
  loading,
  error,
  activeFilter,
  onFilterChange,
  activeCuisine,
  onCuisineChange,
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
  onGoToPantry,
  onStockMasalaDabba,
  onRetry,
  onAddRecipe,
  onBulkUpload,
}: CookNowPageProps) {
  const [prioritizeUseSoon, setPrioritizeUseSoon] = useState(false);
  const [stockingDabba, setStockingDabba] = useState(false);
  const [unlockingName, setUnlockingName] = useState<string | null>(null);

  const useSoonItems = useMemo(
    () =>
      pantryItems.filter(
        (item) => Boolean(item.use_soon) && item.status !== 'out',
      ),
    [pantryItems],
  );

  const visibleSuggestions = useMemo(() => {
    let list = suggestions;
    if (activeFilter === 'under20') {
      list = list.filter((r) => r.prep_minutes + r.cook_minutes <= 20);
    } else if (activeFilter === 'highProtein') {
      list = list.filter(
        (r) =>
          r.protein_grams >= 15 ||
          r.dietary_tags.some((t) => t.toLowerCase().includes('high protein')),
      );
    }
    if (prioritizeUseSoon) {
      list = [...list].sort(
        (a, b) => b.usesPerishableCount - a.usesPerishableCount,
      );
    }
    return list;
  }, [suggestions, activeFilter, prioritizeUseSoon]);

  // Compute top missing ingredients across current suggestions to help unlock dishes
  const topMissingIngredients = useMemo(() => {
    const map = new Map<
      string,
      { ingredient: RecipeIngredient; count: number }
    >();
    for (const recipe of visibleSuggestions) {
      if (recipe.missingIngredients.length === 0) continue;
      for (const ing of recipe.missingIngredients) {
        const existing = map.get(ing.normalizedName);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(ing.normalizedName, { ingredient: ing, count: 1 });
        }
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [visibleSuggestions]);

  const readyCount = useMemo(
    () => visibleSuggestions.filter((r) => r.canCookNow).length,
    [visibleSuggestions],
  );

  const leadRecipe = visibleSuggestions[0] ?? null;
  const remainingRecipes = visibleSuggestions.slice(1);

  async function handleStockDabba() {
    setStockingDabba(true);
    try {
      await onStockMasalaDabba();
    } finally {
      setStockingDabba(false);
    }
  }

  async function handleQuickUnlock(ing: RecipeIngredient) {
    setUnlockingName(ing.normalizedName);
    try {
      await onMarkIngredientStocked(ing);
    } finally {
      setUnlockingName(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Page Title & Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[30px] leading-tight text-[#1C1A17]">
            Cook With What I Have
          </h1>
          <p className="mt-1 text-[14px] text-[#575148] max-w-[65ch]">
            Dishes ranked by your live pantry stock, perishable urgency, and total prep time.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {summary.total < 14 && (
            <button
              type="button"
              onClick={handleStockDabba}
              disabled={stockingDabba}
              className="h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <PackagePlus className="w-4 h-4" strokeWidth={1.75} />
              {stockingDabba ? 'Stocking…' : 'Stock Spice Box'}
            </button>
          )}
          <button
            type="button"
            onClick={onGoToPantry}
            className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            Update Pantry
            <ArrowRight className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
          </button>
          {onBulkUpload && (
            <button
              type="button"
              onClick={onBulkUpload}
              className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Upload className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
              Bulk Upload
            </button>
          )}
          {onAddRecipe && (
            <button
              type="button"
              onClick={onAddRecipe}
              className="h-9 px-3.5 rounded-lg bg-[#1C1A17] hover:bg-[#575148] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              Add Recipe
            </button>
          )}
        </div>
      </div>

      {/* Use Soon Perishable Nudge Banner (full border, no one-sided bar) */}
      {useSoonItems.length > 0 && (
        <div className="px-4 py-3 rounded-xl bg-[#FFEDD5] border border-[#FDBA74] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <AlertTriangle
              className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5 sm:mt-0"
              strokeWidth={1.75}
            />
            <div className="text-[13px] text-[#7C2D12]">
              <span className="font-semibold">Use soon in your fridge: </span>
              <span>
                {useSoonItems.map((i) => i.name).join(', ')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPrioritizeUseSoon((prev) => !prev)}
            className={`h-8 px-3 rounded-lg text-[12px] font-medium shrink-0 border transition-colors ${
              prioritizeUseSoon
                ? 'bg-[#C2410C] text-[#FAF7F2] border-[#C2410C]'
                : 'bg-[#FFFFFF] text-[#9A3412] border-[#FDBA74] hover:border-[#C2410C]'
            }`}
          >
            {prioritizeUseSoon ? 'Prioritizing Use Soon' : 'Prioritize Use Soon'}
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Readiness filters">
            {FILTER_PILLS.map((pill) => {
              const active = activeFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => onFilterChange(pill.key)}
                  aria-pressed={active}
                  className={`h-9 px-3.5 rounded-lg text-[13px] font-medium border transition-colors ${
                    active
                      ? 'bg-[#4D7C0F] text-[#FAF7F2] border-[#4D7C0F]'
                      : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <span className="font-mono-data text-[12px] text-[#575148]">
            {readyCount} ready · {visibleSuggestions.length} shown
          </span>
        </div>

        {/* Cuisine Pills */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Cuisine filter">
          {CUISINE_OPTIONS.map((cuisine) => {
            const active = activeCuisine === cuisine;
            return (
              <button
                key={cuisine}
                type="button"
                onClick={() => onCuisineChange(cuisine)}
                aria-pressed={active}
                className={`h-8 px-3 rounded-md text-[12px] font-medium border transition-colors ${
                  active
                    ? 'bg-[#F2ECE1] text-[#1C1A17] border-[#D0C6B4] font-semibold'
                    : 'bg-transparent text-[#575148] border-transparent hover:bg-[#F2ECE1]/60 hover:text-[#1C1A17]'
                }`}
              >
                {cuisine}
              </button>
            );
          })}
        </div>
      </div>

      {/* API Error State */}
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
      {loading && visibleSuggestions.length === 0 && (
        <div className="space-y-4">
          <div className="h-44 rounded-xl bg-[#F2ECE1]/70 border border-[#E4DDD0] animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 h-64 rounded-xl bg-[#F2ECE1]/50 border border-[#E4DDD0] animate-pulse" />
            <div className="lg:col-span-5 h-64 rounded-xl bg-[#F2ECE1]/50 border border-[#E4DDD0] animate-pulse" />
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && visibleSuggestions.length === 0 && !error && (
        <div className="p-8 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] text-center max-w-xl mx-auto">
          <ChefHat
            className="w-8 h-8 text-[#575148] mx-auto mb-3"
            strokeWidth={1.75}
          />
          <h2 className="font-display font-semibold text-[19px] text-[#1C1A17]">
            No matching dishes for this filter
          </h2>
          <p className="mt-1.5 text-[14px] text-[#575148]">
            {summary.total === 0
              ? 'Your pantry is currently empty. Stock your Masala Dabba staples or add a few kitchen items to unlock instant matches.'
              : 'Try switching back to All Dishes or adding a missing staple in your pantry.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {(activeFilter !== 'all' || activeCuisine !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  onFilterChange('all');
                  onCuisineChange('All');
                }}
                className="h-9 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[13px] font-medium text-[#1C1A17]"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={onGoToPantry}
              className="h-9 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium"
            >
              Go to Pantry
            </button>
          </div>
        </div>
      )}

      {/* Asymmetric Operational Recipe Layout */}
      {leadRecipe && (
        <div className="space-y-5">
          {/* Top Lead Match (Full Width Split Row) */}
          <article className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden shadow-[0_1px_2px_rgba(28,26,23,0.04)]">
            <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr]">
              <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[12px] font-medium border ${
                        leadRecipe.canCookNow
                          ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                          : 'bg-[#FEF3C7] text-[#92400E] border-[#F5D07A]'
                      }`}
                    >
                      {getMatchSummaryText(leadRecipe)}
                    </span>
                    <span className="text-[12px] font-medium text-[#575148]">
                      {leadRecipe.cuisine}
                    </span>
                    {leadRecipe.usesPerishableCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md text-[12px] font-medium bg-[#FFEDD5] text-[#9A3412] border border-[#FDBA74]">
                        Uses {leadRecipe.usesPerishableCount} perishable
                      </span>
                    )}
                  </div>

                  <h2 className="font-display font-semibold text-[22px] sm:text-[24px] leading-snug text-[#1C1A17]">
                    <button
                      type="button"
                      onClick={() => onSelectRecipe(leadRecipe)}
                      className="text-left hover:text-[#4D7C0F] transition-colors"
                    >
                      {leadRecipe.title}
                    </button>
                  </h2>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#575148]">
                    <span className="inline-flex items-center gap-1.5 font-mono-data">
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {leadRecipe.prep_minutes + leadRecipe.cook_minutes}m total
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono-data">
                      <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                      {leadRecipe.protein_grams}g protein
                    </span>
                    <span className="font-mono-data">
                      {leadRecipe.calories} kcal
                    </span>
                  </div>
                </div>

                {/* Match Progress & Missing Chips */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 rounded-full bg-[#F2ECE1] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          leadRecipe.canCookNow ? 'bg-[#4D7C0F]' : 'bg-[#B45309]'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(8, leadRecipe.matchPercent))}%` }}
                      />
                    </div>
                    <span className="font-mono-data text-[12px] font-semibold text-[#1C1A17]">
                      {leadRecipe.matchPercent}%
                    </span>
                  </div>

                  {leadRecipe.missingIngredients.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12px] text-[#575148] mr-1">
                        Missing:
                      </span>
                      {leadRecipe.missingIngredients.map((ing) => (
                        <span
                          key={ing.normalizedName}
                          className="px-2 py-0.5 rounded text-[12px] bg-[#FEE2E2] text-[#991B1B] border border-[#F5B5B5]"
                        >
                          {ing.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Operational Pane */}
              <div className="p-5 sm:p-6 bg-[#FAF7F2]/60 border-t lg:border-t-0 lg:border-l border-[#E4DDD0] flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-[#575148]">Pantry Match</span>
                    <span className="font-mono-data font-medium text-[#1C1A17]">
                      {leadRecipe.matchedCount} / {leadRecipe.totalRequired} required
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-[#575148]">Servings</span>
                    <span className="font-mono-data font-medium text-[#1C1A17]">
                      {leadRecipe.servings} portions
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3 text-[13px]">
                    <span className="text-[#575148] shrink-0">Appliances</span>
                    <span className="text-right text-[#1C1A17]">
                      {leadRecipe.appliances_needed.join(', ')}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectRecipe(leadRecipe)}
                    className="w-full h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[14px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Open Recipe & Timers</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  {onStartCookMode && (
                    <button
                      type="button"
                      onClick={() => onStartCookMode(leadRecipe)}
                      className="w-full h-9 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[#1C1A17] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Start Cook Mode</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </article>

          {/* Asymmetric 7/5 Grid Below Lead Dish */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left 7 Cols: Ranked Dish Ledger */}
            <div className="lg:col-span-7 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] divide-y divide-[#E4DDD0]">
              {remainingRecipes.length === 0 ? (
                <div className="p-5 text-[14px] text-[#575148]">
                  Only 1 dish matches your current filters. Clear filters to browse all recipes.
                </div>
              ) : (
                remainingRecipes.map((recipe) => {
                  const totalTime = recipe.prep_minutes + recipe.cook_minutes;
                  return (
                    <div
                      key={recipe.id}
                      className="p-4 sm:p-5 hover:bg-[#FAF7F2]/60 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                recipe.canCookNow
                                  ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                                  : 'bg-[#FEF3C7] text-[#92400E] border-[#F5D07A]'
                              }`}
                            >
                              {getMatchSummaryText(recipe)}
                            </span>
                            <span className="text-[12px] text-[#575148]">
                              {recipe.cuisine}
                            </span>
                            {recipe.usesPerishableCount > 0 && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#FFEDD5] text-[#9A3412] border border-[#FDBA74]">
                                Uses {recipe.usesPerishableCount} perishable
                              </span>
                            )}
                          </div>

                          <h3 className="font-display font-semibold text-[18px] text-[#1C1A17]">
                            <button
                              type="button"
                              onClick={() => onSelectRecipe(recipe)}
                              className="text-left hover:text-[#4D7C0F] transition-colors"
                            >
                              {recipe.title}
                            </button>
                          </h3>

                          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-[#575148] font-mono-data">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                              {totalTime}m
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                              {recipe.protein_grams}g protein
                            </span>
                            <span>
                              {recipe.matchedCount}/{recipe.totalRequired} items
                            </span>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                          <span className="font-mono-data text-[13px] font-semibold text-[#1C1A17]">
                            {recipe.matchPercent}%
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectRecipe(recipe)}
                            className="h-8 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17] inline-flex items-center gap-1 transition-colors"
                          >
                            Preview
                            <ArrowRight className="w-3 h-3" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>

                      {/* Match Bar & Missing Chips */}
                      <div className="mt-3 space-y-2">
                        <div className="h-1.5 rounded-full bg-[#F2ECE1] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              recipe.canCookNow ? 'bg-[#4D7C0F]' : 'bg-[#B45309]'
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(6, recipe.matchPercent))}%`,
                            }}
                          />
                        </div>

                        {recipe.missingIngredients.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {recipe.missingIngredients.slice(0, 4).map((ing) => (
                              <span
                                key={ing.normalizedName}
                                className="px-2 py-0.5 rounded text-[11px] bg-[#FEE2E2]/80 text-[#991B1B] border border-[#F5B5B5]"
                              >
                                {ing.name}
                              </span>
                            ))}
                            {recipe.missingIngredients.length > 4 && (
                              <span className="text-[11px] text-[#7A7267] font-mono-data">
                                +{recipe.missingIngredients.length - 4} more
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Right 5 Cols: Kitchen Readiness & Unlock Ledger */}
            <aside className="lg:col-span-5 space-y-4">
              <div className="rounded-xl bg-[#F2ECE1] border border-[#E4DDD0] p-4 sm:p-5">
                <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Unlock More Dishes
                </h3>
                <p className="mt-1 text-[13px] text-[#575148]">
                  Common missing items across your shown dishes. Tap if already on your shelf.
                </p>

                {topMissingIngredients.length === 0 ? (
                  <div className="mt-4 py-3 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] flex items-center gap-2 text-[13px] text-[#365314]">
                    <Check className="w-4 h-4 text-[#4D7C0F] shrink-0" strokeWidth={2} />
                    <span>All shown dishes have full ingredient coverage.</span>
                  </div>
                ) : (
                  <ul className="mt-3 divide-y divide-[#E4DDD0] border-t border-b border-[#E4DDD0]">
                    {topMissingIngredients.map(({ ingredient, count }) => (
                      <li
                        key={ingredient.normalizedName}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[#1C1A17] truncate">
                            {ingredient.name}
                          </div>
                          <div className="text-[12px] text-[#575148]">
                            Needed in{' '}
                            <span className="font-mono-data font-medium">
                              {count}
                            </span>{' '}
                            {count === 1 ? 'dish' : 'dishes'} · {ingredient.shopBucket}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={unlockingName === ingredient.normalizedName}
                          onClick={() => handleQuickUnlock(ingredient)}
                          className="h-8 px-2.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#4D7C0F] shrink-0 disabled:opacity-50 transition-colors"
                        >
                          {unlockingName === ingredient.normalizedName
                            ? 'Adding…'
                            : 'Have it'}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Quick Kitchen Summary */}
              <div className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4DDD0]">
                  <div className="flex items-center gap-2">
                    <Utensils className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                    <h3 className="font-display font-semibold text-[16px] text-[#1C1A17]">
                      Pantry Snapshot
                    </h3>
                  </div>
                  <span className="font-mono-data text-[12px] text-[#575148]">
                    {summary.total} tracked
                  </span>
                </div>
                <dl className="divide-y divide-[#E4DDD0] text-[13px]">
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-[#575148]">Plenty</dt>
                    <dd className="font-mono-data font-semibold text-[#4D7C0F]">
                      {summary.plenty}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-[#575148]">Running Low</dt>
                    <dd className="font-mono-data font-semibold text-[#B45309]">
                      {summary.low}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-[#575148]">Use Soon</dt>
                    <dd className="font-mono-data font-semibold text-[#C2410C]">
                      {summary.useSoon}
                    </dd>
                  </div>
                  <div className="pt-2.5 flex items-center justify-between">
                    <dt className="text-[#575148]">Out of Stock</dt>
                    <dd className="font-mono-data font-semibold text-[#B91C1C]">
                      {summary.out}
                    </dd>
                  </div>
                </dl>
              </div>
            </aside>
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
