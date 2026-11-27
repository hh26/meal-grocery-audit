import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.ts';

describe('OneStopMealPrep V1 — Health & Seed Verification', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('GET /api/health returns 200 { ok: true, name: "OneStopMealPrep" }', async () => {
    const res = await request(instance.app).get('/api/health').expect(200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.name, 'OneStopMealPrep');
    assert.equal(typeof res.body.version, 'string');
  });

  it('Initial seed populates 80+ pantry items and 32+ Pan-Indian recipes', async () => {
    const pantryRes = await request(instance.app).get('/api/pantry').expect(200);
    assert.ok(
      Array.isArray(pantryRes.body.items) && pantryRes.body.items.length >= 80,
      `Expected >= 80 seeded pantry items, got ${pantryRes.body.items?.length}`
    );
    assert.equal(pantryRes.body.summary.total, pantryRes.body.items.length);

    const recipesRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    assert.ok(
      Array.isArray(recipesRes.body.suggestions) && recipesRes.body.suggestions.length >= 32,
      `Expected >= 32 seeded recipes, got ${recipesRes.body.suggestions?.length}`
    );

    const cuisines = new Set(recipesRes.body.suggestions.map((r: { cuisine: string }) => r.cuisine));
    assert.ok(cuisines.size >= 4, `Expected Pan-Indian variety (>=4 cuisines), got ${[...cuisines].join(', ')}`);
  });

  it('Unknown /api route returns 404 JSON', async () => {
    const res = await request(instance.app).get('/api/does-not-exist').expect(404);
    assert.equal(typeof res.body.error, 'string');
  });
});

describe('OneStopMealPrep V1 — Pantry Tracker API', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('GET /api/pantry supports category, status, and search filters with accurate summary counts', async () => {
    const allRes = await request(instance.app).get('/api/pantry').expect(200);
    const allItems = allRes.body.items as Array<{
      id: number;
      name: string;
      normalized_name: string;
      category: string;
      status: 'plenty' | 'low' | 'out';
      use_soon: boolean;
    }>;
    const summary = allRes.body.summary as {
      total: number;
      plenty: number;
      low: number;
      out: number;
      useSoon: number;
    };

    const expectedPlenty = allItems.filter((i) => i.status === 'plenty').length;
    const expectedLow = allItems.filter((i) => i.status === 'low').length;
    const expectedOut = allItems.filter((i) => i.status === 'out').length;
    const expectedUseSoon = allItems.filter((i) => i.use_soon && i.status !== 'out').length;

    assert.equal(summary.total, allItems.length);
    assert.equal(summary.plenty, expectedPlenty);
    assert.equal(summary.low, expectedLow);
    assert.equal(summary.out, expectedOut);
    assert.equal(summary.useSoon, expectedUseSoon);
    assert.equal(summary.plenty + summary.low + summary.out, summary.total);

    // Filter by category
    const dairyRes = await request(instance.app)
      .get('/api/pantry')
      .query({ category: 'Dairy & Paneer' })
      .expect(200);
    assert.ok(dairyRes.body.items.length > 0);
    assert.ok(dairyRes.body.items.every((i: { category: string }) => i.category === 'Dairy & Paneer'));
    // Summary still reflects global totals
    assert.equal(dairyRes.body.summary.total, summary.total);

    // Filter by status
    const lowRes = await request(instance.app).get('/api/pantry').query({ status: 'low' }).expect(200);
    assert.equal(lowRes.body.items.length, expectedLow);
    assert.ok(lowRes.body.items.every((i: { status: string }) => i.status === 'low'));

    const useSoonRes = await request(instance.app)
      .get('/api/pantry')
      .query({ status: 'use_soon' })
      .expect(200);
    assert.equal(useSoonRes.body.items.length, expectedUseSoon);
    assert.ok(useSoonRes.body.items.every((i: { use_soon: boolean; status: string }) => i.use_soon && i.status !== 'out'));

    // Filter by search
    const searchRes = await request(instance.app).get('/api/pantry').query({ search: 'palak' }).expect(200);
    assert.ok(searchRes.body.items.length >= 1);
    assert.ok(
      searchRes.body.items.some(
        (i: { name: string; normalized_name: string }) =>
          i.name.toLowerCase().includes('palak') || i.normalized_name.includes('palak')
      )
    );
  });

  it('POST /api/pantry creates a new item (201), upserts by normalized name (200), and validates input (400)', async () => {
    const createRes = await request(instance.app)
      .post('/api/pantry')
      .send({
        name: 'Kesar (Saffron)',
        category: 'Masala Dabba & Oils',
        shop_bucket: 'Kirana',
        status: 'plenty',
        quantity_label: '2g box',
        is_perishable: false,
        use_soon: false,
        estimated_inr: 250,
        default_pack: '2g',
      })
      .expect(201);

    assert.equal(createRes.body.item.name, 'Kesar (Saffron)');
    assert.equal(createRes.body.item.normalized_name, 'kesar');
    assert.equal(createRes.body.item.status, 'plenty');
    const createdId = createRes.body.item.id;

    // Upsert with same normalized name (different casing/parenthetical) returns 200 and updates existing row
    const upsertRes = await request(instance.app)
      .post('/api/pantry')
      .send({
        name: 'KESAR',
        category: 'Masala Dabba & Oils',
        shop_bucket: 'Quick-Commerce',
        status: 'low',
        quantity_label: 'few strands',
        estimated_inr: 260,
        default_pack: '2g',
      })
      .expect(200);

    assert.equal(upsertRes.body.item.id, createdId);
    assert.equal(upsertRes.body.item.status, 'low');
    assert.equal(upsertRes.body.item.shop_bucket, 'Quick-Commerce');
    assert.equal(upsertRes.body.item.quantity_label, 'few strands');

    // Validation errors -> 400
    const badCat = await request(instance.app)
      .post('/api/pantry')
      .send({
        name: 'Invalid Cat Item',
        category: 'Frozen Snacks',
        shop_bucket: 'Kirana',
      })
      .expect(400);
    assert.equal(typeof badCat.body.error, 'string');

    const badStatus = await request(instance.app)
      .post('/api/pantry')
      .send({
        name: 'Invalid Status Item',
        category: 'Kirana & Grains',
        shop_bucket: 'Kirana',
        status: 'expired',
      })
      .expect(400);
    assert.equal(typeof badStatus.body.error, 'string');

    const emptyName = await request(instance.app)
      .post('/api/pantry')
      .send({
        name: '   ',
        category: 'Kirana & Grains',
        shop_bucket: 'Kirana',
      })
      .expect(400);
    assert.equal(typeof emptyName.body.error, 'string');
  });

  it('PATCH /api/pantry/:id updates status, quantity_label, and use_soon, and returns 404 on unknown ID', async () => {
    const listRes = await request(instance.app).get('/api/pantry').query({ search: 'bhindi' }).expect(200);
    const bhindi = listRes.body.items.find((i: { normalized_name: string }) => i.normalized_name === 'bhindi');
    assert.ok(bhindi, 'Expected seeded Bhindi item');

    const patchRes = await request(instance.app)
      .patch(`/api/pantry/${bhindi.id}`)
      .send({
        status: 'plenty',
        quantity_label: '500g fresh',
        use_soon: true,
      })
      .expect(200);

    assert.equal(patchRes.body.item.id, bhindi.id);
    assert.equal(patchRes.body.item.status, 'plenty');
    assert.equal(patchRes.body.item.quantity_label, '500g fresh');
    assert.equal(patchRes.body.item.use_soon, true);

    // Cycle status to low and out (setting status='out' should clear use_soon)
    const patchLow = await request(instance.app)
      .patch(`/api/pantry/${bhindi.id}`)
      .send({ status: 'low', quantity_label: '100g left' })
      .expect(200);
    assert.equal(patchLow.body.item.status, 'low');
    assert.equal(patchLow.body.item.use_soon, true);

    const patchOut = await request(instance.app)
      .patch(`/api/pantry/${bhindi.id}`)
      .send({ status: 'out', quantity_label: '' })
      .expect(200);
    assert.equal(patchOut.body.item.status, 'out');
    assert.equal(patchOut.body.item.use_soon, false);

    // Unknown ID -> 404
    await request(instance.app).patch('/api/pantry/999999').send({ status: 'plenty' }).expect(404);
    // Invalid ID -> 400
    await request(instance.app).patch('/api/pantry/not-a-number').send({ status: 'plenty' }).expect(400);
  });

  it('DELETE /api/pantry/:id deletes an item and returns 404 on repeat delete', async () => {
    const created = await request(instance.app)
      .post('/api/pantry')
      .send({
        name: 'Test Delete Curry Paste',
        category: 'Masala Dabba & Oils',
        shop_bucket: 'Quick-Commerce',
        status: 'plenty',
      })
      .expect(201);

    const id = created.body.item.id;
    const delRes = await request(instance.app).delete(`/api/pantry/${id}`).expect(200);
    assert.equal(delRes.body.deleted, true);
    assert.equal(delRes.body.id, id);

    // Repeat delete must return 404
    await request(instance.app).delete(`/api/pantry/${id}`).expect(404);
  });

  it('POST /api/pantry/masala-dabba-preset sets all 14 Masala Dabba staples to plenty', async () => {
    // Delete one staple first to ensure preset also re-inserts missing staples
    const beforeList = await request(instance.app)
      .get('/api/pantry')
      .query({ category: 'Masala Dabba & Oils' })
      .expect(200);
    const ajwain = beforeList.body.items.find((i: { normalized_name: string }) => i.normalized_name === 'ajwain');
    assert.ok(ajwain);
    await request(instance.app).delete(`/api/pantry/${ajwain.id}`).expect(200);

    const presetRes = await request(instance.app).post('/api/pantry/masala-dabba-preset').expect(200);
    assert.equal(presetRes.body.items.length, 14);
    assert.ok(presetRes.body.updatedCount >= 10);
    assert.ok(
      presetRes.body.items.every(
        (item: { status: string; is_masala_staple: boolean }) =>
          item.status === 'plenty' && item.is_masala_staple === true
      )
    );

    // Calling preset again is idempotent (updatedCount = 0)
    const repeatRes = await request(instance.app).post('/api/pantry/masala-dabba-preset').expect(200);
    assert.equal(repeatRes.body.updatedCount, 0);
    assert.equal(repeatRes.body.items.length, 14);
  });
});

describe('OneStopMealPrep V1 — Recipes & Cook-Now Suggester API', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('GET /api/recipes/suggestions sorts canCookNow first and prioritizes use_soon perishables', async () => {
    const res = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const suggestions = res.body.suggestions as Array<{
      id: number;
      title: string;
      canCookNow: boolean;
      usesPerishableCount: number;
      matchPercent: number;
      prep_minutes: number;
      cook_minutes: number;
      missingIngredients: unknown[];
    }>;

    assert.ok(suggestions.length >= 32);

    // Verify full sort invariant across the entire returned list
    for (let i = 1; i < suggestions.length; i++) {
      const prev = suggestions[i - 1];
      const curr = suggestions[i];
      if (prev.canCookNow !== curr.canCookNow) {
        assert.ok(prev.canCookNow && !curr.canCookNow, 'canCookNow recipes must come before non-ready recipes');
      } else if (prev.usesPerishableCount !== curr.usesPerishableCount) {
        assert.ok(
          prev.usesPerishableCount > curr.usesPerishableCount,
          'Higher usesPerishableCount must come first within same canCookNow group'
        );
      } else if (prev.matchPercent !== curr.matchPercent) {
        assert.ok(prev.matchPercent > curr.matchPercent, 'Higher matchPercent must come first on tie');
      } else {
        assert.ok(
          prev.prep_minutes + prev.cook_minutes <= curr.prep_minutes + curr.cook_minutes,
          'Faster total time must come first on tie'
        );
      }
    }

    // Confirm there is at least one ready recipe using use_soon perishables ranked at the top
    const readySuggestions = suggestions.filter((s) => s.canCookNow);
    assert.ok(readySuggestions.length >= 1, 'Expected at least 1 canCookNow recipe from seed');
    assert.ok(readySuggestions[0].usesPerishableCount >= 1, 'Top ready recipe should prioritize use_soon perishables');
    assert.equal(readySuggestions[0].missingIngredients.length, 0);

    // Marking a stocked ingredient on a ready recipe as use_soon increases its perishable priority
    const pantryRes = await request(instance.app).get('/api/pantry').query({ search: 'aloo' }).expect(200);
    const aloo = pantryRes.body.items.find((i: { normalized_name: string }) => i.normalized_name === 'aloo');
    assert.ok(aloo);
    await request(instance.app).patch(`/api/pantry/${aloo.id}`).send({ use_soon: true }).expect(200);

    const updatedRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const updatedTop = updatedRes.body.suggestions[0];
    assert.ok(updatedTop.usesPerishableCount >= 1);
  });

  it('GET /api/recipes/suggestions respects filter=ready, filter=almost, cuisine, maxMinutes, and search', async () => {
    const readyRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ filter: 'ready' })
      .expect(200);
    assert.ok(readyRes.body.suggestions.length >= 1);
    assert.ok(readyRes.body.suggestions.every((s: { canCookNow: boolean }) => s.canCookNow === true));

    const almostRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ filter: 'almost' })
      .expect(200);
    assert.ok(almostRes.body.suggestions.length >= 1);
    assert.ok(
      almostRes.body.suggestions.every(
        (s: { canCookNow: boolean; missingIngredients: unknown[]; matchPercent: number }) =>
          !s.canCookNow && (s.missingIngredients.length <= 2 || s.matchPercent >= 70)
      )
    );

    const cuisineRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ cuisine: 'South Indian' })
      .expect(200);
    assert.ok(cuisineRes.body.suggestions.length >= 1);
    assert.ok(
      cuisineRes.body.suggestions.every((s: { cuisine: string }) => s.cuisine === 'South Indian')
    );

    const maxMinutesRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ maxMinutes: '25' })
      .expect(200);
    assert.ok(maxMinutesRes.body.suggestions.length >= 1);
    assert.ok(
      maxMinutesRes.body.suggestions.every(
        (s: { prep_minutes: number; cook_minutes: number }) => s.prep_minutes + s.cook_minutes <= 25
      )
    );

    const searchRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ search: 'paneer' })
      .expect(200);
    assert.ok(searchRes.body.suggestions.length >= 1);
    assert.ok(
      searchRes.body.suggestions.every(
        (s: {
          title: string;
          cuisine: string;
          ingredients: Array<{ name: string; normalizedName: string }>;
        }) =>
          s.title.toLowerCase().includes('paneer') ||
          s.cuisine.toLowerCase().includes('paneer') ||
          s.ingredients.some(
            (ing) =>
              ing.name.toLowerCase().includes('paneer') ||
              ing.normalizedName.toLowerCase().includes('paneer')
          )
      )
    );

    // Invalid maxMinutes -> 400
    await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ maxMinutes: '-5' })
      .expect(400);
  });

  it('GET /api/recipes/:id returns full recipe suggestion details and 404 for unknown ID', async () => {
    const listRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const first = listRes.body.suggestions[0];

    const detailRes = await request(instance.app).get(`/api/recipes/${first.id}`).expect(200);
    const recipe = detailRes.body.recipe;

    assert.equal(recipe.id, first.id);
    assert.equal(recipe.title, first.title);
    assert.ok(Array.isArray(recipe.ingredients) && recipe.ingredients.length > 0);
    assert.ok(Array.isArray(recipe.steps) && recipe.steps.length > 0);
    assert.ok(Array.isArray(recipe.prep_tasks));
    assert.equal(typeof recipe.matchPercent, 'number');
    assert.equal(typeof recipe.canCookNow, 'boolean');
    assert.ok(Array.isArray(recipe.matchedIngredients));
    assert.ok(Array.isArray(recipe.lowIngredients));
    assert.ok(Array.isArray(recipe.missingIngredients));

    // Unknown ID -> 404
    const notFound = await request(instance.app).get('/api/recipes/999999').expect(404);
    assert.equal(typeof notFound.body.error, 'string');

    // Invalid ID -> 400
    await request(instance.app).get('/api/recipes/invalid-id').expect(400);
  });
});
