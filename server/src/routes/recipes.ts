import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  getRecipeSuggestionById,
  markRecipeCooked,
  scoreRecipes,
} from '../services/pantryMatchService.js';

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

function titleToSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${base}-custom-${suffix}`;
}

export function createRecipesRouter(db: DatabaseSync): Router {
  const router = Router();

  router.post('/', (req, res) => {
    const parsed = createRecipeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recipe payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const slug = titleToSlug(d.title);

    const info = db
      .prepare(`
        INSERT INTO recipes (
          slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
          prep_minutes, cook_minutes, servings, protein_grams, calories,
          ingredients_json, steps_json, prep_tasks_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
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
        JSON.stringify(d.ingredients),
        JSON.stringify(d.steps),
        JSON.stringify(d.prep_tasks),
      );

    const id = Number(info.lastInsertRowid);
    const recipe = getRecipeSuggestionById(db, id);
    if (!recipe) {
      res.status(500).json({ error: 'Failed to retrieve created recipe' });
      return;
    }

    res.status(201).json({ recipe });
  });

  router.post('/bulk', (req, res) => {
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

    rawRecipes.forEach((raw, idx) => {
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
        return;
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
        return;
      }

      if (mode === 'strict') {
        const existing = db
          .prepare('SELECT id FROM recipes WHERE LOWER(title) = LOWER(?)')
          .get(parsed.data.title) as { id: number } | undefined;
        if (existing) {
          rowErrors.push({
            row: rowNum,
            name: parsed.data.title,
            field: 'title',
            message: 'Recipe with this title already exists',
          });
          return;
        }
      }

      seenTitles.set(titleKey, rowNum);
      validRecipes.push(parsed.data);
    });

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

    db.exec('BEGIN');
    try {
      const findExisting = db.prepare('SELECT id FROM recipes WHERE LOWER(title) = LOWER(?)');
      const insertStmt = db.prepare(`
        INSERT INTO recipes (
          slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
          prep_minutes, cook_minutes, servings, protein_grams, calories,
          ingredients_json, steps_json, prep_tasks_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const d of validRecipes) {
        const existing = findExisting.get(d.title) as { id: number } | undefined;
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
        const info = insertStmt.run(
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
          JSON.stringify(d.prep_tasks)
        );
        createdCount += 1;
        createdIds.push(Number(info.lastInsertRowid));
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const recipes = createdIds
      .map((id) => getRecipeSuggestionById(db, id))
      .filter((r): r is NonNullable<typeof r> => r !== null);

    res.status(createdCount > 0 ? 201 : 200).json({
      createdCount,
      skippedCount,
      skippedTitles,
      recipes,
    });
  });

  router.get('/suggestions', (req, res) => {
    const parsed = suggestionsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
      return;
    }

    const { filter, cuisine, mealType, maxMinutes, search, respectProfile } = parsed.data;

    const suggestions = scoreRecipes(db, {
      filter,
      cuisine,
      mealType,
      maxMinutes,
      search,
      respectProfile,
    });

    res.json({ suggestions });
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid recipe ID' });
      return;
    }

    const recipe = getRecipeSuggestionById(db, id);
    if (!recipe) {
      res.status(404).json({ error: 'Recipe not found' });
      return;
    }

    res.json({ recipe });
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid recipe ID' });
      return;
    }

    const existing = db.prepare('SELECT id FROM recipes WHERE id = ?').get(id) as
      | { id: number }
      | undefined;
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
    db.prepare(`
      UPDATE recipes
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
          ingredients_json = ?,
          steps_json = ?,
          prep_tasks_json = ?
      WHERE id = ?
    `).run(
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
      JSON.stringify(d.ingredients),
      JSON.stringify(d.steps),
      JSON.stringify(d.prep_tasks),
      id
    );

    const updated = getRecipeSuggestionById(db, id);
    if (!updated) {
      res.status(500).json({ error: 'Failed to retrieve updated recipe' });
      return;
    }

    res.json({ recipe: updated });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid recipe ID' });
      return;
    }

    const existing = db.prepare('SELECT id FROM recipes WHERE id = ?').get(id) as
      | { id: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Recipe not found' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE meal_plan_slots SET recipe_id = NULL, is_locked = 0, is_cooked = 0 WHERE recipe_id = ?').run(id);
      db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ deleted: true, id });
  });

  router.post('/:id/cooked', (req, res) => {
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

    const updatedPantry = markRecipeCooked(db, id, parsed.data);
    if (updatedPantry === null) {
      res.status(404).json({ error: 'Recipe not found' });
      return;
    }

    res.json({ updatedPantry });
  });

  return router;
}

