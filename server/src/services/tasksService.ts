import type { DbClient } from '../db/dbClient.js';
import type {
  CreateHouseholdTaskInput,
  HouseholdTask,
  TaskCategory,
  TaskRecurrence,
  UpdateHouseholdTaskInput,
} from '../types.js';

interface HouseholdTaskRow {
  id: number | string;
  title: string;
  category: TaskCategory;
  due_date: string | null;
  due_time: string | null;
  recurrence: TaskRecurrence;
  notes: string;
  is_done: number | boolean;
  completed_at: string | null;
  created_at: string;
}

function mapTaskRow(row: HouseholdTaskRow): HouseholdTask {
  return {
    id: Number(row.id),
    title: row.title,
    category: row.category,
    due_date: row.due_date ?? null,
    due_time: row.due_time ?? null,
    recurrence: row.recurrence,
    notes: row.notes ?? '',
    is_done: Boolean(row.is_done),
    completed_at: row.completed_at ?? null,
    created_at: String(row.created_at),
  };
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function advanceDueDate(currentDate: string | null, recurrence: TaskRecurrence): string {
  const baseStr = currentDate && /^\d{4}-\d{2}-\d{2}$/.test(currentDate) ? currentDate : todayIsoDate();
  const [y, m, d] = baseStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));

  if (recurrence === 'daily') {
    dt.setUTCDate(dt.getUTCDate() + 1);
  } else if (recurrence === 'weekly') {
    dt.setUTCDate(dt.getUTCDate() + 7);
  } else if (recurrence === 'monthly') {
    const targetMonth = dt.getUTCMonth() + 1;
    dt.setUTCMonth(targetMonth);
  }
  return dt.toISOString().slice(0, 10);
}

export async function getTasks(db: DbClient, householdId: string): Promise<HouseholdTask[]> {
  const rows = await db.queryAll<HouseholdTaskRow>(
    `SELECT id, title, category, due_date, due_time, recurrence, notes, is_done, completed_at, created_at
     FROM household_tasks
     WHERE household_id = ?
     ORDER BY is_done ASC, CASE WHEN due_date IS NULL THEN 1 ELSE 0 END ASC, due_date ASC, CASE WHEN due_time IS NULL THEN 1 ELSE 0 END ASC, due_time ASC, id DESC`,
    [householdId]
  );
  return rows.map(mapTaskRow);
}

export async function createTask(
  db: DbClient,
  householdId: string,
  input: CreateHouseholdTaskInput
): Promise<HouseholdTask> {
  const title = input.title.trim();
  const category = input.category ?? 'Chores';
  const dueDate = input.due_date && input.due_date.trim() ? input.due_date.trim() : null;
  const dueTime = input.due_time && input.due_time.trim() ? input.due_time.trim() : null;
  const recurrence = input.recurrence ?? 'none';
  const notes = (input.notes ?? '').trim();

  const res = await db.run(
    `INSERT INTO household_tasks (household_id, title, category, due_date, due_time, recurrence, notes, is_done)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    [householdId, title, category, dueDate, dueTime, recurrence, notes]
  );

  const row = await db.queryOne<HouseholdTaskRow>(
    `SELECT id, title, category, due_date, due_time, recurrence, notes, is_done, completed_at, created_at
     FROM household_tasks
     WHERE household_id = ? AND id = ?`,
    [householdId, Number(res.lastInsertRowid)]
  );
  if (!row) {
    throw new Error('Failed to load created task');
  }
  return mapTaskRow(row);
}

export async function updateTask(
  db: DbClient,
  householdId: string,
  id: number,
  patch: UpdateHouseholdTaskInput
): Promise<{ task: HouseholdTask; nextTask: HouseholdTask | null } | null> {
  const existingRow = await db.queryOne<HouseholdTaskRow>(
    `SELECT id, title, category, due_date, due_time, recurrence, notes, is_done, completed_at, created_at
     FROM household_tasks
     WHERE household_id = ? AND id = ?`,
    [householdId, id]
  );
  if (!existingRow) return null;

  const existing = mapTaskRow(existingRow);
  const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
  const nextCategory = patch.category ?? existing.category;
  const nextDueDate =
    patch.due_date !== undefined
      ? patch.due_date && patch.due_date.trim()
        ? patch.due_date.trim()
        : null
      : existing.due_date;
  const nextDueTime =
    patch.due_time !== undefined
      ? patch.due_time && patch.due_time.trim()
        ? patch.due_time.trim()
        : null
      : existing.due_time;
  const nextRecurrence = patch.recurrence ?? existing.recurrence;
  const nextNotes = patch.notes !== undefined ? patch.notes.trim() : existing.notes;
  const nextIsDone = patch.is_done !== undefined ? patch.is_done : existing.is_done;
  const nextCompletedAt =
    patch.is_done !== undefined
      ? patch.is_done
        ? new Date().toISOString()
        : null
      : existing.completed_at;

  await db.run(
    `UPDATE household_tasks
     SET title = ?, category = ?, due_date = ?, due_time = ?, recurrence = ?, notes = ?, is_done = ?, completed_at = ?
     WHERE household_id = ? AND id = ?`,
    [
      nextTitle,
      nextCategory,
      nextDueDate,
      nextDueTime,
      nextRecurrence,
      nextNotes,
      nextIsDone ? 1 : 0,
      nextCompletedAt,
      householdId,
      id,
    ]
  );

  const updatedRow = await db.queryOne<HouseholdTaskRow>(
    `SELECT id, title, category, due_date, due_time, recurrence, notes, is_done, completed_at, created_at
     FROM household_tasks
     WHERE household_id = ? AND id = ?`,
    [householdId, id]
  );
  if (!updatedRow) return null;

  let nextTask: HouseholdTask | null = null;
  if (!existing.is_done && nextIsDone && nextRecurrence !== 'none') {
    const scheduledDue = advanceDueDate(nextDueDate, nextRecurrence);
    nextTask = await createTask(db, householdId, {
      title: nextTitle,
      category: nextCategory,
      due_date: scheduledDue,
      due_time: nextDueTime,
      recurrence: nextRecurrence,
      notes: nextNotes,
    });
  }

  return {
    task: mapTaskRow(updatedRow),
    nextTask,
  };
}

export async function deleteTask(
  db: DbClient,
  householdId: string,
  id: number
): Promise<boolean> {
  const res = await db.run(
    'DELETE FROM household_tasks WHERE household_id = ? AND id = ?',
    [householdId, id]
  );
  return res.changes > 0;
}

export async function bulkDeleteTasks(
  db: DbClient,
  householdId: string,
  ids: number[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return 0;
  const placeholders = uniqueIds.map(() => '?').join(',');
  const res = await db.run(
    `DELETE FROM household_tasks WHERE household_id = ? AND id IN (${placeholders})`,
    [householdId, ...uniqueIds]
  );
  return res.changes;
}
