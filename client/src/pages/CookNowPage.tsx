import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChefHat,
  Clock,
  Flame,
  MoreHorizontal,
  PackagePlus,
  Plus,
  RefreshCw,
  SlidersHorizontal,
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
  { key: 'all', label: 'All' },
  { key: 'ready', label: '100% Ready' },
  { key: 'almost', label: 'Missing 1–2' },
  { key: 'under20', label: 'Under 20m' },
  { key: 'highProtein', label: 'High Protein' },
];

function getMatchBadgeText(recipe: RecipeSuggestion): string {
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
  onGoToPantry,
  onStockMasalaDabba,
  onRetry,
  onAddRecipe,
  onBulkUpload,
}: CookNowPageProps) {
  const [prioritizeUseSoon, setPrioritizeUseSoon] = useState(false);
  const [combineUnder20, setCombineUnder20] = useState(false);
  const [combineHighProtein, setCombineHighProtein] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [stockingDabba, setStockingDabba] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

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
    if (prioritizeUseSoon) {
      list = [...list].sort(
        (a, b) => b.usesPerishableCount - a.usesPerishableCount,
      );
    }
    return list;
  }, [suggestions, activeFilter, combineUnder20, combineHighProtein, prioritizeUseSoon]);

  const activeCombinedCount =
    (activeFilter !== 'all' ? 1 : 0) +
    (combineUnder20 ? 1 : 0) +
    (combineHighProtein ? 1 : 0) +
    (prioritizeUseSoon ? 1 : 0);

  const readyCount = useMemo(
    () => visibleSuggestions.filter((r) => r.canCookNow).length,
    [visibleSuggestions],
  );

  async function handleStockDabba() {
    setMenuOpen(false);
    setStockingDabba(true);
    try {
      await onStockMasalaDabba();
    } finally {
      setStockingDabba(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Calm Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[28px] leading-tight text-[#1C1A17]">
            Cook Now
          </h1>
          <p className="mt-1 text-[14px] text-[#7A7267]">
            {readyCount} ready from your pantry · {visibleSuggestions.length} shown
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 relative">
          {onAddRecipe && (
            <button
              type="button"
              onClick={onAddRecipe}
              className="h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>Add Dish</span>
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="More recipe actions"
              aria-expanded={menuOpen}
              className="w-9 h-9 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center transition-colors"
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
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-lg py-1.5 z-20 text-[13px]">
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
                  <button
                    type="button"
                    disabled={stockingDabba}
                    onClick={handleStockDabba}
                    className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2 disabled:opacity-50"
                  >
                    <PackagePlus className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                    <span>{stockingDabba ? 'Stocking Spice Box…' : 'Stock Masala Dabba'}</span>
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
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Optional Use-Soon Perishables Strip */}
      {useSoonItems.length > 0 && (
        <div className="px-4 py-2.5 rounded-xl bg-[#FEF3C7]/60 border border-[#F5D07A] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px] text-[#7C2D12] min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#C2410C] shrink-0" strokeWidth={1.75} />
            <span className="truncate">
              <strong>Use soon:</strong> {useSoonItems.map((i) => i.name).join(', ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPrioritizeUseSoon((prev) => !prev)}
            title="Move recipes using Use Soon perishables to the top"
            className={`h-7 px-2.5 rounded-md text-[12px] font-medium border transition-colors shrink-0 ${
              prioritizeUseSoon
                ? 'bg-[#C2410C] text-[#FAF7F2] border-[#C2410C]'
                : 'bg-[#FFFFFF] text-[#9A3412] border-[#F5D07A] hover:border-[#C2410C]'
            }`}
          >
            {prioritizeUseSoon ? 'Sorted: Use Soon first' : 'Use Soon first'}
          </button>
        </div>
      )}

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
                  }
                }}
                aria-pressed={active}
                className={`h-8 px-3 rounded-full text-[12px] font-medium border transition-colors ${
                  active
                    ? 'bg-[#1C1A17] text-[#FAF7F2] border-[#1C1A17]'
                    : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}

          <div className="relative">
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
              className={`h-8 px-3 rounded-full text-[12px] font-medium border inline-flex items-center gap-1.5 transition-colors ${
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
            {(activeFilter !== 'all' || activeCuisine !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  onFilterChange('all');
                  onCuisineChange('All');
                }}
                className="h-9 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[13px] font-medium text-[#1C1A17]"
              >
                Reset Filters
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

      {/* Airy 2-Column Calm Grid */}
      {visibleSuggestions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleSuggestions.map((recipe) => {
            const totalTime = recipe.prep_minutes + recipe.cook_minutes;
            return (
              <article
                key={recipe.id}
                className="p-5 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0]/90 hover:border-[#D0C6B4] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display font-semibold text-[17px] leading-snug text-[#1C1A17]">
                      <button
                        type="button"
                        onClick={() => onSelectRecipe(recipe)}
                        className="text-left hover:text-[#4D7C0F] transition-colors"
                      >
                        {recipe.title}
                      </button>
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
                        recipe.canCookNow
                          ? 'bg-[#ECFCCB] text-[#365314]'
                          : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {getMatchBadgeText(recipe)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#7A7267]">
                    <span className="inline-flex items-center gap-1 font-mono-data">
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {totalTime}m
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-data">
                      <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                      {recipe.protein_grams}g protein
                    </span>
                    <span>{recipe.cuisine}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#F2ECE1]">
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
                      className="h-8 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17] transition-colors"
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
