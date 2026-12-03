import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  DayOfWeek,
  KitchenProfile,
  UpdateKitchenProfileInput,
} from '../types/api';
import { IndianKitchenSvg } from './IndianKitchenSvg';

const DAYS_OF_WEEK: readonly DayOfWeek[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
];

const PRIORITY_OPTIONS = [
  'Quick prep',
  'High protein',
  'Lunch Box / Tiffin',
  'Comfort food',
  'Budget Staples',
  'Batch prep',
] as const;

const DIETARY_OPTIONS = [
  'Vegetarian',
  'Eggetarian',
  'Non-Veg',
  'Vegan',
  'Jain',
  'No Onion-Garlic',
] as const;

const COMMON_DISLIKES = [
  'Bitter Gourd (Pavakkai)',
  'Brinjal (Kathirikkai)',
  'Mushroom',
  'Coriander',
  'Coconut',
  'Egg',
  'Mustard Oil',
  'Peanut',
  'Garlic',
  'Paneer',
] as const;

const WIZARD_STEPS = [
  { num: 1, label: 'Household' },
  { num: 2, label: 'Priorities' },
  { num: 3, label: 'Appliances' },
  { num: 4, label: 'Diet' },
  { num: 5, label: 'Avoid' },
  { num: 6, label: 'Cuisines' },
] as const;

const CUISINE_OPTIONS = [
  'North Indian',
  'South Indian',
  'West Indian',
  'East Indian',
  'Indo-Chinese',
] as const;

interface OnboardingWizardProps {
  initialProfile: KitchenProfile;
  onComplete: (profileUpdate: UpdateKitchenProfileInput) => Promise<void>;
  onSkip: () => void;
}

function toggleArrayItem<T extends string>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

export function OnboardingWizard({
  initialProfile,
  onComplete,
  onSkip,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<number>(1);
  const [servings, setServings] = useState<number>(initialProfile.servings || 2);
  const [cookingDays, setCookingDays] = useState<DayOfWeek[]>(
    initialProfile.cooking_days.length > 0
      ? initialProfile.cooking_days
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  );
  const [priorities, setPriorities] = useState<string[]>(
    initialProfile.priorities.length > 0
      ? initialProfile.priorities
      : ['Quick prep', 'High protein'],
  );
  const [appliances, setAppliances] = useState<string[]>(
    initialProfile.appliances.length > 0
      ? initialProfile.appliances
      : ['Gas Stove', 'Pressure Cooker', 'Kadai / Tawa', 'Mixie'],
  );
  const [dietary, setDietary] = useState<string[]>(
    initialProfile.dietary.length > 0 ? initialProfile.dietary : ['Vegetarian'],
  );
  const [dislikes, setDislikes] = useState<string[]>(initialProfile.dislikes ?? []);
  const [dislikeSearch, setDislikeSearch] = useState('');
  const [cuisines, setCuisines] = useState<string[]>(
    initialProfile.cuisines.length > 0
      ? initialProfile.cuisines
      : ['North Indian', 'South Indian'],
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleDislikes = useMemo(() => {
    const q = dislikeSearch.trim().toLowerCase();
    const merged = Array.from(new Set([...COMMON_DISLIKES, ...dislikes]));
    if (!q) return merged;
    return merged.filter((item) => item.toLowerCase().includes(q));
  }, [dislikeSearch, dislikes]);

  function handleAddCustomDislike(e: FormEvent) {
    e.preventDefault();
    const trimmed = dislikeSearch.trim();
    if (!trimmed) return;
    if (!dislikes.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      setDislikes((prev) => [...prev, trimmed]);
    }
    setDislikeSearch('');
  }

  async function handleFinish() {
    setError(null);
    setSubmitting(true);
    try {
      await onComplete({
        servings,
        cooking_days: cookingDays,
        priorities,
        appliances,
        dietary,
        dislikes,
        cuisines,
        onboarding_completed: true,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save your kitchen profile and generate plan.',
      );
      setSubmitting(false);
    }
  }

  const progressPct = Math.round((step / 6) * 100);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1A17]/35 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-step-heading"
    >
      <div className="w-full max-w-[780px] rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_8px_24px_rgba(28,26,23,0.08)] overflow-hidden my-auto">
        {/* Top Progress Header */}
        <div className="px-5 sm:px-7 pt-5 pb-4 bg-[#FAF7F2] border-b border-[#E4DDD0] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono-data text-[13px] font-semibold text-[#4D7C0F]">
              {step}/6
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSkip}
                disabled={submitting}
                className="h-10 sm:h-8 px-3 rounded-lg text-[13px] font-medium text-[#575148] hover:text-[#1C1A17] hover:bg-[#F2ECE1] transition-colors"
              >
                Skip for now
              </button>
              <button
                type="button"
                onClick={onSkip}
                disabled={submitting}
                aria-label="Close kitchen wizard"
                className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {WIZARD_STEPS.map((s) => {
              const active = step === s.num;
              const visited = s.num < step;
              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={submitting}
                  onClick={() => setStep(s.num)}
                  className={`h-7 px-2.5 rounded-md text-[12px] font-medium border transition-colors inline-flex items-center gap-1 ${
                    active
                      ? 'bg-[#4D7C0F] text-[#FAF7F2] border-[#4D7C0F]'
                      : visited
                        ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B] hover:border-[#4D7C0F]'
                        : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#4D7C0F] hover:text-[#1C1A17]'
                  }`}
                >
                  <span className="font-mono-data text-[11px]">{s.num}.</span>
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>

          <div
            className="h-1.5 rounded-full bg-[#E4DDD0] overflow-hidden"
            role="progressbar"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={6}
          >
            <div
              className="h-full rounded-full bg-[#4D7C0F] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Step Body */}
        <div className="px-5 sm:px-7 py-6 space-y-5">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2
                  id="wizard-step-heading"
                  className="font-display font-semibold text-[24px] text-[#1C1A17]"
                >
                  Which days are you cooking?
                </h2>
                <p className="mt-1 text-[14px] text-[#575148]">
                  Pick your active kitchen days and household portion size. Other days stay open for leftovers or eating out.
                </p>
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Cooking days">
                {DAYS_OF_WEEK.map((day) => {
                  const active = cookingDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() =>
                        setCookingDays((prev) => toggleArrayItem(prev, day))
                      }
                      aria-pressed={active}
                      className={`h-11 min-w-[68px] px-4 rounded-xl text-[14px] font-medium border transition-colors ${
                        active
                          ? 'bg-[#4D7C0F] text-[#FAF7F2] border-[#4D7C0F]'
                          : 'bg-[#FAF7F2] text-[#1C1A17] border-[#E4DDD0] hover:border-[#D0C6B4]'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#E4DDD0] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-medium text-[#1C1A17]">
                    Servings per meal
                  </div>
                  <div className="text-[13px] text-[#575148]">
                    Scales ingredient quantities and shopping packs.
                  </div>
                </div>

                <div className="inline-flex items-center rounded-xl border border-[#E4DDD0] bg-[#FAF7F2]">
                  <button
                    type="button"
                    onClick={() => setServings((s) => Math.max(1, s - 1))}
                    disabled={servings <= 1}
                    aria-label="Decrease servings"
                    className="w-11 h-11 flex items-center justify-center text-[#1C1A17] disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <span className="w-12 text-center font-mono-data text-[16px] font-semibold text-[#1C1A17]">
                    {servings}
                  </span>
                  <button
                    type="button"
                    onClick={() => setServings((s) => Math.min(6, s + 1))}
                    disabled={servings >= 6}
                    aria-label="Increase servings"
                    className="w-11 h-11 flex items-center justify-center text-[#1C1A17] disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2
                  id="wizard-step-heading"
                  className="font-display font-semibold text-[24px] text-[#1C1A17]"
                >
                  Your Priorities
                </h2>
                <p className="mt-1 text-[14px] text-[#575148]">
                  Choose what matters most for this week’s menu.
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5" role="group" aria-label="Cooking priorities">
                {PRIORITY_OPTIONS.map((option) => {
                  const active = priorities.includes(option);
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() =>
                        setPriorities((prev) => toggleArrayItem(prev, option))
                      }
                      aria-pressed={active}
                      className={`h-11 px-4 rounded-xl text-[14px] font-medium border inline-flex items-center gap-2 transition-colors ${
                        active
                          ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                          : 'bg-[#FAF7F2] text-[#1C1A17] border-[#E4DDD0] hover:border-[#D0C6B4]'
                      }`}
                    >
                      {active && <Check className="w-4 h-4 text-[#4D7C0F]" strokeWidth={2} />}
                      <span>{option}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2
                  id="wizard-step-heading"
                  className="font-display font-semibold text-[24px] text-[#1C1A17]"
                >
                  Your Indian Kitchen
                </h2>
                <p className="mt-1 text-[14px] text-[#575148]">
                  Tap the appliances on your counter so recipes match what you actually cook with.
                </p>
              </div>

              <IndianKitchenSvg
                selected={appliances}
                onToggle={(item) =>
                  setAppliances((prev) => toggleArrayItem(prev, item))
                }
              />
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2
                  id="wizard-step-heading"
                  className="font-display font-semibold text-[24px] text-[#1C1A17]"
                >
                  Dietary Needs
                </h2>
                <p className="mt-1 text-[14px] text-[#575148]">
                  Select your household eating rules and preferences.
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5" role="group" aria-label="Dietary preferences">
                {DIETARY_OPTIONS.map((option) => {
                  const active = dietary.includes(option);
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() =>
                        setDietary((prev) => toggleArrayItem(prev, option))
                      }
                      aria-pressed={active}
                      className={`h-11 px-4 rounded-xl text-[14px] font-medium border inline-flex items-center gap-2 transition-colors ${
                        active
                          ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                          : 'bg-[#FAF7F2] text-[#1C1A17] border-[#E4DDD0] hover:border-[#D0C6B4]'
                      }`}
                    >
                      {active && <Check className="w-4 h-4 text-[#4D7C0F]" strokeWidth={2} />}
                      <span>{option}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div>
                <h2
                  id="wizard-step-heading"
                  className="font-display font-semibold text-[24px] text-[#1C1A17]"
                >
                  Anything you dislike?
                </h2>
                <p className="mt-1 text-[14px] text-[#575148]">
                  We’ll avoid these ingredients when building your weekly meals.
                </p>
              </div>

              <form onSubmit={handleAddCustomDislike} className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[#7A7267] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={dislikeSearch}
                    onChange={(e) => setDislikeSearch(e.target.value)}
                    placeholder="Filter or type an ingredient to exclude…"
                    aria-label="Search or add disliked ingredient"
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[14px] text-[#1C1A17] placeholder:text-[#7A7267] focus:border-[#4D7C0F] focus:outline-none"
                  />
                </div>
                {dislikeSearch.trim() && (
                  <button
                    type="submit"
                    className="h-10 px-3.5 rounded-lg bg-[#1C1A17] text-[#FAF7F2] text-[13px] font-medium shrink-0"
                  >
                    Exclude
                  </button>
                )}
              </form>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Common dislikes">
                {visibleDislikes.map((item) => {
                  const active = dislikes.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() =>
                        setDislikes((prev) => toggleArrayItem(prev, item))
                      }
                      aria-pressed={active}
                      className={`h-10 px-3.5 rounded-xl text-[13px] font-medium border inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-[#FEE2E2] text-[#991B1B] border-[#F5B5B5]'
                          : 'bg-[#FAF7F2] text-[#1C1A17] border-[#E4DDD0] hover:border-[#D0C6B4]'
                      }`}
                    >
                      {active && <X className="w-3.5 h-3.5" strokeWidth={2} />}
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-5">
              <div>
                <h2
                  id="wizard-step-heading"
                  className="font-display font-semibold text-[24px] text-[#1C1A17]"
                >
                  Regional Cuisines & Generate
                </h2>
                <p className="mt-1 text-[14px] text-[#575148]">
                  Choose the cuisines you enjoy. We’ll maximize your existing pantry stock across your cooking days.
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5" role="group" aria-label="Regional cuisines">
                {CUISINE_OPTIONS.map((cuisine) => {
                  const active = cuisines.includes(cuisine);
                  return (
                    <button
                      key={cuisine}
                      type="button"
                      onClick={() =>
                        setCuisines((prev) => toggleArrayItem(prev, cuisine))
                      }
                      aria-pressed={active}
                      className={`h-11 px-4 rounded-xl text-[14px] font-medium border inline-flex items-center gap-2 transition-colors ${
                        active
                          ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                          : 'bg-[#FAF7F2] text-[#1C1A17] border-[#E4DDD0] hover:border-[#D0C6B4]'
                      }`}
                    >
                      {active && <Check className="w-4 h-4 text-[#4D7C0F]" strokeWidth={2} />}
                      <span>{cuisine}</span>
                    </button>
                  );
                })}
              </div>

              {/* Compact Setup Summary Strip */}
              <div className="pt-3 border-t border-[#E4DDD0] text-[13px] text-[#575148] flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong className="text-[#1C1A17]">Days:</strong>{' '}
                  {cookingDays.length > 0 ? cookingDays.join(', ') : 'None selected'}
                </span>
                <span>
                  <strong className="text-[#1C1A17]">Servings:</strong>{' '}
                  <span className="font-mono-data">{servings}</span>
                </span>
                <span>
                  <strong className="text-[#1C1A17]">Appliances:</strong>{' '}
                  <span className="font-mono-data">{appliances.length}</span>
                </span>
                <span>
                  <strong className="text-[#1C1A17]">Diet:</strong>{' '}
                  {dietary.join(', ') || 'Any'}
                </span>
              </div>
            </div>
          )}

          {error && (
            <p className="text-[13px] text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-7 py-4 bg-[#FAF7F2] border-t border-[#E4DDD0] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1 || submitting}
            className="h-10 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[13px] font-medium text-[#1C1A17] inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Back</span>
          </button>

          {step < 6 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(6, s + 1))}
              className="h-10 px-5 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Next</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              disabled={submitting}
              className="h-10 px-5 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[14px] font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" strokeWidth={1.75} />
              <span>{submitting ? 'Building Your Plan…' : 'Create My Plan'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
