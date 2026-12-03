import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  DishNotFoundError,
  RecipeNotFoundError,
  addDishToMealPlanSlot,
  generateMealPlan,
  getMealPlan,
  removeDishFromMealPlanSlot,
  updateMealPlanDish,
  updateMealPlanSlot,
} from '../services/mealPlanService.js';
import { DAYS_OF_WEEK, MEAL_TYPES } from '../types.js';
import { asyncRoute } from '../utils/asyncRoute.js';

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

const addDishSchema = z.object({
  day_of_week: z.enum(DAYS_OF_WEEK),
  meal_type: z.enum(MEAL_TYPES),
  recipe_id: z.number().int().positive().nullable().optional(),
  custom_title: z.string().trim().max(120).nullable().optional(),
});

const patchDishSchema = z.object({
  recipe_id: z.number().int().positive().nullable().optional(),
  custom_title: z.string().trim().max(120).nullable().optional(),
  is_cooked: z.boolean().optional(),
});

export function createMealPlanRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const slots = await getMealPlan(db, householdId);
      res.json({ slots });
    })
  );

  router.post(
    '/generate',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = generatePlanSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid generate payload', details: parsed.error.flatten() });
        return;
      }

      const slots = await generateMealPlan(db, householdId, {
        respectLocked: parsed.data.respectLocked,
        days: parsed.data.days,
        mealTypes: parsed.data.mealTypes,
      });
      res.json({ slots });
    })
  );

  router.patch(
    '/slot',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = patchSlotSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid meal plan slot payload', details: parsed.error.flatten() });
        return;
      }

      try {
        const slot = await updateMealPlanSlot(db, householdId, parsed.data);
        res.json({ slot });
      } catch (err) {
        if (err instanceof RecipeNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        throw err;
      }
    })
  );

  router.post(
    '/slot/dishes',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = addDishSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid dish payload', details: parsed.error.flatten() });
        return;
      }

      try {
        const slot = await addDishToMealPlanSlot(db, householdId, parsed.data);
        res.status(201).json({ slot });
      } catch (err) {
        if (err instanceof RecipeNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        throw err;
      }
    })
  );

  router.patch(
    '/dish/:dishId',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const dishId = Number(req.params.dishId);
      if (!Number.isInteger(dishId) || dishId <= 0) {
        res.status(400).json({ error: 'Invalid dish id' });
        return;
      }
      const parsed = patchDishSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid dish update payload', details: parsed.error.flatten() });
        return;
      }

      try {
        const slot = await updateMealPlanDish(db, householdId, dishId, parsed.data);
        res.json({ slot });
      } catch (err) {
        if (err instanceof DishNotFoundError || err instanceof RecipeNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        throw err;
      }
    })
  );

  router.delete(
    '/dish/:dishId',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const dishId = Number(req.params.dishId);
      if (!Number.isInteger(dishId) || dishId <= 0) {
        res.status(400).json({ error: 'Invalid dish id' });
        return;
      }

      try {
        const slot = await removeDishFromMealPlanSlot(db, householdId, dishId);
        res.json({ slot });
      } catch (err) {
        if (err instanceof DishNotFoundError) {
          res.status(404).json({ error: err.message });
          return;
        }
        throw err;
      }
    })
  );

  return router;
}
