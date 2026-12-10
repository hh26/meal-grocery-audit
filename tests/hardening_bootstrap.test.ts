import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.js';

describe('OneStopMealPrep — Bootstrap & Offline Chat Quick Commands', () => {
  let instance: AppInstance;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalEncKey = process.env.SETTINGS_ENCRYPTION_KEY;

  before(() => {
    delete process.env.GEMINI_API_KEY;
    process.env.SETTINGS_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    instance = createApp(':memory:');
  });

  after(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    if (originalEncKey === undefined) {
      delete process.env.SETTINGS_ENCRYPTION_KEY;
    } else {
      process.env.SETTINGS_ENCRYPTION_KEY = originalEncKey;
    }
    instance.db.close();
  });

  it('GET /api/bootstrap returns full workspace payload scoped to active household', async () => {
    await request(instance.app)
      .post('/api/pantry')
      .set('x-test-user-id', 'bootstrap-user-1')
      .send({
        name: 'Bootstrap Paneer',
        category: 'Sabzi & Herbs',
        shop_bucket: 'Sabzi Mandi',
        status: 'plenty',
      })
      .expect(201);

    const res = await request(instance.app)
      .get('/api/bootstrap')
      .set('x-test-user-id', 'bootstrap-user-1')
      .expect(200);

    assert.ok(res.body.activeHouseholdId);
    assert.ok(Array.isArray(res.body.households));
    assert.equal(res.body.households.length, 1);
    assert.equal(res.body.pantry.items.length, 1);
    assert.equal(res.body.pantry.items[0].name, 'Bootstrap Paneer');
    assert.equal(res.body.pantry.summary.plenty, 1);
    assert.ok(Array.isArray(res.body.suggestions));
    assert.ok(res.body.suggestions.length >= 30);
    assert.ok(res.body.profile);
    assert.ok(res.body.mealPlan);
    assert.ok(res.body.checklist);
    assert.ok(res.body.prep);
    assert.ok(res.body.settings);

    // Cross-household header must be rejected
    await request(instance.app)
      .get('/api/bootstrap')
      .set('x-test-user-id', 'bootstrap-user-2')
      .set('x-household-id', res.body.activeHouseholdId)
      .expect(403);
  });

  it('POST /api/chat supports /add and /cook quick commands in offline mode without Gemini API key', async () => {
    const addRes = await request(instance.app)
      .post('/api/chat')
      .set('x-test-user-id', 'offline-chat-user')
      .send({ message: '/add 1L milk, bhindi' })
      .expect(200);

    assert.equal(addRes.body.mode, 'offline');
    assert.equal(addRes.body.mutated?.checklist, true);
    assert.match(addRes.body.reply.content, /added/i);
    assert.ok(Array.isArray(addRes.body.reply.actions) && addRes.body.reply.actions.length >= 1);

    const checklistRes = await request(instance.app)
      .get('/api/checklist')
      .set('x-test-user-id', 'offline-chat-user')
      .expect(200);
    const names = checklistRes.body.items.map((item: { ingredient_name?: string }) =>
      String(item.ingredient_name ?? '').toLowerCase()
    );
    assert.ok(names.some((n: string) => n.includes('milk')));
    assert.ok(names.some((n: string) => n.includes('bhindi')));

    const cookRes = await request(instance.app)
      .post('/api/chat')
      .set('x-test-user-id', 'offline-chat-user')
      .send({ message: '/cook' })
      .expect(200);

    assert.equal(cookRes.body.mode, 'offline');
    assert.ok(typeof cookRes.body.reply?.content === 'string' && cookRes.body.reply.content.length > 0);
  });

  it('seeds 100+ built-in dishes, supports basic dishes with no steps, and varies offline meal plans', async () => {
    const bootRes = await request(instance.app)
      .get('/api/bootstrap')
      .set('x-test-user-id', 'variety-user-1')
      .expect(200);
    assert.ok(bootRes.body.suggestions.length >= 100, `Expected >=100 dishes, got ${bootRes.body.suggestions.length}`);

    // Create basic ingredient-only dish with 0 steps via POST /api/recipes
    const basicCreate = await request(instance.app)
      .post('/api/recipes')
      .set('x-test-user-id', 'variety-user-1')
      .send({
        title: 'Quick Banana Milk',
        cuisine: 'Pan-Indian',
        meal_types: ['breakfast'],
        dietary_tags: ['Vegetarian'],
        ingredients: [{ name: 'milk', amount: 1, unit: 'cup', shopBucket: 'Dairy' }],
        steps: [],
      })
      .expect(201);
    assert.equal(basicCreate.body.recipe.steps.length, 0);

    // Bulk upload a basic dish with 0 steps
    const bulkCreate = await request(instance.app)
      .post('/api/recipes/bulk')
      .set('x-test-user-id', 'variety-user-1')
      .send({
        recipes: [
          {
            title: 'Bulk Simple Butter Bread',
            cuisine: 'Pan-Indian',
            meal_types: ['snack'],
            ingredients: [{ name: 'bread', amount: 2, unit: 'slices', shopBucket: 'Quick-Commerce' }],
            steps: [],
          },
        ],
      })
      .expect(201);
    assert.equal(bulkCreate.body.createdCount, 1);

    // Generate meal plan twice offline and verify both are valid and differ across slots
    const plan1 = await request(instance.app)
      .post('/api/meal-plan/generate')
      .set('x-test-user-id', 'variety-user-1')
      .send({ respectLocked: false })
      .expect(200);
    const plan2 = await request(instance.app)
      .post('/api/meal-plan/generate')
      .set('x-test-user-id', 'variety-user-1')
      .send({ respectLocked: false })
      .expect(200);

    const titles1 = (plan1.body.slots as Array<{ recipe_id: number | null }>).map((s) => s.recipe_id);
    const titles2 = (plan2.body.slots as Array<{ recipe_id: number | null }>).map((s) => s.recipe_id);
    assert.equal(titles1.length, 21);
    assert.equal(titles2.length, 21);
    const differs = titles1.some((id, idx) => id !== titles2[idx]);
    assert.ok(differs, 'Expected consecutive offline meal plan generations to vary dishes');
  });

  it('parses pasted recipe text offline and supports leftover carryover slots without duplicating checklist sync', async () => {
    const { parseRecipeText } = await import('../client/src/utils/recipeTextParser.ts');
    const parsedFull = parseRecipeText(
      'Paneer Bhurji\nIngredients:\n- 200g paneer\n- 2 onion\nSteps:\n1. Sauté onions.\n2. Crumble paneer and cook 4 mins.',
    );
    assert.equal(parsedFull.title, 'Paneer Bhurji');
    assert.equal(parsedFull.ingredients.length, 2);
    assert.equal(parsedFull.ingredients[0].name, 'paneer');
    assert.equal(parsedFull.ingredients[0].amount, 200);
    assert.equal(parsedFull.ingredients[0].unit, 'g');
    assert.equal(parsedFull.ingredients[0].shopBucket, 'Dairy');
    assert.equal(parsedFull.steps.length, 2);
    assert.equal(parsedFull.basicDishOnly, false);

    const parsedBasic = parseRecipeText('Curd Rice\nIngredients:\n- 1 cup rice\n- 1 cup curd');
    assert.equal(parsedBasic.title, 'Curd Rice');
    assert.equal(parsedBasic.steps.length, 0);
    assert.equal(parsedBasic.basicDishOnly, true);

    const leftoverRes = await request(instance.app)
      .patch('/api/meal-plan/slot')
      .set('x-test-user-id', 'variety-user-1')
      .send({
        day_of_week: 'Tue',
        meal_type: 'lunch',
        recipe_id: null,
        custom_title: 'Leftovers: Dal Tadka',
        is_locked: true,
      })
      .expect(200);
    assert.equal(leftoverRes.body.slot.custom_title, 'Leftovers: Dal Tadka');

    await request(instance.app)
      .post('/api/checklist/sync')
      .set('x-test-user-id', 'variety-user-1')
      .send({})
      .expect(200);
  });

  it('persists quick_cook_days on profile and prefers <=20m/basic dishes on those days', async () => {
    const profRes = await request(instance.app)
      .put('/api/profile')
      .set('x-test-user-id', 'variety-user-1')
      .send({ quick_cook_days: ['Wed'] })
      .expect(200);
    assert.deepEqual(profRes.body.profile.quick_cook_days, ['Wed']);

    const genRes = await request(instance.app)
      .post('/api/meal-plan/generate')
      .set('x-test-user-id', 'variety-user-1')
      .send({ respectLocked: false, days: ['Wed'] })
      .expect(200);

    const wedSlots = (genRes.body.slots as Array<{
      day_of_week: string;
      recipe: { prep_minutes: number; cook_minutes: number; steps: unknown[] } | null;
    }>).filter((s) => s.day_of_week === 'Wed' && s.recipe !== null);

    assert.ok(wedSlots.length > 0);
    for (const s of wedSlots) {
      const r = s.recipe!;
      assert.ok(
        r.steps.length === 0 || r.prep_minutes + r.cook_minutes <= 20,
        'Expected quick_cook_days slot to pick <=20m or basic dish',
      );
    }
  });

  it('supports household rename, join-on-signup via X-Invite-Code, member listing, and task member tagging', async () => {
    const ownerBoot = await request(instance.app)
      .get('/api/bootstrap')
      .set('x-test-user-id', 'hh-owner-1')
      .expect(200);
    const householdId = ownerBoot.body.activeHouseholdId as string;
    const inviteCode = ownerBoot.body.households[0].invite_code as string;

    // Owner can rename household
    const renameRes = await request(instance.app)
      .patch(`/api/households/${householdId}`)
      .set('x-test-user-id', 'hh-owner-1')
      .set('x-household-id', householdId)
      .send({ name: 'Sharma Kitchen' })
      .expect(200);
    assert.equal(renameRes.body.name, 'Sharma Kitchen');

    // New user joins directly via X-Invite-Code on first request instead of creating "My Kitchen"
    const joinBoot = await request(instance.app)
      .get('/api/bootstrap')
      .set('x-test-user-id', 'hh-member-2')
      .set('x-invite-code', inviteCode)
      .expect(200);
    assert.equal(joinBoot.body.activeHouseholdId, householdId);
    assert.equal(joinBoot.body.households.length, 1);
    assert.equal(joinBoot.body.households[0].name, 'Sharma Kitchen');
    assert.equal(joinBoot.body.households[0].role, 'member');

    // Non-owner cannot rename household
    await request(instance.app)
      .patch(`/api/households/${householdId}`)
      .set('x-test-user-id', 'hh-member-2')
      .set('x-household-id', householdId)
      .send({ name: 'Hijacked' })
      .expect(403);

    // Member updates their own display name
    await request(instance.app)
      .patch(`/api/households/${householdId}/member-name`)
      .set('x-test-user-id', 'hh-member-2')
      .set('x-household-id', householdId)
      .send({ name: 'Priya' })
      .expect(200);

    // Members list returns both owner and Priya
    const membersRes = await request(instance.app)
      .get(`/api/households/${householdId}/members`)
      .set('x-test-user-id', 'hh-owner-1')
      .set('x-household-id', householdId)
      .expect(200);
    assert.equal(membersRes.body.members.length, 2);
    const priya = (membersRes.body.members as Array<{ user_id: string; name: string }>).find(
      (m) => m.user_id === 'hh-member-2',
    );
    assert.equal(priya?.name, 'Priya');

    // Tag recurring task to Priya and verify assignee persists & carries over
    const createTaskRes = await request(instance.app)
      .post('/api/tasks')
      .set('x-test-user-id', 'hh-owner-1')
      .set('x-household-id', householdId)
      .send({
        title: 'Buy milk',
        category: 'Errands',
        due_date: '2026-12-10',
        recurrence: 'daily',
        assigned_to: 'hh-member-2',
        assigned_to_name: 'Priya',
      })
      .expect(201);
    assert.equal(createTaskRes.body.task.assigned_to, 'hh-member-2');
    assert.equal(createTaskRes.body.task.assigned_to_name, 'Priya');

    const completeRes = await request(instance.app)
      .patch(`/api/tasks/${createTaskRes.body.task.id}`)
      .set('x-test-user-id', 'hh-owner-1')
      .set('x-household-id', householdId)
      .send({ is_done: true })
      .expect(200);
    assert.equal(completeRes.body.nextTask?.assigned_to, 'hh-member-2');
    assert.equal(completeRes.body.nextTask?.assigned_to_name, 'Priya');
  });
});
