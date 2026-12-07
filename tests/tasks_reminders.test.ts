import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/src/app.js';

describe('OneStopMealPrep — Household Tasks & Morning Digest', () => {
  let instance: AppInstance;

  before(() => {
    instance = createApp(':memory:');
  });

  after(() => {
    instance.db.close();
  });

  it('supports CRUD, bulk delete, and recurring auto-scheduling on /api/tasks', async () => {
    const createDaily = await request(instance.app)
      .post('/api/tasks')
      .set('x-test-user-id', 'tasks-user-1')
      .send({
        title: 'Boil drinking water',
        category: 'Chores',
        due_date: '2026-12-06',
        recurrence: 'daily',
        notes: 'Morning routine',
      })
      .expect(201);

    assert.equal(createDaily.body.task.title, 'Boil drinking water');
    assert.equal(createDaily.body.task.recurrence, 'daily');
    assert.equal(createDaily.body.task.is_done, false);

    // Completing a daily recurring task creates the next day's occurrence
    const completeDaily = await request(instance.app)
      .patch(`/api/tasks/${createDaily.body.task.id}`)
      .set('x-test-user-id', 'tasks-user-1')
      .send({ is_done: true })
      .expect(200);

    assert.equal(completeDaily.body.task.is_done, true);
    assert.ok(completeDaily.body.nextTask);
    assert.equal(completeDaily.body.nextTask.due_date, '2026-12-07');
    assert.equal(completeDaily.body.nextTask.is_done, false);

    // Create weekly + monthly tasks and bulk-delete them
    const createWeekly = await request(instance.app)
      .post('/api/tasks')
      .set('x-test-user-id', 'tasks-user-1')
      .send({
        title: 'Clean fridge',
        category: 'Home Maintenance',
        due_date: '2026-12-06',
        recurrence: 'weekly',
      })
      .expect(201);

    const listRes = await request(instance.app)
      .get('/api/tasks')
      .set('x-test-user-id', 'tasks-user-1')
      .expect(200);
    assert.equal(listRes.body.tasks.length, 3);

    const bulkDel = await request(instance.app)
      .post('/api/tasks/bulk-delete')
      .set('x-test-user-id', 'tasks-user-1')
      .send({ ids: [createDaily.body.task.id, createWeekly.body.task.id] })
      .expect(200);
    assert.equal(bulkDel.body.deletedCount, 2);

    await request(instance.app)
      .delete(`/api/tasks/${completeDaily.body.nextTask.id}`)
      .set('x-test-user-id', 'tasks-user-1')
      .expect(200);
  });

  it('isolates tasks across households', async () => {
    const households1 = await request(instance.app)
      .get('/api/households')
      .set('x-test-user-id', 'tasks-iso-1')
      .expect(200);
    const household1Id = households1.body.activeHouseholdId as string;

    await request(instance.app)
      .post('/api/tasks')
      .set('x-test-user-id', 'tasks-iso-1')
      .send({ title: 'Pay gas bill', category: 'Bills & Utilities' })
      .expect(201);

    const list2 = await request(instance.app)
      .get('/api/tasks')
      .set('x-test-user-id', 'tasks-iso-2')
      .expect(200);
    assert.equal(list2.body.tasks.length, 0);

    await request(instance.app)
      .get('/api/tasks')
      .set('x-test-user-id', 'tasks-iso-2')
      .set('x-household-id', household1Id)
      .expect(403);
  });

  it('manages reminder settings and builds Morning Digest on /api/reminders', async () => {
    const initial = await request(instance.app)
      .get('/api/reminders/settings')
      .set('x-test-user-id', 'digest-user-1')
      .expect(200);
    assert.equal(initial.body.enabled, false);
    assert.equal(initial.body.time, '07:30');

    const updated = await request(instance.app)
      .put('/api/reminders/settings')
      .set('x-test-user-id', 'digest-user-1')
      .send({
        enabled: true,
        email: 'kitchen@example.com',
        time: '06:45',
      })
      .expect(200);
    assert.equal(updated.body.enabled, true);
    assert.equal(updated.body.email, 'kitchen@example.com');
    assert.equal(updated.body.time, '06:45');

    await request(instance.app)
      .post('/api/tasks')
      .set('x-test-user-id', 'digest-user-1')
      .send({
        title: 'Soak idli rice',
        category: 'Meal Prep',
        due_date: '2026-12-06',
      })
      .expect(201);

    const digest = await request(instance.app)
      .get('/api/reminders/digest?date=2026-12-06')
      .set('x-test-user-id', 'digest-user-1')
      .expect(200);

    assert.equal(digest.body.date, '2026-12-06');
    assert.equal(digest.body.weekday, 'Sun');
    assert.equal(digest.body.dueTasks.length, 1);
    assert.match(digest.body.plainText, /Soak idli rice/);
    assert.match(digest.body.whatsappText, /Morning Kitchen & Home Digest/);
  });

  it('supports push subscription CRUD and cron guard on /api/reminders', async () => {
    const vapidRes = await request(instance.app)
      .get('/api/reminders/vapid-public-key')
      .set('x-test-user-id', 'push-user-1')
      .expect(200);
    assert.equal(typeof vapidRes.body.configured, 'boolean');

    const endpoint = 'https://fcm.googleapis.com/fcm/send/test-endpoint-1';
    await request(instance.app)
      .post('/api/reminders/subscribe')
      .set('x-test-user-id', 'push-user-1')
      .send({
        endpoint,
        keys: {
          p256dh: 'test-p256dh-key',
          auth: 'test-auth-key',
        },
      })
      .expect(200);

    const unsubRes = await request(instance.app)
      .post('/api/reminders/unsubscribe')
      .set('x-test-user-id', 'push-user-1')
      .send({ endpoint })
      .expect(200);
    assert.equal(unsubRes.body.removed, true);

    const prevSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'cron-secret-123';
    try {
      await request(instance.app).get('/api/reminders/cron').expect(401);
      const okCron = await request(instance.app)
        .get('/api/reminders/cron')
        .set('Authorization', 'Bearer cron-secret-123')
        .expect(200);
      assert.equal(okCron.body.ok, true);
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
    }
  });
});
