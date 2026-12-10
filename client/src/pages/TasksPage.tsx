import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { CalendarPopover } from '../components/CalendarPopover';
import { SelectField } from '../components/SelectField';
import { useToast } from '../components/ToastProvider';
import type { HouseholdMember } from '../lib/api';
import { getLocalDateIso } from '../utils/date';
import type {
  CreateHouseholdTaskInput,
  HouseholdTask,
  PrepTask,
  TaskCategory,
  TaskRecurrence,
  UpdateHouseholdTaskInput,
} from '../types/api';

type TasksFilterKey =
  | 'active'
  | 'due-today'
  | 'upcoming'
  | 'meal-prep'
  | 'completed';

interface TasksPageProps {
  householdTasks: HouseholdTask[];
  prepTasks: PrepTask[];
  members?: HouseholdMember[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onCreateTask: (input: CreateHouseholdTaskInput) => Promise<void>;
  onUpdateTask: (id: number, patch: UpdateHouseholdTaskInput) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
  onBulkDeleteTasks: (ids: number[]) => Promise<void>;
  onGeneratePrepPlan: () => Promise<void>;
  onTogglePrepTask: (id: number, isDone: boolean) => Promise<void>;
  onClearCompletedPrepTasks?: () => Promise<void>;
  onOpenRecipeByTitle: (title: string) => void;
  onRetry: () => void;
}

const TASK_CATEGORIES: TaskCategory[] = [
  'Chores',
  'Bills & Utilities',
  'Errands',
  'Home Maintenance',
  'Meal Prep',
];

const RECURRENCE_OPTIONS: Array<{ value: TaskRecurrence; label: string }> = [
  { value: 'none', label: 'One-time' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function getWeekendIso(): string {
  const now = new Date();
  const day = now.getDay();
  const daysUntilSat = day === 6 ? 0 : day === 0 ? 6 : 6 - day;
  return getLocalDateIso(daysUntilSat);
}

export function TasksPage({
  householdTasks,
  prepTasks,
  members = [],
  loading,
  error,
  searchQuery,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onBulkDeleteTasks,
  onGeneratePrepPlan,
  onTogglePrepTask,
  onClearCompletedPrepTasks,
  onOpenRecipeByTitle,
  onRetry,
}: TasksPageProps) {
  const [filter, setFilter] = useState<TasksFilterKey>('active');
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Chores');
  const [dueDate, setDueDate] = useState<string>(getLocalDateIso());
  const [dueTime, setDueTime] = useState<string>('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    if (!addOpen) {
      setDatePickerOpen(false);
      return;
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setAddOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addOpen]);

  useEffect(() => {
    function onQuickAdd() {
      openAddModal();
    }
    window.addEventListener('osmp:quick-add', onQuickAdd);
    return () => window.removeEventListener('osmp:quick-add', onQuickAdd);
  }, []);

  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [busyPrepId, setBusyPrepId] = useState<number | null>(null);
  const [justCompletedTaskId, setJustCompletedTaskId] = useState<number | null>(null);
  const [justCompletedPrepId, setJustCompletedPrepId] = useState<number | null>(null);
  const [generatingPrep, setGeneratingPrep] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const today = getLocalDateIso();
  const q = searchQuery.trim().toLowerCase();

  const filteredHouseholdTasks = useMemo(() => {
    const list = householdTasks.filter((t) => {
      if (q) {
        const hay = `${t.title} ${t.category} ${t.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (memberFilter === 'unassigned' && t.assigned_to) return false;
      if (memberFilter !== 'all' && memberFilter !== 'unassigned' && t.assigned_to !== memberFilter) {
        return false;
      }
      if (filter === 'meal-prep') return false;
      if (filter === 'completed') return t.is_done;
      if (filter === 'due-today') return Boolean(t.due_date && t.due_date <= today);
      if (filter === 'upcoming') return !t.due_date || t.due_date > today;
      return true;
    });
    return [...list].sort((a, b) => Number(a.is_done) - Number(b.is_done));
  }, [householdTasks, filter, memberFilter, q, today]);

  const completedHouseholdIds = useMemo(
    () => householdTasks.filter((t) => t.is_done).map((t) => t.id),
    [householdTasks],
  );
  const completedPrepCount = useMemo(
    () => prepTasks.filter((p) => p.is_done).length,
    [prepTasks],
  );

  const filteredPrepTasks = useMemo(() => {
    const list = prepTasks.filter((p) => {
      if (q) {
        const hay = `${p.title} ${p.category} ${p.linked_recipes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'due-today' || filter === 'upcoming') return false;
      if (filter === 'completed') return p.is_done;
      return true;
    });
    return [...list].sort((a, b) => Number(a.is_done) - Number(b.is_done));
  }, [prepTasks, filter, q]);

  const counts = useMemo(() => {
    const activeHousehold = householdTasks.filter((t) => !t.is_done).length;
    const dueToday = householdTasks.filter(
      (t) => !t.is_done && t.due_date && t.due_date <= today,
    ).length;
    const upcoming = householdTasks.filter(
      (t) => !t.is_done && (!t.due_date || t.due_date > today),
    ).length;
    const activePrep = prepTasks.filter((p) => !p.is_done).length;
    const completed =
      householdTasks.filter((t) => t.is_done).length +
      prepTasks.filter((p) => p.is_done).length;
    return {
      active: activeHousehold + activePrep,
      dueToday,
      upcoming,
      mealPrep: prepTasks.length,
      completed,
    };
  }, [householdTasks, prepTasks, today]);

  function openAddModal() {
    setEditingTaskId(null);
    setTitle('');
    setCategory('Chores');
    setDueDate(getLocalDateIso());
    setDueTime('');
    setRecurrence('none');
    setAssignedTo('');
    setNotes('');
    setFormError(null);
    setAddOpen(true);
  }

  function openEditModal(task: HouseholdTask) {
    setEditingTaskId(task.id);
    setTitle(task.title);
    setCategory(task.category);
    setDueDate(task.due_date ?? '');
    setDueTime(task.due_time ?? '');
    setRecurrence(task.recurrence);
    setAssignedTo(task.assigned_to ?? '');
    setNotes(task.notes ?? '');
    setFormError(null);
    setAddOpen(true);
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Enter a task title.');
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const assignedMember = members.find((m) => m.user_id === assignedTo);
      const payload = {
        title: title.trim(),
        category,
        due_date: dueDate || null,
        due_time: dueTime || null,
        recurrence,
        notes: notes.trim(),
        assigned_to: assignedMember ? assignedMember.user_id : null,
        assigned_to_name: assignedMember ? assignedMember.name : null,
      };
      if (editingTaskId !== null) {
        await onUpdateTask(editingTaskId, payload);
      } else {
        await onCreateTask(payload);
      }
      setEditingTaskId(null);
      setTitle('');
      setNotes('');
      setDueTime('');
      setRecurrence('none');
      setAssignedTo('');
      setAddOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save task.');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleHouseholdTask(task: HouseholdTask) {
    const nextDone = !task.is_done;
    setBusyTaskId(task.id);
    if (nextDone) {
      setJustCompletedTaskId(task.id);
      window.setTimeout(() => {
        setJustCompletedTaskId((prev) => (prev === task.id ? null : prev));
      }, 650);
    }
    try {
      await onUpdateTask(task.id, { is_done: nextDone });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update task.', 'error');
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleDeleteSingle(id: number) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    setBusyTaskId(id);
    try {
      await onDeleteTask(id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete task.', 'error');
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleTogglePrep(task: PrepTask) {
    const nextDone = !task.is_done;
    setBusyPrepId(task.id);
    if (nextDone) {
      setJustCompletedPrepId(task.id);
      window.setTimeout(() => {
        setJustCompletedPrepId((prev) => (prev === task.id ? null : prev));
      }, 650);
    }
    try {
      await onTogglePrepTask(task.id, nextDone);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update prep task.', 'error');
    } finally {
      setBusyPrepId(null);
    }
  }

  async function handleGeneratePrep() {
    setGeneratingPrep(true);
    try {
      await onGeneratePrepPlan();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate prep plan.', 'error');
    } finally {
      setGeneratingPrep(false);
    }
  }

  async function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    setBulkDeleting(true);
    try {
      await onBulkDeleteTasks(Array.from(selectedIds));
      setSelectedIds(new Set());
      setSelectMode(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete selected tasks.', 'error');
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleClearCompleted() {
    if (completedHouseholdIds.length === 0) return;
    setBulkDeleting(true);
    try {
      await onBulkDeleteTasks(completedHouseholdIds);
      showToast(
        `Cleared ${completedHouseholdIds.length} completed task${completedHouseholdIds.length === 1 ? '' : 's'}.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not clear completed tasks.', 'error');
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleQuickReschedule(task: HouseholdTask, nextDate: string) {
    setBusyTaskId(task.id);
    try {
      await onUpdateTask(task.id, { due_date: nextDate });
      showToast(
        `Rescheduled "${task.title}" to ${nextDate === today ? 'Today' : nextDate === getLocalDateIso(1) ? 'Tomorrow' : nextDate}.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reschedule task.', 'error');
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[28px] leading-tight text-[#1C1A17]">
            Tasks &amp; Meal Prep
          </h1>
          <p className="mt-1 text-[14px] text-[#6B6358]">
            {counts.active} active · {counts.dueToday} due today or overdue
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={generatingPrep}
            onClick={() => void handleGeneratePrep()}
            className="h-10 sm:h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] hover:border-[#4D7C0F] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
          >
            {generatingPrep ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#4D7C0F]" strokeWidth={1.75} />
            ) : (
              <Sparkles className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
            )}
            <span>{generatingPrep ? 'Generating…' : 'Generate Prep'}</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="h-10 sm:h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'active', label: `All Active (${counts.active})` },
            { key: 'due-today', label: `Due Today & Overdue (${counts.dueToday})` },
            { key: 'upcoming', label: `Upcoming (${counts.upcoming})` },
            { key: 'meal-prep', label: `Meal Prep (${counts.mealPrep})` },
            { key: 'completed', label: `Completed (${counts.completed})` },
          ] as Array<{ key: TasksFilterKey; label: string }>
        ).map((pill) => {
          const isActive = filter === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => setFilter(pill.key)}
              className={`h-8 px-3 rounded-full text-[12.5px] font-medium border transition-colors ${
                isActive
                  ? 'bg-[#1C1A17] border-[#1C1A17] text-[#FAF7F2]'
                  : 'bg-[#FFFFFF] border-[#E4DDD0] text-[#575148] hover:border-[#D0C6B4]'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Member Filter Pills */}
      {members.length > 0 && filter !== 'meal-prep' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] font-medium text-[#6B6358] mr-1">Member:</span>
          {[
            { value: 'all', label: 'All' },
            { value: 'unassigned', label: 'Unassigned' },
            ...members.map((m) => ({ value: m.user_id, label: m.name })),
          ].map((pill) => {
            const active = memberFilter === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setMemberFilter(pill.value)}
                className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium border transition-colors ${
                  active
                    ? 'bg-[#ECFCCB] border-[#BEF264] text-[#365314]'
                    : 'bg-[#FFFFFF] border-[#E4DDD0] text-[#575148] hover:border-[#D0C6B4]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      {selectMode && selectedIds.size > 0 && (
        <div className="rounded-xl bg-[#FEE2E2]/60 border border-[#FCA5A5] px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-[#991B1B]">
            {selectedIds.size} task{selectedIds.size === 1 ? '' : 's'} selected
          </span>
          <button
            type="button"
            disabled={bulkDeleting}
            onClick={() => void handleBulkDelete()}
            className="h-8 px-3 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-[#FFFFFF] text-[12.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {bulkDeleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>Delete Selected</span>
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FEE2E2]/60 border border-[#FCA5A5] p-4 flex items-center justify-between gap-3">
          <p className="text-[13px] text-[#991B1B]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="h-8 px-3 rounded-lg bg-[#FFFFFF] border border-[#FCA5A5] text-[12.5px] font-medium text-[#991B1B] inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] p-8 text-center text-[14px] text-[#6B6358]">
          Loading tasks…
        </div>
      ) : (
        <div className="space-y-6">
          {/* Household Tasks Section */}
          {filter !== 'meal-prep' && (
            <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
              <div className="px-4 sm:px-5 py-3 bg-[#F2ECE1]/70 border-b border-[#E4DDD0] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-display font-semibold text-[15px] text-[#1C1A17]">
                    Household Tasks
                  </h2>
                  <span className="font-mono-data text-[12px] text-[#6B6358]">
                    {filteredHouseholdTasks.length}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {completedHouseholdIds.length > 0 && !selectMode && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() => void handleClearCompleted()}
                      className="h-7 px-2.5 rounded-md border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#D0C6B4] text-[11.5px] font-medium text-[#575148] transition-colors disabled:opacity-60"
                    >
                      Clear completed ({completedHouseholdIds.length})
                    </button>
                  )}
                  {filteredHouseholdTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectMode((prev) => !prev);
                        setSelectedIds(new Set());
                      }}
                      className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors ${
                        selectMode
                          ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                          : 'bg-[#FFFFFF] border-[#E4DDD0] text-[#575148] hover:border-[#D0C6B4]'
                      }`}
                    >
                      {selectMode ? 'Cancel' : 'Bulk Delete'}
                    </button>
                  )}
                </div>
              </div>

              {filteredHouseholdTasks.length === 0 ? (
                <div className="p-6 text-center text-[13.5px] text-[#6B6358]">
                  No household tasks in this view.
                </div>
              ) : (
                <ul className="divide-y divide-[#E4DDD0]">
                  {filteredHouseholdTasks.map((task) => {
                    const isBusy = busyTaskId === task.id;
                    const isOverdue = Boolean(!task.is_done && task.due_date && task.due_date < today);
                    const isDueToday = Boolean(!task.is_done && task.due_date === today);

                    return (
                      <li
                        key={task.id}
                        className={`px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3 transition-all duration-300 ${
                          justCompletedTaskId === task.id
                            ? 'bg-[#ECFCCB]/60 scale-[0.99]'
                            : task.is_done
                              ? 'opacity-70 hover:bg-[#FAF7F2]/60'
                              : 'hover:bg-[#FAF7F2]/60'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {selectMode ? (
                            <input
                              type="checkbox"
                              checked={selectedIds.has(task.id)}
                              onChange={() => {
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(task.id)) next.delete(task.id);
                                  else next.add(task.id);
                                  return next;
                                });
                              }}
                              aria-label={`Select ${task.title}`}
                              className="mt-1 w-4 h-4 accent-[#4D7C0F]"
                            />
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleHouseholdTask(task)}
                              aria-label={
                                task.is_done
                                  ? `Mark ${task.title} incomplete`
                                  : `Mark ${task.title} complete`
                              }
                              className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                task.is_done
                                  ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                                  : 'bg-[#FFFFFF] border-[#D0C6B4] hover:border-[#4D7C0F]'
                              }`}
                            >
                              {isBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                task.is_done && (
                                  <Check
                                    className={`w-3.5 h-3.5 ${justCompletedTaskId === task.id ? 'animate-pop-in' : ''}`}
                                    strokeWidth={2.25}
                                  />
                                )
                              )}
                            </button>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[14px] font-medium ${
                                  task.is_done ? 'line-through text-[#6B6358]' : 'text-[#1C1A17]'
                                }`}
                              >
                                {task.title}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[11px] font-medium text-[#575148]">
                                {task.category}
                              </span>
                              {task.recurrence !== 'none' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#ECFCCB] text-[#365314] text-[11px] font-medium">
                                  <Repeat className="w-3 h-3" strokeWidth={1.75} />
                                  {task.recurrence}
                                </span>
                              )}
                              {task.assigned_to_name && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[#4D7C0F] text-[11px] font-medium">
                                  <User className="w-3 h-3" strokeWidth={1.75} />
                                  @{task.assigned_to_name}
                                </span>
                              )}
                              {task.due_date && (
                                <span
                                  className={`inline-flex items-center gap-1 font-mono-data text-[11px] px-2 py-0.5 rounded ${
                                    isOverdue
                                      ? 'bg-[#FEE2E2] text-[#991B1B]'
                                      : isDueToday
                                        ? 'bg-[#FEF3C7] text-[#92400E]'
                                        : 'text-[#6B6358]'
                                  }`}
                                >
                                  <Calendar className="w-3 h-3" strokeWidth={1.75} />
                                  {isOverdue
                                    ? `Overdue (${task.due_date})`
                                    : isDueToday
                                      ? 'Today'
                                      : task.due_date}
                                  {task.due_time ? ` · ${formatTime12h(task.due_time)}` : ''}
                                </span>
                              )}
                            </div>
                            {task.notes && (
                              <p className="mt-1 text-[12.5px] text-[#6B6358]">{task.notes}</p>
                            )}
                          </div>
                        </div>

                        {!selectMode && (
                          <div className="flex items-center gap-1 shrink-0">
                            {!task.is_done && (isOverdue || !task.due_date) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickReschedule(task, today)}
                                className="hidden sm:inline-flex h-7 px-2 rounded-md border border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#4D7C0F] text-[11px] font-medium text-[#575148] hover:text-[#365314] transition-colors"
                              >
                                Today
                              </button>
                            )}
                            {!task.is_done && isDueToday && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickReschedule(task, getLocalDateIso(1))}
                                className="hidden sm:inline-flex h-7 px-2 rounded-md border border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#4D7C0F] text-[11px] font-medium text-[#575148] hover:text-[#365314] transition-colors"
                              >
                                Tomorrow
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(task)}
                              aria-label={`Edit ${task.title}`}
                              title="Edit task"
                              className="w-9 sm:w-8 h-9 sm:h-8 rounded-lg flex items-center justify-center text-[#6B6358] hover:text-[#1C1A17] hover:bg-[#FAF7F2] disabled:opacity-50 transition-colors"
                            >
                              <Pencil className="w-4 h-4" strokeWidth={1.75} />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteSingle(task.id)}
                              aria-label={
                                confirmDeleteId === task.id
                                  ? `Confirm delete ${task.title}`
                                  : `Delete ${task.title}`
                              }
                              className={`h-9 sm:h-8 rounded-lg flex items-center justify-center shrink-0 disabled:opacity-50 transition-colors ${
                                confirmDeleteId === task.id
                                  ? 'px-2.5 bg-[#B91C1C] text-[#FAF7F2] text-[12px] font-medium'
                                  : 'w-9 sm:w-8 text-[#6B6358] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/40'
                              }`}
                            >
                              {confirmDeleteId === task.id ? (
                                <span>Delete?</span>
                              ) : (
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                              )}
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* Batch Meal Prep Section */}
          {(filter === 'active' || filter === 'meal-prep' || filter === 'completed') && (
            <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden shadow-[0_1px_6px_rgba(28,26,23,0.04)]">
              <div className="px-4 sm:px-5 py-3 bg-[#F2ECE1]/70 border-b border-[#E4DDD0] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-display font-semibold text-[15px] text-[#1C1A17]">
                    Batch Meal Prep
                  </h2>
                  <span className="font-mono-data text-[12px] text-[#6B6358]">
                    {filteredPrepTasks.length}
                  </span>
                </div>
                {completedPrepCount > 0 && onClearCompletedPrepTasks && (
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={async () => {
                      setBulkDeleting(true);
                      try {
                        await onClearCompletedPrepTasks();
                      } catch (err) {
                        showToast(
                          err instanceof Error ? err.message : 'Could not clear completed prep tasks.',
                          'error',
                        );
                      } finally {
                        setBulkDeleting(false);
                      }
                    }}
                    className="h-7 px-2.5 rounded-md border border-[#E4DDD0] bg-[#FFFFFF] hover:border-[#D0C6B4] text-[11.5px] font-medium text-[#575148] transition-colors disabled:opacity-60"
                  >
                    Clear completed ({completedPrepCount})
                  </button>
                )}
              </div>

              {filteredPrepTasks.length === 0 ? (
                <div className="p-6 text-center text-[13.5px] text-[#6B6358]">
                  No meal prep tasks in this view. Click <strong>Generate Prep</strong> to pull tasks from your weekly meal plan.
                </div>
              ) : (
                <ul className="divide-y divide-[#E4DDD0]">
                  {filteredPrepTasks.map((task) => {
                    const isBusy = busyPrepId === task.id;
                    return (
                      <li
                        key={task.id}
                        className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-300 ${
                          justCompletedPrepId === task.id
                            ? 'bg-[#ECFCCB]/60 scale-[0.99]'
                            : task.is_done
                              ? 'opacity-70 hover:bg-[#FAF7F2]/60'
                              : 'hover:bg-[#FAF7F2]/60'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTogglePrep(task)}
                            aria-label={
                              task.is_done
                                ? `Mark ${task.title} incomplete`
                                : `Mark ${task.title} complete`
                            }
                            className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              task.is_done
                                ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                                : 'bg-[#FFFFFF] border-[#D0C6B4] hover:border-[#4D7C0F]'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              task.is_done && (
                                <Check
                                  className={`w-3.5 h-3.5 ${justCompletedPrepId === task.id ? 'animate-pop-in' : ''}`}
                                  strokeWidth={2.25}
                                />
                              )
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[14px] font-medium ${
                                  task.is_done ? 'line-through text-[#6B6358]' : 'text-[#1C1A17]'
                                }`}
                              >
                                {task.title}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[11px] font-medium text-[#575148]">
                                {task.category}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#6B6358]">
                                <Clock className="w-3 h-3" strokeWidth={1.75} />
                                {task.lead_time}
                              </span>
                            </div>
                            {task.storage_note && (
                              <p className="mt-1 text-[12px] text-[#6B6358]">
                                {task.storage_note}
                              </p>
                            )}
                          </div>
                        </div>

                        {task.linked_recipes.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 sm:justify-end pl-8 sm:pl-0">
                            {task.linked_recipes.map((rTitle) => (
                              <button
                                key={rTitle}
                                type="button"
                                onClick={() => onOpenRecipeByTitle(rTitle)}
                                className="px-2.5 py-1 rounded-lg bg-[#ECFCCB] hover:bg-[#D9F99D] text-[#365314] text-[11.5px] font-medium transition-colors"
                              >
                                {rTitle}
                              </button>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {/* Add Task Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1A17]/35 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-task-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-xl overflow-visible">
            <div className="px-5 py-4 rounded-t-2xl bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between">
              <h2 id="add-task-title" className="font-display font-semibold text-[18px] text-[#1C1A17]">
                {editingTaskId !== null ? 'Edit Household Task' : 'Add Household Task'}
              </h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close add task modal"
                className="w-8 h-8 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] flex items-center justify-center text-[#575148]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateSubmit(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-[12.5px] font-medium text-[#575148] mb-1">
                  Task
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Pay electricity bill, Clean water filter"
                  autoFocus
                  className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#D0C6B4] text-[14px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#575148] mb-1">
                    Category
                  </label>
                  <SelectField
                    ariaLabel="Task category"
                    value={category}
                    onChange={(val) => setCategory(val as TaskCategory)}
                    options={TASK_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
                  />
                </div>

                <div>
                  <label className="block text-[12.5px] font-medium text-[#575148] mb-1">
                    Repeat
                  </label>
                  <SelectField
                    ariaLabel="Task repeat frequency"
                    value={recurrence}
                    onChange={(val) => setRecurrence(val as TaskRecurrence)}
                    options={RECURRENCE_OPTIONS}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[12.5px] font-medium text-[#575148]">
                    Due Date
                  </label>
                  <div className="flex items-center gap-1">
                    {[
                      {
                        label: 'Today',
                        getDate: () => getLocalDateIso(),
                      },
                      {
                        label: 'Tomorrow',
                        getDate: () => getLocalDateIso(1),
                      },
                      {
                        label: 'Weekend',
                        getDate: () => getWeekendIso(),
                      },
                      {
                        label: 'Next Week',
                        getDate: () => getLocalDateIso(7),
                      },
                      {
                        label: 'None',
                        getDate: () => '',
                      },
                    ].map((preset) => {
                      const target = preset.getDate();
                      const active = dueDate === target;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setDueDate(target)}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-[#ECFCCB] border-[#BEF264] text-[#365314]'
                              : 'bg-[#FAF7F2] border-[#E4DDD0] text-[#575148] hover:border-[#D0C6B4]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <input
                      ref={dateInputRef}
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      onClick={() => {
                        try {
                          dateInputRef.current?.showPicker?.();
                        } catch {
                          setDatePickerOpen(true);
                        }
                      }}
                      className="w-full h-10 pl-3 pr-10 rounded-lg bg-[#FAF7F2] border border-[#D0C6B4] text-[13.5px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setDatePickerOpen((prev) => !prev);
                      }}
                      aria-label="Open date picker"
                      aria-expanded={datePickerOpen}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md hover:bg-[#E4DDD0]/50 flex items-center justify-center text-[#575148]"
                    >
                      <Calendar className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                    {datePickerOpen && (
                      <CalendarPopover
                        value={dueDate}
                        onChange={(nextDate) => setDueDate(nextDate)}
                        onClose={() => setDatePickerOpen(false)}
                      />
                    )}
                  </div>

                  <div>
                    <input
                      type="time"
                      value={dueTime}
                      onChange={(e) => setDueTime(e.target.value)}
                      aria-label="Reminder time (defaults to 9:00 AM)"
                      className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#D0C6B4] font-mono-data text-[13.5px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                    />
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-[#6B6358]">
                  Leave time blank to get notified at 9:00 AM on the due date.
                </p>
              </div>

              {members.length > 0 && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#575148] mb-1">
                    Tag Member (optional)
                  </label>
                  <SelectField
                    value={assignedTo}
                    onChange={setAssignedTo}
                    options={[
                      { value: '', label: 'Unassigned (Anyone)' },
                      ...members.map((m) => ({
                        value: m.user_id,
                        label: m.is_current_user ? `${m.name} (You)` : m.name,
                      })),
                    ]}
                    ariaLabel="Assign task to household member"
                  />
                </div>
              )}

              <div>
                <label className="block text-[12.5px] font-medium text-[#575148] mb-1">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any helpful details…"
                  className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#D0C6B4] text-[13.5px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>

              {formError && (
                <p className="text-[12.5px] text-[#B91C1C]" role="alert">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="h-10 px-4 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] text-[13px] font-medium text-[#575148]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{creating ? 'Saving…' : 'Save Task'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
