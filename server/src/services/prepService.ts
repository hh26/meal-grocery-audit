import type { DbClient } from '../db/dbClient.js';
import {
  mapPantryRow,
  mapPrepTaskRow,
  mapRecipeRow,
  type PantryItemRow,
  type PrepTaskRow,
  type RecipeRow,
} from '../db/mappers.js';
import { DAYS_OF_WEEK, normalizeName, type DayOfWeek, type PantryItem, type PrepCategory, type PrepTask } from '../types.js';

interface DraftPrepTask {
  title: string;
  category: PrepCategory;
  lead_time: string;
  storage_note: string;
  linked_recipes: Set<string>;
}

const CATEGORY_ORDER_SQL = `
  CASE category
    WHEN 'Soaking' THEN 1
    WHEN 'Batter' THEN 2
    WHEN 'Gravy Base' THEN 3
    WHEN 'Chutney & Paste' THEN 4
    WHEN 'Chopping' THEN 5
    ELSE 6
  END
`;

function buildPantryFallbackTasks(pantryItems: PantryItem[]): Array<{
  title: string;
  category: PrepCategory;
  lead_time: string;
  storage_note: string;
  linked_recipes: string[];
}> {
  const byNorm = new Map(pantryItems.map((i) => [i.normalized_name, i]));
  const suggestions: Array<{
    title: string;
    category: PrepCategory;
    lead_time: string;
    storage_note: string;
    linked_recipes: string[];
  }> = [];

  const palak = byNorm.get('palak');
  const dhania = byNorm.get('dhania');
  const pudina = byNorm.get('pudina');
  const pyaz = byNorm.get('pyaz');
  const tamatar = byNorm.get('tamatar');
  const adrak = byNorm.get('adrak');
  const lehsun = byNorm.get('lehsun');
  const toorDal = byNorm.get('toor dal');
  const moongDal = byNorm.get('moong dal');
  const rajma = byNorm.get('rajma');
  const kabuliChana = byNorm.get('kabuli chana');
  const atta = byNorm.get('whole wheat atta');

  if (palak && palak.status !== 'out' && palak.use_soon) {
    suggestions.push({
      title: 'Wash, blanch & puree Palak batch',
      category: 'Gravy Base',
      lead_time: 'Today (use soon)',
      storage_note: 'Refrigerate puree airtight 2 days or freeze in cubes',
      linked_recipes: ['Homestyle Palak Paneer', 'Lasooni Aloo Palak'],
    });
  }

  if ((dhania && dhania.status !== 'out' && dhania.use_soon) || (pudina && pudina.status !== 'out')) {
    suggestions.push({
      title: 'Blend Fresh Dhania-Pudina Green Chutney',
      category: 'Chutney & Paste',
      lead_time: 'Today (saves herbs)',
      storage_note: 'Keeps 4 days chilled in glass jar with lemon juice',
      linked_recipes: ['Weekday Chaat & Sandwiches'],
    });
  }

  if (pyaz?.status === 'plenty' && tamatar?.status === 'plenty') {
    suggestions.push({
      title: 'Onion-Tomato Bhuna Masala Base',
      category: 'Gravy Base',
      lead_time: 'Weekend / 2 days ahead',
      storage_note: 'Keeps 4 days in fridge or 3 weeks frozen',
      linked_recipes: ['Dhaba Dal Tadka & Jeera Rice', 'Homestyle Palak Paneer'],
    });
  }

  if (rajma?.status === 'plenty' || kabuliChana?.status === 'plenty') {
    suggestions.push({
      title: 'Soak Rajma / Kabuli Chana overnight',
      category: 'Soaking',
      lead_time: 'Night before (8 hours)',
      storage_note: 'Drain soaking water before pressure cooking',
      linked_recipes: ['Punjabi Rajma Chawal', 'Amritsari Chole Masala Bowl'],
    });
  }

  if (adrak?.status === 'plenty' && lehsun?.status === 'plenty') {
    suggestions.push({
      title: 'Grind Fresh Ginger-Garlic Paste',
      category: 'Chutney & Paste',
      lead_time: 'Sunday prep',
      storage_note: 'Top with 1 tsp oil; keeps 10 days refrigerated',
      linked_recipes: ['Weekday Curries & Stir-Fries'],
    });
  }

  if (toorDal?.status === 'plenty' || moongDal?.status === 'plenty') {
    suggestions.push({
      title: 'Pre-soak Dal portion (20 mins prior)',
      category: 'Soaking',
      lead_time: '20 mins before cooking',
      storage_note: 'Reduces pressure-cooking time by 40%',
      linked_recipes: ['Dhaba Dal Tadka & Jeera Rice', 'Comfort Moong Dal Khichdi'],
    });
  }

  if (atta && atta.status !== 'out') {
    suggestions.push({
      title: 'Knead Whole Wheat Atta dough for 2 days',
      category: 'Chopping',
      lead_time: 'Morning / Night before',
      storage_note: 'Brush with oil and store airtight up to 48 hours',
      linked_recipes: ['Chatpata Jeera Aloo & Phulka'],
    });
  }

  return suggestions;
}

export async function getPrepTasks(
  db: DbClient,
  householdId = 'default-household',
): Promise<PrepTask[]> {
  const rows = await db.queryAll<PrepTaskRow>(
    `SELECT * FROM prep_tasks
     WHERE household_id = ?
     ORDER BY is_done ASC, ${CATEGORY_ORDER_SQL} ASC, id ASC`,
    [householdId],
  );
  return rows.map(mapPrepTaskRow);
}

function getCurrentIstDayOfWeek(): DayOfWeek {
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  const idx = (istNow.getUTCDay() + 6) % 7;
  return DAYS_OF_WEEK[idx] ?? 'Mon';
}

export async function generatePrepTasks(
  db: DbClient,
  householdId = 'default-household',
  options?: { fromDay?: DayOfWeek },
): Promise<PrepTask[]> {
  const existingRows = await db.queryAll<{ title: string; is_done: number }>(
    'SELECT title, is_done FROM prep_tasks WHERE household_id = ?',
    [householdId],
  );
  const doneByTitle = new Map<string, number>();
  for (const row of existingRows) {
    doneByTitle.set(normalizeName(row.title), row.is_done);
  }

  const allSlotLinks = await db.queryAll<{ recipe_id: number; day_of_week: string }>(
    `SELECT d.recipe_id AS recipe_id, s.day_of_week AS day_of_week
     FROM meal_plan_slot_dishes d
     JOIN meal_plan_slots s ON s.id = d.slot_id
     WHERE d.household_id = ? AND s.household_id = ?
       AND d.recipe_id IS NOT NULL AND d.is_cooked = 0 AND s.is_cooked = 0
     UNION
     SELECT recipe_id, day_of_week
     FROM meal_plan_slots
     WHERE household_id = ? AND recipe_id IS NOT NULL AND is_cooked = 0`,
    [householdId, householdId, householdId],
  );

  const fromDay = options?.fromDay ?? getCurrentIstDayOfWeek();
  const fromIdx = Math.max(0, DAYS_OF_WEEK.indexOf(fromDay));
  const remainingDays = new Set<string>(DAYS_OF_WEEK.slice(fromIdx));
  const remainingLinks = allSlotLinks.filter((l) => remainingDays.has(l.day_of_week));
  const slotLinks = remainingLinks.length > 0 ? remainingLinks : allSlotLinks;

  const daysByRecipeId = new Map<number, Set<string>>();
  for (const link of slotLinks) {
    const set = daysByRecipeId.get(link.recipe_id) ?? new Set<string>();
    set.add(link.day_of_week);
    daysByRecipeId.set(link.recipe_id, set);
  }

  const recipeIds = Array.from(daysByRecipeId.keys());
  let plannedRecipeRows: RecipeRow[] = [];
  if (recipeIds.length > 0) {
    const placeholders = recipeIds.map(() => '?').join(',');
    plannedRecipeRows = await db.queryAll<RecipeRow>(
      `SELECT * FROM recipes WHERE household_id = ? AND id IN (${placeholders})`,
      [householdId, ...recipeIds],
    );
  }

  const consolidated = new Map<string, DraftPrepTask>();

  const addDraft = (task: {
    title: string;
    category: PrepCategory;
    lead_time: string;
    storage_note: string;
    linked_recipes: string[];
  }) => {
    const key = normalizeName(task.title) || task.title.toLowerCase().trim();
    const existing = consolidated.get(key);
    if (existing) {
      for (const r of task.linked_recipes) {
        existing.linked_recipes.add(r);
      }
      return;
    }
    consolidated.set(key, {
      title: task.title,
      category: task.category,
      lead_time: task.lead_time,
      storage_note: task.storage_note,
      linked_recipes: new Set(task.linked_recipes),
    });
  };

  for (const rRow of plannedRecipeRows) {
    const recipe = mapRecipeRow(rRow);
    const plannedDays = Array.from(daysByRecipeId.get(recipe.id) ?? []);
    const daySuffix = plannedDays.length > 0 ? ` (${plannedDays.join(', ')})` : '';
    for (const pt of recipe.prep_tasks) {
      addDraft({
        title: pt.title,
        category: pt.category,
        lead_time: `${pt.leadTime}${daySuffix}`,
        storage_note: pt.storageNote,
        linked_recipes: [recipe.title],
      });
    }
  }

  if (plannedRecipeRows.length === 0) {
    const pantryRows = await db.queryAll<PantryItemRow>(
      'SELECT * FROM pantry_items WHERE household_id = ?',
      [householdId],
    );
    const pantryTasks = buildPantryFallbackTasks(pantryRows.map(mapPantryRow));
    for (const pt of pantryTasks) {
      addDraft(pt);
      if (consolidated.size >= 5) break;
    }
  }

  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM prep_tasks WHERE household_id = ?', [householdId]);

    for (const [key, task] of consolidated.entries()) {
      const preservedDone = doneByTitle.get(key) ?? 0;
      await tx.run(
        `INSERT INTO prep_tasks (
          household_id, title, category, lead_time, storage_note, linked_recipes, is_done
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          householdId,
          task.title,
          task.category,
          task.lead_time,
          task.storage_note,
          JSON.stringify(Array.from(task.linked_recipes)),
          preservedDone,
        ],
      );
    }
  });

  return getPrepTasks(db, householdId);
}

export async function updatePrepTask(
  db: DbClient,
  id: number,
  isDone: boolean,
  householdId = 'default-household',
): Promise<PrepTask | null> {
  const existing = await db.queryOne<PrepTaskRow>(
    'SELECT * FROM prep_tasks WHERE id = ? AND household_id = ?',
    [id, householdId],
  );
  if (!existing) return null;

  await db.run(
    'UPDATE prep_tasks SET is_done = ? WHERE id = ? AND household_id = ?',
    [Number(isDone), id, householdId],
  );
  const updated = await db.queryOne<PrepTaskRow>(
    'SELECT * FROM prep_tasks WHERE id = ? AND household_id = ?',
    [id, householdId],
  );
  return updated ? mapPrepTaskRow(updated) : null;
}

export async function clearCompletedPrepTasks(
  db: DbClient,
  householdId = 'default-household',
): Promise<number> {
  const result = await db.run(
    'DELETE FROM prep_tasks WHERE household_id = ? AND is_done = 1',
    [householdId],
  );
  return result.changes ?? 0;
}
