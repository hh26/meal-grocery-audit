import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.ts';
import {
  expandSmartText,
  getSmartSuggestions,
  normalizeKitchenText,
} from '../client/src/lib/smartText.ts';
import type { RecipeSuggestion } from '../client/src/types/api.ts';

describe('OneStopMealPrep — Smart Text Expansion & Normalization', () => {
  it('expands slash commands and +shorthand into natural commands', () => {
    assert.equal(expandSmartText('/cook'), 'What can I cook right now?');
    assert.equal(expandSmartText('/breakfast'), 'High-protein veg breakfast ideas');
    assert.equal(
      expandSmartText('/bought one kg takali, half kg vendakai'),
      'I bought 1kg thakkali, 500g vendakkai',
    );
    assert.equal(expandSmartText('/add one litre milk, bhindi'), 'Add 1L milk, bhindi to list');
    assert.equal(expandSmartText('+1L milk, +250g paneer'), 'Add 1L milk, 250g paneer to list');
    assert.equal(expandSmartText('/low onion'), 'Running low on onion');
    assert.equal(expandSmartText('/out oil'), 'Out of oil');
    assert.equal(expandSmartText('/plan'), 'Generate my weekly meal plan');
    assert.equal(expandSmartText('/prep'), 'Generate my batch prep tasks');
    assert.equal(expandSmartText('/sync'), 'Sync my shopping list');
    assert.equal(expandSmartText('/masala'), 'Stock my masala dabba');
  });

  it('normalizes spoken/typed quantities and Tamil-English aliases', () => {
    assert.equal(
      normalizeKitchenText('I bought one kg takali and one bunch kotthamalli'),
      'I bought 1kg thakkali and 1 bunch kothamalli',
    );
    assert.equal(
      normalizeKitchenText('Add half kg vendakai and one litre milk to list'),
      'Add 500g vendakkai and 1L milk to list',
    );
  });

  it('computes live slash, staple, and recipe suggestions', () => {
    const slash = getSmartSuggestions('/', []);
    assert.ok(slash.some((s) => s.id === 'cmd:/cook'));
    assert.ok(slash.some((s) => s.id === 'cmd:/bought'));

    const filtered = getSmartSuggestions('/bo', []);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 'cmd:/bought');

    const staples = getSmartSuggestions('I bought pan', []);
    assert.ok(staples.some((s) => s.applyText === 'I bought 250g paneer'));

    const recipes = [
      {
        id: 1,
        title: 'Paneer Bhurji',
        protein_grams: 22,
        prep_minutes: 15,
      },
      {
        id: 2,
        title: 'Moong Dal Chilla',
        protein_grams: 18,
        prep_minutes: 20,
      },
    ] as RecipeSuggestion[];

    const swapMatches = getSmartSuggestions('/swap Tue dinner to pan', recipes);
    assert.equal(swapMatches.length, 1);
    assert.equal(swapMatches[0].applyText, '/swap Tue dinner to Paneer Bhurji');
  });
});

describe('OneStopMealPrep — Smart Text + Chat API End-to-End', () => {
  let instance: AppInstance;

  before(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('executes /cook, /bought, +item, and /breakfast through /api/chat', async () => {
    const rCook = await request(instance.app)
      .post('/api/chat')
      .send({ message: expandSmartText('/cook') })
      .expect(200);
    assert.ok(rCook.body.reply.content.length > 0);

    const rBought = await request(instance.app)
      .post('/api/chat')
      .send({ message: expandSmartText('/bought 1kg tomato and coriander') })
      .expect(200);
    assert.equal(rBought.body.mutated.pantry, true);

    const rPlus = await request(instance.app)
      .post('/api/chat')
      .send({ message: '+1L milk' })
      .expect(200);
    assert.equal(rPlus.body.mutated.checklist, true);

    const rBreakfast = await request(instance.app)
      .post('/api/chat')
      .send({ message: expandSmartText('/breakfast') })
      .expect(200);
    assert.ok(rBreakfast.body.reply.content.length > 0);
  });
});
