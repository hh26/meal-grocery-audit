import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.ts';
import type { PantryItem, PrepTask, RecipeSuggestion } from '../server/src/types.ts';

describe('OneStopMealPrep V4 — Batch Meal Prep Planner API', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('GET /api/prep returns empty initial prep tasks ([])', async () => {
    const res = await request(instance.app).get('/api/prep').expect(200);
    assert.deepEqual(res.body.tasks, []);
  });

  it('POST /api/prep/generate on an empty meal plan falls back to smart pantry-based batch prep tasks (>= 3)', async () => {
    const res = await request(instance.app).post('/api/prep/generate').expect(200);
    const tasks = res.body.tasks as PrepTask[];

    assert.ok(tasks.length >= 3, `Expected >= 3 pantry fallback prep tasks, got ${tasks.length}`);
    for (const task of tasks) {
      assert.equal(typeof task.id, 'number');
      assert.ok(task.title.length > 0);
      assert.ok(
        ['Soaking', 'Gravy Base', 'Batter', 'Chutney & Paste', 'Chopping'].includes(task.category)
      );
      assert.ok(task.lead_time.length > 0);
      assert.ok(task.storage_note.length > 0);
      assert.ok(Array.isArray(task.linked_recipes) && task.linked_recipes.length >= 1);
      assert.equal(task.is_done, false);
    }

    // Should include palak / dhania use_soon rescue tasks from initial seed
    assert.ok(
      tasks.some((t) => t.title.toLowerCase().includes('palak')),
      'Expected palak rescue prep task from use_soon seeded palak'
    );
  });

  it('PATCH /api/prep/:id toggles is_done and returns 404 on unknown ID', async () => {
    const listRes = await request(instance.app).get('/api/prep').expect(200);
    const first = (listRes.body.tasks as PrepTask[])[0];
    assert.ok(first);

    const markDone = await request(instance.app)
      .patch(`/api/prep/${first.id}`)
      .send({ is_done: true })
      .expect(200);
    assert.equal(markDone.body.task.id, first.id);
    assert.equal(markDone.body.task.is_done, true);

    const markUndone = await request(instance.app)
      .patch(`/api/prep/${first.id}`)
      .send({ is_done: false })
      .expect(200);
    assert.equal(markUndone.body.task.is_done, false);

    // 404 on unknown ID, 400 on invalid ID or body
    await request(instance.app).patch('/api/prep/999999').send({ is_done: true }).expect(404);
    await request(instance.app).patch('/api/prep/not-a-number').send({ is_done: true }).expect(400);
    await request(instance.app).patch(`/api/prep/${first.id}`).send({ is_done: 'yes' }).expect(400);
  });

  it('POST /api/prep/generate with active meal plan deduplicates shared prep tasks, merges linked_recipes, and preserves is_done', async () => {
    // Pick seeded recipes that have prep tasks (e.g., Punjabi Rajma Chawal & Dhaba Dal Tadka & Homestyle Palak Paneer)
    const suggestionsRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const recipes = suggestionsRes.body.suggestions as RecipeSuggestion[];

    const rajma = recipes.find((r) => r.slug === 'rajma-chawal')!;
    const dalTadka = recipes.find((r) => r.slug === 'dal-tadka-jeera-rice')!;
    const palakPaneer = recipes.find((r) => r.slug === 'palak-paneer')!;
    assert.ok(rajma && dalTadka && palakPaneer);

    // Insert a 4th recipe in the test DB sharing the exact prep task title 'Onion-Tomato Bhuna Masala Base'
    const sharedPrepTasks = [
      {
        title: 'Onion-Tomato Bhuna Masala Base',
        category: 'Gravy Base',
        leadTime: 'Weekend batch',
        storageNote: 'Keeps 4 days in fridge',
      },
    ];
    const insertInfo = instance.db
      .prepare(`
        INSERT INTO recipes (
          slug, title, cuisine, meal_types, dietary_tags, appliances_needed,
          prep_minutes, cook_minutes, servings, protein_grams, calories,
          ingredients_json, steps_json, prep_tasks_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        'test-bhuna-paneer-masala',
        'Test Bhuna Paneer Masala',
        'North Indian',
        JSON.stringify(['dinner']),
        JSON.stringify(['Vegetarian']),
        JSON.stringify(['Kadai / Tawa']),
        10,
        15,
        2,
        18,
        350,
        JSON.stringify(rajma.ingredients),
        JSON.stringify(rajma.steps),
        JSON.stringify(sharedPrepTasks)
      );
    const customRecipeId = Number(insertInfo.lastInsertRowid);

    // Assign all 4 recipes to meal_plan_slots
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({ day_of_week: 'Mon', meal_type: 'lunch', recipe_id: rajma.id })
      .expect(200);
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({ day_of_week: 'Tue', meal_type: 'dinner', recipe_id: dalTadka.id })
      .expect(200);
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({ day_of_week: 'Wed', meal_type: 'lunch', recipe_id: palakPaneer.id })
      .expect(200);
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({ day_of_week: 'Thu', meal_type: 'dinner', recipe_id: customRecipeId })
      .expect(200);

    const gen1 = await request(instance.app)
      .post('/api/prep/generate')
      .send({ fromDay: 'Mon' })
      .expect(200);
    const tasks1 = gen1.body.tasks as PrepTask[];

    // 'Onion-Tomato Bhuna Masala Base' must appear only once with both recipe titles merged in linked_recipes
    const bhunaTasks = tasks1.filter(
      (t) => t.title.toLowerCase() === 'onion-tomato bhuna masala base'
    );
    assert.equal(bhunaTasks.length, 1, 'Expected identical prep task to be consolidated into 1 row');
    assert.ok(bhunaTasks[0].linked_recipes.includes(rajma.title));
    assert.ok(bhunaTasks[0].linked_recipes.includes('Test Bhuna Paneer Masala'));

    // Mark the consolidated task as done
    await request(instance.app)
      .patch(`/api/prep/${bhunaTasks[0].id}`)
      .send({ is_done: true })
      .expect(200);

    // Re-generate and ensure is_done: true is preserved for that task
    const gen2 = await request(instance.app)
      .post('/api/prep/generate')
      .send({ fromDay: 'Mon' })
      .expect(200);
    const tasks2 = gen2.body.tasks as PrepTask[];
    const bhunaAfter = tasks2.find(
      (t) => t.title.toLowerCase() === 'onion-tomato bhuna masala base'
    );
    assert.ok(bhunaAfter);
    assert.equal(bhunaAfter.is_done, true);

    // Unchecked tasks remain is_done: false
    const otherTask = tasks2.find((t) => t.id !== bhunaAfter.id);
    assert.ok(otherTask);
    assert.equal(otherTask.is_done, false);

    // Generating from Thu onward skips Mon–Wed slots
    const genThu = await request(instance.app)
      .post('/api/prep/generate')
      .send({ fromDay: 'Thu' })
      .expect(200);
    const thuTasks = genThu.body.tasks as PrepTask[];
    const thuBhuna = thuTasks.find(
      (t) => t.title.toLowerCase() === 'onion-tomato bhuna masala base'
    );
    assert.ok(thuBhuna);
    assert.ok(thuBhuna.linked_recipes.includes('Test Bhuna Paneer Masala'));
    assert.equal(thuBhuna.linked_recipes.includes(rajma.title), false);
    assert.ok(thuBhuna.lead_time.includes('Thu'));
  });
});

describe('OneStopMealPrep V4 — Mark Recipe Cooked API', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('POST /api/recipes/:id/cooked with empty body softens up to 2 plenty perishables to low', async () => {
    const suggestionsRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ search: 'Palak Paneer' })
      .expect(200);
    const palakPaneer = (suggestionsRes.body.suggestions as RecipeSuggestion[]).find(
      (r) => r.slug === 'palak-paneer' || r.title.toLowerCase().includes('palak paneer')
    )!;
    assert.ok(palakPaneer);

    const pantryBeforeRes = await request(instance.app).get('/api/pantry').expect(200);
    const pantryBefore = pantryBeforeRes.body.items as PantryItem[];
    const ingNorms = new Set(palakPaneer.ingredients.map((i) => i.normalizedName));
    const plentyPerishablesBefore = pantryBefore.filter(
      (p) => ingNorms.has(p.normalized_name) && p.is_perishable && p.status === 'plenty'
    );
    assert.ok(plentyPerishablesBefore.length >= 3);

    const cookedRes = await request(instance.app)
      .post(`/api/recipes/${palakPaneer.id}/cooked`)
      .send({})
      .expect(200);

    const updatedPantry = cookedRes.body.updatedPantry as PantryItem[];
    assert.equal(updatedPantry.length, 2);
    for (const item of updatedPantry) {
      assert.equal(item.status, 'low');
      assert.equal(item.use_soon, false);
      assert.equal(item.is_perishable, true);
    }
  });

  it('POST /api/recipes/:id/cooked applies explicit markLowIds and markOutIds and returns 404 for unknown recipe ID', async () => {
    const suggestionsRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const recipe = (suggestionsRes.body.suggestions as RecipeSuggestion[])[0];

    const pantryRes = await request(instance.app).get('/api/pantry').expect(200);
    const plentyItems = (pantryRes.body.items as PantryItem[]).filter((p) => p.status === 'plenty');
    assert.ok(plentyItems.length >= 2);

    const lowTarget = plentyItems[0];
    const outTarget = plentyItems[1];

    const res = await request(instance.app)
      .post(`/api/recipes/${recipe.id}/cooked`)
      .send({
        markLowIds: [lowTarget.id],
        markOutIds: [outTarget.id],
      })
      .expect(200);

    const updated = res.body.updatedPantry as PantryItem[];
    assert.equal(updated.length, 2);

    const updatedLow = updated.find((u) => u.id === lowTarget.id)!;
    const updatedOut = updated.find((u) => u.id === outTarget.id)!;
    assert.equal(updatedLow.status, 'low');
    assert.equal(updatedLow.use_soon, false);
    assert.equal(updatedOut.status, 'out');
    assert.equal(updatedOut.use_soon, false);

    // Unknown recipe ID -> 404; invalid recipe ID -> 400
    await request(instance.app).post('/api/recipes/999999/cooked').send({}).expect(404);
    await request(instance.app).post('/api/recipes/bad-id/cooked').send({}).expect(400);
  });
});
