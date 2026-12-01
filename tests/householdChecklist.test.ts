import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.ts';
import { inferChecklistItemType } from '../server/src/services/shopSyncService.ts';

describe('OneStopMealPrep — Household Items in Shopping List', () => {
  let instance: AppInstance;

  before(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('auto-detects household vs grocery item_type from keywords', () => {
    assert.equal(inferChecklistItemType('Shampoo'), 'household');
    assert.equal(inferChecklistItemType('Dishwash Liquid'), 'household');
    assert.equal(inferChecklistItemType('Surf Excel Detergent'), 'household');
    assert.equal(inferChecklistItemType('1L Milk'), 'grocery');
    assert.equal(inferChecklistItemType('Tomato'), 'grocery');
  });

  it('clears checked household items without adding them to pantry_items on complete-purchase', async () => {
    const hRes = await request(instance.app)
      .post('/api/checklist')
      .send({
        ingredient_name: 'Shampoo',
        item_type: 'household',
        pack_label: '340ml',
        estimated_inr: 220,
      })
      .expect(201);
    assert.equal(hRes.body.item.item_type, 'household');

    const gRes = await request(instance.app)
      .post('/api/checklist')
      .send({
        ingredient_name: 'Saffron',
        item_type: 'grocery',
        pack_label: '1g',
        estimated_inr: 250,
      })
      .expect(201);
    assert.equal(gRes.body.item.item_type, 'grocery');

    // Check both off
    await request(instance.app)
      .patch(`/api/checklist/${hRes.body.item.id}`)
      .send({ is_checked: true })
      .expect(200);
    await request(instance.app)
      .patch(`/api/checklist/${gRes.body.item.id}`)
      .send({ is_checked: true })
      .expect(200);

    // Finish Shopping
    const doneRes = await request(instance.app)
      .post('/api/checklist/complete-purchase')
      .expect(200);
    assert.equal(doneRes.body.restockedCount, 2);
    assert.equal(doneRes.body.items.length, 0);

    // Saffron (grocery) should be in pantry_items; Shampoo (household) must NOT be in pantry_items
    const pantryShampoo = await request(instance.app)
      .get('/api/pantry?search=Shampoo')
      .expect(200);
    assert.equal(pantryShampoo.body.items.length, 0);

    const pantrySaffron = await request(instance.app)
      .get('/api/pantry?search=Saffron')
      .expect(200);
    assert.equal(pantrySaffron.body.items.length, 1);
  });

  it('auto-classifies "+shampoo, +1L milk" via /api/chat and includes Household in WhatsApp text', async () => {
    await request(instance.app)
      .post('/api/chat')
      .send({ message: 'Add shampoo and 1L milk to list' })
      .expect(200);

    const listRes = await request(instance.app)
      .get('/api/checklist')
      .expect(200);

    const shampoo = listRes.body.items.find((i: { ingredient_name: string }) =>
      i.ingredient_name.toLowerCase().includes('shampoo'),
    );
    const milk = listRes.body.items.find((i: { ingredient_name: string }) =>
      i.ingredient_name.toLowerCase().includes('milk'),
    );
    assert.equal(shampoo?.item_type, 'household');
    assert.equal(milk?.item_type, 'grocery');

    const waRes = await request(instance.app)
      .get('/api/checklist/whatsapp-text')
      .expect(200);
    assert.match(waRes.body.text, /\*Household & Personal Care\*/);
    assert.match(waRes.body.text, /shampoo/i);
  });
});
