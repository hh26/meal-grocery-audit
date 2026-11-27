import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  getSettingsStatus,
  getShopLabels,
  setApiKey,
  setShopLabels,
} from '../services/settingsService.js';

const apiKeySchema = z.object({
  apiKey: z.string().max(300),
});

const shopLabelsSchema = z.object({
  'Sabzi Mandi': z.string().trim().max(60).optional(),
  Kirana: z.string().trim().max(60).optional(),
  Dairy: z.string().trim().max(60).optional(),
  'Quick-Commerce': z.string().trim().max(60).optional(),
});

export function createSettingsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    const status = getSettingsStatus(db);
    res.json(status);
  });

  router.post('/api-key', (req, res) => {
    const parsed = apiKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid API key payload', details: parsed.error.flatten() });
      return;
    }

    const result = setApiKey(db, parsed.data.apiKey);
    res.json(result);
  });

  router.get('/shop-labels', (_req, res) => {
    const shopLabels = getShopLabels(db);
    res.json({ shopLabels });
  });

  router.put('/shop-labels', (req, res) => {
    const parsed = shopLabelsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid shop labels payload', details: parsed.error.flatten() });
      return;
    }

    const shopLabels = setShopLabels(db, parsed.data);
    res.json({ shopLabels });
  });

  return router;
}
