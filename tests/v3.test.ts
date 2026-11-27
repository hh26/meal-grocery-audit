import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.ts';
import type { ChecklistItem, PantryItem, RecipeSuggestion } from '../server/src/types.ts';

describe('OneStopMealPrep V3 — Checklist CRUD, Upsert & Totals', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('GET /api/checklist returns empty initial checklist with zeroed totals and byBucket map', async () => {
    const res = await request(instance.app).get('/api/checklist').expect(200);
    assert.deepEqual(res.body.items, []);
    assert.equal(res.body.totals.totalInr, 0);
    assert.equal(res.body.totals.remainingInr, 0);
    assert.equal(res.body.totals.totalCount, 0);
    assert.equal(res.body.totals.checkedCount, 0);

    for (const bucket of ['Sabzi Mandi', 'Kirana', 'Dairy', 'Quick-Commerce']) {
      assert.deepEqual(res.body.totals.byBucket[bucket], { count: 0, inr: 0 });
    }
  });

  it('POST /api/checklist creates item (201), upserts same normalized_name (200, unchecks), and validates (400)', async () => {
    const createRes = await request(instance.app)
      .post('/api/checklist')
      .send({
        ingredient_name: 'Methi Leaves (Fenugreek)',
        shop_bucket: 'Sabzi Mandi',
        pack_label: '1 bunch',
        estimated_inr: 25,
        source: 'manual',
      })
      .expect(201);

    const created = createRes.body.item as ChecklistItem;
    assert.equal(created.ingredient_name, 'Methi Leaves (Fenugreek)');
    assert.equal(created.normalized_name, 'methi leaves');
    assert.equal(created.is_checked, false);

    // Check the item off
    await request(instance.app)
      .patch(`/api/checklist/${created.id}`)
      .send({ is_checked: true })
      .expect(200);

    // Upsert with same normalized_name should return 200 and reset is_checked to false
    const upsertRes = await request(instance.app)
      .post('/api/checklist')
      .send({
        ingredient_name: 'methi leaves',
        shop_bucket: 'Quick-Commerce',
        pack_label: '2 bunches',
        estimated_inr: 45,
      })
      .expect(200);

    assert.equal(upsertRes.body.item.id, created.id);
    assert.equal(upsertRes.body.item.shop_bucket, 'Quick-Commerce');
    assert.equal(upsertRes.body.item.pack_label, '2 bunches');
    assert.equal(upsertRes.body.item.estimated_inr, 45);
    assert.equal(upsertRes.body.item.is_checked, false);

    // Validation errors -> 400
    await request(instance.app)
      .post('/api/checklist')
      .send({ ingredient_name: '   ', shop_bucket: 'Kirana' })
      .expect(400);

    await request(instance.app)
      .post('/api/checklist')
      .send({ ingredient_name: 'Paneer', shop_bucket: 'Superstore' })
      .expect(400);
  });

  it('DELETE /api/checklist/:id deletes item and returns 404 on unknown ID', async () => {
    const created = await request(instance.app)
      .post('/api/checklist')
      .send({
        ingredient_name: 'Kesar Threads',
        shop_bucket: 'Kirana',
        pack_label: '1g',
        estimated_inr: 150,
      })
      .expect(201);

    const id = created.body.item.id;
    const delRes = await request(instance.app).delete(`/api/checklist/${id}`).expect(200);
    assert.deepEqual(delRes.body, { deleted: true, id });

    await request(instance.app).delete(`/api/checklist/${id}`).expect(404);
    await request(instance.app).delete('/api/checklist/999999').expect(404);
    await request(instance.app).delete('/api/checklist/bad-id').expect(400);
  });
});

describe('OneStopMealPrep V3 — Meal Plan & Pantry Sync, Totals, WhatsApp & Restock', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('POST /api/checklist/sync diffs active meal_plan_slots (non-optional not plenty) + low pantry items without duplicating', async () => {
    // Pick a recipe that has both optional and non-optional ingredients and some 'out'/'low' items
    const suggestionsRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const recipes = suggestionsRes.body.suggestions as RecipeSuggestion[];

    // Find a recipe with at least 1 optional ingredient whose pantry item is 'out' (not 'low') so we can verify optional exclusion
    const pantryRes = await request(instance.app).get('/api/pantry').expect(200);
    const pantryByNorm = new Map(
      (pantryRes.body.items as PantryItem[]).map((p) => [p.normalized_name, p])
    );

    const chosen = recipes.find((r) =>
      r.ingredients.some((ing) => {
        if (!ing.optional) return false;
        const p = pantryByNorm.get(ing.normalizedName);
        return p && p.status === 'out';
      }) && r.missingIngredients.length > 0
    );
    assert.ok(chosen, 'Expected a recipe with an out optional ingredient and missing required ingredients');

    const outOptionalNorms = new Set(
      chosen.ingredients
        .filter((ing) => ing.optional && pantryByNorm.get(ing.normalizedName)?.status === 'out')
        .map((ing) => ing.normalizedName)
    );

    // Assign chosen recipe to Mon:lunch
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({ day_of_week: 'Mon', meal_type: 'lunch', recipe_id: chosen.id })
      .expect(200);

    // Sync checklist
    const sync1 = await request(instance.app).post('/api/checklist/sync').expect(200);
    assert.ok(sync1.body.addedCount > 0);
    const items1 = sync1.body.items as ChecklistItem[];
    const syncedNorms = new Set(items1.map((i) => i.normalized_name));

    // All non-optional missing/low ingredients from chosen recipe must be present
    for (const ing of [...chosen.missingIngredients, ...chosen.lowIngredients]) {
      assert.ok(syncedNorms.has(ing.normalizedName), `Expected ${ing.normalizedName} in synced checklist`);
    }

    // Plenty ingredients from chosen recipe (that aren't low) must NOT be in checklist
    for (const ing of chosen.matchedIngredients) {
      assert.equal(syncedNorms.has(ing.normalizedName), false, `Plenty ingredient ${ing.normalizedName} should not be synced`);
    }

    // Optional 'out' ingredients from chosen recipe must NOT be synced
    for (const optNorm of outOptionalNorms) {
      assert.equal(syncedNorms.has(optNorm), false, `Optional out ingredient ${optNorm} should not be synced`);
    }

    // All 'low' pantry items must be present in checklist
    const lowPantryItems = (pantryRes.body.items as PantryItem[]).filter((p) => p.status === 'low');
    for (const lowItem of lowPantryItems) {
      assert.ok(syncedNorms.has(lowItem.normalized_name), `Low pantry item ${lowItem.normalized_name} should be synced`);
    }

    // Repeat sync must not duplicate rows
    const sync2 = await request(instance.app).post('/api/checklist/sync').expect(200);
    assert.equal(sync2.body.addedCount, 0);
    assert.equal(sync2.body.items.length, items1.length);
  });

  it('PATCH /api/checklist/:id toggles is_checked and updates remainingInr accurately', async () => {
    const beforeRes = await request(instance.app).get('/api/checklist').expect(200);
    const items = beforeRes.body.items as ChecklistItem[];
    assert.ok(items.length >= 2);

    const first = items[0];
    const initialTotalInr = beforeRes.body.totals.totalInr as number;
    assert.equal(beforeRes.body.totals.remainingInr, initialTotalInr);

    // Check first item
    const patchRes = await request(instance.app)
      .patch(`/api/checklist/${first.id}`)
      .send({ is_checked: true })
      .expect(200);
    assert.equal(patchRes.body.item.is_checked, true);

    const afterCheck = await request(instance.app).get('/api/checklist').expect(200);
    assert.equal(afterCheck.body.totals.totalInr, initialTotalInr);
    assert.equal(afterCheck.body.totals.checkedCount, 1);
    assert.equal(afterCheck.body.totals.remainingInr, initialTotalInr - first.estimated_inr);

    // Uncheck first item
    await request(instance.app)
      .patch(`/api/checklist/${first.id}`)
      .send({ is_checked: false })
      .expect(200);

    const afterUncheck = await request(instance.app).get('/api/checklist').expect(200);
    assert.equal(afterUncheck.body.totals.checkedCount, 0);
    assert.equal(afterUncheck.body.totals.remainingInr, initialTotalInr);

    // 404 on unknown ID
    await request(instance.app)
      .patch('/api/checklist/999999')
      .send({ is_checked: true })
      .expect(404);
  });

  it('GET /api/checklist/whatsapp-text groups unchecked items by Indian shop bucket with pack sizes and Approx. Total', async () => {
    // Ensure at least one item in each of the 4 buckets + one checked item that should be excluded
    await request(instance.app)
      .post('/api/checklist')
      .send({
        ingredient_name: 'Fresh Blueberries',
        shop_bucket: 'Quick-Commerce',
        pack_label: '125g punnet',
        estimated_inr: 199,
      })
      .expect(201);

    const checkedAdded = await request(instance.app)
      .post('/api/checklist')
      .send({
        ingredient_name: 'Already Bought Makhana',
        shop_bucket: 'Kirana',
        pack_label: '250g',
        estimated_inr: 120,
      })
      .expect(201);

    await request(instance.app)
      .patch(`/api/checklist/${checkedAdded.body.item.id}`)
      .send({ is_checked: true })
      .expect(200);

    const listRes = await request(instance.app).get('/api/checklist').expect(200);
    const unchecked = (listRes.body.items as ChecklistItem[]).filter((i) => !i.is_checked);
    const expectedRemainingInr = listRes.body.totals.remainingInr as number;

    const waRes = await request(instance.app).get('/api/checklist/whatsapp-text').expect(200);
    const text = waRes.body.text as string;

    assert.ok(text.includes('*OneStopMealPrep Grocery List*'));
    assert.ok(text.includes(`Approx. Total: ₹${expectedRemainingInr}`));

    const presentBuckets = new Set(unchecked.map((i) => i.shop_bucket));
    for (const bucket of presentBuckets) {
      assert.ok(text.includes(`*${bucket}*`), `Expected bucket header *${bucket}* in WhatsApp text`);
    }

    for (const item of unchecked) {
      assert.ok(
        text.includes(`${item.ingredient_name} (${item.pack_label}) — ~₹${item.estimated_inr}`),
        `Expected formatted line for ${item.ingredient_name}`
      );
    }

    // Checked item must NOT appear in WhatsApp shopping text
    assert.equal(text.includes('Already Bought Makhana'), false);
  });

  it('POST /api/checklist/complete-purchase restocks checked items to plenty (use_soon=0) and keeps unchecked items', async () => {
    // Also mark a pantry item that is currently checked or check a low pantry item in checklist
    const beforeList = await request(instance.app).get('/api/checklist').expect(200);
    const itemsBefore = beforeList.body.items as ChecklistItem[];

    // Find a pantry_low item on the checklist (e.g. nimbu or garam masala) and mark it use_soon=true in pantry first
    const nimbuChecklist = itemsBefore.find((i) => i.normalized_name === 'nimbu');
    assert.ok(nimbuChecklist, 'Expected nimbu on checklist from low pantry sync');

    const pantryNimbuRes = await request(instance.app).get('/api/pantry').query({ search: 'nimbu' }).expect(200);
    const pantryNimbu = (pantryNimbuRes.body.items as PantryItem[]).find((p) => p.normalized_name === 'nimbu')!;
    await request(instance.app).patch(`/api/pantry/${pantryNimbu.id}`).send({ use_soon: true }).expect(200);

    // Check off nimbu on checklist (alongside Already Bought Makhana which is already checked)
    await request(instance.app)
      .patch(`/api/checklist/${nimbuChecklist.id}`)
      .send({ is_checked: true })
      .expect(200);

    const checkedBefore = (
      (await request(instance.app).get('/api/checklist').expect(200)).body.items as ChecklistItem[]
    ).filter((i) => i.is_checked);
    const uncheckedBefore = (
      (await request(instance.app).get('/api/checklist').expect(200)).body.items as ChecklistItem[]
    ).filter((i) => !i.is_checked);

    assert.ok(checkedBefore.length >= 2);
    assert.ok(uncheckedBefore.length >= 1);

    const completeRes = await request(instance.app)
      .post('/api/checklist/complete-purchase')
      .expect(200);

    assert.equal(completeRes.body.restockedCount, checkedBefore.length);
    const remainingItems = completeRes.body.items as ChecklistItem[];
    assert.equal(remainingItems.length, uncheckedBefore.length);
    assert.ok(remainingItems.every((i) => !i.is_checked));

    // Verify nimbu was updated in pantry to status='plenty', use_soon=false
    const pantryAfterRes = await request(instance.app).get('/api/pantry').expect(200);
    const pantryAfter = pantryAfterRes.body.items as PantryItem[];
    const nimbuAfter = pantryAfter.find((p) => p.normalized_name === 'nimbu')!;
    assert.equal(nimbuAfter.status, 'plenty');
    assert.equal(nimbuAfter.use_soon, false);

    // Verify newly created manual item ('Already Bought Makhana') was inserted into pantry as 'plenty'
    const makhanaAfter = pantryAfter.find((p) => p.normalized_name === 'already bought makhana');
    assert.ok(makhanaAfter, 'Expected newly purchased checklist item to be inserted into pantry');
    assert.equal(makhanaAfter.status, 'plenty');
    assert.equal(makhanaAfter.use_soon, false);
  });
});
