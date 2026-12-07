import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  getVapidConfig,
  removePushSubscription,
  savePushSubscription,
  sendTestPushForHousehold,
} from '../services/pushService.js';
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

const pushSubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url(),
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

  router.get(
    '/vapid-public-key',
    asyncRoute(async (_req, res) => {
      const cfg = getVapidConfig();
      res.json({
        configured: cfg.configured,
        publicKey: cfg.publicKey,
      });
    })
  );

  router.post(
    '/subscribe',
    asyncRoute(async (req, res) => {
      const authReq = req as AuthenticatedRequest;
      const householdId = authReq.householdId!;
      const userId = authReq.user?.id ?? '';
      const parsed = pushSubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid push subscription', details: parsed.error.flatten() });
        return;
      }
      await savePushSubscription(db, householdId, userId, parsed.data);
      res.json({ subscribed: true });
    })
  );

  router.post(
    '/unsubscribe',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = pushUnsubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid endpoint' });
        return;
      }
      const removed = await removePushSubscription(db, householdId, parsed.data.endpoint);
      res.json({ removed });
    })
  );

  router.post(
    '/test-push',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const result = await sendTestPushForHousehold(db, householdId);
      res.json(result);
    })
  );

  return router;
}
