import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { DAYS_OF_WEEK } from '../types.js';
import { getProfile, updateProfile } from '../services/mealPlanService.js';

const updateProfileSchema = z.object({
  servings: z.number().int().min(1).max(12).optional(),
  cooking_days: z.array(z.enum(DAYS_OF_WEEK)).optional(),
  priorities: z.array(z.string().trim().min(1).max(60)).optional(),
  appliances: z.array(z.string().trim().min(1).max(60)).optional(),
  dietary: z.array(z.string().trim().min(1).max(60)).optional(),
  dislikes: z.array(z.string().trim().min(1).max(60)).optional(),
  cuisines: z.array(z.string().trim().min(1).max(60)).optional(),
  onboarding_completed: z.boolean().optional(),
});

export function createProfileRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const profile = getProfile(db);
    res.json({ profile });
  });

  router.put('/', (req, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile payload', details: parsed.error.flatten() });
      return;
    }

    const profile = updateProfile(db, parsed.data);
    res.json({ profile });
  });

  return router;
}
