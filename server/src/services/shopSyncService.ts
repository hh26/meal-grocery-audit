import type { DbClient } from '../db/dbClient.js';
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
  deriveSearchName,
  normalizeName,
  type ChecklistItem,
  type ChecklistItemType,
  type ChecklistResponse,
  type ChecklistSource,
  type ChecklistTotals,
  type HouseholdCatalogItem,
  type PantryCategory,
  type ShopBucket,
} from '../types.js';
import { buildPantryLookup, findPantryMatch } from './pantryMatchService.js';
import { getShopLabels } from './settingsService.js';

export interface AddChecklistItemInput {
  ingredient_name: string;
  brand?: string;
  item_type?: ChecklistItemType;
  shop_bucket?: ShopBucket;
  pack_label?: string;
  estimated_inr?: number;
  source?: ChecklistSource;
}

export interface UpdateChecklistItemInput {
  is_checked?: boolean;
  brand?: string;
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

export async function getChecklist(
  db: DbClient,
  householdId: string,
  bucket?: string
): Promise<ChecklistResponse> {
  const allRows = await db.queryAll<ChecklistItemRow>(
    `SELECT * FROM shopping_checklist
     WHERE household_id = ?
     ORDER BY is_checked ASC, shop_bucket ASC, ingredient_name ASC`,
    [householdId]
  );

  const allItems = allRows.map(mapChecklistRow);
  const totals = computeTotals(allItems);

  const items =
    bucket && bucket.trim() !== '' && bucket.toLowerCase() !== 'all'
      ? allItems.filter(
          (i) => i.shop_bucket.toLowerCase() === bucket.trim().toLowerCase()
        )
      : allItems;

  const householdCatalog = await db.queryAll<HouseholdCatalogItem>(
    'SELECT * FROM household_catalog WHERE household_id = ? ORDER BY name ASC',
    [householdId]
  );

  return { items, totals, householdCatalog };
}

export async function addChecklistItem(
  db: DbClient,
  householdId: string,
  input: AddChecklistItemInput
): Promise<{ item: ChecklistItem; created: boolean }> {
  const norm = normalizeName(input.ingredient_name) || input.ingredient_name.toLowerCase().trim();
  const existing = await db.queryOne<ChecklistItemRow>(
    'SELECT * FROM shopping_checklist WHERE household_id = ? AND (normalized_name = ? OR LOWER(ingredient_name) = LOWER(?))',
    [householdId, norm, input.ingredient_name]
  );

  const resolvedType: ChecklistItemType =
    input.item_type ?? inferChecklistItemType(input.ingredient_name);

  if (existing) {
    await db.run(
      `UPDATE shopping_checklist
       SET item_type = ?,
           shop_bucket = ?,
           pack_label = ?,
           estimated_inr = ?,
           source = ?,
           is_checked = 0
       WHERE id = ? AND household_id = ?`,
      [
        input.item_type ?? existing.item_type ?? resolvedType,
        input.shop_bucket ?? existing.shop_bucket,
        input.pack_label ?? existing.pack_label,
        input.estimated_inr ?? existing.estimated_inr,
        input.source ?? existing.source,
        existing.id,
        householdId,
      ]
    );

    const updated = await db.queryOne<ChecklistItemRow>(
      'SELECT * FROM shopping_checklist WHERE id = ? AND household_id = ?',
      [existing.id, householdId]
    );
    return { item: mapChecklistRow(updated!), created: false };
  }

  const pantryMatch =
    resolvedType === 'grocery'
      ? await db.queryOne<PantryItemRow>(
          'SELECT * FROM pantry_items WHERE household_id = ? AND (normalized_name = ? OR LOWER(name) = LOWER(?))',
          [householdId, norm, input.ingredient_name]
        )
      : undefined;

  const shopBucket: ShopBucket =
    input.shop_bucket ??
    pantryMatch?.shop_bucket ??
    (resolvedType === 'household' ? 'Supermarket' : 'Kirana');
  const packLabel = input.pack_label ?? pantryMatch?.default_pack ?? '1 pack';
  const estimatedInr =
    input.estimated_inr ??
    pantryMatch?.estimated_inr ??
    (resolvedType === 'household' ? 120 : 40);
  const source: ChecklistSource = input.source ?? 'manual';
  const brand = (input.brand ?? pantryMatch?.brand ?? '').trim();

  const searchName = deriveSearchName(input.ingredient_name.trim());
  const inserted = await db.queryOne<{ id: number }>(
    `INSERT INTO shopping_checklist (
       household_id, ingredient_name, normalized_name, search_name, brand, item_type, shop_bucket, pack_label, estimated_inr, source, is_checked
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
     RETURNING id`,
    [
      householdId,
      input.ingredient_name.trim(),
      norm,
      searchName,
      brand,
      resolvedType,
      shopBucket,
      packLabel,
      estimatedInr,
      source,
    ]
  );

  if (resolvedType === 'household') {
    await db.run(
      `INSERT INTO household_catalog (household_id, name, normalized_name, brand, default_pack, estimated_inr, shop_bucket)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(household_id, normalized_name) DO UPDATE SET
         name = excluded.name,
         brand = CASE WHEN excluded.brand != '' THEN excluded.brand ELSE household_catalog.brand END,
         default_pack = excluded.default_pack,
         estimated_inr = excluded.estimated_inr,
         shop_bucket = excluded.shop_bucket`,
      [householdId, input.ingredient_name.trim(), norm, brand, packLabel, estimatedInr, shopBucket]
    );
  }

  const created = await db.queryOne<ChecklistItemRow>(
    'SELECT * FROM shopping_checklist WHERE id = ? AND household_id = ?',
    [inserted!.id, householdId]
  );

  return { item: mapChecklistRow(created!), created: true };
}

export async function updateChecklistItem(
  db: DbClient,
  householdId: string,
  id: number,
  patch: UpdateChecklistItemInput
): Promise<ChecklistItem | null> {
  const existing = await db.queryOne<ChecklistItemRow>(
    'SELECT * FROM shopping_checklist WHERE id = ? AND household_id = ?',
    [id, householdId]
  );
  if (!existing) return null;

  await db.run(
    `UPDATE shopping_checklist
     SET is_checked = ?,
         brand = ?,
         item_type = ?,
         pack_label = ?,
         shop_bucket = ?,
         estimated_inr = ?
     WHERE id = ? AND household_id = ?`,
    [
      patch.is_checked !== undefined ? Number(patch.is_checked) : existing.is_checked,
      patch.brand !== undefined ? patch.brand.trim() : (existing.brand ?? ''),
      patch.item_type ?? existing.item_type ?? 'grocery',
      patch.pack_label ?? existing.pack_label,
      patch.shop_bucket ?? existing.shop_bucket,
      patch.estimated_inr ?? existing.estimated_inr,
      id,
      householdId,
    ]
  );

  const updated = await db.queryOne<ChecklistItemRow>(
    'SELECT * FROM shopping_checklist WHERE id = ? AND household_id = ?',
    [id, householdId]
  );
  return updated ? mapChecklistRow(updated) : null;
}

export async function toggleAllChecklistItems(
  db: DbClient,
  householdId: string,
  input: {
    is_checked: boolean;
    shop_bucket?: ShopBucket;
    item_type?: ChecklistItemType;
  }
): Promise<ChecklistResponse> {
  const checkedInt = input.is_checked ? 1 : 0;
  const clauses: string[] = ['household_id = ?'];
  const params: Array<string | number> = [checkedInt, householdId];

  if (input.shop_bucket) {
    clauses.push('shop_bucket = ?');
    params.push(input.shop_bucket);
  }
  if (input.item_type) {
    clauses.push('item_type = ?');
    params.push(input.item_type);
  }

  await db.run(
    `UPDATE shopping_checklist SET is_checked = ? WHERE ${clauses.join(' AND ')}`,
    params
  );

  return getChecklist(db, householdId);
}

export async function deleteChecklistItem(
  db: DbClient,
  householdId: string,
  id: number
): Promise<boolean> {
  const existing = await db.queryOne<{ id: number }>(
    'SELECT id FROM shopping_checklist WHERE id = ? AND household_id = ?',
    [id, householdId]
  );
  if (!existing) return false;
  await db.run('DELETE FROM shopping_checklist WHERE id = ? AND household_id = ?', [
    id,
    householdId,
  ]);
  return true;
}

export async function syncChecklistFromPlanAndPantry(
  db: DbClient,
  householdId: string
): Promise<{
  addedCount: number;
  items: ChecklistItem[];
  totals: ChecklistTotals;
}> {
  const pantryRows = await db.queryAll<PantryItemRow>(
    'SELECT * FROM pantry_items WHERE household_id = ?',
    [householdId]
  );
  const pantryItems = pantryRows.map(mapPantryRow);
  const pantryMap = buildPantryLookup(pantryItems);

  const existingRows = await db.queryAll<{ normalized_name: string }>(
    'SELECT normalized_name FROM shopping_checklist WHERE household_id = ?',
    [householdId]
  );
  const existingNormalized = new Set(existingRows.map((r) => r.normalized_name));

  const plannedRecipeIds = await db.queryAll<{ recipe_id: number }>(
    `SELECT DISTINCT recipe_id FROM meal_plan_slot_dishes WHERE household_id = ? AND recipe_id IS NOT NULL
     UNION
     SELECT DISTINCT recipe_id FROM meal_plan_slots WHERE household_id = ? AND recipe_id IS NOT NULL`,
    [householdId, householdId]
  );

  let addedCount = 0;

  await db.transaction(async (tx) => {
    const insertSql = `
      INSERT INTO shopping_checklist (
        household_id, ingredient_name, normalized_name, search_name, brand, shop_bucket, pack_label, estimated_inr, source, is_checked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT (household_id, normalized_name) DO NOTHING
    `;

    if (plannedRecipeIds.length > 0) {
      const placeholders = plannedRecipeIds.map(() => '?').join(',');
      const recipeRows = await tx.queryAll<RecipeRow>(
        `SELECT * FROM recipes WHERE household_id = ? AND id IN (${placeholders})`,
        [householdId, ...plannedRecipeIds.map((r) => r.recipe_id)]
      );

      for (const rRow of recipeRows) {
        const recipe = mapRecipeRow(rRow);
        for (const ing of recipe.ingredients) {
          if (ing.optional) continue;

          const pantryMatch = findPantryMatch(ing, pantryMap);
          if (pantryMatch && pantryMatch.status === 'plenty') {
            continue;
          }

          const norm =
            pantryMatch?.normalized_name ?? (ing.normalizedName || normalizeName(ing.name));
          if (existingNormalized.has(norm)) {
            continue;
          }

          const name = pantryMatch?.name ?? ing.name;
          const searchName = pantryMatch?.search_name ?? deriveSearchName(name);
          const brand = pantryMatch?.brand ?? '';
          const bucket = pantryMatch?.shop_bucket ?? ing.shopBucket;
          const pack = pantryMatch?.default_pack ?? ing.packSize;
          const inr = pantryMatch?.estimated_inr ?? ing.estimatedInr;

          const res = await tx.run(insertSql, [
            householdId,
            name,
            norm,
            searchName,
            brand,
            bucket,
            pack,
            inr,
            'meal_plan',
          ]);
          if (res.changes > 0) {
            existingNormalized.add(norm);
            addedCount += 1;
          }
        }
      }
    }

    for (const pItem of pantryItems) {
      if (pItem.status !== 'low') continue;
      if (existingNormalized.has(pItem.normalized_name)) continue;

      const res = await tx.run(insertSql, [
        householdId,
        pItem.name,
        pItem.normalized_name,
        pItem.search_name || deriveSearchName(pItem.name),
        pItem.brand ?? '',
        pItem.shop_bucket,
        pItem.default_pack,
        pItem.estimated_inr,
        'pantry_low',
      ]);
      if (res.changes > 0) {
        existingNormalized.add(pItem.normalized_name);
        addedCount += 1;
      }
    }
  });

  const { items, totals } = await getChecklist(db, householdId);
  return { addedCount, items, totals };
}

export async function completePurchaseAndRestock(
  db: DbClient,
  householdId: string
): Promise<{
  restockedCount: number;
  items: ChecklistItem[];
  totals: ChecklistTotals;
}> {
  const checkedRows = await db.queryAll<ChecklistItemRow>(
    'SELECT * FROM shopping_checklist WHERE household_id = ? AND is_checked = 1',
    [householdId]
  );

  let restockedCount = 0;

  await db.transaction(async (tx) => {
    for (const row of checkedRows) {
      if (row.item_type === 'household') {
        restockedCount += 1;
        continue;
      }

      const existingPantry = await tx.queryOne<PantryItemRow>(
        'SELECT * FROM pantry_items WHERE household_id = ? AND (normalized_name = ? OR LOWER(name) = LOWER(?))',
        [householdId, row.normalized_name, row.ingredient_name]
      );

      if (existingPantry) {
        await tx.run(
          `UPDATE pantry_items
           SET status = 'plenty',
               use_soon = 0,
               quantity_label = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND household_id = ?`,
          [row.pack_label, existingPantry.id, householdId]
        );
      } else {
        const category = BUCKET_TO_CATEGORY[row.shop_bucket] ?? 'Kirana & Grains';
        const isPerishable =
          row.shop_bucket === 'Sabzi Mandi' || row.shop_bucket === 'Dairy' ? 1 : 0;
        await tx.run(
          `INSERT INTO pantry_items (
             household_id, name, normalized_name, search_name, category, shop_bucket, status,
             quantity_label, is_perishable, use_soon, is_masala_staple,
             estimated_inr, default_pack
           ) VALUES (?, ?, ?, ?, ?, ?, 'plenty', ?, ?, 0, 0, ?, ?)`,
          [
            householdId,
            row.ingredient_name,
            row.normalized_name,
            row.search_name || deriveSearchName(row.ingredient_name),
            category,
            row.shop_bucket,
            row.pack_label,
            isPerishable,
            row.estimated_inr,
            row.pack_label,
          ]
        );
      }
      restockedCount += 1;
    }

    if (checkedRows.length > 0) {
      await tx.run(
        'DELETE FROM shopping_checklist WHERE household_id = ? AND is_checked = 1',
        [householdId]
      );
    }
  });

  const { items, totals } = await getChecklist(db, householdId);
  return { restockedCount, items, totals };
}

export async function generateWhatsAppText(
  db: DbClient,
  householdId: string
): Promise<string> {
  const { items } = await getChecklist(db, householdId);
  const unchecked = items.filter((item) => !item.is_checked);

  if (unchecked.length === 0) {
    return 'OneStopMealPrep Grocery List\nAll items checked off! Approx. Total: ₹0';
  }

  const shopLabels = await getShopLabels(db, householdId);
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

  lines.push(`*Approx. Total: ₹${totalInr}*`);
  return lines.join('\n');
}
