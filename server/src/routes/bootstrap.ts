import { Router } from 'express';
import type { DbClient } from '../db/dbClient.js';
import { mapPantryRow, type PantryItemRow } from '../db/mappers.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { getMealPlan, getProfile } from '../services/mealPlanService.js';
import { scoreRecipes } from '../services/pantryMatchService.js';
import { getPrepTasks } from '../services/prepService.js';
import { getReminderSettings } from '../services/reminderService.js';
import { getSettingsStatus } from '../services/settingsService.js';
import { getChecklist } from '../services/shopSyncService.js';
import { getTasks } from '../services/tasksService.js';
import type { PantrySummary } from '../types.js';
import { asyncRoute } from '../utils/asyncRoute.js';

function summarizePantry(items: ReturnType<typeof mapPantryRow>[]): PantrySummary {
  let plenty = 0;
  let low = 0;
  let out = 0;
  let useSoon = 0;
  for (const i of items) {
    if (i.status === 'plenty') plenty += 1;
    else if (i.status === 'low') low += 1;
    else out += 1;
    if (i.use_soon && i.status !== 'out') useSoon += 1;
  }
  return { total: items.length, plenty, low, out, useSoon };
}

export function createBootstrapRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const authReq = req as AuthenticatedRequest;
      const userId = authReq.user!.id;
      const householdId = authReq.householdId!;

      const [
        households,
        pantryRows,
        suggestions,
        profile,
        mealPlan,
        checklist,
        prep,
        tasks,
        reminderSettings,
        settings,
      ] = await Promise.all([
        db.queryAll<{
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
        ),
        db.queryAll<PantryItemRow>(
          `SELECT * FROM pantry_items
           WHERE household_id = ?
           ORDER BY
             use_soon DESC,
             CASE status WHEN 'plenty' THEN 1 WHEN 'low' THEN 2 ELSE 3 END ASC,
             name ASC`,
          [householdId],
        ),
        scoreRecipes(db, { filter: 'all' }, householdId),
        getProfile(db, householdId),
        getMealPlan(db, householdId),
        getChecklist(db, householdId),
        getPrepTasks(db, householdId),
        getTasks(db, householdId),
        getReminderSettings(db, householdId),
        getSettingsStatus(db, householdId),
      ]);

      const pantryItems = pantryRows.map(mapPantryRow);

      res.json({
        activeHouseholdId: householdId,
        households,
        pantry: {
          items: pantryItems,
          summary: summarizePantry(pantryItems),
        },
        suggestions,
        profile,
        mealPlan,
        checklist,
        prep,
        tasks,
        reminderSettings,
        settings,
      });
    }),
  );

  return router;
}
