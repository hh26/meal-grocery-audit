import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { CHECKLIST_ITEM_TYPES, CHECKLIST_SOURCES, SHOP_BUCKETS } from '../types.js';
import {
  addChecklistItem,
  completePurchaseAndRestock,
  deleteChecklistItem,
  generateWhatsAppText,
  getChecklist,
  syncChecklistFromPlanAndPantry,
  updateChecklistItem,
} from '../services/shopSyncService.js';

const createChecklistSchema = z.object({
  ingredient_name: z.string().trim().min(1, 'Ingredient name is required').max(120),
  item_type: z.enum(CHECKLIST_ITEM_TYPES).optional(),
  shop_bucket: z.enum(SHOP_BUCKETS).optional(),
  pack_label: z.string().trim().min(1).max(60).optional(),
  estimated_inr: z.number().int().min(0).max(50000).optional(),
  source: z.enum(CHECKLIST_SOURCES).optional(),
});

const patchChecklistSchema = z
  .object({
    is_checked: z.boolean().optional(),
    item_type: z.enum(CHECKLIST_ITEM_TYPES).optional(),
    pack_label: z.string().trim().min(1).max(60).optional(),
    shop_bucket: z.enum(SHOP_BUCKETS).optional(),
    estimated_inr: z.number().int().min(0).max(50000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export function createChecklistRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : undefined;
    const result = getChecklist(db, bucket);
    res.json(result);
  });

  // Register static paths before /:id
  router.post('/sync', (_req, res) => {
    const result = syncChecklistFromPlanAndPantry(db);
    res.json(result);
  });

  router.post('/complete-purchase', (_req, res) => {
    const result = completePurchaseAndRestock(db);
    res.json(result);
  });

  router.get('/whatsapp-text', (_req, res) => {
    const text = generateWhatsAppText(db);
    res.json({ text });
  });

  router.post('/', (req, res) => {
    const parsed = createChecklistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid checklist item payload', details: parsed.error.flatten() });
      return;
    }

    const { item, created } = addChecklistItem(db, parsed.data);
    res.status(created ? 201 : 200).json({ item });
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid checklist item ID' });
      return;
    }

    const parsed = patchChecklistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }

    const item = updateChecklistItem(db, id, parsed.data);
    if (!item) {
      res.status(404).json({ error: 'Checklist item not found' });
      return;
    }

    res.json({ item });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid checklist item ID' });
      return;
    }

    const deleted = deleteChecklistItem(db, id);
    if (!deleted) {
      res.status(404).json({ error: 'Checklist item not found' });
      return;
    }

    res.json({ deleted: true, id });
  });

  return router;
}
