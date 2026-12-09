import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Flame,
  Minus,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type { RecipeIngredient, RecipeSuggestion } from '../types/api';

interface RecipePreviewDrawerProps {
  recipe: RecipeSuggestion | null;
  loading?: boolean;
  onClose: () => void;
  onMarkIngredientStocked?: (ingredient: RecipeIngredient) => Promise<void>;
  onAddToShopList?: (ingredient: RecipeIngredient) => Promise<void>;
  onStartCookMode?: (recipe: RecipeSuggestion) => void;
  onEditRecipe?: (recipe: RecipeSuggestion) => void;
  onDuplicateRecipe?: (recipe: RecipeSuggestion) => Promise<void>;
  onDeleteRecipe?: (id: number) => Promise<void>;
}

type UnitMode = 'household' | 'metric';

function formatAmount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(Number(rounded.toFixed(1)));
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function RecipePreviewDrawer({
  recipe,
  loading = false,
  onClose,
  onMarkIngredientStocked,
  onAddToShopList,
  onStartCookMode,
  onEditRecipe,
  onDuplicateRecipe,
  onDeleteRecipe,
}: RecipePreviewDrawerProps) {
  const [servings, setServings] = useState<number>(2);
  const [unitMode, setUnitMode] = useState<UnitMode>('household');
  const [timers, setTimers] = useState<
    Record<number, { remaining: number; running: boolean }>
  >({});
  const [restockingName, setRestockingName] = useState<string | null>(null);
  const [addingShopName, setAddingShopName] = useState<string | null>(null);
  const [addedShopNames, setAddedShopNames] = useState<Record<string, boolean>>({});
  const [duplicating, setDuplicating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);

  useEffect(() => {
    if (recipe) {
      setServings(recipe.servings || 2);
      setConfirmDelete(false);
      setActionsMenuOpen(false);
      const initialTimers: Record<
        number,
        { remaining: number; running: boolean }
      > = {};
      recipe.steps.forEach((step) => {
        if (step.timerSeconds && step.timerSeconds > 0) {
          initialTimers[step.order] = {
            remaining: step.timerSeconds,
            running: false,
          };
        }
      });
      setTimers(initialTimers);
    }
  }, [recipe?.id]);

  useEffect(() => {
    if (!recipe) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [recipe, onClose]);

  useEffect(() => {
    const hasRunning = Object.values(timers).some((t) => t.running);
    if (!hasRunning) return;

    const interval = window.setInterval(() => {
      setTimers((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const [key, state] of Object.entries(next)) {
          const order = Number(key);
          if (state.running && state.remaining > 0) {
            const updated = state.remaining - 1;
            next[order] = {
              remaining: updated,
              running: updated > 0,
            };
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [timers]);

  if (!recipe) return null;

  const baseServings = recipe.servings || 2;
  const scale = servings / baseServings;
  const totalMinutes = recipe.prep_minutes + recipe.cook_minutes;

  const missingSet = new Set(
    recipe.missingIngredients.map((i) => i.normalizedName),
  );
  const lowSet = new Set(recipe.lowIngredients.map((i) => i.normalizedName));

  function toggleTimer(order: number) {
    setTimers((prev) => {
      const current = prev[order];
      if (!current) return prev;
      return {
        ...prev,
        [order]: { ...current, running: !current.running },
      };
    });
  }

  function resetTimer(order: number, defaultSeconds: number) {
    setTimers((prev) => ({
      ...prev,
      [order]: { remaining: defaultSeconds, running: false },
    }));
  }

  async function handleQuickRestock(ing: RecipeIngredient) {
    if (!onMarkIngredientStocked) return;
    setRestockingName(ing.normalizedName);
    try {
      await onMarkIngredientStocked(ing);
    } finally {
      setRestockingName(null);
    }
  }

  async function handleAddToShopList(ing: RecipeIngredient) {
    if (!onAddToShopList) return;
    setAddingShopName(ing.normalizedName);
    try {
      await onAddToShopList(ing);
      setAddedShopNames((prev) => ({ ...prev, [ing.normalizedName]: true }));
    } finally {
      setAddingShopName(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-recipe-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#1C1A17]/30"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <div className="relative z-10 w-full max-w-[560px] h-full bg-[#FFFFFF] border-l border-[#E4DDD0] shadow-[-8px_0_28px_rgba(28,26,23,0.08)] flex flex-col animate-drawer-in">
        {/* Drawer Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E4DDD0] bg-[#FAF7F2] flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-4">
          <div className="flex sm:hidden items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back from recipe preview"
              className="h-10 px-3 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
              <span>Back</span>
            </button>
          </div>
          <div className="min-w-0">
            <h2
              id="drawer-recipe-title"
              className="font-display font-semibold text-[22px] leading-tight text-[#1C1A17]"
            >
              {recipe.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#575148]">
              <span>{recipe.cuisine}</span>
              <span className="text-[#D0C6B4]">·</span>
              <span className="inline-flex items-center gap-1 font-mono-data">
                <Clock className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
                {totalMinutes}m ({recipe.prep_minutes}p + {recipe.cook_minutes}c)
              </span>
              <span className="text-[#D0C6B4]">·</span>
              <span className="inline-flex items-center gap-1 font-mono-data">
                <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                {recipe.protein_grams}g protein · {recipe.calories} kcal
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close recipe preview"
            className="hidden sm:flex w-9 h-9 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#D0C6B4] items-center justify-center text-[#575148] hover:text-[#1C1A17] shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {(onStartCookMode || onEditRecipe || onDuplicateRecipe || onDeleteRecipe) && (
            <div className="flex flex-wrap items-center gap-2">
              {onStartCookMode && (
                <button
                  type="button"
                  onClick={() => onStartCookMode(recipe)}
                  className="flex-1 min-w-[160px] min-h-[44px] px-4 rounded-xl bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Play className="w-4 h-4" strokeWidth={2} />
                  <span>Start Cook Mode</span>
                </button>
              )}
              {(onEditRecipe || onDuplicateRecipe || onDeleteRecipe) && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      setActionsMenuOpen((prev) => !prev);
                    }}
                    aria-label="More recipe actions"
                    aria-expanded={actionsMenuOpen}
                    className="w-11 min-h-[44px] rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] inline-flex items-center justify-center transition-colors shrink-0"
                  >
                    <MoreHorizontal className="w-4 h-4" strokeWidth={1.75} />
                  </button>

                  {actionsMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setConfirmDelete(false);
                        }}
                        aria-hidden="true"
                      />
                      <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-lg py-1.5 z-30 text-[13px]">
                        {onEditRecipe && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionsMenuOpen(false);
                              onEditRecipe(recipe);
                            }}
                            className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                            <span>Edit Recipe</span>
                          </button>
                        )}
                        {onDuplicateRecipe && (
                          <button
                            type="button"
                            disabled={duplicating}
                            onClick={async () => {
                              setDuplicating(true);
                              try {
                                await onDuplicateRecipe(recipe);
                                setActionsMenuOpen(false);
                              } finally {
                                setDuplicating(false);
                              }
                            }}
                            className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2 disabled:opacity-60"
                          >
                            <Copy className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
                            <span>{duplicating ? 'Copying…' : 'Duplicate Recipe'}</span>
                          </button>
                        )}
                        {onDeleteRecipe && (
                          <>
                            <div className="my-1 border-t border-[#E4DDD0]" />
                            {confirmDelete ? (
                              <button
                                type="button"
                                disabled={deleting}
                                onClick={async () => {
                                  setDeleting(true);
                                  try {
                                    await onDeleteRecipe(recipe.id);
                                    setActionsMenuOpen(false);
                                  } finally {
                                    setDeleting(false);
                                    setConfirmDelete(false);
                                  }
                                }}
                                className="w-full px-3.5 py-2 text-left text-[#FAF7F2] bg-[#B91C1C] hover:bg-[#991B1B] font-medium flex items-center gap-2 disabled:opacity-60"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>{deleting ? 'Deleting…' : 'Confirm Delete'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(true)}
                                className="w-full px-3.5 py-2 text-left text-[#B91C1C] hover:bg-[#FEE2E2]/60 flex items-center gap-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Delete Recipe</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {loading && (
            <div className="text-[13px] text-[#575148] py-1">
              Refreshing recipe match…
            </div>
          )}

          {/* Dietary Tags & Appliances */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`px-2.5 py-1 rounded-md text-[12px] font-medium font-mono-data border ${
                recipe.canCookNow
                  ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                  : 'bg-[#FEF3C7] text-[#92400E] border-[#F5D07A]'
              }`}
            >
              {recipe.matchPercent}% match ({recipe.matchedCount}/{recipe.totalRequired})
            </span>
            {recipe.dietary_tags.map((tag) => (
              <span
                key={tag}
                className="px-2.5 py-1 rounded-md text-[12px] bg-[#FAF7F2] border border-[#E4DDD0] text-[#575148]"
              >
                {tag}
              </span>
            ))}
            {recipe.appliances_needed.map((app) => (
              <span
                key={app}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] bg-[#F2ECE1] text-[#575148]"
              >
                <Utensils className="w-3 h-3" strokeWidth={1.75} />
                {app}
              </span>
            ))}
          </div>

          {/* Controls: Servings & Unit Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-[#E4DDD0]">
            <div className="flex items-center gap-2.5">
              <span className="text-[13px] font-medium text-[#575148]">Servings</span>
              <div className="inline-flex items-center rounded-lg border border-[#E4DDD0] bg-[#FAF7F2]">
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.max(1, s - 1))}
                  disabled={servings <= 1}
                  aria-label="Decrease servings"
                  className="w-8 h-8 flex items-center justify-center text-[#1C1A17] disabled:opacity-40"
                >
                  <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
                <span className="w-8 text-center font-mono-data text-[14px] font-semibold text-[#1C1A17]">
                  {servings}
                </span>
                <button
                  type="button"
                  onClick={() => setServings((s) => Math.min(6, s + 1))}
                  disabled={servings >= 6}
                  aria-label="Increase servings"
                  className="w-8 h-8 flex items-center justify-center text-[#1C1A17] disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <div
              className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] p-0.5"
              role="group"
              aria-label="Measurement unit mode"
            >
              <button
                type="button"
                onClick={() => setUnitMode('household')}
                className={`px-3 h-8 rounded-md text-[12px] font-medium transition-colors ${
                  unitMode === 'household'
                    ? 'bg-[#FFFFFF] text-[#1C1A17] border border-[#E4DDD0] shadow-[0_1px_2px_rgba(28,26,23,0.04)]'
                    : 'text-[#575148] hover:text-[#1C1A17]'
                }`}
              >
                Household (katori/tsp)
              </button>
              <button
                type="button"
                onClick={() => setUnitMode('metric')}
                className={`px-3 h-8 rounded-md text-[12px] font-medium transition-colors ${
                  unitMode === 'metric'
                    ? 'bg-[#FFFFFF] text-[#1C1A17] border border-[#E4DDD0] shadow-[0_1px_2px_rgba(28,26,23,0.04)]'
                    : 'text-[#575148] hover:text-[#1C1A17]'
                }`}
              >
                Metric (g/ml)
              </button>
            </div>
          </div>

          {/* Ingredients Section */}
          <section>
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                Ingredients
              </h3>
              <span className="font-mono-data text-[12px] text-[#575148]">
                {recipe.ingredients.length} items
              </span>
            </div>

            <ul className="divide-y divide-[#E4DDD0] border-t border-b border-[#E4DDD0]">
              {recipe.ingredients.map((ing) => {
                const isMissing = missingSet.has(ing.normalizedName);
                const isLow = lowSet.has(ing.normalizedName);
                const amount =
                  unitMode === 'household'
                    ? formatAmount(ing.amount * scale)
                    : formatAmount(ing.metricAmount * scale);
                const unit =
                  unitMode === 'household' ? ing.unit : ing.metricUnit;

                return (
                  <li key={`${ing.normalizedName}-${ing.name}`} className="py-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                            isMissing
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : isLow
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : 'bg-[#ECFCCB] text-[#4D7C0F]'
                          }`}
                        >
                          {isMissing || isLow ? (
                            <AlertCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                          ) : (
                            <Check className="w-3.5 h-3.5" strokeWidth={2} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[14px] text-[#1C1A17] font-medium">
                            {ing.name}
                            {ing.optional && (
                              <span className="ml-1.5 text-[12px] font-normal text-[#6B6358]">
                                (optional)
                              </span>
                            )}
                          </div>
                          {ing.swapTip && (
                            <p className="text-[12px] text-[#575148] mt-0.5">
                              Swap: {ing.swapTip}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <span className="font-mono-data text-[13px] text-[#1C1A17]">
                          {amount} {unit}
                        </span>
                        {(isMissing || isLow) && onAddToShopList && (
                          <button
                            type="button"
                            disabled={
                              addingShopName === ing.normalizedName ||
                              Boolean(addedShopNames[ing.normalizedName])
                            }
                            onClick={() => handleAddToShopList(ing)}
                            className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                              addedShopNames[ing.normalizedName]
                                ? 'bg-[#ECFCCB] border-[#C4E88B] text-[#365314]'
                                : 'bg-[#FFFFFF] border-[#E4DDD0] hover:border-[#4D7C0F] text-[#1C1A17]'
                            }`}
                          >
                            {addingShopName === ing.normalizedName
                              ? 'Adding…'
                              : addedShopNames[ing.normalizedName]
                                ? 'On List'
                                : '+ Shop List'}
                          </button>
                        )}
                        {(isMissing || isLow) && onMarkIngredientStocked && (
                          <button
                            type="button"
                            disabled={restockingName === ing.normalizedName}
                            onClick={() => handleQuickRestock(ing)}
                            className="px-2 py-1 rounded text-[11px] font-medium bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[#4D7C0F] disabled:opacity-50"
                          >
                            {restockingName === ing.normalizedName
                              ? 'Saving…'
                              : 'Have it'}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Steps Section */}
          <section>
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                Cooking Steps
              </h3>
              <span className="font-mono-data text-[12px] text-[#575148]">
                {recipe.steps.length === 0 ? 'Ingredients only' : `${recipe.steps.length} steps`}
              </span>
            </div>

            {recipe.steps.length === 0 ? (
              <div className="py-3.5 px-4 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#575148]">
                Basic dish — no step-by-step instructions needed. Use the ingredients list above or tap <strong>Start Cook Mode</strong> to update your pantry after making it.
              </div>
            ) : (
            <ol className="space-y-3">
              {recipe.steps.map((step) => {
                const timerState = timers[step.order];
                return (
                  <li
                    key={step.order}
                    className="py-3 px-3.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0]"
                  >
                    <div className="flex items-start gap-3">
                      <span className="font-mono-data text-[12px] font-semibold text-[#4D7C0F] bg-[#ECFCCB] border border-[#C4E88B] w-6 h-6 rounded flex items-center justify-center shrink-0 mt-0.5">
                        {step.order}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] leading-relaxed text-[#1C1A17]">
                          {step.instruction}
                        </p>

                        {step.timerSeconds && step.timerSeconds > 0 && timerState && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FFFFFF] border border-[#E4DDD0] font-mono-data text-[12px] font-medium text-[#1C1A17]">
                              <Clock className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                              {formatTimer(timerState.remaining)}
                              {step.timerLabel ? ` · ${step.timerLabel}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleTimer(step.order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[12px] font-medium transition-colors"
                            >
                              {timerState.running ? (
                                <>
                                  <Pause className="w-3 h-3" strokeWidth={1.75} />
                                  Pause
                                </>
                              ) : (
                                <>
                                  <Play className="w-3 h-3" strokeWidth={1.75} />
                                  Start
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                resetTimer(step.order, step.timerSeconds!)
                              }
                              aria-label={`Reset step ${step.order} timer`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] text-[12px]"
                            >
                              <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                              Reset
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            )}
          </section>

          {/* Batch Prep Notes */}
          {recipe.prep_tasks.length > 0 && (
            <section>
              <h3 className="font-display font-semibold text-[17px] text-[#1C1A17] mb-2.5">
                Prep Ahead Notes
              </h3>
              <ul className="divide-y divide-[#E4DDD0] border-t border-b border-[#E4DDD0]">
                {recipe.prep_tasks.map((task, idx) => (
                  <li key={`${task.title}-${idx}`} className="py-2.5 text-[13px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#1C1A17]">
                        {task.title}
                      </span>
                      <span className="font-mono-data text-[12px] text-[#575148]">
                        {task.leadTime}
                      </span>
                    </div>
                    <p className="text-[#575148] mt-0.5">{task.storageNote}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
