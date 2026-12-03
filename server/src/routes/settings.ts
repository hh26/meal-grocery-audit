import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  getSettingsStatus,
  getShopLabels,
  setApiKey,
  setShopLabels,
} from '../services/settingsService.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const apiKeySchema = z.object({
  apiKey: z.string().max(300),
});

const shopLabelsSchema = z.object({
  'Sabzi Mandi': z.string().trim().max(60).optional(),
  Kirana: z.string().trim().max(60).optional(),
  Dairy: z.string().trim().max(60).optional(),
  'Quick-Commerce': z.string().trim().max(60).optional(),
});

export function createSettingsRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/status',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const status = await getSettingsStatus(db, householdId);
      res.json(status);
    })
  );

  router.post(
    '/api-key',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = apiKeySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid API key payload', details: parsed.error.flatten() });
        return;
      }

      const result = await setApiKey(db, parsed.data.apiKey, householdId);
      res.json(result);
    })
  );

  router.get(
    '/shop-labels',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const shopLabels = await getShopLabels(db, householdId);
      res.json({ shopLabels });
    })
  );

  router.put(
    '/shop-labels',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = shopLabelsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid shop labels payload', details: parsed.error.flatten() });
        return;
      }

      const shopLabels = await setShopLabels(db, parsed.data, householdId);
      res.json({ shopLabels });
    })
  );

  return router;
}
