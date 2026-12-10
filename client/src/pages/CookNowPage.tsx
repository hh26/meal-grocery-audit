import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChefHat,
  Clock,
  Flame,
  Heart,
  MoreHorizontal,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  PantryItem,
  PantrySummary,
  RecipeIngredient,
  RecipeSuggestion,
} from '../types/api';
import { RecipePreviewDrawer } from '../components/RecipePreviewDrawer';
import { SelectField } from '../components/SelectField';

export type CookFilterKey =
  | 'all'
  | 'ready'
  | 'almost'
  | 'under20'
  | 'highProtein'
  | 'basic';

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
  onToggleFavorite?: (recipe: RecipeSuggestion) => Promise<void>;
  onGoToPantry: () => void;
  onRetry: () => void;
  onAddRecipe?: () => void;
  onBulkUpload?: () => void;
  onBulkDelete?: (ids: number[]) => Promise<void>;
}

const FILTER_PILLS: { key: CookFilterKey; label: string }[] = [
  { key: 'all', label: 'All Recipes' },
  { key: 'ready', label: '100% Ready' },
  { key: 'almost', label: 'Missing 1–2' },
  { key: 'under20', label: 'Under 20m' },
  { key: 'highProtein', label: 'High Protein' },
  { key: 'basic', label: 'Basic / ≤5m' },
];

function getMatchBadgeText(recipe: RecipeSuggestion, pantryEmpty = false): string {
  if (pantryEmpty) {
    return 'Ingredients not available';
  }
  if (recipe.canCookNow && recipe.missingIngredients.length === 0) {
    return 'Ready';
  }
  if (recipe.missingIngredients.length === 1) {
    return `Missing 1: ${recipe.missingIngredients[0].name}`;
  }
  if (recipe.missingIngredients.length > 1) {
    return `Missing ${recipe.missingIngredients.length}`;
  }
  if (recipe.lowIngredients.length > 0) {
    return `Low: ${recipe.lowIngredients[0].name}`;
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
  onToggleFavorite,
  onGoToPantry,
  onRetry,
  onAddRecipe,
  onBulkUpload,
  onBulkDelete,
}: CookNowPageProps) {
  const [prioritizeUseSoon, setPrioritizeUseSoon] = useState(false);
  const [combineUnder20, setCombineUnder20] = useState(false);
  const [combineHighProtein, setCombineHighProtein] = useState(false);
  const [combineBasic, setCombineBasic] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [dishRoleFilter, setDishRoleFilter] = useState<'all' | 'main' | 'side'>('all');
  const [favBusyId, setFavBusyId] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  useEffect(() => {
    if (!menuOpen && !filtersOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setFiltersOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, filtersOpen]);

  const useSoonItems = useMemo(
    () =>
      pantryItems.filter(
        (item) => Boolean(item.use_soon) && item.status !== 'out',
      ),
    [pantryItems],
  );

  const visibleSuggestions = useMemo(() => {
    let list = suggestions;
    if (activeFilter === 'under20' || combineUnder20) {
      list = list.filter((r) => r.prep_minutes + r.cook_minutes <= 20);
    }
    if (activeFilter === 'highProtein' || combineHighProtein) {
      list = list.filter(
        (r) =>
          r.protein_grams >= 15 ||
          r.dietary_tags.some((t) => t.toLowerCase().includes('high protein')),
      );
    }
    if (activeFilter === 'basic' || combineBasic) {
      list = list.filter(
        (r) => r.steps.length === 0 || r.prep_minutes + r.cook_minutes <= 5,
      );
    }
    if (favoritesOnly) {
      list = list.filter((r) => Boolean(r.is_favorite));
    }
    if (dishRoleFilter !== 'all') {
      list = list.filter((r) => (r.dish_role ?? 'main') === dishRoleFilter);
    }
    if (prioritizeUseSoon) {
      list = [...list].sort(
        (a, b) => b.usesPerishableCount - a.usesPerishableCount,
      );
    }
    return list;
  }, [
    suggestions,
    activeFilter,
    combineUnder20,
    combineHighProtein,
    combineBasic,
    favoritesOnly,
    dishRoleFilter,
    prioritizeUseSoon,
  ]);

  const favoriteCount = useMemo(
    () => suggestions.filter((r) => Boolean(r.is_favorite)).length,
    [suggestions],
  );

  const activeCombinedCount =
    (activeFilter !== 'all' ? 1 : 0) +
    (combineUnder20 ? 1 : 0) +
    (combineHighProtein ? 1 : 0) +
    (prioritizeUseSoon ? 1 : 0);

  const readyCount = useMemo(
    () => visibleSuggestions.filter((r) => r.canCookNow).length,
    [visibleSuggestions],
  );

  return (
    <div className="space-y-5">
      {/* Warm Kitchen Editorial Header Card */}
      <section className="rounded-2xl bg-gradient-to-br from-[#FFFFFF] via-[#FAF7F2] to-[#EEF5DE] border border-[#DCE7C5] p-4 sm:p-6 shadow-[0_2px_14px_rgba(28,26,23,0.05)] space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div
              aria-hidden="true"
              className="hidden sm:flex w-16 h-16 shrink-0 rounded-2xl bg-[#ECFCCB]/80 border border-[#C4E88B] items-center justify-center text-[#4D7C0F]"
            >
              <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none">
                <circle cx="24" cy="24" r="17" stroke="currentColor" strokeWidth="2.2" />
                <circle cx="24" cy="24" r="4.5" fill="var(--status-soon)" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="24" cy="13.5" r="3.2" fill="var(--accent-soft)" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="33.1" cy="18.8" r="3.2" fill="var(--status-low-bg)" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="33.1" cy="29.2" r="3.2" fill="var(--status-out-bg)" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="24" cy="34.5" r="3.2" fill="var(--accent-soft)" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="14.9" cy="29.2" r="3.2" fill="var(--status-soon-bg)" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="14.9" cy="18.8" r="3.2" fill="var(--status-low-bg)" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-semibold text-[26px] sm:text-[30px] leading-tight tracking-tight text-[#1C1A17]">
                Cook Now
              </h1>
              <p className="mt-1 text-[13px] sm:text-[14px] text-[#575148]">
                <span className="font-semibold text-[#365314]">{readyCount} ready</span> from your pantry · {visibleSuggestions.length} dishes matched
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                <span className="px-2.5 py-0.5 rounded-full bg-[#ECFCCB] text-[#365314] border border-[#C4E88B]">
                  {readyCount} Ready Now
                </span>
                {useSoonItems.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFEDD5] text-[#9A3412] border border-[#FDBA74]">
                    {useSoonItems.length} Use Soon
                  </span>
                )}
                {favoriteCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FEE2E2]/80 text-[#991B1B] border border-[#FECACA]">
                    {favoriteCount} Favorites
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {onAddRecipe && (
              <button
                type="button"
                onClick={onAddRecipe}
                className="h-10 sm:h-9 px-3 sm:px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Add Dish</span>
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="More recipe actions"
                aria-expanded={menuOpen}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" strokeWidth={1.75} />
              </button>

              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-1.5 w-52 max-w-[calc(100vw-2rem)] rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-lg py-1.5 z-20 text-[13px]">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onGoToPantry();
                      }}
                      className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2"
                    >
                      <ArrowRight className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
                      <span>Update Pantry</span>
                    </button>
                    {onBulkUpload && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onBulkUpload();
                        }}
                        className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
                        <span>Bulk Upload Recipes</span>
                      </button>
                    )}
                    {onBulkDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setSelectMode((prev) => !prev);
                          setSelectedIds(new Set());
                        }}
                        className="w-full px-3.5 py-2 text-left text-[#991B1B] hover:bg-[#FEE2E2]/40 flex items-center gap-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{selectMode ? 'Exit Select Mode' : 'Select & Delete Dishes'}</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Integrated Use-Soon Perishables Strip */}
        {useSoonItems.length > 0 && (
          <div className="pt-3 border-t border-[#E4DDD0]/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-[12px] sm:text-[13px] text-[#7C2D12] min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#C2410C] shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                <strong>Use soon:</strong> {useSoonItems.map((i) => i.name).join(', ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPrioritizeUseSoon((prev) => !prev)}
              title="Move recipes using Use Soon perishables to the top"
              className={`h-8 sm:h-7 px-2.5 rounded-md text-[12px] font-medium border transition-colors shrink-0 ${
                prioritizeUseSoon
                  ? 'bg-[#C2410C] text-[#FAF7F2] border-[#C2410C]'
                  : 'bg-[#FFFFFF] text-[#9A3412] border-[#F5D07A] hover:border-[#C2410C]'
              }`}
            >
              {prioritizeUseSoon ? 'Sorted: Use Soon first' : 'Use Soon first'}
            </button>
          </div>
        )}
      </section>

      {/* Single Slim Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Readiness filters">
          {FILTER_PILLS.map((pill) => {
            const active = activeFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => {
                  onFilterChange(pill.key);
                  if (pill.key === 'all') {
                    setCombineUnder20(false);
                    setCombineHighProtein(false);
                    setCombineBasic(false);
                  }
                }}
                aria-pressed={active}
                className={`h-10 sm:h-8 px-3 rounded-full text-[12px] font-medium border transition-colors ${
                  active
                    ? 'bg-[#1C1A17] text-[#FAF7F2] border-[#1C1A17]'
                    : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setFavoritesOnly((prev) => !prev)}
            aria-pressed={favoritesOnly}
            className={`h-10 sm:h-8 px-3 rounded-full text-[12px] font-medium border inline-flex items-center gap-1.5 transition-colors ${
              favoritesOnly
                ? 'bg-[#B91C1C] text-[#FAF7F2] border-[#B91C1C]'
                : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : 'text-[#B91C1C]'}`}
              strokeWidth={1.75}
            />
            <span>Favorites</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setDishRoleFilter((prev) => (prev === 'side' ? 'all' : 'side'))
            }
            aria-pressed={dishRoleFilter === 'side'}
            className={`h-10 sm:h-8 px-3 rounded-full text-[12px] font-medium border inline-flex items-center gap-1 transition-colors ${
              dishRoleFilter === 'side'
                ? 'bg-[#1C1A17] text-[#FAF7F2] border-[#1C1A17]'
                : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
            }`}
          >
            <span>Sides &amp; Chutneys</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
              className={`h-10 sm:h-8 px-3 rounded-full text-[12px] font-medium border inline-flex items-center gap-1.5 transition-colors ${
                filtersOpen || combineUnder20 || combineHighProtein
                  ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                  : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Combine</span>
              {activeCombinedCount > 1 && (
                <span className="font-mono-data text-[10px] px-1.5 rounded-full bg-[#4D7C0F] text-[#FAF7F2]">
                  {activeCombinedCount}
                </span>
              )}
            </button>

            {filtersOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setFiltersOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute left-0 mt-1.5 w-60 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-lg p-3.5 z-20 space-y-2.5 text-[12px]">
                  <div className="font-semibold text-[#1C1A17]">Combine Filters</div>
                  <label className="flex items-center gap-2 cursor-pointer text-[#1C1A17]">
                    <input
                      type="checkbox"
                      checked={activeFilter === 'ready'}
                      onChange={(e) => onFilterChange(e.target.checked ? 'ready' : 'all')}
                      className="accent-[#4D7C0F] w-3.5 h-3.5"
                    />
                    <span>100% Ready only</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[#1C1A17]">
                    <input
                      type="checkbox"
                      checked={combineUnder20 || activeFilter === 'under20'}
                      onChange={(e) => setCombineUnder20(e.target.checked)}
                      className="accent-[#4D7C0F] w-3.5 h-3.5"
                    />
                    <span>Under 20 mins</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[#1C1A17]">
                    <input
                      type="checkbox"
                      checked={combineHighProtein || activeFilter === 'highProtein'}
                      onChange={(e) => setCombineHighProtein(e.target.checked)}
                      className="accent-[#4D7C0F] w-3.5 h-3.5"
                    />
                    <span>High Protein (15g+)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[#1C1A17]">
                    <input
                      type="checkbox"
                      checked={combineBasic || activeFilter === 'basic'}
                      onChange={(e) => setCombineBasic(e.target.checked)}
                      className="accent-[#4D7C0F] w-3.5 h-3.5"
                    />
                    <span>Basic / ≤5 mins</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[#1C1A17]">
                    <input
                      type="checkbox"
                      checked={prioritizeUseSoon}
                      onChange={(e) => setPrioritizeUseSoon(e.target.checked)}
                      className="accent-[#4D7C0F] w-3.5 h-3.5"
                    />
                    <span>Use Soon perishables first</span>
                  </label>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="w-44">
          <SelectField
            value={activeCuisine}
            onChange={(val) => onCuisineChange(val)}
            options={CUISINE_OPTIONS.map((cuisine) => ({
              value: cuisine,
              label: cuisine === 'All' ? 'All Cuisines' : cuisine,
            }))}
            ariaLabel="Filter by cuisine"
            heightClass="h-8"
            textSizeClass="text-[12px]"
          />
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-32 rounded-xl bg-[#F2ECE1]/60 border border-[#E4DDD0] animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && visibleSuggestions.length === 0 && !error && (
        <div className="p-10 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] text-center max-w-lg mx-auto">
          <ChefHat className="w-8 h-8 text-[#575148] mx-auto mb-3" strokeWidth={1.75} />
          <h2 className="font-display font-semibold text-[18px] text-[#1C1A17]">
            No matching dishes
          </h2>
          <p className="mt-1.5 text-[14px] text-[#575148]">
            {summary.total === 0
              ? 'Your pantry is empty. Stock your Masala Dabba or add a few staples to unlock matches.'
              : 'Try resetting your filters or updating your pantry stock.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {(activeFilter !== 'all' || activeCuisine !== 'All' || favoritesOnly || dishRoleFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  onFilterChange('all');
                  onCuisineChange('All');
                  setFavoritesOnly(false);
                  setDishRoleFilter('all');
                  setCombineUnder20(false);
                  setCombineHighProtein(false);
                }}
                className="h-9 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[13px] font-medium text-[#1C1A17]"
              >
                Show All Recipes
              </button>
            )}
            <button
              type="button"
              onClick={onGoToPantry}
              className="h-9 px-4 rounded-lg bg-[#4D7C0F] text-[#FAF7F2] text-[13px] font-medium"
            >
              Go to Pantry
            </button>
          </div>
        </div>
      )}

      {/* Empty Pantry Signage */}
      {!loading && summary.total === 0 && visibleSuggestions.length > 0 && (
        <div className="px-4 py-3 rounded-xl bg-[#FEF3C7]/70 border border-[#F5D07A] flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#92400E]">
          <span>
            <strong>Pantry is empty:</strong> showing all dishes — ingredients are not available in your pantry yet.
          </span>
          <button
            type="button"
            onClick={onGoToPantry}
            className="h-8 px-3 rounded-lg bg-[#FFFFFF] border border-[#F5D07A] hover:border-[#D97706] text-[12px] font-semibold text-[#92400E]"
          >
            Add Pantry Items
          </button>
        </div>
      )}

      {/* Airy 2-Column Editorial Grid */}
      {selectMode && onBulkDelete && visibleSuggestions.length > 0 && (
        <div className="px-4 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] text-[#991B1B] font-medium">
            <span>{selectedIds.size} selected</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(visibleSuggestions.map((r) => r.id)))}
              className="underline text-[12px] text-[#575148] hover:text-[#1C1A17]"
            >
              Select all ({visibleSuggestions.length})
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="underline text-[12px] text-[#575148] hover:text-[#1C1A17]"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.size === 0 || bulkDeleting}
              onClick={async () => {
                if (selectedIds.size === 0) return;
                setBulkDeleting(true);
                try {
                  await onBulkDelete(Array.from(selectedIds));
                  setSelectedIds(new Set());
                  setSelectMode(false);
                } finally {
                  setBulkDeleting(false);
                }
              }}
              className="h-8 px-3 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-[#FFFFFF] text-[12.5px] font-semibold disabled:opacity-50"
            >
              {bulkDeleting ? 'Deleting…' : `Delete (${selectedIds.size})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectMode(false);
                setSelectedIds(new Set());
              }}
              className="h-8 px-3 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[12.5px] font-medium text-[#575148]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {visibleSuggestions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleSuggestions.map((recipe, idx) => {
            const totalTime = recipe.prep_minutes + recipe.cook_minutes;
            const isTopMatch = idx === 0 && recipe.canCookNow;
            const isSelected = selectedIds.has(recipe.id);
            return (
              <article
                key={recipe.id}
                className={`p-5 rounded-2xl transition-all flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'bg-[#FEF2F2]/60 border border-[#FCA5A5] shadow-sm'
                    : isTopMatch
                      ? 'bg-gradient-to-b from-[#FFFFFF] to-[#F8FCF0] border border-[#BBE07D] shadow-[0_3px_14px_rgba(77,124,15,0.08)]'
                      : 'bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#C8BEA9] shadow-[0_1px_4px_rgba(28,26,23,0.03)]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {selectMode && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(recipe.id)) next.delete(recipe.id);
                              else next.add(recipe.id);
                              return next;
                            });
                          }}
                          aria-label={`Select ${recipe.title}`}
                          className="mt-1.5 w-4 h-4 rounded border-[#D0C6B4] accent-[#B91C1C] shrink-0"
                        />
                      )}
                      <h2 className="font-display font-semibold text-[18px] leading-snug text-[#1C1A17] min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectRecipe(recipe)}
                          className="text-left hover:text-[#4D7C0F] transition-colors"
                        >
                          {recipe.title}
                        </button>
                      </h2>
                    </div>
                    {onToggleFavorite && (
                      <button
                        type="button"
                        disabled={favBusyId === recipe.id}
                        onClick={async () => {
                          setFavBusyId(recipe.id);
                          try {
                            await onToggleFavorite(recipe);
                          } finally {
                            setFavBusyId(null);
                          }
                        }}
                        aria-label={
                          recipe.is_favorite
                            ? `Remove ${recipe.title} from favorites`
                            : `Favorite ${recipe.title}`
                        }
                        aria-pressed={Boolean(recipe.is_favorite)}
                        className={`w-9 h-9 sm:w-8 sm:h-8 rounded-full border inline-flex items-center justify-center shrink-0 transition-colors ${
                          recipe.is_favorite
                            ? 'bg-[#FEE2E2] border-[#FECACA] text-[#B91C1C]'
                            : 'bg-[#FAF7F2] border-[#E4DDD0] text-[#6B6358] hover:text-[#B91C1C]'
                        }`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${recipe.is_favorite ? 'fill-current' : ''}`}
                          strokeWidth={1.75}
                        />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isTopMatch && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#4D7C0F] text-[#FAF7F2]">
                        Top Pick
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        summary.total === 0
                          ? 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D07A]'
                          : recipe.canCookNow
                            ? 'bg-[#ECFCCB] text-[#365314]'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {getMatchBadgeText(recipe, summary.total === 0)}
                    </span>
                    {recipe.dish_role === 'side' && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F2ECE1] text-[#575148] border border-[#E4DDD0]">
                        Side
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#575148]">
                    <span className="inline-flex items-center gap-1 font-mono-data">
                      <Clock className="w-3.5 h-3.5 text-[#6B6358]" strokeWidth={1.75} />
                      {totalTime}m
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-data">
                      <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                      {recipe.protein_grams}g protein
                    </span>
                    <span className="text-[#6B6358]">{recipe.cuisine}</span>
                  </div>

                  {recipe.missingIngredients.length > 0 && recipe.missingIngredients.length <= 2 && (
                    <p className="text-[12px] text-[#92400E] bg-[#FEF3C7]/50 px-2.5 py-1 rounded-lg inline-block">
                      Needs: {recipe.missingIngredients.map((i) => i.name).join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-[#F2ECE1]">
                  <button
                    type="button"
                    onClick={() => onSelectRecipe(recipe)}
                    className="text-[13px] font-medium text-[#4D7C0F] hover:underline inline-flex items-center gap-1"
                  >
                    <span>View recipe</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>

                  {onStartCookMode && (
                    <button
                      type="button"
                      onClick={() => onStartCookMode(recipe)}
                      className="h-10 sm:h-8 px-3.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] hover:bg-[#ECFCCB]/60 text-[12px] font-medium text-[#1C1A17] transition-colors"
                    >
                      Cook Mode
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recipe Preview Drawer (holds full ingredients, Quick Stock, Edit, Duplicate, Delete) */}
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
