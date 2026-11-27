import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { generatePrepTasks, getPrepTasks, updatePrepTask } from '../services/prepService.js';

const patchPrepSchema = z.object({
  is_done: z.boolean(),
});

export function createPrepRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const tasks = getPrepTasks(db);
    res.json({ tasks });
  });

  router.post('/generate', (_req, res) => {
    const tasks = generatePrepTasks(db);
    res.json({ tasks });
  });

  router.patch('/:id', (req, res) => {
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

    const task = updatePrepTask(db, id, parsed.data.is_done);
    if (!task) {
      res.status(404).json({ error: 'Prep task not found' });
      return;
    }

    res.json({ task });
  });

  return router;
}
