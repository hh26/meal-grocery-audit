import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  bulkDeleteTasks,
  createTask,
  deleteTask,
  getTasks,
  updateTask,
} from '../services/tasksService.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const taskCategorySchema = z.enum([
  'Chores',
  'Bills & Utilities',
  'Errands',
  'Home Maintenance',
  'Meal Prep',
]);

const taskRecurrenceSchema = z.enum(['none', 'daily', 'weekly', 'monthly']);

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(180),
  category: taskCategorySchema.optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'due_date must be YYYY-MM-DD')
    .nullable()
    .optional(),
  due_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'due_time must be HH:MM')
    .nullable()
    .optional(),
  recurrence: taskRecurrenceSchema.optional(),
  notes: z.string().max(500).optional(),
  assigned_to: z.string().trim().max(120).nullable().optional(),
  assigned_to_name: z.string().trim().max(80).nullable().optional(),
});

const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(180).optional(),
    category: taskCategorySchema.optional(),
    due_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'due_date must be YYYY-MM-DD')
      .nullable()
      .optional(),
    due_time: z
      .string()
      .regex(/^\d{2}:\d{2}$/, 'due_time must be HH:MM')
      .nullable()
      .optional(),
    recurrence: taskRecurrenceSchema.optional(),
    notes: z.string().max(500).optional(),
    is_done: z.boolean().optional(),
    assigned_to: z.string().trim().max(120).nullable().optional(),
    assigned_to_name: z.string().trim().max(80).nullable().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one field must be provided',
  });

const bulkDeleteSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(200),
});

export function createTasksRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const tasks = await getTasks(db, householdId);
      res.json({ tasks });
    })
  );

  router.post(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = createTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task payload', details: parsed.error.flatten() });
        return;
      }
      const task = await createTask(db, householdId, parsed.data);
      res.status(201).json({ task });
    })
  );

  router.post(
    '/bulk-delete',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = bulkDeleteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid bulk delete payload', details: parsed.error.flatten() });
        return;
      }
      const deletedCount = await bulkDeleteTasks(db, householdId, parsed.data.ids);
      res.json({ deletedCount });
    })
  );

  router.patch(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid task ID' });
        return;
      }
      const parsed = updateTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task update', details: parsed.error.flatten() });
        return;
      }
      const result = await updateTask(db, householdId, id, parsed.data);
      if (!result) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      res.json(result);
    })
  );

  router.delete(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid task ID' });
        return;
      }
      const deleted = await deleteTask(db, householdId, id);
      if (!deleted) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      res.json({ deleted: true });
    })
  );

  return router;
}
