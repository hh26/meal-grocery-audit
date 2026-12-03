import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import { seedHouseholdData } from '../db/seed.js';
import { generateUniqueInviteCode, type AuthenticatedRequest } from '../middleware/auth.js';

const createHouseholdSchema = z.object({
  name: z.string().trim().min(2, 'Household name must be at least 2 characters').max(80),
});

const joinHouseholdSchema = z.object({
  invite_code: z.string().trim().min(4).max(20),
});

export function createHouseholdsRouter(db: DbClient): Router {
  const router = Router();

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const rows = await db.queryAll<{
      id: string;
      name: string;
      invite_code: string;
      role: 'owner' | 'member';
      joined_at: string;
    }>(
      `SELECT h.id, h.name, h.invite_code, hm.role, hm.joined_at
       FROM households h
       JOIN household_members hm ON hm.household_id = h.id
       WHERE hm.user_id = ?
       ORDER BY hm.joined_at ASC`,
      [userId],
    );

    res.json({
      activeHouseholdId: req.householdId,
      households: rows,
    });
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const parsed = createHouseholdSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid household name', details: parsed.error.flatten() });
      return;
    }

    const userId = req.user!.id;
    const newId = crypto.randomUUID();
    const inviteCode = await generateUniqueInviteCode(db);

    await db.transaction(async (tx) => {
      await tx.run(
        'INSERT INTO households (id, name, invite_code, created_by) VALUES (?, ?, ?, ?)',
        [newId, parsed.data.name, inviteCode, userId],
      );
      await tx.run(
        'INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, ?)',
        [newId, userId, 'owner'],
      );
    });

    await seedHouseholdData(db, newId);
    res.status(201).json({
      household: {
        id: newId,
        name: parsed.data.name,
        invite_code: inviteCode,
        role: 'owner',
      },
    });
  });

  router.post('/join', async (req: AuthenticatedRequest, res) => {
    const parsed = joinHouseholdSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invite code', details: parsed.error.flatten() });
      return;
    }

    const code = parsed.data.invite_code.toUpperCase();
    const household = await db.queryOne<{ id: string; name: string; invite_code: string }>(
      'SELECT id, name, invite_code FROM households WHERE invite_code = ?',
      [code],
    );
    if (!household) {
      res.status(404).json({ error: 'No household found with that invite code' });
      return;
    }

    const userId = req.user!.id;
    await db.run(
      `INSERT INTO household_members (household_id, user_id, role)
       VALUES (?, ?, 'member')
       ON CONFLICT (household_id, user_id) DO NOTHING`,
      [household.id, userId],
    );

    const member = await db.queryOne<{ role: 'owner' | 'member' }>(
      'SELECT role FROM household_members WHERE household_id = ? AND user_id = ?',
      [household.id, userId],
    );

    res.json({
      household: {
        ...household,
        role: member?.role ?? 'member',
      },
    });
  });

  router.post('/:id/rotate-invite', async (req: AuthenticatedRequest, res) => {
    const householdId = String(req.params.id);
    const userId = req.user!.id;

    const member = await db.queryOne<{ role: string }>(
      'SELECT role FROM household_members WHERE household_id = ? AND user_id = ?',
      [householdId, userId],
    );
    if (!member) {
      res.status(403).json({ error: 'You are not a member of this household' });
      return;
    }
    if (member.role !== 'owner') {
      res.status(403).json({ error: 'Only the household owner can rotate the invite code' });
      return;
    }

    const nextCode = await generateUniqueInviteCode(db);
    await db.run('UPDATE households SET invite_code = ? WHERE id = ?', [nextCode, householdId]);
    res.json({ id: householdId, invite_code: nextCode });
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res) => {
    const householdId = String(req.params.id);
    const userId = req.user!.id;

    const member = await db.queryOne<{ role: string }>(
      'SELECT role FROM household_members WHERE household_id = ? AND user_id = ?',
      [householdId, userId],
    );
    if (!member) {
      res.status(403).json({ error: 'You are not a member of this household' });
      return;
    }
    if (member.role !== 'owner') {
      res.status(403).json({ error: 'Only the household owner can delete a household' });
      return;
    }

    const countRow = await db.queryOne<{ cnt: number | string }>(
      'SELECT COUNT(*) AS cnt FROM household_members WHERE user_id = ?',
      [userId],
    );
    if (Number(countRow?.cnt ?? 0) <= 1) {
      res.status(400).json({ error: 'You cannot delete your only household' });
      return;
    }

    await db.transaction(async (tx) => {
      const tables = [
        'chat_history',
        'app_settings',
        'prep_tasks',
        'household_catalog',
        'shopping_checklist',
        'meal_plan_slot_dishes',
        'meal_plan_slots',
        'recipes',
        'pantry_items',
        'kitchen_profile',
      ];
      for (const tbl of tables) {
        await tx.run(`DELETE FROM ${tbl} WHERE household_id = ?`, [householdId]);
      }
      await tx.run('DELETE FROM households WHERE id = ?', [householdId]);
    });

    res.json({ deleted: true, id: householdId });
  });

  return router;
}
