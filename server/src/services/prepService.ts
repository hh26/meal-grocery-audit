import type { DatabaseSync } from 'node:sqlite';
import {
  mapPantryRow,
  mapPrepTaskRow,
  mapRecipeRow,
  type PantryItemRow,
  type PrepTaskRow,
  type RecipeRow,
} from '../db/mappers.js';
import { normalizeName, type PantryItem, type PrepCategory, type PrepTask } from '../types.js';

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

export function getPrepTasks(db: DatabaseSync): PrepTask[] {
  const rows = db
    .prepare(`
      SELECT * FROM prep_tasks
      ORDER BY is_done ASC, ${CATEGORY_ORDER_SQL} ASC, id ASC
    `)
    .all() as unknown as PrepTaskRow[];
  return rows.map(mapPrepTaskRow);
}

export function generatePrepTasks(db: DatabaseSync): PrepTask[] {
  const existingRows = db
    .prepare('SELECT title, is_done FROM prep_tasks')
    .all() as unknown as Array<{ title: string; is_done: number }>;
  const doneByTitle = new Map<string, number>();
  for (const row of existingRows) {
    doneByTitle.set(normalizeName(row.title), row.is_done);
  }

  const plannedRecipeRows = db
    .prepare(`
      SELECT DISTINCT r.*
      FROM meal_plan_slots m
      JOIN recipes r ON m.recipe_id = r.id
      WHERE m.recipe_id IS NOT NULL
    `)
    .all() as unknown as RecipeRow[];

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
    for (const pt of recipe.prep_tasks) {
      addDraft({
        title: pt.title,
        category: pt.category,
        lead_time: pt.leadTime,
        storage_note: pt.storageNote,
        linked_recipes: [recipe.title],
      });
    }
  }

  if (consolidated.size < 3) {
    const pantryRows = db
      .prepare('SELECT * FROM pantry_items')
      .all() as unknown as PantryItemRow[];
    const pantryTasks = buildPantryFallbackTasks(pantryRows.map(mapPantryRow));
    for (const pt of pantryTasks) {
      addDraft(pt);
      if (consolidated.size >= 5) break;
    }
  }

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM prep_tasks').run();

    const insertStmt = db.prepare(`
      INSERT INTO prep_tasks (
        title, category, lead_time, storage_note, linked_recipes, is_done
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (const [key, task] of consolidated.entries()) {
      const preservedDone = doneByTitle.get(key) ?? 0;
      insertStmt.run(
        task.title,
        task.category,
        task.lead_time,
        task.storage_note,
        JSON.stringify(Array.from(task.linked_recipes)),
        preservedDone
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getPrepTasks(db);
}

export function updatePrepTask(
  db: DatabaseSync,
  id: number,
  isDone: boolean
): PrepTask | null {
  const existing = db
    .prepare('SELECT * FROM prep_tasks WHERE id = ?')
    .get(id) as unknown as PrepTaskRow | undefined;
  if (!existing) return null;

  db.prepare('UPDATE prep_tasks SET is_done = ? WHERE id = ?').run(Number(isDone), id);
  const updated = db
    .prepare('SELECT * FROM prep_tasks WHERE id = ?')
    .get(id) as unknown as PrepTaskRow;
  return mapPrepTaskRow(updated);
}
