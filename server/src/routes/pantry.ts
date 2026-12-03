import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import { mapPantryRow, type PantryItemRow } from '../db/mappers.js';
import { MASALA_DABBA_STAPLES } from '../db/seed.js';
import { SEED_PANTRY_ITEMS } from '../db/seedData.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  PANTRY_CATEGORIES,
  PANTRY_STATUSES,
  SHOP_BUCKETS,
  deriveSearchName,
  normalizeName,
  type PantrySummary,
} from '../types.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const booleanOrBit = z
  .union([z.boolean(), z.literal(0), z.literal(1)])
  .transform((v) => Boolean(v));

const createPantrySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  category: z.enum(PANTRY_CATEGORIES),
  shop_bucket: z.enum(SHOP_BUCKETS),
  status: z.enum(PANTRY_STATUSES).optional().default('plenty'),
  quantity_label: z.string().trim().max(80).optional().default(''),
  is_perishable: booleanOrBit.optional().default(false),
  use_soon: booleanOrBit.optional().default(false),
  estimated_inr: z.number().int().min(0).max(50000).optional().default(40),
  default_pack: z.string().trim().min(1).max(60).optional().default('250g'),
  brand: z.string().trim().max(80).optional().default(''),
});

const bulkPantryRequestSchema = z.object({
  items: z
    .array(z.unknown())
    .min(1, 'Provide at least 1 ingredient to upload')
    .max(200, 'Maximum 200 ingredients per bulk upload'),
  mode: z.enum(['upsert', 'skip_duplicates', 'strict']).optional().default('upsert'),
});

const bulkDeletePantrySchema = z.object({
  ids: z
    .array(z.coerce.number().int().positive())
    .min(1, 'Select at least 1 pantry item to delete')
    .max(500, 'Maximum 500 items per bulk delete'),
});

const patchPantrySchema = z
  .object({
    status: z.enum(PANTRY_STATUSES).optional(),
    quantity_label: z.string().trim().max(80).optional(),
    use_soon: z.boolean().optional(),
    is_perishable: z.boolean().optional(),
    category: z.enum(PANTRY_CATEGORIES).optional(),
    shop_bucket: z.enum(SHOP_BUCKETS).optional(),
    estimated_inr: z.number().int().min(0).max(50000).optional(),
    default_pack: z.string().trim().min(1).max(60).optional(),
    brand: z.string().trim().max(80).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const listQuerySchema = z.object({
  category: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
});

async function computeSummary(db: DbClient, householdId: string): Promise<PantrySummary> {
  const row = await db.queryOne<{
    total: number | string;
    plenty: number | string;
    low: number | string;
    out: number | string;
    useSoon: number | string;
    usesoon?: number | string;
  }>(
    `SELECT
       COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN status = 'plenty' THEN 1 ELSE 0 END), 0) AS plenty,
       COALESCE(SUM(CASE WHEN status = 'low' THEN 1 ELSE 0 END), 0) AS low,
       COALESCE(SUM(CASE WHEN status = 'out' THEN 1 ELSE 0 END), 0) AS out,
       COALESCE(SUM(CASE WHEN use_soon = 1 AND status != 'out' THEN 1 ELSE 0 END), 0) AS "useSoon"
     FROM pantry_items
     WHERE household_id = ?`,
    [householdId]
  );

  return {
    total: Number(row?.total ?? 0),
    plenty: Number(row?.plenty ?? 0),
    low: Number(row?.low ?? 0),
    out: Number(row?.out ?? 0),
    useSoon: Number(row?.useSoon ?? row?.usesoon ?? 0),
  };
}

export function createPantryRouter(db: DbClient): Router {
  const router = Router();

  router.get('/catalog', (_req, res) => {
    res.json({ items: SEED_PANTRY_ITEMS });
  });

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsedQuery = listQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        res.status(400).json({ error: 'Invalid query parameters', details: parsedQuery.error.flatten() });
        return;
      }

      const { category, search, status } = parsedQuery.data;
      const conditions: string[] = ['household_id = ?'];
      const params: (string | number)[] = [householdId];

      if (category && category.trim() !== '' && category.toLowerCase() !== 'all') {
        conditions.push('category = ?');
        params.push(category.trim());
      }

      if (status && status.trim() !== '' && status.toLowerCase() !== 'all') {
        if (status === 'use_soon') {
          conditions.push("use_soon = 1 AND status != 'out'");
        } else {
          conditions.push('status = ?');
          params.push(status.trim());
        }
      }

      if (search && search.trim() !== '') {
        const q = `%${search.trim().toLowerCase()}%`;
        conditions.push('(LOWER(name) LIKE ? OR LOWER(normalized_name) LIKE ?)');
        params.push(q, q);
      }

      const sql = `
        SELECT * FROM pantry_items
        WHERE ${conditions.join(' AND ')}
        ORDER BY
          use_soon DESC,
          CASE status WHEN 'plenty' THEN 1 WHEN 'low' THEN 2 ELSE 3 END ASC,
          name ASC
      `;

      const rows = await db.queryAll<PantryItemRow>(sql, params);
      const items = rows.map(mapPantryRow);
      const summary = await computeSummary(db, householdId);

      res.json({ items, summary });
    })
  );

  router.post(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = createPantrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid pantry item payload', details: parsed.error.flatten() });
        return;
      }

      const data = parsed.data;
      const norm = normalizeName(data.name) || data.name.toLowerCase().trim();
      const searchName = deriveSearchName(data.name);

      const existing = await db.queryOne<PantryItemRow>(
        'SELECT * FROM pantry_items WHERE household_id = ? AND (normalized_name = ? OR LOWER(name) = LOWER(?))',
        [householdId, norm, data.name]
      );

      if (existing) {
        const useSoonValue = data.status === 'out' ? 0 : Number(data.use_soon);
        await db.run(
          `UPDATE pantry_items
           SET category = ?,
               shop_bucket = ?,
               status = ?,
               quantity_label = ?,
               is_perishable = ?,
               use_soon = ?,
               estimated_inr = ?,
               default_pack = ?,
               brand = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND household_id = ?`,
          [
            data.category,
            data.shop_bucket,
            data.status,
            data.quantity_label,
            Number(data.is_perishable),
            useSoonValue,
            data.estimated_inr,
            data.default_pack,
            data.brand || existing.brand || '',
            existing.id,
            householdId,
          ]
        );

        const updated = await db.queryOne<PantryItemRow>(
          'SELECT * FROM pantry_items WHERE id = ? AND household_id = ?',
          [existing.id, householdId]
        );
        res.status(200).json({ item: mapPantryRow(updated!) });
        return;
      }

      const useSoonValue = data.status === 'out' ? 0 : Number(data.use_soon);
      const inserted = await db.queryOne<{ id: number }>(
        `INSERT INTO pantry_items (
           household_id, name, normalized_name, search_name, category, shop_bucket, status,
           quantity_label, is_perishable, use_soon, is_masala_staple,
           estimated_inr, default_pack, brand
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
         RETURNING id`,
        [
          householdId,
          data.name,
          norm,
          searchName,
          data.category,
          data.shop_bucket,
          data.status,
          data.quantity_label,
          Number(data.is_perishable),
          useSoonValue,
          data.estimated_inr,
          data.default_pack,
          data.brand ?? '',
        ]
      );

      const created = await db.queryOne<PantryItemRow>(
        'SELECT * FROM pantry_items WHERE id = ? AND household_id = ?',
        [inserted!.id, householdId]
      );

      res.status(201).json({ item: mapPantryRow(created!) });
    })
  );

  router.post(
    '/bulk',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const outer = bulkPantryRequestSchema.safeParse(req.body);
      if (!outer.success) {
        res.status(400).json({
          error: 'Invalid bulk pantry upload payload',
          details: outer.error.flatten(),
        });
        return;
      }

      const { items: rawItems, mode } = outer.data;
      const rowErrors: Array<{ row: number; name?: string; field?: string; message: string }> = [];
      const validRows: Array<{
        row: number;
        data: z.infer<typeof createPantrySchema>;
        norm: string;
      }> = [];
      const seenNorms = new Map<string, number>();

      for (let idx = 0; idx < rawItems.length; idx++) {
        const raw = rawItems[idx];
        const rowNum = idx + 1;
        const rawName =
          raw && typeof raw === 'object' && 'name' in raw
            ? String((raw as { name?: unknown }).name ?? '')
            : undefined;
        const parsed = createPantrySchema.safeParse(raw);
        if (!parsed.success) {
          const firstIssue = parsed.error.issues[0];
          rowErrors.push({
            row: rowNum,
            name: rawName,
            field: firstIssue?.path.join('.') || undefined,
            message: firstIssue?.message || 'Invalid row',
          });
          continue;
        }

        const norm =
          normalizeName(parsed.data.name) || parsed.data.name.toLowerCase().trim();
        const prevRow = seenNorms.get(norm);
        if (prevRow !== undefined) {
          rowErrors.push({
            row: rowNum,
            name: parsed.data.name,
            field: 'name',
            message: `Duplicate ingredient in upload batch (matches row ${prevRow})`,
          });
          continue;
        }

        if (mode === 'strict') {
          const existing = await db.queryOne<{ id: number }>(
            'SELECT id FROM pantry_items WHERE household_id = ? AND (normalized_name = ? OR LOWER(name) = LOWER(?))',
            [householdId, norm, parsed.data.name]
          );
          if (existing) {
            rowErrors.push({
              row: rowNum,
              name: parsed.data.name,
              field: 'name',
              message: 'Ingredient already exists in pantry',
            });
            continue;
          }
        }

        seenNorms.set(norm, rowNum);
        validRows.push({ row: rowNum, data: parsed.data, norm });
      }

      if (rowErrors.length > 0) {
        res.status(400).json({
          error: `Validation failed on ${rowErrors.length} row(s)`,
          rowErrors,
        });
        return;
      }

      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      const savedIds: number[] = [];

      await db.transaction(async (tx) => {
        for (const { data, norm } of validRows) {
          const existing = await tx.queryOne<PantryItemRow>(
            'SELECT * FROM pantry_items WHERE household_id = ? AND (normalized_name = ? OR LOWER(name) = LOWER(?))',
            [householdId, norm, data.name]
          );
          const useSoonValue = data.status === 'out' ? 0 : Number(data.use_soon);

          if (existing) {
            if (mode === 'skip_duplicates') {
              skippedCount += 1;
              continue;
            }
            await tx.run(
              `UPDATE pantry_items
               SET category = ?,
                   shop_bucket = ?,
                   status = ?,
                   quantity_label = ?,
                   is_perishable = ?,
                   use_soon = ?,
                   estimated_inr = ?,
                   default_pack = ?,
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ? AND household_id = ?`,
              [
                data.category,
                data.shop_bucket,
                data.status,
                data.quantity_label,
                Number(data.is_perishable),
                useSoonValue,
                data.estimated_inr,
                data.default_pack,
                existing.id,
                householdId,
              ]
            );
            updatedCount += 1;
            savedIds.push(existing.id);
          } else {
            const inserted = await tx.queryOne<{ id: number }>(
              `INSERT INTO pantry_items (
                 household_id, name, normalized_name, search_name, category, shop_bucket, status,
                 quantity_label, is_perishable, use_soon, is_masala_staple,
                 estimated_inr, default_pack
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
               RETURNING id`,
              [
                householdId,
                data.name,
                norm,
                deriveSearchName(data.name),
                data.category,
                data.shop_bucket,
                data.status,
                data.quantity_label,
                Number(data.is_perishable),
                useSoonValue,
                data.estimated_inr,
                data.default_pack,
              ]
            );
            createdCount += 1;
            savedIds.push(inserted!.id);
          }
        }
      });

      const items = [];
      for (const id of savedIds) {
        const row = await db.queryOne<PantryItemRow>(
          'SELECT * FROM pantry_items WHERE id = ? AND household_id = ?',
          [id, householdId]
        );
        if (row) items.push(mapPantryRow(row));
      }

      res.status(createdCount > 0 ? 201 : 200).json({
        createdCount,
        updatedCount,
        skippedCount,
        items,
      });
    })
  );

  router.post(
    '/bulk-delete',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = bulkDeletePantrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid bulk delete payload',
          details: parsed.error.flatten(),
        });
        return;
      }

      const uniqueIds = Array.from(new Set(parsed.data.ids));
      const placeholders = uniqueIds.map(() => '?').join(',');
      const result = await db.run(
        `DELETE FROM pantry_items WHERE household_id = ? AND id IN (${placeholders})`,
        [householdId, ...uniqueIds]
      );

      res.json({ deletedCount: result.changes });
    })
  );

  router.post(
    '/masala-dabba-preset',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      let updatedCount = 0;

      await db.transaction(async (tx) => {
        for (const staple of MASALA_DABBA_STAPLES) {
          const existing = await tx.queryOne<PantryItemRow>(
            'SELECT * FROM pantry_items WHERE household_id = ? AND normalized_name = ?',
            [householdId, staple.normalized_name]
          );
          if (existing) {
            if (existing.status !== 'plenty' || existing.is_masala_staple !== 1) {
              await tx.run(
                `UPDATE pantry_items
                 SET status = 'plenty',
                     is_masala_staple = 1,
                     use_soon = 0,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ? AND household_id = ?`,
                [existing.id, householdId]
              );
              updatedCount += 1;
            }
          } else {
            await tx.run(
              `INSERT INTO pantry_items (
                 household_id, name, normalized_name, search_name, category, shop_bucket, status,
                 quantity_label, is_perishable, use_soon, is_masala_staple,
                 estimated_inr, default_pack
               ) VALUES (?, ?, ?, ?, ?, ?, 'plenty', ?, 0, 0, 1, ?, ?)`,
              [
                householdId,
                staple.name,
                staple.normalized_name,
                deriveSearchName(staple.name),
                staple.category,
                staple.shop_bucket,
                staple.default_pack,
                staple.estimated_inr,
                staple.default_pack,
              ]
            );
            updatedCount += 1;
          }
        }
      });

      const stapleRows = await db.queryAll<PantryItemRow>(
        'SELECT * FROM pantry_items WHERE household_id = ? AND is_masala_staple = 1 ORDER BY id ASC',
        [householdId]
      );

      res.json({
        updatedCount,
        items: stapleRows.map(mapPantryRow),
      });
    })
  );

  router.patch(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid pantry item ID' });
        return;
      }

      const parsed = patchPantrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
        return;
      }

      const existing = await db.queryOne<PantryItemRow>(
        'SELECT * FROM pantry_items WHERE id = ? AND household_id = ?',
        [id, householdId]
      );

      if (!existing) {
        res.status(404).json({ error: 'Pantry item not found' });
        return;
      }

      const data = parsed.data;
      const nextStatus = data.status ?? existing.status;
      const nextUseSoon =
        data.use_soon !== undefined
          ? Number(data.use_soon)
          : nextStatus === 'out'
            ? 0
            : existing.use_soon;

      await db.run(
        `UPDATE pantry_items
         SET status = ?,
             quantity_label = ?,
             use_soon = ?,
             is_perishable = ?,
             category = ?,
             shop_bucket = ?,
             estimated_inr = ?,
             default_pack = ?,
             brand = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND household_id = ?`,
        [
          nextStatus,
          data.quantity_label ?? existing.quantity_label,
          nextUseSoon,
          data.is_perishable !== undefined ? Number(data.is_perishable) : existing.is_perishable,
          data.category ?? existing.category,
          data.shop_bucket ?? existing.shop_bucket,
          data.estimated_inr ?? existing.estimated_inr,
          data.default_pack ?? existing.default_pack,
          data.brand !== undefined ? data.brand : (existing.brand ?? ''),
          id,
          householdId,
        ]
      );

      const updated = await db.queryOne<PantryItemRow>(
        'SELECT * FROM pantry_items WHERE id = ? AND household_id = ?',
        [id, householdId]
      );

      res.json({ item: mapPantryRow(updated!) });
    })
  );

  router.delete(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid pantry item ID' });
        return;
      }

      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM pantry_items WHERE id = ? AND household_id = ?',
        [id, householdId]
      );

      if (!existing) {
        res.status(404).json({ error: 'Pantry item not found' });
        return;
      }

      await db.run('DELETE FROM pantry_items WHERE id = ? AND household_id = ?', [
        id,
        householdId,
      ]);
      res.json({ deleted: true, id });
    })
  );

  return router;
}
