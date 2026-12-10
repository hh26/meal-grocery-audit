import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { clearCompletedPrepTasks, generatePrepTasks, getPrepTasks, updatePrepTask } from '../services/prepService.js';
import { DAYS_OF_WEEK, type DayOfWeek } from '../types.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const patchPrepSchema = z.object({
  is_done: z.boolean(),
});

export function createPrepRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const tasks = await getPrepTasks(db, householdId);
      res.json({ tasks });
    })
  );

  router.post(
    '/generate',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const rawFromDay = req.body?.fromDay;
      const fromDay =
        typeof rawFromDay === 'string' &&
        (DAYS_OF_WEEK as readonly string[]).includes(rawFromDay)
          ? (rawFromDay as DayOfWeek)
          : undefined;
      const tasks = await generatePrepTasks(db, householdId, { fromDay });
      res.json({ tasks });
    })
  );

  router.patch(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid prep task ID' });
        return;
      }

      const parsed = patchPrepSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid prep task payload', details: parsed.error.flatten() });
        return;
      }

      const task = await updatePrepTask(db, id, parsed.data.is_done, householdId);
      if (!task) {
        res.status(404).json({ error: 'Prep task not found' });
        return;
      }

      res.json({ task });
    })
  );

  router.delete(
    '/completed',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const deletedCount = await clearCompletedPrepTasks(db, householdId);
      res.json({ deletedCount });
    })
  );

  return router;
}
