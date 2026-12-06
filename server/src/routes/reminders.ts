import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  buildMorningDigest,
  getReminderSettings,
  updateReminderSettings,
} from '../services/reminderService.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const reminderSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  email: z.string().trim().max(200).optional(),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:MM').optional(),
});

export function createRemindersRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/digest',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
      const digest = await buildMorningDigest(db, householdId, dateParam);
      res.json(digest);
    })
  );

  router.get(
    '/settings',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const settings = await getReminderSettings(db, householdId);
      res.json(settings);
    })
  );

  router.put(
    '/settings',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = reminderSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid reminder settings', details: parsed.error.flatten() });
        return;
      }
      const settings = await updateReminderSettings(db, householdId, parsed.data);
      res.json(settings);
    })
  );

  return router;
}
