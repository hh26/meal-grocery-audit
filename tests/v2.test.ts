import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.ts';
import type { MealPlanSlotWithRecipe, PantryItem, RecipeSuggestion } from '../server/src/types.ts';

describe('OneStopMealPrep V2 — Kitchen Profile API', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('GET /api/profile returns the default seeded kitchen profile', async () => {
    const res = await request(instance.app).get('/api/profile').expect(200);
    const profile = res.body.profile;

    assert.equal(profile.id, 1);
    assert.equal(profile.servings, 2);
    assert.deepEqual(profile.cooking_days, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    assert.ok(Array.isArray(profile.priorities) && profile.priorities.length > 0);
    assert.ok(Array.isArray(profile.appliances) && profile.appliances.length > 0);
    assert.deepEqual(profile.dietary, ['Vegetarian']);
    assert.deepEqual(profile.dislikes, []);
    assert.ok(Array.isArray(profile.cuisines) && profile.cuisines.length > 0);
    assert.equal(profile.onboarding_completed, false);
  });

  it('PUT /api/profile updates all profile fields and rejects invalid payloads with 400', async () => {
    const updatePayload = {
      servings: 4,
      cooking_days: ['Mon', 'Wed', 'Fri', 'Sun'],
      priorities: ['High protein', 'Tiffin-friendly'],
      appliances: ['Gas Stove', 'Pressure Cooker', 'Air Fryer'],
      dietary: ['Vegetarian', 'High-Protein Veg'],
      dislikes: ['bhindi', 'baingan'],
      cuisines: ['South Indian', 'Maharashtrian'],
      onboarding_completed: true,
    };

    const putRes = await request(instance.app)
      .put('/api/profile')
      .send(updatePayload)
      .expect(200);

    const updated = putRes.body.profile;
    assert.equal(updated.servings, 4);
    assert.deepEqual(updated.cooking_days, ['Mon', 'Wed', 'Fri', 'Sun']);
    assert.deepEqual(updated.priorities, ['High protein', 'Tiffin-friendly']);
    assert.deepEqual(updated.appliances, ['Gas Stove', 'Pressure Cooker', 'Air Fryer']);
    assert.deepEqual(updated.dietary, ['Vegetarian', 'High-Protein Veg']);
    assert.deepEqual(updated.dislikes, ['bhindi', 'baingan']);
    assert.deepEqual(updated.cuisines, ['South Indian', 'Maharashtrian']);
    assert.equal(updated.onboarding_completed, true);

    // Persisted on subsequent GET
    const getRes = await request(instance.app).get('/api/profile').expect(200);
    assert.equal(getRes.body.profile.servings, 4);
    assert.equal(getRes.body.profile.onboarding_completed, true);

    // Validation errors -> 400
    await request(instance.app).put('/api/profile').send({ servings: 0 }).expect(400);
    await request(instance.app).put('/api/profile').send({ servings: 25 }).expect(400);
    await request(instance.app).put('/api/profile').send({ cooking_days: ['Funday'] }).expect(400);
    await request(instance.app).put('/api/profile').send({ onboarding_completed: 'yes' }).expect(400);
  });
});

describe('OneStopMealPrep V2 — Weekly Meal Plan Generation & Constraints', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('POST /api/meal-plan/generate returns 21 slots, fills cooking_days, and leaves non-cooking days empty', async () => {
    await request(instance.app)
      .put('/api/profile')
      .send({
        cooking_days: ['Mon', 'Tue', 'Thu'],
        dietary: ['Vegetarian'],
        appliances: ['Gas Stove', 'Pressure Cooker', 'Kadai / Tawa', 'Mixie'],
        dislikes: [],
      })
      .expect(200);

    const genRes = await request(instance.app)
      .post('/api/meal-plan/generate')
      .send({ respectLocked: true })
      .expect(200);

    const slots = genRes.body.slots as MealPlanSlotWithRecipe[];
    assert.equal(slots.length, 21);

    const cookingDays = new Set(['Mon', 'Tue', 'Thu']);
    const expectedDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const expectedMeals = ['breakfast', 'lunch', 'dinner'];

    for (const day of expectedDays) {
      for (const mealType of expectedMeals) {
        const slot = slots.find((s) => s.day_of_week === day && s.meal_type === mealType);
        assert.ok(slot, `Missing slot for ${day}:${mealType}`);
        if (cookingDays.has(day)) {
          assert.ok(slot.recipe_id !== null && slot.recipe !== null, `Expected recipe on cooking day ${day}:${mealType}`);
        } else {
          assert.equal(slot.recipe_id, null, `Expected empty slot on non-cooking day ${day}:${mealType}`);
          assert.equal(slot.recipe, null);
        }
      }
    }

    // GET /api/meal-plan reflects the generated plan
    const getRes = await request(instance.app).get('/api/meal-plan').expect(200);
    assert.equal(getRes.body.slots.length, 21);
  });

  it('respects Vegetarian, Jain, and No Onion-Garlic dietary rules', async () => {
    // 1. Vegetarian (must exclude Non-Veg and Eggetarian)
    await request(instance.app)
      .put('/api/profile')
      .send({
        cooking_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        dietary: ['Vegetarian'],
        appliances: ['Gas Stove', 'Pressure Cooker', 'Kadai / Tawa', 'Mixie', 'Air Fryer', 'OTG / Oven'],
        dislikes: [],
      })
      .expect(200);

    const vegRes = await request(instance.app).post('/api/meal-plan/generate').send({}).expect(200);
    for (const slot of vegRes.body.slots as MealPlanSlotWithRecipe[]) {
      assert.ok(slot.recipe, `Expected recipe in ${slot.day_of_week}:${slot.meal_type}`);
      const tags = slot.recipe.dietary_tags.map((t) => t.toLowerCase());
      assert.ok(!tags.includes('non-veg') && !tags.includes('eggetarian'), `Unexpected non-veg/egg recipe: ${slot.recipe.title}`);
    }

    // 2. Jain (every assigned recipe must carry Jain tag and contain no pyaz/lehsun)
    await request(instance.app)
      .put('/api/profile')
      .send({
        cooking_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        dietary: ['Jain'],
      })
      .expect(200);

    const jainRes = await request(instance.app).post('/api/meal-plan/generate').send({}).expect(200);
    const jainFilled = (jainRes.body.slots as MealPlanSlotWithRecipe[]).filter((s) => s.recipe !== null);
    assert.ok(jainFilled.length > 0);
    for (const slot of jainFilled) {
      const tags = slot.recipe!.dietary_tags.map((t) => t.toLowerCase());
      assert.ok(tags.includes('jain'), `Non-Jain recipe assigned under Jain profile: ${slot.recipe!.title}`);
    }

    // 3. No Onion-Garlic (no assigned recipe may include pyaz or lehsun)
    await request(instance.app)
      .put('/api/profile')
      .send({
        cooking_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        dietary: ['No Onion-Garlic'],
      })
      .expect(200);

    const noOgRes = await request(instance.app).post('/api/meal-plan/generate').send({}).expect(200);
    const noOgFilled = (noOgRes.body.slots as MealPlanSlotWithRecipe[]).filter((s) => s.recipe !== null);
    assert.ok(noOgFilled.length > 0);
    for (const slot of noOgFilled) {
      const hasOnionOrGarlic = slot.recipe!.ingredients.some(
        (i) => i.normalizedName === 'pyaz' || i.normalizedName === 'lehsun'
      );
      assert.equal(hasOnionOrGarlic, false, `Recipe with pyaz/lehsun assigned under No Onion-Garlic: ${slot.recipe!.title}`);
    }
  });

  it('respects appliances (excludes Air Fryer recipes when Air Fryer is absent) and dislikes', async () => {
    await request(instance.app)
      .put('/api/profile')
      .send({
        cooking_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        dietary: ['Vegetarian'],
        appliances: ['Gas Stove', 'Pressure Cooker', 'Kadai / Tawa', 'Mixie'],
        dislikes: ['paneer', 'palak'],
      })
      .expect(200);

    const res = await request(instance.app).post('/api/meal-plan/generate').send({}).expect(200);
    const filled = (res.body.slots as MealPlanSlotWithRecipe[]).filter((s) => s.recipe !== null);
    assert.equal(filled.length, 21);

    for (const slot of filled) {
      const recipe = slot.recipe!;
      const apps = recipe.appliances_needed.map((a) => a.toLowerCase());
      assert.equal(apps.includes('air fryer'), false, `Air Fryer recipe ${recipe.title} should not be assigned`);

      const titleLower = recipe.title.toLowerCase();
      assert.equal(titleLower.includes('paneer'), false, `Disliked paneer found in title: ${recipe.title}`);
      assert.equal(titleLower.includes('palak'), false, `Disliked palak found in title: ${recipe.title}`);

      for (const ing of recipe.ingredients) {
        const nameLower = ing.name.toLowerCase();
        const normLower = ing.normalizedName.toLowerCase();
        assert.equal(
          nameLower.includes('paneer') || normLower.includes('paneer'),
          false,
          `Disliked paneer ingredient found in ${recipe.title}`
        );
        assert.equal(
          nameLower.includes('palak') || normLower.includes('palak'),
          false,
          `Disliked palak ingredient found in ${recipe.title}`
        );
      }
    }
  });
});

describe('OneStopMealPrep V2 — Slot Locking & Cooked Pantry Softening', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('PATCH /api/meal-plan/slot locks a slot and respectLocked: true preserves it across regeneration', async () => {
    await request(instance.app)
      .put('/api/profile')
      .send({
        cooking_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        dietary: ['Vegetarian'],
        cuisines: ['North Indian'],
        appliances: ['Gas Stove', 'Pressure Cooker', 'Kadai / Tawa', 'Mixie'],
        dislikes: [],
      })
      .expect(200);

    const firstGen = await request(instance.app)
      .post('/api/meal-plan/generate')
      .send({ respectLocked: true })
      .expect(200);
    const initialSlots = firstGen.body.slots as MealPlanSlotWithRecipe[];

    // Find a valid South Indian recipe different from the currently assigned Mon breakfast
    const suggestionsRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ cuisine: 'South Indian' })
      .expect(200);
    const monBreakfast = initialSlots.find((s) => s.day_of_week === 'Mon' && s.meal_type === 'breakfast')!;
    const lockedCandidate = (suggestionsRes.body.suggestions as RecipeSuggestion[]).find(
      (r) => r.id !== monBreakfast.recipe_id
    )!;
    assert.ok(lockedCandidate);

    // Lock Mon breakfast to lockedCandidate
    const lockRes = await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({
        day_of_week: 'Mon',
        meal_type: 'breakfast',
        recipe_id: lockedCandidate.id,
        is_locked: true,
      })
      .expect(200);
    assert.equal(lockRes.body.slot.recipe_id, lockedCandidate.id);
    assert.equal(lockRes.body.slot.is_locked, true);

    // Change profile cuisine priority & regenerate with respectLocked: true
    await request(instance.app)
      .put('/api/profile')
      .send({ cuisines: ['South Indian'] })
      .expect(200);

    const regenRes = await request(instance.app)
      .post('/api/meal-plan/generate')
      .send({ respectLocked: true })
      .expect(200);
    const regenSlots = regenRes.body.slots as MealPlanSlotWithRecipe[];

    const monAfter = regenSlots.find((s) => s.day_of_week === 'Mon' && s.meal_type === 'breakfast')!;
    assert.equal(monAfter.recipe_id, lockedCandidate.id);
    assert.equal(monAfter.is_locked, true);

    // At least one unlocked cooking slot should have changed when cuisine preference switched
    const changedUnlocked = regenSlots.some((s) => {
      if (s.day_of_week === 'Mon' && s.meal_type === 'breakfast') return false;
      const prev = initialSlots.find((p) => p.day_of_week === s.day_of_week && p.meal_type === s.meal_type);
      return prev && prev.recipe_id !== s.recipe_id;
    });
    assert.equal(changedUnlocked, true, 'Expected unlocked slots to regenerate when profile preferences changed');

    // Unknown recipe_id -> 404
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({ day_of_week: 'Tue', meal_type: 'lunch', recipe_id: 999999 })
      .expect(404);
  });

  it('PATCH /api/meal-plan/slot with is_cooked: true softens up to 2 plenty perishable ingredients to low', async () => {
    // Pick a recipe that uses >= 3 perishable ingredients (e.g. Palak Paneer uses palak, pyaz, tamatar, amul paneer, adrak, lehsun, hari mirch, dhania)
    const suggestionsRes = await request(instance.app)
      .get('/api/recipes/suggestions')
      .query({ search: 'Palak Paneer' })
      .expect(200);
    const palakPaneer = (suggestionsRes.body.suggestions as RecipeSuggestion[]).find(
      (r) => r.slug === 'palak-paneer' || r.title.toLowerCase().includes('palak paneer')
    )!;
    assert.ok(palakPaneer, 'Expected seeded Palak Paneer recipe');

    // Inspect pantry before cooking and ensure >= 3 perishable ingredients of this recipe are 'plenty'
    const pantryBeforeRes = await request(instance.app).get('/api/pantry').expect(200);
    const pantryBefore = pantryBeforeRes.body.items as PantryItem[];
    const recipeIngNorms = new Set(palakPaneer.ingredients.map((i) => i.normalizedName));

    const plentyPerishablesBefore = pantryBefore.filter(
      (p) => recipeIngNorms.has(p.normalized_name) && p.is_perishable && p.status === 'plenty'
    );
    assert.ok(
      plentyPerishablesBefore.length >= 3,
      `Expected >= 3 plenty perishables for ${palakPaneer.title}, found ${plentyPerishablesBefore.length}`
    );

    // Assign Palak Paneer to Wed dinner (uncooked first)
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({
        day_of_week: 'Wed',
        meal_type: 'dinner',
        recipe_id: palakPaneer.id,
        is_cooked: false,
      })
      .expect(200);

    // Mark Wed dinner as cooked
    const cookRes = await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({
        day_of_week: 'Wed',
        meal_type: 'dinner',
        is_cooked: true,
      })
      .expect(200);
    assert.equal(cookRes.body.slot.is_cooked, true);

    // Check pantry after cooking: at most 2 of those plenty perishables softened to 'low' with use_soon=false
    const pantryAfterRes = await request(instance.app).get('/api/pantry').expect(200);
    const pantryAfterMap = new Map(
      (pantryAfterRes.body.items as PantryItem[]).map((p) => [p.id, p])
    );

    const softenedItems = plentyPerishablesBefore.filter((beforeItem) => {
      const afterItem = pantryAfterMap.get(beforeItem.id)!;
      return afterItem.status === 'low';
    });

    assert.equal(
      softenedItems.length,
      2,
      `Expected exactly 2 plenty perishables to soften to low, got ${softenedItems.length}`
    );
    for (const item of softenedItems) {
      assert.equal(pantryAfterMap.get(item.id)!.use_soon, false);
    }

    // Re-sending is_cooked: true when already cooked should not soften additional items
    await request(instance.app)
      .patch('/api/meal-plan/slot')
      .send({
        day_of_week: 'Wed',
        meal_type: 'dinner',
        is_cooked: true,
      })
      .expect(200);

    const pantryRepeatRes = await request(instance.app).get('/api/pantry').expect(200);
    const pantryRepeatMap = new Map(
      (pantryRepeatRes.body.items as PantryItem[]).map((p) => [p.id, p])
    );
    const softenedAfterRepeat = plentyPerishablesBefore.filter(
      (beforeItem) => pantryRepeatMap.get(beforeItem.id)!.status === 'low'
    );
    assert.equal(softenedAfterRepeat.length, 2);
  });

  it('supports adding, updating, and removing multiple dishes per meal slot and derives search_name for checklist items', async () => {
    const recipesRes = await request(instance.app).get('/api/recipes/suggestions').expect(200);
    const recipes = recipesRes.body.suggestions as Array<{ id: number; title: string }>;
    assert.ok(recipes.length >= 3);

    const add1 = await request(instance.app)
      .post('/api/meal-plan/slot/dishes')
      .send({ day_of_week: 'Sat', meal_type: 'lunch', recipe_id: recipes[0].id })
      .expect(201);
    assert.equal(add1.body.slot.dishes.length, 1);

    const add2 = await request(instance.app)
      .post('/api/meal-plan/slot/dishes')
      .send({ day_of_week: 'Sat', meal_type: 'lunch', recipe_id: recipes[1].id })
      .expect(201);
    assert.equal(add2.body.slot.dishes.length, 2);

    const secondDishId = add2.body.slot.dishes[1].id as number;
    const swapped = await request(instance.app)
      .patch(`/api/meal-plan/dish/${secondDishId}`)
      .send({ recipe_id: recipes[2].id, is_cooked: true })
      .expect(200);
    assert.equal(swapped.body.slot.dishes[1].recipe_id, recipes[2].id);
    assert.equal(swapped.body.slot.dishes[1].is_cooked, true);

    const removed = await request(instance.app)
      .delete(`/api/meal-plan/dish/${secondDishId}`)
      .expect(200);
    assert.equal(removed.body.slot.dishes.length, 1);

    const checkRes = await request(instance.app)
      .post('/api/checklist')
      .send({ ingredient_name: 'Gobhi (Cauliflower)', shop_bucket: 'Sabzi Mandi' })
      .expect(201);
    assert.equal(checkRes.body.item.ingredient_name, 'Gobhi (Cauliflower)');
    assert.equal(checkRes.body.item.search_name, 'cauliflower');
  });
});
