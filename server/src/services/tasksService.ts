import type { DbClient } from '../db/dbClient.js';
import type {
  CreateHouseholdTaskInput,
  HouseholdTask,
  TaskCategory,
  TaskRecurrence,
  UpdateHouseholdTaskInput,
} from '../types.js';
import { getMemberDirectory } from './memberDirectoryService.js';

interface TaskAssignment {
  userId: string;
  name: string;
}

const ASSIGNMENTS_KEY = 'task_assignments';

async function getTaskAssignments(
  db: DbClient,
  householdId: string,
): Promise<Record<string, TaskAssignment>> {
  const row = await db.queryOne<{ value: string }>(
    'SELECT value FROM app_settings WHERE household_id = ? AND key = ?',
    [householdId, ASSIGNMENTS_KEY],
  );
  if (!row?.value) return {};
  try {
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, TaskAssignment>) : {};
  } catch {
    return {};
  }
}

async function saveTaskAssignments(
  db: DbClient,
  householdId: string,
  assignments: Record<string, TaskAssignment>,
): Promise<void> {
  await db.run(
    `INSERT INTO app_settings (household_id, key, value)
     VALUES (?, ?, ?)
     ON CONFLICT (household_id, key) DO UPDATE SET value = excluded.value`,
    [householdId, ASSIGNMENTS_KEY, JSON.stringify(assignments)],
  );
}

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

function mapTaskRow(
  row: HouseholdTaskRow,
  assignments: Record<string, TaskAssignment> = {},
  directory: Record<string, { name: string }> = {},
): HouseholdTask {
  const id = Number(row.id);
  const assign = assignments[String(id)];
  const assignedTo = assign?.userId ?? null;
  const assignedToName = assignedTo
    ? directory[assignedTo]?.name || assign?.name || null
    : null;
  return {
    id,
    title: row.title,
    category: row.category,
    due_date: row.due_date ?? null,
    due_time: row.due_time ?? null,
    recurrence: row.recurrence,
    notes: row.notes ?? '',
    is_done: Boolean(row.is_done),
    assigned_to: assignedTo,
    assigned_to_name: assignedToName,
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
  const [rows, assignments, directory] = await Promise.all([
    db.queryAll<HouseholdTaskRow>(
      `SELECT id, title, category, due_date, due_time, recurrence, notes, is_done, completed_at, created_at
       FROM household_tasks
       WHERE household_id = ?
       ORDER BY is_done ASC, CASE WHEN due_date IS NULL THEN 1 ELSE 0 END ASC, due_date ASC, CASE WHEN due_time IS NULL THEN 1 ELSE 0 END ASC, due_time ASC, id DESC`,
      [householdId]
    ),
    getTaskAssignments(db, householdId),
    getMemberDirectory(db, householdId),
  ]);
  return rows.map((r) => mapTaskRow(r, assignments, directory));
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

  const row = await db.queryOne<HouseholdTaskRow>(
    `INSERT INTO household_tasks (household_id, title, category, due_date, due_time, recurrence, notes, is_done)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)
     RETURNING id, title, category, due_date, due_time, recurrence, notes, is_done, completed_at, created_at`,
    [householdId, title, category, dueDate, dueTime, recurrence, notes]
  );
  if (!row) {
    throw new Error('Failed to load created task');
  }
  const assignments = await getTaskAssignments(db, householdId);
  const directory = await getMemberDirectory(db, householdId);
  const idStr = String(Number(row.id));
  if (input.assigned_to && input.assigned_to.trim()) {
    const uid = input.assigned_to.trim();
    const label = input.assigned_to_name?.trim() || directory[uid]?.name || uid;
    assignments[idStr] = { userId: uid, name: label };
    await saveTaskAssignments(db, householdId, assignments);
  }
  return mapTaskRow(row, assignments, directory);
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

  const assignments = await getTaskAssignments(db, householdId);
  const directory = await getMemberDirectory(db, householdId);
  const idStr = String(id);
  if (patch.assigned_to !== undefined) {
    if (patch.assigned_to && patch.assigned_to.trim()) {
      const uid = patch.assigned_to.trim();
      const label = patch.assigned_to_name?.trim() || directory[uid]?.name || uid;
      assignments[idStr] = { userId: uid, name: label };
    } else {
      delete assignments[idStr];
    }
    await saveTaskAssignments(db, householdId, assignments);
  }

  const mappedUpdated = mapTaskRow(updatedRow, assignments, directory);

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
      assigned_to: mappedUpdated.assigned_to,
      assigned_to_name: mappedUpdated.assigned_to_name,
    });
  }

  return {
    task: mappedUpdated,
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
  if (res.changes > 0) {
    const assignments = await getTaskAssignments(db, householdId);
    if (assignments[String(id)]) {
      delete assignments[String(id)];
      await saveTaskAssignments(db, householdId, assignments);
    }
  }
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
  if (res.changes > 0) {
    const assignments = await getTaskAssignments(db, householdId);
    let changed = false;
    for (const id of uniqueIds) {
      if (assignments[String(id)]) {
        delete assignments[String(id)];
        changed = true;
      }
    }
    if (changed) {
      await saveTaskAssignments(db, householdId, assignments);
    }
  }
  return res.changes;
}
