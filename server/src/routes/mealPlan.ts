import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { DAYS_OF_WEEK, MEAL_TYPES } from '../types.js';
import {
  RecipeNotFoundError,
  generateMealPlan,
  getMealPlan,
  updateMealPlanSlot,
} from '../services/mealPlanService.js';

const generatePlanSchema = z
  .object({
    respectLocked: z.boolean().optional().default(true),
    days: z.array(z.enum(DAYS_OF_WEEK)).optional(),
    mealTypes: z.array(z.enum(MEAL_TYPES)).optional(),
  })
  .optional()
  .default({ respectLocked: true });

const patchSlotSchema = z.object({
  day_of_week: z.enum(DAYS_OF_WEEK),
  meal_type: z.enum(MEAL_TYPES),
  recipe_id: z.number().int().positive().nullable().optional(),
  custom_title: z.string().trim().max(120).nullable().optional(),
  is_locked: z.boolean().optional(),
  is_cooked: z.boolean().optional(),
});

export function createMealPlanRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const slots = getMealPlan(db);
    res.json({ slots });
  });

  router.post('/generate', (req, res) => {
    const parsed = generatePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid generate payload', details: parsed.error.flatten() });
      return;
    }

    const slots = generateMealPlan(db, {
      respectLocked: parsed.data.respectLocked,
      days: parsed.data.days,
      mealTypes: parsed.data.mealTypes,
    });
    res.json({ slots });
  });

  router.patch('/slot', (req, res) => {
    const parsed = patchSlotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid meal plan slot payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const slot = updateMealPlanSlot(db, parsed.data);
      res.json({ slot });
    } catch (err) {
      if (err instanceof RecipeNotFoundError) {
        res.status(404).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  return router;
}
