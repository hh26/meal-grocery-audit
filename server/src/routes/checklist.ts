import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  addChecklistItem,
  completePurchaseAndRestock,
  deleteChecklistItem,
  generateWhatsAppText,
  getChecklist,
  syncChecklistFromPlanAndPantry,
  toggleAllChecklistItems,
  updateChecklistItem,
} from '../services/shopSyncService.js';
import { CHECKLIST_ITEM_TYPES, CHECKLIST_SOURCES, SHOP_BUCKETS } from '../types.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const createChecklistSchema = z.object({
  ingredient_name: z.string().trim().min(1, 'Ingredient name is required').max(120),
  brand: z.string().trim().max(80).optional(),
  item_type: z.enum(CHECKLIST_ITEM_TYPES).optional(),
  shop_bucket: z.enum(SHOP_BUCKETS).optional(),
  pack_label: z.string().trim().min(1).max(60).optional(),
  estimated_inr: z.number().int().min(0).max(50000).optional(),
  source: z.enum(CHECKLIST_SOURCES).optional(),
});

const patchChecklistSchema = z
  .object({
    is_checked: z.boolean().optional(),
    brand: z.string().trim().max(80).optional(),
    item_type: z.enum(CHECKLIST_ITEM_TYPES).optional(),
    pack_label: z.string().trim().min(1).max(60).optional(),
    shop_bucket: z.enum(SHOP_BUCKETS).optional(),
    estimated_inr: z.number().int().min(0).max(50000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const toggleAllSchema = z.object({
  is_checked: z.boolean(),
  shop_bucket: z.enum(SHOP_BUCKETS).optional(),
  item_type: z.enum(CHECKLIST_ITEM_TYPES).optional(),
});

const bulkDeleteChecklistSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(500),
});

export function createChecklistRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : undefined;
      const result = await getChecklist(db, householdId, bucket);
      res.json(result);
    })
  );

  router.post(
    '/sync',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const result = await syncChecklistFromPlanAndPantry(db, householdId);
      res.json(result);
    })
  );

  router.post(
    '/complete-purchase',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const result = await completePurchaseAndRestock(db, householdId);
      res.json(result);
    })
  );

  router.post(
    '/toggle-all',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = toggleAllSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid toggle-all payload', details: parsed.error.flatten() });
        return;
      }
      const result = await toggleAllChecklistItems(db, householdId, parsed.data);
      res.json(result);
    })
  );

  router.post(
    '/bulk-delete',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = bulkDeleteChecklistSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid bulk delete payload', details: parsed.error.flatten() });
        return;
      }
      const uniqueIds = Array.from(new Set(parsed.data.ids));
      const placeholders = uniqueIds.map(() => '?').join(',');
      const result = await db.run(
        `DELETE FROM shopping_checklist WHERE household_id = ? AND id IN (${placeholders})`,
        [householdId, ...uniqueIds],
      );
      res.json({ deletedCount: result.changes });
    })
  );

  router.get(
    '/whatsapp-text',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const text = await generateWhatsAppText(db, householdId);
      res.json({ text });
    })
  );

  router.post(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = createChecklistSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid checklist item payload', details: parsed.error.flatten() });
        return;
      }

      const { item, created } = await addChecklistItem(db, householdId, parsed.data);
      res.status(created ? 201 : 200).json({ item });
    })
  );

  router.patch(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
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

      const item = await updateChecklistItem(db, householdId, id, parsed.data);
      if (!item) {
        res.status(404).json({ error: 'Checklist item not found' });
        return;
      }

      res.json({ item });
    })
  );

  router.delete(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid checklist item ID' });
        return;
      }

      const deleted = await deleteChecklistItem(db, householdId, id);
      if (!deleted) {
        res.status(404).json({ error: 'Checklist item not found' });
        return;
      }

      res.json({ deleted: true, id });
    })
  );

  return router;
}
