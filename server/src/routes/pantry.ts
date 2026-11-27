import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { mapPantryRow, type PantryItemRow } from '../db/mappers.js';
import { MASALA_DABBA_STAPLES } from '../db/seed.js';
import {
  PANTRY_CATEGORIES,
  PANTRY_STATUSES,
  SHOP_BUCKETS,
  normalizeName,
  type PantrySummary,
} from '../types.js';

const createPantrySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  category: z.enum(PANTRY_CATEGORIES),
  shop_bucket: z.enum(SHOP_BUCKETS),
  status: z.enum(PANTRY_STATUSES).optional().default('plenty'),
  quantity_label: z.string().trim().max(80).optional().default(''),
  is_perishable: z.boolean().optional().default(false),
  use_soon: z.boolean().optional().default(false),
  estimated_inr: z.number().int().min(0).max(50000).optional().default(40),
  default_pack: z.string().trim().min(1).max(60).optional().default('250g'),
});

const bulkPantryRequestSchema = z.object({
  items: z
    .array(z.unknown())
    .min(1, 'Provide at least 1 ingredient to upload')
    .max(200, 'Maximum 200 ingredients per bulk upload'),
  mode: z.enum(['upsert', 'skip_duplicates', 'strict']).optional().default('upsert'),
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
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const listQuerySchema = z.object({
  category: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
});

function computeSummary(db: DatabaseSync): PantrySummary {
  const row = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'plenty' THEN 1 ELSE 0 END), 0) AS plenty,
        COALESCE(SUM(CASE WHEN status = 'low' THEN 1 ELSE 0 END), 0) AS low,
        COALESCE(SUM(CASE WHEN status = 'out' THEN 1 ELSE 0 END), 0) AS out,
        COALESCE(SUM(CASE WHEN use_soon = 1 AND status != 'out' THEN 1 ELSE 0 END), 0) AS useSoon
      FROM pantry_items
    `)
    .get() as unknown as PantrySummary;

  return {
    total: Number(row.total),
    plenty: Number(row.plenty),
    low: Number(row.low),
    out: Number(row.out),
    useSoon: Number(row.useSoon),
  };
}

export function createPantryRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const parsedQuery = listQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({ error: 'Invalid query parameters', details: parsedQuery.error.flatten() });
      return;
    }

    const { category, search, status } = parsedQuery.data;
    const conditions: string[] = [];
    const params: (string | number)[] = [];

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

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT * FROM pantry_items
      ${whereClause}
      ORDER BY
        use_soon DESC,
        CASE status WHEN 'plenty' THEN 1 WHEN 'low' THEN 2 ELSE 3 END ASC,
        name ASC
    `;

    const rows = db.prepare(sql).all(...params) as unknown as PantryItemRow[];
    const items = rows.map(mapPantryRow);
    const summary = computeSummary(db);

    res.json({ items, summary });
  });

  router.post('/', (req, res) => {
    const parsed = createPantrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid pantry item payload', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const norm = normalizeName(data.name) || data.name.toLowerCase().trim();

    const existing = db
      .prepare('SELECT * FROM pantry_items WHERE normalized_name = ? OR LOWER(name) = LOWER(?)')
      .get(norm, data.name) as unknown as PantryItemRow | undefined;

    if (existing) {
      const useSoonValue = data.status === 'out' ? 0 : Number(data.use_soon);
      db.prepare(`
        UPDATE pantry_items
        SET category = ?,
            shop_bucket = ?,
            status = ?,
            quantity_label = ?,
            is_perishable = ?,
            use_soon = ?,
            estimated_inr = ?,
            default_pack = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        data.category,
        data.shop_bucket,
        data.status,
        data.quantity_label,
        Number(data.is_perishable),
        useSoonValue,
        data.estimated_inr,
        data.default_pack,
        existing.id
      );

      const updated = db
        .prepare('SELECT * FROM pantry_items WHERE id = ?')
        .get(existing.id) as unknown as PantryItemRow;
      res.status(200).json({ item: mapPantryRow(updated) });
      return;
    }

    const useSoonValue = data.status === 'out' ? 0 : Number(data.use_soon);
    const info = db
      .prepare(`
        INSERT INTO pantry_items (
          name, normalized_name, category, shop_bucket, status,
          quantity_label, is_perishable, use_soon, is_masala_staple,
          estimated_inr, default_pack
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `)
      .run(
        data.name,
        norm,
        data.category,
        data.shop_bucket,
        data.status,
        data.quantity_label,
        Number(data.is_perishable),
        useSoonValue,
        data.estimated_inr,
        data.default_pack
      );

    const created = db
      .prepare('SELECT * FROM pantry_items WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as unknown as PantryItemRow;

    res.status(201).json({ item: mapPantryRow(created) });
  });

  router.post('/bulk', (req, res) => {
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

    rawItems.forEach((raw, idx) => {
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
        return;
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
        return;
      }

      if (mode === 'strict') {
        const existing = db
          .prepare('SELECT id FROM pantry_items WHERE normalized_name = ? OR LOWER(name) = LOWER(?)')
          .get(norm, parsed.data.name) as { id: number } | undefined;
        if (existing) {
          rowErrors.push({
            row: rowNum,
            name: parsed.data.name,
            field: 'name',
            message: 'Ingredient already exists in pantry',
          });
          return;
        }
      }

      seenNorms.set(norm, rowNum);
      validRows.push({ row: rowNum, data: parsed.data, norm });
    });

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

    db.exec('BEGIN');
    try {
      const findExisting = db.prepare(
        'SELECT * FROM pantry_items WHERE normalized_name = ? OR LOWER(name) = LOWER(?)'
      );
      const updateStmt = db.prepare(`
        UPDATE pantry_items
        SET category = ?,
            shop_bucket = ?,
            status = ?,
            quantity_label = ?,
            is_perishable = ?,
            use_soon = ?,
            estimated_inr = ?,
            default_pack = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `);
      const insertStmt = db.prepare(`
        INSERT INTO pantry_items (
          name, normalized_name, category, shop_bucket, status,
          quantity_label, is_perishable, use_soon, is_masala_staple,
          estimated_inr, default_pack
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `);

      for (const { data, norm } of validRows) {
        const existing = findExisting.get(norm, data.name) as unknown as PantryItemRow | undefined;
        const useSoonValue = data.status === 'out' ? 0 : Number(data.use_soon);

        if (existing) {
          if (mode === 'skip_duplicates') {
            skippedCount += 1;
            continue;
          }
          updateStmt.run(
            data.category,
            data.shop_bucket,
            data.status,
            data.quantity_label,
            Number(data.is_perishable),
            useSoonValue,
            data.estimated_inr,
            data.default_pack,
            existing.id
          );
          updatedCount += 1;
          savedIds.push(existing.id);
        } else {
          const info = insertStmt.run(
            data.name,
            norm,
            data.category,
            data.shop_bucket,
            data.status,
            data.quantity_label,
            Number(data.is_perishable),
            useSoonValue,
            data.estimated_inr,
            data.default_pack
          );
          createdCount += 1;
          savedIds.push(Number(info.lastInsertRowid));
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const items = savedIds.map((id) => {
      const row = db
        .prepare('SELECT * FROM pantry_items WHERE id = ?')
        .get(id) as unknown as PantryItemRow;
      return mapPantryRow(row);
    });

    res.status(createdCount > 0 ? 201 : 200).json({
      createdCount,
      updatedCount,
      skippedCount,
      items,
    });
  });

  router.post('/masala-dabba-preset', (_req, res) => {
    let updatedCount = 0;

    db.exec('BEGIN');
    try {
      const findByNorm = db.prepare('SELECT * FROM pantry_items WHERE normalized_name = ?');
      const updateToPlenty = db.prepare(`
        UPDATE pantry_items
        SET status = 'plenty',
            is_masala_staple = 1,
            use_soon = 0,
            updated_at = datetime('now')
        WHERE id = ?
      `);
      const insertStaple = db.prepare(`
        INSERT INTO pantry_items (
          name, normalized_name, category, shop_bucket, status,
          quantity_label, is_perishable, use_soon, is_masala_staple,
          estimated_inr, default_pack
        ) VALUES (?, ?, ?, ?, 'plenty', ?, 0, 0, 1, ?, ?)
      `);

      for (const staple of MASALA_DABBA_STAPLES) {
        const existing = findByNorm.get(staple.normalized_name) as unknown as PantryItemRow | undefined;
        if (existing) {
          if (existing.status !== 'plenty' || existing.is_masala_staple !== 1) {
            updateToPlenty.run(existing.id);
            updatedCount += 1;
          }
        } else {
          insertStaple.run(
            staple.name,
            staple.normalized_name,
            staple.category,
            staple.shop_bucket,
            staple.default_pack,
            staple.estimated_inr,
            staple.default_pack
          );
          updatedCount += 1;
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const stapleRows = db
      .prepare('SELECT * FROM pantry_items WHERE is_masala_staple = 1 ORDER BY id ASC')
      .all() as unknown as PantryItemRow[];

    res.json({
      updatedCount,
      items: stapleRows.map(mapPantryRow),
    });
  });

  router.patch('/:id', (req, res) => {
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

    const existing = db
      .prepare('SELECT * FROM pantry_items WHERE id = ?')
      .get(id) as unknown as PantryItemRow | undefined;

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

    db.prepare(`
      UPDATE pantry_items
      SET status = ?,
          quantity_label = ?,
          use_soon = ?,
          is_perishable = ?,
          category = ?,
          shop_bucket = ?,
          estimated_inr = ?,
          default_pack = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      nextStatus,
      data.quantity_label ?? existing.quantity_label,
      nextUseSoon,
      data.is_perishable !== undefined ? Number(data.is_perishable) : existing.is_perishable,
      data.category ?? existing.category,
      data.shop_bucket ?? existing.shop_bucket,
      data.estimated_inr ?? existing.estimated_inr,
      data.default_pack ?? existing.default_pack,
      id
    );

    const updated = db
      .prepare('SELECT * FROM pantry_items WHERE id = ?')
      .get(id) as unknown as PantryItemRow;

    res.json({ item: mapPantryRow(updated) });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid pantry item ID' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM pantry_items WHERE id = ?')
      .get(id) as { id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Pantry item not found' });
      return;
    }

    db.prepare('DELETE FROM pantry_items WHERE id = ?').run(id);
    res.json({ deleted: true, id });
  });

  return router;
}
