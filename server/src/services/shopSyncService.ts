import type { DatabaseSync } from 'node:sqlite';
import {
  mapChecklistRow,
  mapPantryRow,
  mapRecipeRow,
  type ChecklistItemRow,
  type PantryItemRow,
  type RecipeRow,
} from '../db/mappers.js';
import {
  SHOP_BUCKETS,
  normalizeName,
  type ChecklistItem,
  type ChecklistItemType,
  type ChecklistResponse,
  type ChecklistSource,
  type ChecklistTotals,
  type PantryCategory,
  type ShopBucket,
} from '../types.js';
import { buildPantryLookup, findPantryMatch } from './pantryMatchService.js';
import { getShopLabels } from './settingsService.js';

export interface AddChecklistItemInput {
  ingredient_name: string;
  item_type?: ChecklistItemType;
  shop_bucket?: ShopBucket;
  pack_label?: string;
  estimated_inr?: number;
  source?: ChecklistSource;
}

export interface UpdateChecklistItemInput {
  is_checked?: boolean;
  item_type?: ChecklistItemType;
  pack_label?: string;
  shop_bucket?: ShopBucket;
  estimated_inr?: number;
}

const HOUSEHOLD_KEYWORDS = [
  'shampoo',
  'conditioner',
  'detergent',
  'surf',
  'ariel',
  'tide',
  'vim',
  'dishwash',
  'dish wash',
  'soap',
  'body wash',
  'face wash',
  'toothpaste',
  'toothbrush',
  'tissue',
  'toilet paper',
  'paper towel',
  'harpic',
  'phenyl',
  'floor cleaner',
  'glass cleaner',
  'garbage bag',
  'trash bag',
  'aluminium foil',
  'aluminum foil',
  'cling film',
  'sanitizer',
  'handwash',
  'hand wash',
  'bleach',
  'sponge',
  'scrubber',
  'mop',
  'mosquito',
  'fabric softener',
] as const;

export function inferChecklistItemType(name: string): ChecklistItemType {
  const lower = name.toLowerCase();
  return HOUSEHOLD_KEYWORDS.some((kw) => lower.includes(kw))
    ? 'household'
    : 'grocery';
}

const BUCKET_TO_CATEGORY: Record<ShopBucket, PantryCategory> = {
  'Sabzi Mandi': 'Sabzi & Herbs',
  Dairy: 'Dairy & Paneer',
  Kirana: 'Kirana & Grains',
  'Quick-Commerce': 'Proteins',
  Supermarket: 'Kirana & Grains',
};

function computeTotals(allItems: ChecklistItem[]): ChecklistTotals {
  const byBucket: ChecklistTotals['byBucket'] = {};
  for (const bucket of SHOP_BUCKETS) {
    byBucket[bucket] = { count: 0, inr: 0 };
  }

  let totalInr = 0;
  let remainingInr = 0;
  let checkedCount = 0;

  for (const item of allItems) {
    totalInr += item.estimated_inr;
    if (item.is_checked) {
      checkedCount += 1;
    } else {
      remainingInr += item.estimated_inr;
    }

    if (!byBucket[item.shop_bucket]) {
      byBucket[item.shop_bucket] = { count: 0, inr: 0 };
    }
    byBucket[item.shop_bucket].count += 1;
    byBucket[item.shop_bucket].inr += item.estimated_inr;
  }

  return {
    totalInr,
    remainingInr,
    totalCount: allItems.length,
    checkedCount,
    byBucket,
  };
}

export function getChecklist(
  db: DatabaseSync,
  bucket?: string
): ChecklistResponse {
  const allRows = db
    .prepare(`
      SELECT * FROM shopping_checklist
      ORDER BY is_checked ASC, shop_bucket ASC, ingredient_name ASC
    `)
    .all() as unknown as ChecklistItemRow[];

  const allItems = allRows.map(mapChecklistRow);
  const totals = computeTotals(allItems);

  const items =
    bucket && bucket.trim() !== '' && bucket.toLowerCase() !== 'all'
      ? allItems.filter(
          (i) => i.shop_bucket.toLowerCase() === bucket.trim().toLowerCase()
        )
      : allItems;

  return { items, totals };
}

export function addChecklistItem(
  db: DatabaseSync,
  input: AddChecklistItemInput
): { item: ChecklistItem; created: boolean } {
  const norm = normalizeName(input.ingredient_name) || input.ingredient_name.toLowerCase().trim();
  const existing = db
    .prepare(
      'SELECT * FROM shopping_checklist WHERE normalized_name = ? OR LOWER(ingredient_name) = LOWER(?)'
    )
    .get(norm, input.ingredient_name) as unknown as ChecklistItemRow | undefined;

  const resolvedType: ChecklistItemType =
    input.item_type ?? inferChecklistItemType(input.ingredient_name);

  if (existing) {
    db.prepare(`
      UPDATE shopping_checklist
      SET item_type = ?,
          shop_bucket = ?,
          pack_label = ?,
          estimated_inr = ?,
          source = ?,
          is_checked = 0
      WHERE id = ?
    `).run(
      input.item_type ?? existing.item_type ?? resolvedType,
      input.shop_bucket ?? existing.shop_bucket,
      input.pack_label ?? existing.pack_label,
      input.estimated_inr ?? existing.estimated_inr,
      input.source ?? existing.source,
      existing.id
    );

    const updated = db
      .prepare('SELECT * FROM shopping_checklist WHERE id = ?')
      .get(existing.id) as unknown as ChecklistItemRow;
    return { item: mapChecklistRow(updated), created: false };
  }

  // Infer defaults from pantry if known (only for grocery items)
  const pantryMatch =
    resolvedType === 'grocery'
      ? (db
          .prepare('SELECT * FROM pantry_items WHERE normalized_name = ? OR LOWER(name) = LOWER(?)')
          .get(norm, input.ingredient_name) as unknown as PantryItemRow | undefined)
      : undefined;

  const shopBucket: ShopBucket =
    input.shop_bucket ??
    pantryMatch?.shop_bucket ??
    (resolvedType === 'household' ? 'Supermarket' : 'Kirana');
  const packLabel = input.pack_label ?? pantryMatch?.default_pack ?? '1 pack';
  const estimatedInr = input.estimated_inr ?? pantryMatch?.estimated_inr ?? (resolvedType === 'household' ? 120 : 40);
  const source: ChecklistSource = input.source ?? 'manual';

  const info = db
    .prepare(`
      INSERT INTO shopping_checklist (
        ingredient_name, normalized_name, item_type, shop_bucket, pack_label, estimated_inr, source, is_checked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `)
    .run(input.ingredient_name.trim(), norm, resolvedType, shopBucket, packLabel, estimatedInr, source);

  const created = db
    .prepare('SELECT * FROM shopping_checklist WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as unknown as ChecklistItemRow;

  return { item: mapChecklistRow(created), created: true };
}

export function updateChecklistItem(
  db: DatabaseSync,
  id: number,
  patch: UpdateChecklistItemInput
): ChecklistItem | null {
  const existing = db
    .prepare('SELECT * FROM shopping_checklist WHERE id = ?')
    .get(id) as unknown as ChecklistItemRow | undefined;
  if (!existing) return null;

  db.prepare(`
    UPDATE shopping_checklist
    SET is_checked = ?,
        item_type = ?,
        pack_label = ?,
        shop_bucket = ?,
        estimated_inr = ?
    WHERE id = ?
  `).run(
    patch.is_checked !== undefined ? Number(patch.is_checked) : existing.is_checked,
    patch.item_type ?? existing.item_type ?? 'grocery',
    patch.pack_label ?? existing.pack_label,
    patch.shop_bucket ?? existing.shop_bucket,
    patch.estimated_inr ?? existing.estimated_inr,
    id
  );

  const updated = db
    .prepare('SELECT * FROM shopping_checklist WHERE id = ?')
    .get(id) as unknown as ChecklistItemRow;
  return mapChecklistRow(updated);
}

export function deleteChecklistItem(db: DatabaseSync, id: number): boolean {
  const existing = db
    .prepare('SELECT id FROM shopping_checklist WHERE id = ?')
    .get(id) as { id: number } | undefined;
  if (!existing) return false;
  db.prepare('DELETE FROM shopping_checklist WHERE id = ?').run(id);
  return true;
}

export function syncChecklistFromPlanAndPantry(db: DatabaseSync): {
  addedCount: number;
  items: ChecklistItem[];
  totals: ChecklistTotals;
} {
  const pantryRows = db
    .prepare('SELECT * FROM pantry_items')
    .all() as unknown as PantryItemRow[];
  const pantryItems = pantryRows.map(mapPantryRow);
  const pantryMap = buildPantryLookup(pantryItems);

  const existingRows = db
    .prepare('SELECT normalized_name FROM shopping_checklist')
    .all() as unknown as Array<{ normalized_name: string }>;
  const existingNormalized = new Set(existingRows.map((r) => r.normalized_name));

  const plannedRecipeIds = db
    .prepare('SELECT DISTINCT recipe_id FROM meal_plan_slots WHERE recipe_id IS NOT NULL')
    .all() as unknown as Array<{ recipe_id: number }>;

  let addedCount = 0;

  db.exec('BEGIN');
  try {
    const insertChecklist = db.prepare(`
      INSERT OR IGNORE INTO shopping_checklist (
        ingredient_name, normalized_name, shop_bucket, pack_label, estimated_inr, source, is_checked
      ) VALUES (?, ?, ?, ?, ?, ?, 0)
    `);

    if (plannedRecipeIds.length > 0) {
      const placeholders = plannedRecipeIds.map(() => '?').join(',');
      const recipeRows = db
        .prepare(`SELECT * FROM recipes WHERE id IN (${placeholders})`)
        .all(...plannedRecipeIds.map((r) => r.recipe_id)) as unknown as RecipeRow[];

      for (const rRow of recipeRows) {
        const recipe = mapRecipeRow(rRow);
        for (const ing of recipe.ingredients) {
          if (ing.optional) continue;

          const pantryMatch = findPantryMatch(ing, pantryMap);
          if (pantryMatch && pantryMatch.status === 'plenty') {
            continue;
          }

          const norm = pantryMatch?.normalized_name ?? (ing.normalizedName || normalizeName(ing.name));
          if (existingNormalized.has(norm)) {
            continue;
          }

          const name = pantryMatch?.name ?? ing.name;
          const bucket = pantryMatch?.shop_bucket ?? ing.shopBucket;
          const pack = pantryMatch?.default_pack ?? ing.packSize;
          const inr = pantryMatch?.estimated_inr ?? ing.estimatedInr;

          const res = insertChecklist.run(name, norm, bucket, pack, inr, 'meal_plan');
          if (Number(res.changes) > 0) {
            existingNormalized.add(norm);
            addedCount += 1;
          }
        }
      }
    }

    // Also include pantry items running low
    for (const pItem of pantryItems) {
      if (pItem.status !== 'low') continue;
      if (existingNormalized.has(pItem.normalized_name)) continue;

      const res = insertChecklist.run(
        pItem.name,
        pItem.normalized_name,
        pItem.shop_bucket,
        pItem.default_pack,
        pItem.estimated_inr,
        'pantry_low'
      );
      if (Number(res.changes) > 0) {
        existingNormalized.add(pItem.normalized_name);
        addedCount += 1;
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const { items, totals } = getChecklist(db);
  return { addedCount, items, totals };
}

export function completePurchaseAndRestock(db: DatabaseSync): {
  restockedCount: number;
  items: ChecklistItem[];
  totals: ChecklistTotals;
} {
  const checkedRows = db
    .prepare('SELECT * FROM shopping_checklist WHERE is_checked = 1')
    .all() as unknown as ChecklistItemRow[];

  let restockedCount = 0;

  db.exec('BEGIN');
  try {
    const findPantry = db.prepare(
      'SELECT * FROM pantry_items WHERE normalized_name = ? OR LOWER(name) = LOWER(?)'
    );
    const updatePantry = db.prepare(`
      UPDATE pantry_items
      SET status = 'plenty',
          use_soon = 0,
          quantity_label = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `);
    const insertPantry = db.prepare(`
      INSERT INTO pantry_items (
        name, normalized_name, category, shop_bucket, status,
        quantity_label, is_perishable, use_soon, is_masala_staple,
        estimated_inr, default_pack
      ) VALUES (?, ?, ?, ?, 'plenty', ?, ?, 0, 0, ?, ?)
    `);

    for (const row of checkedRows) {
      // Household items are cleared from the checklist without polluting food pantry_items
      if (row.item_type === 'household') {
        restockedCount += 1;
        continue;
      }

      const existingPantry = findPantry.get(
        row.normalized_name,
        row.ingredient_name
      ) as unknown as PantryItemRow | undefined;

      if (existingPantry) {
        updatePantry.run(row.pack_label, existingPantry.id);
      } else {
        const category = BUCKET_TO_CATEGORY[row.shop_bucket] ?? 'Kirana & Grains';
        const isPerishable =
          row.shop_bucket === 'Sabzi Mandi' || row.shop_bucket === 'Dairy' ? 1 : 0;
        insertPantry.run(
          row.ingredient_name,
          row.normalized_name,
          category,
          row.shop_bucket,
          row.pack_label,
          isPerishable,
          row.estimated_inr,
          row.pack_label
        );
      }
      restockedCount += 1;
    }

    if (checkedRows.length > 0) {
      db.prepare('DELETE FROM shopping_checklist WHERE is_checked = 1').run();
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const { items, totals } = getChecklist(db);
  return { restockedCount, items, totals };
}

export function generateWhatsAppText(db: DatabaseSync): string {
  const { items } = getChecklist(db);
  const unchecked = items.filter((item) => !item.is_checked);

  if (unchecked.length === 0) {
    return 'OneStopMealPrep Grocery List\nAll items checked off! Approx. Total: ₹0';
  }

  const shopLabels = getShopLabels(db);
  const lines: string[] = ['*OneStopMealPrep Grocery List*', ''];
  let totalInr = 0;

  const groceryItems = unchecked.filter((i) => i.item_type !== 'household');
  const householdItems = unchecked.filter((i) => i.item_type === 'household');

  for (const bucket of SHOP_BUCKETS) {
    const bucketItems = groceryItems.filter((i) => i.shop_bucket === bucket);
    if (bucketItems.length === 0) continue;

    lines.push(`*${shopLabels[bucket] ?? bucket}*`);
    for (const item of bucketItems) {
      totalInr += item.estimated_inr;
      lines.push(`- ${item.ingredient_name} (${item.pack_label}) — ~₹${item.estimated_inr}`);
    }
    lines.push('');
  }

  if (householdItems.length > 0) {
    lines.push('*Household & Personal Care*');
    for (const item of householdItems) {
      totalInr += item.estimated_inr;
      lines.push(`- ${item.ingredient_name} (${item.pack_label}) — ~₹${item.estimated_inr}`);
    }
    lines.push('');
  }

  lines.push(`Approx. Total: ₹${totalInr}`);
  return lines.join('\n');
}
