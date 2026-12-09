import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { getProfile, updateProfile } from '../services/mealPlanService.js';
import { DAYS_OF_WEEK } from '../types.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const updateProfileSchema = z.object({
  servings: z.number().int().min(1).max(12).optional(),
  cooking_days: z.array(z.enum(DAYS_OF_WEEK)).optional(),
  priorities: z.array(z.string().trim().min(1).max(60)).optional(),
  appliances: z.array(z.string().trim().min(1).max(60)).optional(),
  dietary: z.array(z.string().trim().min(1).max(60)).optional(),
  dislikes: z.array(z.string().trim().min(1).max(60)).optional(),
  cuisines: z.array(z.string().trim().min(1).max(60)).optional(),
  quick_cook_days: z.array(z.enum(DAYS_OF_WEEK)).optional(),
  onboarding_completed: z.boolean().optional(),
});

export function createProfileRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const profile = await getProfile(db, householdId);
      res.json({ profile });
    })
  );

  router.put(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid profile payload', details: parsed.error.flatten() });
        return;
      }

      const profile = await updateProfile(db, householdId, parsed.data);
      res.json({ profile });
    })
  );

  return router;
}
