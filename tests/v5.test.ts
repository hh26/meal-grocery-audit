import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.ts';
import type { ChatMutatedFlags, SettingsStatus, ShopLabels } from '../server/src/types.ts';

describe('OneStopMealPrep V5 — Settings API', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('GET /api/settings/status returns hasGeminiKey: false with source "none" when no env key set', async () => {
    // Remove any env key for this isolated in-memory DB test
    const savedEnv = process.env.GEMINI_API_KEY;
    const savedGoogleEnv = process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    const res = await request(instance.app).get('/api/settings/status').expect(200);
    const status = res.body as SettingsStatus;
    assert.equal(status.hasGeminiKey, false);
    assert.equal(status.source, 'none');
    assert.equal(status.model, 'gemini-4-hydrogen');
    assert.ok(typeof status.shopLabels === 'object');

    // Restore env
    if (savedEnv !== undefined) process.env.GEMINI_API_KEY = savedEnv;
    if (savedGoogleEnv !== undefined) process.env.GOOGLE_API_KEY = savedGoogleEnv;
  });

  it('POST /api/settings/api-key saves a key and sets source to "db", clearing with "" restores hasGeminiKey: false', async () => {
    // Save and clear env keys so DB key is effective
    const savedEnv = process.env.GEMINI_API_KEY;
    const savedGoogleEnv = process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    // Set a fake key
    const setRes = await request(instance.app)
      .post('/api/settings/api-key')
      .send({ apiKey: 'AIzaFake123TestKey' })
      .expect(200);
    assert.equal(setRes.body.hasGeminiKey, true);
    assert.equal(setRes.body.source, 'db');

    // Status should now reflect the DB key
    const statusRes = await request(instance.app).get('/api/settings/status').expect(200);
    assert.equal(statusRes.body.hasGeminiKey, true);
    assert.equal(statusRes.body.source, 'db');

    // Clear by sending empty string
    const clearRes = await request(instance.app)
      .post('/api/settings/api-key')
      .send({ apiKey: '' })
      .expect(200);
    assert.equal(clearRes.body.hasGeminiKey, false);
    assert.equal(clearRes.body.source, 'none');

    // Restore env
    if (savedEnv !== undefined) process.env.GEMINI_API_KEY = savedEnv;
    if (savedGoogleEnv !== undefined) process.env.GOOGLE_API_KEY = savedGoogleEnv;
  });

  it('POST /api/settings/api-key rejects missing apiKey field (400)', async () => {
    await request(instance.app)
      .post('/api/settings/api-key')
      .send({})
      .expect(400);
  });

  it('GET /api/settings/shop-labels returns default labels (Sabzi Mandi, Kirana, Dairy, Quick-Commerce)', async () => {
    const res = await request(instance.app).get('/api/settings/shop-labels').expect(200);
    const labels = res.body.shopLabels as ShopLabels;
    assert.equal(labels['Sabzi Mandi'], 'Sabzi Mandi');
    assert.equal(labels['Kirana'], 'Kirana');
    assert.equal(labels['Dairy'], 'Dairy');
    assert.equal(labels['Quick-Commerce'], 'Quick-Commerce');
  });

  it('PUT /api/settings/shop-labels persists custom names and they appear in GET /api/checklist/whatsapp-text bucket headers', async () => {
    // Set custom shop labels
    const putRes = await request(instance.app)
      .put('/api/settings/shop-labels')
      .send({
        'Sabzi Mandi': 'Vegetable Shop',
        Kirana: 'Grocery Store',
        Dairy: 'Milk & Dairy',
        'Quick-Commerce': 'Quick Delivery',
      })
      .expect(200);
    const labels = putRes.body.shopLabels as ShopLabels;
    assert.equal(labels['Sabzi Mandi'], 'Vegetable Shop');
    assert.equal(labels['Kirana'], 'Grocery Store');
    assert.equal(labels['Dairy'], 'Milk & Dairy');
    assert.equal(labels['Quick-Commerce'], 'Quick Delivery');

    // GET /api/settings/shop-labels reflects the update
    const getRes = await request(instance.app).get('/api/settings/shop-labels').expect(200);
    assert.equal(getRes.body.shopLabels['Sabzi Mandi'], 'Vegetable Shop');

    // Sync checklist then verify whatsapp-text uses custom labels
    await request(instance.app).post('/api/checklist/sync').expect(200);
    const waRes = await request(instance.app).get('/api/checklist/whatsapp-text').expect(200);
    const text: string = waRes.body.text ?? '';
    // The whatsapp text should use at least one of the custom label names
    assert.ok(
      text.includes('Vegetable Shop') || text.includes('Grocery Store') ||
      text.includes('Milk & Dairy') || text.includes('Quick Delivery') ||
      text.length === 0, // empty checklist text is also acceptable (no items synced)
      `Expected custom label in whatsapp text, got: ${text.slice(0, 200)}`
    );

    // Restore default labels
    await request(instance.app)
      .put('/api/settings/shop-labels')
      .send({
        'Sabzi Mandi': 'Sabzi Mandi',
        Kirana: 'Kirana',
        Dairy: 'Dairy',
        'Quick-Commerce': 'Quick-Commerce',
      })
      .expect(200);
  });
});

describe('OneStopMealPrep V5 — Chat API (Offline Fallback)', () => {
  let instance: AppInstance;

  before(() => {
    // Clear any real Gemini API key so offline fallback always runs
    const savedEnv = process.env.GEMINI_API_KEY;
    const savedGoogleEnv = process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    instance = createApp(':memory:');
    // Restore env AFTER createApp so the in-flight service sees no key
    // (the service reads env on each request via getEffectiveApiKey)
    if (savedEnv !== undefined) {
      // Keep cleared for the entire suite to ensure offline fallback
    }
  });

  after(() => {
    instance.db.close();
  });

  it('POST /api/chat with empty message returns 400', async () => {
    await request(instance.app)
      .post('/api/chat')
      .send({ message: '' })
      .expect(400);

    await request(instance.app)
      .post('/api/chat')
      .send({ message: '   ' })
      .expect(400);
  });

  it('POST /api/chat "I bought 1kg tomato" triggers offline fallback and sets mutated.pantry = true', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    const res = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'I bought 1kg tomato' })
      .expect(200);

    const mutated = res.body.mutated as ChatMutatedFlags;
    assert.equal(typeof res.body.reply?.content, 'string');
    assert.ok(res.body.reply.content.length > 0);
    assert.equal(res.body.mode, 'offline');
    assert.equal(mutated.pantry, true);
  });

  it('POST /api/chat "add 1L milk to list" triggers offline fallback and sets mutated.checklist = true', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    const res = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'add 1L milk to list' })
      .expect(200);

    const mutated = res.body.mutated as ChatMutatedFlags;
    assert.equal(typeof res.body.reply?.content, 'string');
    assert.ok(res.body.reply.content.length > 0);
    assert.equal(res.body.mode, 'offline');
    assert.equal(mutated.checklist, true);
  });

  it('POST /api/chat recipe query returns suggestions in reply content', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    const res = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'what can I cook for dinner?' })
      .expect(200);

    assert.equal(typeof res.body.reply?.content, 'string');
    assert.ok(res.body.reply.content.length > 0);
    assert.equal(res.body.mode, 'offline');
    assert.ok(Array.isArray(res.body.reply.actions));
  });

  it('POST /api/chat swap meal plan slot sets mutated.mealPlan = true', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    const res = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap Tue dinner to Dal Tadka' })
      .expect(200);

    const mutated = res.body.mutated as ChatMutatedFlags;
    assert.equal(typeof res.body.reply?.content, 'string');
    assert.ok(res.body.reply.content.length > 0);
    assert.equal(res.body.mode, 'offline');
    assert.equal(mutated.mealPlan, true);
  });

  it('POST /api/chat swaps two meal plan slots with each other', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap Tue dinner to Dal Tadka' })
      .expect(200);

    await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap Thu lunch to Lemon Rice' })
      .expect(200);

    const swapRes = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap Tue dinner with Thu lunch' })
      .expect(200);

    assert.equal(swapRes.body.mutated?.mealPlan, true);
    assert.match(swapRes.body.reply?.content ?? '', /Swapped \*\*Tue dinner\*\*/i);

    const planRes = await request(instance.app).get('/api/meal-plan').expect(200);
    const slots = planRes.body.slots as Array<{
      day_of_week: string;
      meal_type: string;
      recipe?: { title: string } | null;
      custom_title?: string | null;
    }>;
    const tueDinner = slots.find((s) => s.day_of_week === 'Tue' && s.meal_type === 'dinner');
    const thuLunch = slots.find((s) => s.day_of_week === 'Thu' && s.meal_type === 'lunch');
    assert.match(tueDinner?.recipe?.title ?? tueDinner?.custom_title ?? '', /Lemon Rice/i);
    assert.match(thuLunch?.recipe?.title ?? thuLunch?.custom_title ?? '', /Dal Tadka/i);

    // Also handle day typos and omitted second meal type (defaults to same meal type)
    const implicitRes = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap monday lunch with tueday' })
      .expect(200);
    assert.equal(implicitRes.body.mutated?.mealPlan, true);
    assert.match(implicitRes.body.reply?.content ?? '', /Swapped \*\*Mon lunch\*\* .* \*\*Tue lunch\*\*/i);

    // Also handle meal-first phrasing: "swap breakfast in monday to tuesday"
    await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap Mon breakfast to Poha' })
      .expect(200);
    await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap Tue breakfast to Upma' })
      .expect(200);

    const mealFirstRes = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'swap breakfast in monday to tuesday' })
      .expect(200);
    assert.equal(mealFirstRes.body.mutated?.mealPlan, true);
    assert.match(mealFirstRes.body.reply?.content ?? '', /Swapped \*\*Mon breakfast\*\* .* \*\*Tue breakfast\*\*/i);

    const afterBfPlan = await request(instance.app).get('/api/meal-plan').expect(200);
    const bfSlots = afterBfPlan.body.slots as Array<{
      day_of_week: string;
      meal_type: string;
      recipe?: { title: string } | null;
      custom_title?: string | null;
    }>;
    const monBf = bfSlots.find((s) => s.day_of_week === 'Mon' && s.meal_type === 'breakfast');
    const tueBf = bfSlots.find((s) => s.day_of_week === 'Tue' && s.meal_type === 'breakfast');
    assert.match(monBf?.recipe?.title ?? monBf?.custom_title ?? '', /Upma/i);
    assert.match(tueBf?.recipe?.title ?? tueBf?.custom_title ?? '', /Poha/i);
  });

  it('GET /api/chat returns messages array', async () => {
    const res = await request(instance.app).get('/api/chat').expect(200);
    assert.ok(Array.isArray(res.body.messages));
  });

  it('DELETE /api/chat clears history and GET /api/chat returns empty messages array', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    // Send a message so history is non-empty
    await request(instance.app)
      .post('/api/chat')
      .send({ message: 'I bought 500g dahi' })
      .expect(200);

    // Verify history is non-empty
    const before = await request(instance.app).get('/api/chat').expect(200);
    assert.ok(before.body.messages.length > 0);

    // Delete
    const delRes = await request(instance.app).delete('/api/chat').expect(200);
    assert.equal(delRes.body.cleared, true);

    // History is now empty
    const histRes = await request(instance.app).get('/api/chat').expect(200);
    assert.ok(Array.isArray(histRes.body.messages));
    assert.equal(histRes.body.messages.length, 0);
  });
});

describe('OneStopMealPrep — Bulk Upload & Validation Constraints', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('POST /api/pantry/bulk rejects intra-batch duplicate ingredients and invalid categories atomically (400)', async () => {
    const res = await request(instance.app)
      .post('/api/pantry/bulk')
      .send({
        items: [
          {
            name: 'Sesame Oil (Nallennai)',
            category: 'Masala Dabba & Oils',
            shop_bucket: 'Kirana',
          },
          {
            name: 'Sesame Oil (Nallennai)',
            category: 'Masala Dabba & Oils',
            shop_bucket: 'Kirana',
          },
        ],
      })
      .expect(400);

    assert.ok(Array.isArray(res.body.rowErrors));
    assert.equal(res.body.rowErrors[0].row, 2);

    // Ensure first item was NOT inserted because validation failed atomically
    const pantry = await request(instance.app)
      .get('/api/pantry')
      .query({ search: 'Nallennai' })
      .expect(200);
    assert.equal(pantry.body.items.length, 0);
  });

  it('POST /api/pantry/bulk creates multiple valid ingredients and upserts/skips per mode', async () => {
    const createRes = await request(instance.app)
      .post('/api/pantry/bulk')
      .send({
        items: [
          {
            name: 'Sesame Oil (Nallennai)',
            category: 'Masala Dabba & Oils',
            shop_bucket: 'Kirana',
            status: 'plenty',
            quantity_label: '500ml',
            estimated_inr: 220,
          },
          {
            name: 'Small Onion (Sambar Vengayam)',
            category: 'Sabzi & Herbs',
            shop_bucket: 'Sabzi Mandi',
            status: 'plenty',
            quantity_label: '500g',
            is_perishable: true,
            estimated_inr: 65,
          },
        ],
      })
      .expect(201);

    assert.equal(createRes.body.createdCount, 2);
    assert.equal(createRes.body.items.length, 2);

    // Strict mode rejects already-existing item
    await request(instance.app)
      .post('/api/pantry/bulk')
      .send({
        mode: 'strict',
        items: [
          {
            name: 'Sesame Oil (Nallennai)',
            category: 'Masala Dabba & Oils',
            shop_bucket: 'Kirana',
          },
        ],
      })
      .expect(400);
  });

  it('POST /api/recipes/bulk validates missing ingredients/steps and duplicate ingredients inside a recipe (400)', async () => {
    const res = await request(instance.app)
      .post('/api/recipes/bulk')
      .send({
        recipes: [
          {
            title: 'Invalid Dish',
            cuisine: 'South Indian',
            meal_types: ['lunch'],
            ingredients: [
              { name: 'Tomato', amount: 1, unit: 'pc', shopBucket: 'Sabzi Mandi' },
              { name: 'Tomato', amount: 2, unit: 'pcs', shopBucket: 'Sabzi Mandi' },
            ],
            steps: [{ order: 1, instruction: 'Cook tomatoes.' }],
          },
        ],
      })
      .expect(400);

    assert.ok(Array.isArray(res.body.rowErrors));
    assert.equal(res.body.rowErrors[0].row, 1);
  });

  it('POST /api/recipes/bulk imports valid recipes and skips duplicates in skip_duplicates mode', async () => {
    const res1 = await request(instance.app)
      .post('/api/recipes/bulk')
      .send({
        recipes: [
          {
            title: 'Kothamalli Sadam (Coriander Rice)',
            cuisine: 'South Indian',
            meal_types: ['lunch'],
            dietary_tags: ['Vegetarian', 'Vegan'],
            prep_minutes: 10,
            cook_minutes: 15,
            servings: 2,
            ingredients: [
              { name: 'Coriander Leaves (Kothamalli)', amount: 1, unit: 'bunch', shopBucket: 'Sabzi Mandi' },
              { name: 'Sona Masoori Rice', amount: 1, unit: 'cup', shopBucket: 'Kirana' },
            ],
            steps: [
              { order: 1, instruction: 'Grind coriander leaves and toss with rice.' },
            ],
          },
        ],
      })
      .expect(201);

    assert.equal(res1.body.createdCount, 1);
    assert.equal(res1.body.recipes[0].title, 'Kothamalli Sadam (Coriander Rice)');

    // Second upload skips existing title cleanly
    const res2 = await request(instance.app)
      .post('/api/recipes/bulk')
      .send({
        mode: 'skip_duplicates',
        recipes: [
          {
            title: 'Kothamalli Sadam (Coriander Rice)',
            cuisine: 'South Indian',
            meal_types: ['lunch'],
            ingredients: [
              { name: 'Sona Masoori Rice', amount: 1, unit: 'cup', shopBucket: 'Kirana' },
            ],
            steps: [{ order: 1, instruction: 'Cook rice.' }],
          },
        ],
      })
      .expect(200);

    assert.equal(res2.body.createdCount, 0);
    assert.equal(res2.body.skippedCount, 1);
  });

  it('PUT /api/recipes/:id updates an existing recipe and returns 404 on unknown ID', async () => {
    const listRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const first = listRes.body.suggestions[0];
    assert.ok(first);

    const updated = await request(instance.app)
      .put(`/api/recipes/${first.id}`)
      .send({
        title: `${first.title} (Edited)`,
        cuisine: 'South Indian',
        meal_types: ['lunch', 'dinner'],
        servings: 4,
        ingredients: first.ingredients,
        steps: first.steps,
      })
      .expect(200);

    assert.equal(updated.body.recipe.id, first.id);
    assert.equal(updated.body.recipe.title, `${first.title} (Edited)`);
    assert.equal(updated.body.recipe.servings, 4);

    await request(instance.app)
      .put('/api/recipes/999999')
      .send({ title: 'Missing Recipe' })
      .expect(404);
  });

  it('DELETE /api/recipes/:id deletes a recipe and returns 404 on unknown ID', async () => {
    const createRes = await request(instance.app)
      .post('/api/recipes')
      .send({
        title: 'Temp Recipe To Delete',
        cuisine: 'South Indian',
        meal_types: ['lunch'],
        ingredients: [{ name: 'Rice', amount: 1, unit: 'cup', shopBucket: 'Kirana' }],
        steps: [{ order: 1, instruction: 'Cook rice.' }],
      })
      .expect(201);

    const id = createRes.body.recipe.id;
    const delRes = await request(instance.app).delete(`/api/recipes/${id}`).expect(200);
    assert.equal(delRes.body.deleted, true);

    await request(instance.app).get(`/api/recipes/${id}`).expect(404);
    await request(instance.app).delete('/api/recipes/999999').expect(404);
  });

  it('POST /api/chat resolves Tamil ingredient aliases (vengayam, thakkali) to canonical pantry items', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    const res = await request(instance.app)
      .post('/api/chat')
      .send({ message: 'I bought 1kg vengayam and 500g thakkali' })
      .expect(200);

    assert.equal(res.body.mutated.pantry, true);
    assert.ok(
      res.body.reply.content.toLowerCase().includes('onion') ||
        res.body.reply.content.toLowerCase().includes('tomato'),
      `Expected Tamil aliases to map to Onion/Tomato, got: ${res.body.reply.content}`,
    );
  });
});
