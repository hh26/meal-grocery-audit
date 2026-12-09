import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Clock,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sun,
  Utensils,
  X,
} from 'lucide-react';
import type {
  MarkRecipeCookedInput,
  PantryItem,
  RecipeSuggestion,
} from '../types/api';
import { CelebrationBurst } from './CelebrationBurst';

interface ActiveTimer {
  id: string;
  label: string;
  initialSeconds: number;
  remainingSeconds: number;
  running: boolean;
  finished: boolean;
}

type PostCookChoice = 'keep' | 'low' | 'out';

interface CookModeModalProps {
  recipe: RecipeSuggestion | null;
  pantryItems: PantryItem[];
  onClose: () => void;
  onFinishCook: (
    recipeId: number,
    payload: MarkRecipeCookedInput,
  ) => Promise<void>;
  onAddPantryItemToShopList?: (item: PantryItem) => Promise<void>;
}

function formatAmount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(Number(rounded.toFixed(1)));
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.18);
      gain.gain.setValueAtTime(0.001, now + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.18 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.18);
      osc.stop(now + idx * 0.18 + 0.48);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

export function CookModeModal({
  recipe,
  pantryItems,
  onClose,
  onFinishCook,
  onAddPantryItemToShopList,
}: CookModeModalProps) {
  const [servings, setServings] = useState<number>(2);
  const [unitMode, setUnitMode] = useState<'household' | 'metric'>('household');
  const [checkedIngredients, setCheckedIngredients] = useState<
    Record<string, boolean>
  >({});
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [activeTimers, setActiveTimers] = useState<ActiveTimer[]>([]);
  const [showFinishStage, setShowFinishStage] = useState<boolean>(false);
  const [postCookChoices, setPostCookChoices] = useState<
    Record<number, PostCookChoice>
  >({});
  const [addToShopListIds, setAddToShopListIds] = useState<Set<number>>(new Set());
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [submittingFinish, setSubmittingFinish] = useState<boolean>(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [showCelebration, setShowCelebration] = useState<boolean>(false);

  const chimePlayedRef = useRef<Set<string>>(new Set());
  const finishTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  // Match recipe ingredients against current pantry items
  const matchedPantryRows = useMemo(() => {
    if (!recipe) return [];
    const byNorm = new Map<string, PantryItem>();
    for (const item of pantryItems) {
      byNorm.set(item.normalized_name.toLowerCase(), item);
      byNorm.set(item.name.trim().toLowerCase(), item);
    }

    const seenIds = new Set<number>();
    const results: PantryItem[] = [];
    for (const ing of recipe.ingredients) {
      const match =
        byNorm.get(ing.normalizedName.toLowerCase()) ??
        byNorm.get(ing.name.trim().toLowerCase());
      if (match && !seenIds.has(match.id) && match.status !== 'out') {
        seenIds.add(match.id);
        results.push(match);
      }
    }
    return results;
  }, [recipe, pantryItems]);

  useEffect(() => {
    if (!recipe) return;
    setServings(recipe.servings || 2);
    setCheckedIngredients({});
    setStepIndex(0);
    setActiveTimers([]);
    setShowFinishStage(false);
    setFinishError(null);
    chimePlayedRef.current.clear();

    const defaults: Record<number, PostCookChoice> = {};
    for (const item of matchedPantryRows) {
      defaults[item.id] = Boolean(item.is_perishable) ? 'low' : 'keep';
    }
    setPostCookChoices(defaults);
    setAddToShopListIds(new Set());
  }, [recipe?.id]);

  // Keep screen awake while Cook Mode is open
  useEffect(() => {
    if (!recipe) {
      setWakeLockActive(false);
      return;
    }
    let sentinel: { release: () => Promise<void>; addEventListener?: (ev: string, fn: () => void) => void } | null = null;
    let cancelled = false;

    async function requestLock() {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<typeof sentinel> };
        };
        if (!nav.wakeLock || cancelled) return;
        const lock = await nav.wakeLock.request('screen');
        if (cancelled) {
          await lock?.release();
          return;
        }
        sentinel = lock;
        setWakeLockActive(true);
        lock?.addEventListener?.('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        setWakeLockActive(false);
      }
    }

    function onVisibility() {
      if (document.visibilityState === 'visible' && !sentinel) {
        void requestLock();
      }
    }

    void requestLock();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) {
        void sentinel.release().catch(() => {});
        sentinel = null;
      }
      setWakeLockActive(false);
    };
  }, [recipe?.id]);

  // Keyboard navigation: Left/Right arrows + Escape
  useEffect(() => {
    if (!recipe) return;
    const totalSteps = recipe.steps.length;

    function handleKeyDown(e: KeyboardEvent) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && !showFinishStage) {
        if (stepIndex < totalSteps - 1) {
          setStepIndex((i) => i + 1);
        } else {
          setShowFinishStage(true);
        }
      } else if (e.key === 'ArrowLeft') {
        if (showFinishStage) {
          setShowFinishStage(false);
        } else if (stepIndex > 0) {
          setStepIndex((i) => i - 1);
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [recipe, stepIndex, showFinishStage, onClose]);

  // Multi-timer 1s tick
  useEffect(() => {
    const hasRunning = activeTimers.some((t) => t.running && t.remainingSeconds > 0);
    if (!hasRunning) return;

    const interval = window.setInterval(() => {
      setActiveTimers((prev) =>
        prev.map((timer) => {
          if (!timer.running || timer.remainingSeconds <= 0) return timer;
          const nextRemaining = timer.remainingSeconds - 1;
          const nowFinished = nextRemaining === 0;
          if (nowFinished && !chimePlayedRef.current.has(timer.id)) {
            chimePlayedRef.current.add(timer.id);
            playGentleChime();
          }
          return {
            ...timer,
            remainingSeconds: nextRemaining,
            running: !nowFinished,
            finished: nowFinished,
          };
        }),
      );
    }, 1000);

    return () => window.clearInterval(interval);
  }, [activeTimers]);

  if (!recipe) return null;

  const baseServings = recipe.servings || 2;
  const scale = servings / baseServings;
  const steps = recipe.steps;
  const currentStep = steps[stepIndex] ?? null;

  const missingSet = new Set(
    recipe.missingIngredients.map((i) => i.normalizedName),
  );
  const lowSet = new Set(recipe.lowIngredients.map((i) => i.normalizedName));

  function toggleIngredientCheck(key: string) {
    setCheckedIngredients((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function startStepTimer(order: number, seconds: number, label?: string) {
    const timerId = `step-${order}`;
    chimePlayedRef.current.delete(timerId);

    setActiveTimers((prev) => {
      const existing = prev.find((t) => t.id === timerId);
      if (existing) {
        return prev.map((t) =>
          t.id === timerId
            ? {
                ...t,
                remainingSeconds:
                  t.remainingSeconds === 0 ? seconds : t.remainingSeconds,
                running: true,
                finished: false,
              }
            : t,
        );
      }
      return [
        ...prev,
        {
          id: timerId,
          label: label ? `Step ${order} · ${label}` : `Step ${order}`,
          initialSeconds: seconds,
          remainingSeconds: seconds,
          running: true,
          finished: false,
        },
      ];
    });
  }

  function toggleTimerRunning(id: string) {
    setActiveTimers((prev) =>
      prev.map((t) =>
        t.id === id && t.remainingSeconds > 0
          ? { ...t, running: !t.running }
          : t,
      ),
    );
  }

  function addMinuteToTimer(id: string) {
    chimePlayedRef.current.delete(id);
    setActiveTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              remainingSeconds: t.remainingSeconds + 60,
              finished: false,
            }
          : t,
      ),
    );
  }

  function resetTimer(id: string) {
    chimePlayedRef.current.delete(id);
    setActiveTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              remainingSeconds: t.initialSeconds,
              running: false,
              finished: false,
            }
          : t,
      ),
    );
  }

  function dismissTimer(id: string) {
    setActiveTimers((prev) => prev.filter((t) => t.id !== id));
  }

  async function handleFinishAndSubmit() {
    if (!recipe) return;
    setSubmittingFinish(true);
    setFinishError(null);
    const markLowIds: number[] = [];
    const markOutIds: number[] = [];
    for (const [idStr, choice] of Object.entries(postCookChoices)) {
      const id = Number(idStr);
      if (choice === 'low') markLowIds.push(id);
      else if (choice === 'out') markOutIds.push(id);
    }

    try {
      await onFinishCook(recipe.id, { markLowIds, markOutIds });
      if (onAddPantryItemToShopList && addToShopListIds.size > 0) {
        const toAdd = matchedPantryRows.filter((item) => addToShopListIds.has(item.id));
        await Promise.all(toAdd.map((item) => onAddPantryItemToShopList(item)));
      }
      setSubmittingFinish(false);
      setShowCelebration(true);
      finishTimerRef.current = window.setTimeout(() => {
        setShowCelebration(false);
        onClose();
      }, 1100);
    } catch (err) {
      setFinishError(
        err instanceof Error
          ? err.message
          : 'Could not update pantry after cooking.',
      );
      setSubmittingFinish(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#FAF7F2] text-[#1C1A17] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cook-mode-title"
    >
      {/* Top Distraction-Free Header */}
      <header className="px-4 sm:px-6 lg:px-8 py-3 bg-[#FFFFFF] border-b border-[#E4DDD0] flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 w-full sm:w-auto sm:flex-1">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back from Cook Mode"
            className="sm:hidden h-10 px-3 rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#D0C6B4] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Back</span>
          </button>
          <h2
            id="cook-mode-title"
            className="font-display font-semibold text-[18px] sm:text-[22px] text-[#1C1A17] truncate min-w-0"
          >
            {recipe.title}
          </h2>
          {wakeLockActive && (
            <span
              title="Screen will stay awake while cooking"
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFCCB] border border-[#C4E88B] text-[11px] font-medium text-[#365314] shrink-0"
            >
              <Sun className="w-3 h-3" strokeWidth={1.75} />
              <span>Screen Awake</span>
            </span>
          )}
        </div>

        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Servings Scaler */}
          <div className="inline-flex items-center rounded-lg border border-[#E4DDD0] bg-[#FAF7F2]">
            <button
              type="button"
              onClick={() => setServings((s) => Math.max(1, s - 1))}
              disabled={servings <= 1}
              aria-label="Decrease servings"
              className="w-9 h-9 flex items-center justify-center text-[#1C1A17] disabled:opacity-40"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
            <span className="px-2 font-mono-data text-[13px] font-semibold">
              {servings} srv
            </span>
            <button
              type="button"
              onClick={() => setServings((s) => Math.min(6, s + 1))}
              disabled={servings >= 6}
              aria-label="Increase servings"
              className="w-9 h-9 flex items-center justify-center text-[#1C1A17] disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {/* Unit Toggle */}
          <div
            className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] p-0.5"
            role="group"
            aria-label="Unit toggle"
          >
            <button
              type="button"
              onClick={() => setUnitMode('household')}
              className={`px-2.5 h-8 rounded-md text-[12px] font-medium transition-colors ${
                unitMode === 'household'
                  ? 'bg-[#FFFFFF] text-[#1C1A17] border border-[#E4DDD0]'
                  : 'text-[#575148]'
              }`}
            >
              Household
            </button>
            <button
              type="button"
              onClick={() => setUnitMode('metric')}
              className={`px-2.5 h-8 rounded-md text-[12px] font-medium transition-colors ${
                unitMode === 'metric'
                  ? 'bg-[#FFFFFF] text-[#1C1A17] border border-[#E4DDD0]'
                  : 'text-[#575148]'
              }`}
            >
              Metric
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowFinishStage(true)}
            className="h-9 px-3 rounded-lg bg-[#ECFCCB] border border-[#C4E88B] hover:border-[#4D7C0F] text-[#365314] text-[12px] font-semibold"
          >
            Finish & Update Pantry
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cook Mode"
            className="hidden sm:inline-flex h-9 px-3 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#D0C6B4] text-[#1C1A17] text-[13px] font-medium items-center gap-1.5"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
            <span>Close</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[360px_1fr] overflow-y-auto lg:overflow-hidden">
        {/* Left/Top Ingredient Prep Strip */}
        <aside className="bg-[#F2ECE1] border-b lg:border-b-0 lg:border-r border-[#E4DDD0] p-4 sm:p-5 lg:overflow-y-auto">
          <div className="flex items-center justify-between pb-3 border-b border-[#E4DDD0]">
            <h3 className="font-display font-semibold text-[16px] text-[#1C1A17]">
              Prep Ingredients
            </h3>
            <span className="font-mono-data text-[12px] text-[#575148]">
              {Object.values(checkedIngredients).filter(Boolean).length}/
              {recipe.ingredients.length}
            </span>
          </div>

          <ul className="divide-y divide-[#E4DDD0]">
            {recipe.ingredients.map((ing) => {
              const key = `${ing.normalizedName}-${ing.name}`;
              const checked = Boolean(checkedIngredients[key]);
              const isMissing = missingSet.has(ing.normalizedName);
              const isLow = lowSet.has(ing.normalizedName);
              const amount =
                unitMode === 'household'
                  ? formatAmount(ing.amount * scale)
                  : formatAmount(ing.metricAmount * scale);
              const unit = unitMode === 'household' ? ing.unit : ing.metricUnit;

              return (
                <li key={key} className="py-2">
                  <button
                    type="button"
                    onClick={() => toggleIngredientCheck(key)}
                    role="checkbox"
                    aria-checked={checked}
                    className="w-full min-h-[44px] text-left flex items-start gap-2.5 py-1 rounded-lg hover:bg-[#FAF7F2]/50 px-1 transition-colors"
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                          : 'bg-[#FFFFFF] border-[#D0C6B4]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-[14px] font-medium ${
                            checked
                              ? 'line-through text-[#6B6358]'
                              : 'text-[#1C1A17]'
                          }`}
                        >
                          {ing.name}
                        </span>
                        <span className="font-mono-data text-[13px] text-[#1C1A17] shrink-0">
                          {amount} {unit}
                        </span>
                      </div>

                      {(isMissing || isLow) && (
                        <div
                          className={`text-[11px] font-medium mt-0.5 ${
                            isMissing ? 'text-[#B91C1C]' : 'text-[#B45309]'
                          }`}
                        >
                          {isMissing ? 'Missing in pantry' : 'Running low in pantry'}
                        </div>
                      )}

                      {ing.swapTip && (
                        <div className="mt-1 text-[12px] text-[#575148]">
                          Swap tip: {ing.swapTip}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Main Step Stage */}
        <section className="flex flex-col justify-between p-5 sm:p-8 lg:p-10 lg:overflow-y-auto">
          {!showFinishStage && currentStep ? (
            <div
              key={stepIndex}
              className="max-w-[68ch] mx-auto w-full my-auto space-y-6 animate-step-slide"
            >
              {/* Step Counter & Progress */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-data text-[13px] font-semibold text-[#4D7C0F]">
                    Step {stepIndex + 1} of {steps.length}
                  </span>
                  <span className="text-[12px] text-[#6B6358] hidden sm:inline">
                    Use ← / → keys to navigate
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#E4DDD0] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#4D7C0F] transition-all duration-200"
                    style={{
                      width: `${Math.round(((stepIndex + 1) / steps.length) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              {/* Large Readable Step Text */}
              <p className="font-display font-medium text-[20px] sm:text-[24px] leading-relaxed text-[#1C1A17]">
                {currentStep.instruction}
              </p>

              {/* Step Timer Trigger */}
              {currentStep.timerSeconds && currentStep.timerSeconds > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      startStepTimer(
                        currentStep.order,
                        currentStep.timerSeconds!,
                        currentStep.timerLabel,
                      )
                    }
                    className="min-h-[46px] px-4 rounded-xl bg-[#ECFCCB] border border-[#4D7C0F] hover:bg-[#4D7C0F] hover:text-[#FAF7F2] text-[#365314] text-[14px] font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Clock className="w-4 h-4" strokeWidth={1.75} />
                    <span>
                      Start Timer ({formatTimer(currentStep.timerSeconds)})
                      {currentStep.timerLabel ? ` · ${currentStep.timerLabel}` : ''}
                    </span>
                  </button>
                </div>
              )}

              {/* Step Prev / Next Controls */}
              <div className="pt-4 border-t border-[#E4DDD0] flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={stepIndex === 0}
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className="min-h-[46px] px-4 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[14px] font-medium text-[#1C1A17] inline-flex items-center gap-2 disabled:opacity-40"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
                  <span>Prev</span>
                </button>

                {stepIndex < steps.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setStepIndex((i) => i + 1)}
                    className="min-h-[46px] px-5 rounded-xl bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[14px] font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <span>Next Step</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowFinishStage(true)}
                    className="min-h-[46px] px-5 rounded-xl bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[14px] font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Check className="w-4 h-4" strokeWidth={2} />
                    <span>Finish & Update Pantry</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Finish & Update Pantry Stage */
            <div className="max-w-[68ch] mx-auto w-full my-auto space-y-5">
              <div>
                <div className="flex items-center gap-2 text-[#4D7C0F] mb-1">
                  <Utensils className="w-5 h-5" strokeWidth={1.75} />
                  <span className="font-mono-data text-[13px] font-semibold">
                    Dish Complete
                  </span>
                </div>
                <h3 className="font-display font-semibold text-[24px] text-[#1C1A17]">
                  Finish & Update Pantry
                </h3>
                <p className="mt-1 text-[14px] text-[#575148]">
                  Mark any ingredients that ran low or finished while cooking {recipe.title}.
                </p>
              </div>

              {matchedPantryRows.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] text-[14px] text-[#575148]">
                  No matched pantry items need status updates for this dish.
                </div>
              ) : (
                <div className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] divide-y divide-[#E4DDD0]">
                  {matchedPantryRows.map((item) => {
                    const choice = postCookChoices[item.id] ?? 'keep';
                    return (
                      <div
                        key={item.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-[14px] font-medium text-[#1C1A17]">
                            {item.name}
                          </div>
                          <div className="text-[12px] text-[#575148]">
                            Currently {item.status} · {item.shop_bucket}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <div
                            className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] p-0.5 shrink-0"
                            role="group"
                            aria-label={`Post-cook status for ${item.name}`}
                          >
                            {(
                              [
                                { key: 'keep', label: 'Keep Plenty' },
                                { key: 'low', label: 'Running Low' },
                                { key: 'out', label: 'Out' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => {
                                  setPostCookChoices((prev) => ({
                                    ...prev,
                                    [item.id]: opt.key,
                                  }));
                                  if (opt.key === 'out') {
                                    setAddToShopListIds((prev) => new Set(prev).add(item.id));
                                  } else if (opt.key === 'keep') {
                                    setAddToShopListIds((prev) => {
                                      const next = new Set(prev);
                                      next.delete(item.id);
                                      return next;
                                    });
                                  }
                                }}
                                className={`min-h-[34px] px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                                  choice === opt.key
                                    ? opt.key === 'keep'
                                      ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                                      : opt.key === 'low'
                                        ? 'bg-[#B45309] text-[#FAF7F2]'
                                        : 'bg-[#B91C1C] text-[#FAF7F2]'
                                    : 'text-[#575148] hover:text-[#1C1A17]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          {onAddPantryItemToShopList && (choice === 'low' || choice === 'out') && (
                            <button
                              type="button"
                              aria-pressed={addToShopListIds.has(item.id)}
                              onClick={() =>
                                setAddToShopListIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.id)) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                })
                              }
                              className={`min-h-[34px] px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1 transition-colors ${
                                addToShopListIds.has(item.id)
                                  ? 'bg-[#ECFCCB] border-[#4D7C0F] text-[#365314]'
                                  : 'bg-[#FFFFFF] border-[#E4DDD0] text-[#575148] hover:text-[#1C1A17]'
                              }`}
                            >
                              <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>{addToShopListIds.has(item.id) ? 'On Shop List' : '+ Shop List'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {finishError && (
                <p className="text-[13px] text-[#B91C1C]" role="alert">
                  {finishError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {recipe.steps.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowFinishStage(false)}
                    disabled={submittingFinish}
                    className="min-h-[46px] px-4 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] text-[14px] font-medium text-[#1C1A17] inline-flex items-center gap-2"
                  >
                    <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
                    <span>Back to Steps</span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={handleFinishAndSubmit}
                  disabled={submittingFinish}
                  className="min-h-[46px] px-5 rounded-xl bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[14px] font-semibold inline-flex items-center gap-2 disabled:opacity-60 transition-colors"
                >
                  {submittingFinish ? (
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                  ) : (
                    <Check className="w-4 h-4" strokeWidth={2} />
                  )}
                  <span>
                    {submittingFinish ? 'Updating Pantry…' : 'Confirm & Save Pantry'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Persistent Multi-Timer Dock */}
      {activeTimers.length > 0 && (
        <div
          aria-label="Active cooking timers"
          className="px-4 sm:px-6 py-3 bg-[#FFFFFF] border-t border-[#E4DDD0] flex flex-wrap items-center gap-3 shrink-0"
        >
          {activeTimers.map((timer) => (
            <div
              key={timer.id}
              className={`px-3 py-2 rounded-xl border flex flex-wrap items-center gap-2.5 ${
                timer.finished
                  ? 'bg-[#FFEDD5] border-[#C2410C] animate-timer-ring'
                  : 'bg-[#FAF7F2] border-[#E4DDD0]'
              }`}
            >
              <div className="flex items-center gap-2">
                {timer.finished ? (
                  <Bell className="w-4 h-4 text-[#C2410C]" strokeWidth={1.75} />
                ) : (
                  <Clock className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                )}
                <span className="text-[12px] font-medium text-[#1C1A17]">
                  {timer.label}
                </span>
                <span
                  className={`font-mono-data text-[15px] font-semibold ${
                    timer.finished ? 'text-[#C2410C]' : 'text-[#1C1A17]'
                  }`}
                >
                  {formatTimer(timer.remainingSeconds)}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {!timer.finished && (
                  <button
                    type="button"
                    onClick={() => toggleTimerRunning(timer.id)}
                    aria-label={timer.running ? 'Pause timer' : 'Resume timer'}
                    className="h-8 px-2.5 rounded-lg bg-[#4D7C0F] text-[#FAF7F2] text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    {timer.running ? (
                      <>
                        <Pause className="w-3 h-3" strokeWidth={1.75} />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" strokeWidth={1.75} />
                        <span>Resume</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => addMinuteToTimer(timer.id)}
                  className="h-8 px-2 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[11px] font-mono-data font-medium text-[#1C1A17]"
                >
                  +1m
                </button>

                <button
                  type="button"
                  onClick={() => resetTimer(timer.id)}
                  aria-label="Reset timer"
                  className="h-8 px-2 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[#575148] hover:text-[#1C1A17]"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>

                <button
                  type="button"
                  onClick={() => dismissTimer(timer.id)}
                  aria-label="Dismiss timer"
                  className="h-8 px-2 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[#575148] hover:text-[#B91C1C]"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCelebration && (
        <CelebrationBurst
          title="Dish Cooked — Pantry Updated"
          subtitle="Enjoy your meal! Tap anywhere to continue."
          onDismiss={() => {
            if (finishTimerRef.current !== null) {
              window.clearTimeout(finishTimerRef.current);
            }
            setShowCelebration(false);
            onClose();
          }}
        />
      )}
    </div>
  );
}
