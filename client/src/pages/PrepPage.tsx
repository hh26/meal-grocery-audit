import { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  RefreshCw,
  Sparkles,
  Timer,
} from 'lucide-react';
import type { PrepCategory, PrepTask } from '../types/api';

export type PrepCategoryFilter = 'All' | PrepCategory;

const PREP_CATEGORIES: readonly PrepCategoryFilter[] = [
  'All',
  'Soaking',
  'Gravy Base',
  'Batter',
  'Chutney & Paste',
  'Chopping',
];

type LeadTimeBucket =
  | 'Weekend Batch Prep'
  | 'Night Before'
  | 'Morning / Tiffin Prep';

const BUCKET_ORDER: readonly LeadTimeBucket[] = [
  'Weekend Batch Prep',
  'Night Before',
  'Morning / Tiffin Prep',
];

function classifyLeadTime(leadTime: string): LeadTimeBucket {
  const lower = leadTime.toLowerCase();
  if (
    lower.includes('weekend') ||
    lower.includes('sunday') ||
    lower.includes('batch') ||
    lower.includes('ahead') ||
    lower.includes('2–3 day') ||
    lower.includes('weekly')
  ) {
    return 'Weekend Batch Prep';
  }
  if (
    lower.includes('night') ||
    lower.includes('overnight') ||
    lower.includes('6–8') ||
    lower.includes('8 hr') ||
    lower.includes('evening')
  ) {
    return 'Night Before';
  }
  return 'Morning / Tiffin Prep';
}

interface PrepPageProps {
  tasks: PrepTask[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onGeneratePrepPlan: () => Promise<void>;
  onToggleTask: (id: number, isDone: boolean) => Promise<void>;
  onOpenRecipeByTitle: (recipeTitle: string) => void;
  onRetry: () => void;
}

export function PrepPage({
  tasks,
  loading,
  error,
  searchQuery,
  onGeneratePrepPlan,
  onToggleTask,
  onOpenRecipeByTitle,
  onRetry,
}: PrepPageProps) {
  const [activeCategory, setActiveCategory] =
    useState<PrepCategoryFilter>('All');
  const [generating, setGenerating] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);

  const doneCount = useMemo(
    () => tasks.filter((t) => t.is_done).length,
    [tasks],
  );

  const visibleTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (activeCategory !== 'All' && task.category !== activeCategory) {
        return false;
      }
      if (q) {
        const hay = `${task.title} ${task.category} ${task.storage_note} ${task.linked_recipes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, activeCategory, searchQuery]);

  const groupedBuckets = useMemo(() => {
    return BUCKET_ORDER.map((bucket) => ({
      bucket,
      items: visibleTasks.filter(
        (task) => classifyLeadTime(task.lead_time) === bucket,
      ),
    })).filter((group) => group.items.length > 0);
  }, [visibleTasks]);

  async function handleGenerate() {
    setGenerating(true);
    try {
      await onGeneratePrepPlan();
    } finally {
      setGenerating(false);
    }
  }

  async function handleToggle(task: PrepTask) {
    setBusyTaskId(task.id);
    try {
      await onToggleTask(task.id, !task.is_done);
    } finally {
      setBusyTaskId(null);
    }
  }

  const completionPct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Header + Generate Button */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[30px] leading-tight text-[#1C1A17]">
            Indian Meal Prep
          </h1>
          <p className="mt-1 text-[14px] text-[#575148] max-w-[65ch]">
            Consolidate soaking, bhuna gravy bases, batter fermentation, chutneys, and chopping from your meal plan.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center justify-center gap-2 shrink-0 transition-colors disabled:opacity-60"
        >
          <Sparkles className="w-4 h-4" strokeWidth={1.75} />
          <span>{generating ? 'Generating…' : 'Generate Prep Plan'}</span>
        </button>
      </div>

      {/* Completion Progress Strip */}
      <div className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-[14px] text-[#1C1A17]">
          <Timer className="w-4 h-4 text-[#4D7C0F] shrink-0" strokeWidth={1.75} />
          <span className="font-mono-data font-semibold">
            {doneCount} of {tasks.length}
          </span>
          <span className="text-[#575148]">tasks ready</span>
        </div>
        <div className="flex items-center gap-3 flex-1 sm:max-w-xs">
          <div className="flex-1 h-2 rounded-full bg-[#F2ECE1] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#4D7C0F] transition-all duration-200"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <span className="font-mono-data text-[12px] font-medium text-[#575148]">
            {completionPct}%
          </span>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Prep category filter"
      >
        {PREP_CATEGORIES.map((category) => {
          const active = activeCategory === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveCategory(category)}
              className={`min-h-[38px] px-3.5 rounded-lg text-[13px] font-medium border transition-colors ${
                active
                  ? 'bg-[#4D7C0F] text-[#FAF7F2] border-[#4D7C0F]'
                  : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      {/* API Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-[#FEE2E2] border border-[#F5B5B5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-[#7F1D1D]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#F5B5B5] text-[#991B1B] text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && tasks.length === 0 ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl bg-[#F2ECE1]/70 border border-[#E4DDD0] animate-pulse" />
          <div className="h-24 rounded-xl bg-[#F2ECE1]/50 border border-[#E4DDD0] animate-pulse" />
        </div>
      ) : groupedBuckets.length === 0 ? (
        <div className="p-8 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] text-center max-w-xl mx-auto">
          <Timer className="w-8 h-8 text-[#575148] mx-auto mb-3" strokeWidth={1.75} />
          <h2 className="font-display font-semibold text-[19px] text-[#1C1A17]">
            {tasks.length === 0
              ? 'No prep tasks generated yet'
              : 'No prep tasks match this category'}
          </h2>
          <p className="mt-1.5 text-[14px] text-[#575148]">
            {tasks.length === 0
              ? 'Tap "Generate Prep Plan" above to bundle soaking, gravy bases, batter, and chopping from your meal plan.'
              : 'Switch back to All categories or clear your search query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedBuckets.map(({ bucket, items }) => (
            <section
              key={bucket}
              className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-[#F2ECE1] border-b border-[#E4DDD0] flex items-center justify-between gap-2">
                <h2 className="font-display font-semibold text-[16px] text-[#1C1A17]">
                  {bucket}
                </h2>
                <span className="font-mono-data text-[12px] text-[#575148]">
                  {items.filter((i) => i.is_done).length}/{items.length} done
                </span>
              </div>

              <div className="divide-y divide-[#E4DDD0]">
                {items.map((task) => {
                  const isBusy = busyTaskId === task.id;
                  return (
                    <div
                      key={task.id}
                      className={`px-3 sm:px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors ${
                        task.is_done ? 'bg-[#FAF7F2]/80' : 'hover:bg-[#FAF7F2]/50'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-2 min-w-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggle(task)}
                          role="checkbox"
                          aria-checked={task.is_done}
                          aria-label={`Mark ${task.title} as ${
                            task.is_done ? 'incomplete' : 'complete'
                          }`}
                          className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 hover:bg-[#F2ECE1]/60 transition-colors"
                        >
                          <span
                            className={`w-6 h-6 rounded-md border flex items-center justify-center transition-colors ${
                              task.is_done
                                ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                                : 'bg-[#FFFFFF] border-[#D0C6B4]'
                            }`}
                          >
                            {task.is_done && (
                              <Check className="w-4 h-4" strokeWidth={2.5} />
                            )}
                          </span>
                        </button>

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[15px] font-medium ${
                                task.is_done
                                  ? 'line-through text-[#7A7267]'
                                  : 'text-[#1C1A17]'
                              }`}
                            >
                              {task.title}
                            </span>

                            <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#F2ECE1] text-[#575148] border border-[#E4DDD0]">
                              {task.category}
                            </span>

                            {task.storage_note && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[#FAF7F2] text-[#575148] border border-[#E4DDD0]">
                                <Clock className="w-3 h-3 text-[#4D7C0F]" strokeWidth={1.75} />
                                {task.storage_note}
                              </span>
                            )}
                          </div>

                          <div className="text-[12px] text-[#7A7267]">
                            Lead time: {task.lead_time}
                          </div>
                        </div>
                      </div>

                      {task.linked_recipes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pl-11 lg:pl-0 shrink-0">
                          {task.linked_recipes.map((recipeTitle) => (
                            <button
                              key={recipeTitle}
                              type="button"
                              onClick={() => onOpenRecipeByTitle(recipeTitle)}
                              className="min-h-[32px] px-2.5 py-1 rounded-md bg-[#ECFCCB] border border-[#C4E88B] hover:border-[#4D7C0F] text-[12px] font-medium text-[#365314] transition-colors"
                            >
                              {recipeTitle}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
