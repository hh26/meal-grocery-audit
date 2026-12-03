import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  getRecipeSuggestionById,
  markRecipeCooked,
  scoreRecipes,
} from '../services/pantryMatchService.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const cookedBodySchema = z
  .object({
    markLowIds: z.array(z.number().int().positive()).optional(),
    markOutIds: z.array(z.number().int().positive()).optional(),
  })
  .optional()
  .default({});

const suggestionsQuerySchema = z.object({
  filter: z.enum(['all', 'ready', 'almost']).optional().default('all'),
  cuisine: z.string().optional(),
  mealType: z.string().optional(),
  maxMinutes: z
    .string()
    .optional()
    .transform((val) => {
      if (!val || val.trim() === '') return undefined;
      const num = Number(val);
      return Number.isFinite(num) && num > 0 ? num : NaN;
    })
    .refine((val) => val === undefined || !Number.isNaN(val), {
      message: 'maxMinutes must be a positive number',
    }),
  search: z.string().optional(),
  respectProfile: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const ingredientSchema = z.object({
  name: z.string().trim().min(1),
  normalizedName: z.string().trim().optional().default(''),
  amount: z.number().nonnegative().optional().default(0),
  unit: z.string().trim().optional().default(''),
  metricAmount: z.number().nonnegative().optional().default(0),
  metricUnit: z.string().trim().optional().default(''),
  optional: z.boolean().optional().default(false),
  swapTip: z.string().trim().optional().default(''),
  category: z.string().trim().optional().default('Kirana & Grains'),
  shopBucket: z
    .enum(['Sabzi Mandi', 'Kirana', 'Dairy', 'Quick-Commerce'])
    .optional()
    .default('Kirana'),
  packSize: z.string().trim().optional().default(''),
  estimatedInr: z.number().nonnegative().optional().default(40),
});

const stepSchema = z.object({
  order: z.number().int().positive(),
  instruction: z.string().trim().min(1),
  timerSeconds: z.number().int().nonnegative().optional().default(0),
  timerLabel: z.string().trim().optional().default(''),
});

const prepTaskSchema = z.object({
  title: z.string().trim().min(1),
  category: z.string().trim().optional().default('Chopping'),
  leadTime: z.string().trim().optional().default('Morning prep'),
  storageNote: z.string().trim().optional().default('Use within 24 hours'),
});

const createRecipeSchema = z.object({
  title: z.string().trim().min(1, 'Recipe title is required').max(120),
  cuisine: z.string().trim().optional().default('North Indian'),
  meal_types: z.array(z.string()).optional().default(['dinner']),
  dietary_tags: z.array(z.string()).optional().default(['Vegetarian']),
  appliances_needed: z.array(z.string()).optional().default(['Kadai / Tawa']),
  prep_minutes: z.number().int().nonnegative().optional().default(10),
  cook_minutes: z.number().int().nonnegative().optional().default(20),
  servings: z.number().int().min(1).max(20).optional().default(2),
  protein_grams: z.number().nonnegative().optional().default(0),
  calories: z.number().nonnegative().optional().default(0),
  dish_role: z.enum(['main', 'side']).optional().default('main'),
  ingredients: z.array(ingredientSchema).optional().default([]),
  steps: z.array(stepSchema).optional().default([]),
  prep_tasks: z.array(prepTaskSchema).optional().default([]),
});

const bulkRecipeItemSchema = z.object({
  title: z.string().trim().min(2, 'Recipe title must be at least 2 characters').max(120),
  cuisine: z.string().trim().min(1, 'Cuisine is required').max(60).default('South Indian'),
  meal_types: z
    .array(z.enum(['breakfast', 'lunch', 'dinner', 'snack']))
    .min(1, 'At least 1 meal type is required'),
  dietary_tags: z.array(z.string().trim().min(1)).max(10).optional().default(['Vegetarian']),
  appliances_needed: z.array(z.string().trim().min(1)).max(10).optional().default(['Gas Stove']),
  prep_minutes: z.number().int().min(0).max(360).optional().default(10),
  cook_minutes: z.number().int().min(0).max(360).optional().default(20),
  servings: z.number().int().min(1).max(20).optional().default(2),
  protein_grams: z.number().min(0).max(300).optional().default(0),
  calories: z.number().min(0).max(5000).optional().default(0),
  ingredients: z
    .array(ingredientSchema)
    .min(1, 'At least 1 ingredient is required')
    .refine(
      (ings) => {
        const seen = new Set<string>();
        for (const i of ings) {
          const key = (i.normalizedName || i.name).trim().toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
        }
        return true;
      },
      { message: 'Duplicate ingredients within the same recipe are not allowed' }
    ),
  steps: z
    .array(
      z.object({
        order: z.number().int().positive(),
        instruction: z.string().trim().min(3, 'Step instruction must be at least 3 characters').max(1000),
        timerSeconds: z.number().int().min(0).max(14400).optional().default(0),
        timerLabel: z.string().trim().max(80).optional().default(''),
      })
    )
    .min(1, 'At least 1 cooking step is required'),
  prep_tasks: z.array(prepTaskSchema).optional().default([]),
});

const bulkRecipesRequestSchema = z.object({
  recipes: z
    .array(z.unknown())
    .min(1, 'Provide at least 1 recipe to upload')
    .max(100, 'Maximum 100 recipes per bulk upload'),
  mode: z.enum(['skip_duplicates', 'strict']).optional().default('skip_duplicates'),
});

const bulkDeleteRecipesSchema = z.object({
  ids: z
    .array(z.coerce.number().int().positive())
    .min(1, 'Select at least 1 recipe to delete')
    .max(200, 'Maximum 200 recipes per bulk delete'),
});

function titleToSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${base}-custom-${suffix}`;
}

export function createRecipesRouter(db: DbClient): Router {
  const router = Router();

  router.post(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = createRecipeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recipe payload', details: parsed.error.flatten() });
        return;
      }

      const d = parsed.data;
      const slug = titleToSlug(d.title);

      const inserted = await db.queryOne<{ id: number }>(
        `INSERT INTO recipes (
           household_id, slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
           prep_minutes, cook_minutes, servings, protein_grams, calories, dish_role,
           ingredients_json, steps_json, prep_tasks_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id`,
        [
          householdId,
          slug,
          d.title,
          d.cuisine,
          JSON.stringify(d.meal_types),
          JSON.stringify(d.dietary_tags),
          JSON.stringify(d.appliances_needed),
          d.prep_minutes,
          d.cook_minutes,
          d.servings,
          d.protein_grams,
          d.calories,
          d.dish_role,
          JSON.stringify(d.ingredients),
          JSON.stringify(d.steps),
          JSON.stringify(d.prep_tasks),
        ]
      );

      const recipe = await getRecipeSuggestionById(db, inserted!.id, householdId);
      if (!recipe) {
        res.status(500).json({ error: 'Failed to retrieve created recipe' });
        return;
      }

      res.status(201).json({ recipe });
    })
  );

  router.post(
    '/bulk',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const outer = bulkRecipesRequestSchema.safeParse(req.body);
      if (!outer.success) {
        res.status(400).json({
          error: 'Invalid bulk recipe upload payload',
          details: outer.error.flatten(),
        });
        return;
      }

      const { recipes: rawRecipes, mode } = outer.data;
      const rowErrors: Array<{ row: number; name?: string; field?: string; message: string }> = [];
      const validRecipes: Array<z.infer<typeof bulkRecipeItemSchema>> = [];
      const seenTitles = new Map<string, number>();

      for (let idx = 0; idx < rawRecipes.length; idx++) {
        const raw = rawRecipes[idx];
        const rowNum = idx + 1;
        const rawTitle =
          raw && typeof raw === 'object' && 'title' in raw
            ? String((raw as { title?: unknown }).title ?? '')
            : undefined;
        const parsed = bulkRecipeItemSchema.safeParse(raw);
        if (!parsed.success) {
          const firstIssue = parsed.error.issues[0];
          rowErrors.push({
            row: rowNum,
            name: rawTitle,
            field: firstIssue?.path.join('.') || undefined,
            message: firstIssue?.message || 'Invalid recipe',
          });
          continue;
        }

        const titleKey = parsed.data.title.trim().toLowerCase();
        const prevRow = seenTitles.get(titleKey);
        if (prevRow !== undefined) {
          rowErrors.push({
            row: rowNum,
            name: parsed.data.title,
            field: 'title',
            message: `Duplicate recipe title in upload batch (matches row ${prevRow})`,
          });
          continue;
        }

        if (mode === 'strict') {
          const existing = await db.queryOne<{ id: number }>(
            'SELECT id FROM recipes WHERE household_id = ? AND LOWER(title) = LOWER(?)',
            [householdId, parsed.data.title]
          );
          if (existing) {
            rowErrors.push({
              row: rowNum,
              name: parsed.data.title,
              field: 'title',
              message: 'Recipe with this title already exists',
            });
            continue;
          }
        }

        seenTitles.set(titleKey, rowNum);
        validRecipes.push(parsed.data);
      }

      if (rowErrors.length > 0) {
        res.status(400).json({
          error: `Validation failed on ${rowErrors.length} recipe(s)`,
          rowErrors,
        });
        return;
      }

      let createdCount = 0;
      let skippedCount = 0;
      const skippedTitles: string[] = [];
      const createdIds: number[] = [];

      await db.transaction(async (tx) => {
        for (const d of validRecipes) {
          const existing = await tx.queryOne<{ id: number }>(
            'SELECT id FROM recipes WHERE household_id = ? AND LOWER(title) = LOWER(?)',
            [householdId, d.title]
          );
          if (existing) {
            skippedCount += 1;
            skippedTitles.push(d.title);
            continue;
          }

          const slug = titleToSlug(d.title);
          const normalizedIngredients = d.ingredients.map((ing) => ({
            ...ing,
            normalizedName: (ing.normalizedName || ing.name).trim().toLowerCase(),
          }));
          const inserted = await tx.queryOne<{ id: number }>(
            `INSERT INTO recipes (
               household_id, slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
               prep_minutes, cook_minutes, servings, protein_grams, calories,
               ingredients_json, steps_json, prep_tasks_json
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             RETURNING id`,
            [
              householdId,
              slug,
              d.title,
              d.cuisine,
              JSON.stringify(d.meal_types),
              JSON.stringify(d.dietary_tags),
              JSON.stringify(d.appliances_needed),
              d.prep_minutes,
              d.cook_minutes,
              d.servings,
              d.protein_grams,
              d.calories,
              JSON.stringify(normalizedIngredients),
              JSON.stringify(d.steps),
              JSON.stringify(d.prep_tasks),
            ]
          );
          createdCount += 1;
          createdIds.push(inserted!.id);
        }
      });

      const recipes = [];
      for (const id of createdIds) {
        const recipe = await getRecipeSuggestionById(db, id, householdId);
        if (recipe) recipes.push(recipe);
      }

      res.status(createdCount > 0 ? 201 : 200).json({
        createdCount,
        skippedCount,
        skippedTitles,
        recipes,
      });
    })
  );

  router.post(
    '/bulk-delete',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = bulkDeleteRecipesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid bulk delete payload',
          details: parsed.error.flatten(),
        });
        return;
      }

      const uniqueIds = Array.from(new Set(parsed.data.ids));
      const placeholders = uniqueIds.map(() => '?').join(',');

      const deletedCount = await db.transaction(async (tx) => {
        await tx.run(
          `UPDATE meal_plan_slots
           SET recipe_id = NULL, is_locked = 0, is_cooked = 0
           WHERE household_id = ? AND recipe_id IN (${placeholders})`,
          [householdId, ...uniqueIds]
        );
        await tx.run(
          `DELETE FROM meal_plan_slot_dishes
           WHERE household_id = ? AND recipe_id IN (${placeholders})`,
          [householdId, ...uniqueIds]
        );
        const result = await tx.run(
          `DELETE FROM recipes WHERE household_id = ? AND id IN (${placeholders})`,
          [householdId, ...uniqueIds]
        );
        return result.changes;
      });

      res.json({ deletedCount });
    })
  );

  router.get(
    '/suggestions',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = suggestionsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
        return;
      }

      const { filter, cuisine, mealType, maxMinutes, search, respectProfile } = parsed.data;

      const suggestions = await scoreRecipes(
        db,
        {
          filter,
          cuisine,
          mealType,
          maxMinutes,
          search,
          respectProfile,
        },
        householdId
      );

      res.json({ suggestions });
    })
  );

  router.get(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid recipe ID' });
        return;
      }

      const recipe = await getRecipeSuggestionById(db, id, householdId);
      if (!recipe) {
        res.status(404).json({ error: 'Recipe not found' });
        return;
      }

      res.json({ recipe });
    })
  );

  router.put(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid recipe ID' });
        return;
      }

      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM recipes WHERE id = ? AND household_id = ?',
        [id, householdId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Recipe not found' });
        return;
      }

      const parsed = createRecipeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recipe payload', details: parsed.error.flatten() });
        return;
      }

      const d = parsed.data;
      await db.run(
        `UPDATE recipes
         SET title = ?,
             cuisine = ?,
             meal_types = ?,
             dietary_tags = ?,
             appliances_needed = ?,
             prep_minutes = ?,
             cook_minutes = ?,
             servings = ?,
             protein_grams = ?,
             calories = ?,
             dish_role = ?,
             ingredients_json = ?,
             steps_json = ?,
             prep_tasks_json = ?
         WHERE id = ? AND household_id = ?`,
        [
          d.title,
          d.cuisine,
          JSON.stringify(d.meal_types),
          JSON.stringify(d.dietary_tags),
          JSON.stringify(d.appliances_needed),
          d.prep_minutes,
          d.cook_minutes,
          d.servings,
          d.protein_grams,
          d.calories,
          d.dish_role,
          JSON.stringify(d.ingredients),
          JSON.stringify(d.steps),
          JSON.stringify(d.prep_tasks),
          id,
          householdId,
        ]
      );

      const updated = await getRecipeSuggestionById(db, id, householdId);
      if (!updated) {
        res.status(500).json({ error: 'Failed to retrieve updated recipe' });
        return;
      }

      res.json({ recipe: updated });
    })
  );

  router.delete(
    '/:id',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid recipe ID' });
        return;
      }

      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM recipes WHERE id = ? AND household_id = ?',
        [id, householdId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Recipe not found' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.run(
          'UPDATE meal_plan_slots SET recipe_id = NULL, is_locked = 0, is_cooked = 0 WHERE recipe_id = ? AND household_id = ?',
          [id, householdId]
        );
        await tx.run(
          'DELETE FROM meal_plan_slot_dishes WHERE recipe_id = ? AND household_id = ?',
          [id, householdId]
        );
        await tx.run('DELETE FROM recipes WHERE id = ? AND household_id = ?', [
          id,
          householdId,
        ]);
      });

      res.json({ deleted: true, id });
    })
  );

  router.post(
    '/:id/cooked',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid recipe ID' });
        return;
      }

      const parsed = cookedBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid cooked payload', details: parsed.error.flatten() });
        return;
      }

      const updatedPantry = await markRecipeCooked(db, id, parsed.data, householdId);
      if (updatedPantry === null) {
        res.status(404).json({ error: 'Recipe not found' });
        return;
      }

      res.json({ updatedPantry });
    })
  );

  router.patch(
    '/:id/favorite',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid recipe ID' });
        return;
      }

      const existing = await db.queryOne<{ id: number; is_favorite: number }>(
        'SELECT id, is_favorite FROM recipes WHERE id = ? AND household_id = ?',
        [id, householdId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Recipe not found' });
        return;
      }

      const bodyFav =
        typeof (req.body as { is_favorite?: unknown })?.is_favorite === 'boolean'
          ? Number((req.body as { is_favorite: boolean }).is_favorite)
          : existing.is_favorite === 1
            ? 0
            : 1;

      await db.run('UPDATE recipes SET is_favorite = ? WHERE id = ? AND household_id = ?', [
        bodyFav,
        id,
        householdId,
      ]);
      const updated = await getRecipeSuggestionById(db, id, householdId);
      res.json({ recipe: updated, is_favorite: Boolean(bodyFav) });
    })
  );

  return router;
}
