import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.js';
import { getEffectiveApiKey } from '../server/src/services/settingsService.js';

describe('OneStopMealPrep — Security, Households & Bulk Delete', () => {
  let instance: AppInstance;
  const originalEncKey = process.env.SETTINGS_ENCRYPTION_KEY;

  before(() => {
    process.env.SETTINGS_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    instance = createApp(':memory:');
  });

  after(() => {
    if (originalEncKey === undefined) {
      delete process.env.SETTINGS_ENCRYPTION_KEY;
    } else {
      process.env.SETTINGS_ENCRYPTION_KEY = originalEncKey;
    }
    instance.db.close();
  });

  it('isolates data across households, auto-seeds new users, and blocks cross-household access (403)', async () => {
    // User A creates a custom pantry item
    const addA = await request(instance.app)
      .post('/api/pantry')
      .set('x-test-user-id', 'user-a')
      .send({
        name: 'User A Secret Mango',
        category: 'Sabzi & Herbs',
        shop_bucket: 'Sabzi Mandi',
        status: 'plenty',
      })
      .expect(201);
    assert.equal(addA.body.item.name, 'User A Secret Mango');

    const householdsA = await request(instance.app)
      .get('/api/households')
      .set('x-test-user-id', 'user-a')
      .expect(200);
    const householdAId = householdsA.body.activeHouseholdId as string;

    // User B gets auto-seeded with common Indian pantry & recipes, and does NOT see User A's item
    const pantryB = await request(instance.app)
      .get('/api/pantry')
      .set('x-test-user-id', 'user-b')
      .expect(200);
    assert.ok(pantryB.body.items.length >= 60, 'User B should be auto-seeded with common pantry');
    assert.equal(
      pantryB.body.items.some((i: { name: string }) => i.name === 'User A Secret Mango'),
      false
    );

    const recipesB = await request(instance.app)
      .get('/api/recipes/suggestions')
      .set('x-test-user-id', 'user-b')
      .expect(200);
    assert.ok(recipesB.body.suggestions.length >= 30, 'User B should be auto-seeded with recipes');

    // User B trying to access User A's household via x-household-id must receive 403
    await request(instance.app)
      .get('/api/pantry')
      .set('x-test-user-id', 'user-b')
      .set('x-household-id', householdAId)
      .expect(403);
  });

  it('allows joining a shared household by invite code and rotating the invite code', async () => {
    const createRes = await request(instance.app)
      .post('/api/households')
      .set('x-test-user-id', 'owner-1')
      .send({ name: 'Sharma Family Kitchen' })
      .expect(201);

    const sharedId = createRes.body.household.id as string;
    const oldInviteCode = createRes.body.household.invite_code as string;

    // Owner adds an item to the shared household
    await request(instance.app)
      .post('/api/pantry')
      .set('x-test-user-id', 'owner-1')
      .set('x-household-id', sharedId)
      .send({
        name: 'Shared Family Ghee',
        category: 'Dairy & Paneer',
        shop_bucket: 'Dairy',
        status: 'plenty',
      })
      .expect(201);

    // Partner joins using the invite code
    const joinRes = await request(instance.app)
      .post('/api/households/join')
      .set('x-test-user-id', 'partner-1')
      .send({ invite_code: oldInviteCode })
      .expect(200);
    assert.equal(joinRes.body.household.id, sharedId);

    // Partner can now read the shared household item
    const sharedPantry = await request(instance.app)
      .get('/api/pantry')
      .set('x-test-user-id', 'partner-1')
      .set('x-household-id', sharedId)
      .expect(200);
    assert.ok(
      sharedPantry.body.items.some((i: { name: string }) => i.name === 'Shared Family Ghee')
    );

    // Owner rotates invite code; old code must fail
    const rotateRes = await request(instance.app)
      .post(`/api/households/${sharedId}/rotate-invite`)
      .set('x-test-user-id', 'owner-1')
      .set('x-household-id', sharedId)
      .expect(200);
    assert.notEqual(rotateRes.body.invite_code, oldInviteCode);

    await request(instance.app)
      .post('/api/households/join')
      .set('x-test-user-id', 'stranger-1')
      .send({ invite_code: oldInviteCode })
      .expect(404);
  });

  it('encrypts BYOK Gemini API key at rest with AES-256-GCM', async () => {
    const households = await request(instance.app)
      .get('/api/households')
      .set('x-test-user-id', 'crypto-user')
      .expect(200);
    const householdId = households.body.activeHouseholdId as string;

    await request(instance.app)
      .post('/api/settings/api-key')
      .set('x-test-user-id', 'crypto-user')
      .send({ apiKey: 'AIzaSyTestSecretKey123456' })
      .expect(200);

    const row = instance.db
      .prepare("SELECT value FROM app_settings WHERE household_id = ? AND key = 'gemini_api_key'")
      .get(householdId) as { value: string } | undefined;

    assert.ok(row?.value.startsWith('enc:v1:'), 'API key must be encrypted in database');
    assert.equal(row?.value.includes('AIzaSyTestSecretKey123456'), false);

    const effective = await getEffectiveApiKey(instance.dbClient, householdId);
    assert.equal(effective.source, 'db');
    assert.equal(effective.apiKey, 'AIzaSyTestSecretKey123456');
  });

  it('supports bulk deletion of pantry items and recipes scoped to the household', async () => {
    const p1 = await request(instance.app)
      .post('/api/pantry')
      .set('x-test-user-id', 'bulk-del-user')
      .send({
        name: 'Bulk Delete Item 1',
        category: 'Kirana & Grains',
        shop_bucket: 'Kirana',
        status: 'plenty',
      })
      .expect(201);
    const p2 = await request(instance.app)
      .post('/api/pantry')
      .set('x-test-user-id', 'bulk-del-user')
      .send({
        name: 'Bulk Delete Item 2',
        category: 'Kirana & Grains',
        shop_bucket: 'Kirana',
        status: 'low',
      })
      .expect(201);

    const delPantry = await request(instance.app)
      .post('/api/pantry/bulk-delete')
      .set('x-test-user-id', 'bulk-del-user')
      .send({ ids: [p1.body.item.id, p2.body.item.id] })
      .expect(200);
    assert.equal(delPantry.body.deletedCount, 2);

    const r1 = await request(instance.app)
      .post('/api/recipes')
      .set('x-test-user-id', 'bulk-del-user')
      .send({ title: 'Bulk Delete Recipe 1' })
      .expect(201);
    const r2 = await request(instance.app)
      .post('/api/recipes')
      .set('x-test-user-id', 'bulk-del-user')
      .send({ title: 'Bulk Delete Recipe 2' })
      .expect(201);

    const delRecipes = await request(instance.app)
      .post('/api/recipes/bulk-delete')
      .set('x-test-user-id', 'bulk-del-user')
      .send({ ids: [r1.body.recipe.id, r2.body.recipe.id] })
      .expect(200);
    assert.equal(delRecipes.body.deletedCount, 2);

    await request(instance.app)
      .get(`/api/recipes/${r1.body.recipe.id}`)
      .set('x-test-user-id', 'bulk-del-user')
      .expect(404);
  });
});
