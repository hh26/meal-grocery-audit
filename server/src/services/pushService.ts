import { createRequire } from 'node:module';
import type { DbClient } from '../db/dbClient.js';
import { buildMorningDigest } from './reminderService.js';

const require = createRequire(import.meta.url);
type WebPushModule = typeof import('web-push');
let cachedWebPush: WebPushModule | null = null;

function getWebPush(): WebPushModule {
  if (!cachedWebPush) {
    cachedWebPush = require('web-push') as WebPushModule;
  }
  return cachedWebPush;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface PushSubscriptionRow {
  id: number | string;
  household_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function getVapidConfig(): {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
} {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || null;
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || null;
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:alerts@onestopmealprep.app';
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject,
  };
}

function configureWebPush(): boolean {
  const cfg = getVapidConfig();
  if (!cfg.configured || !cfg.publicKey || !cfg.privateKey) return false;
  getWebPush().setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
  return true;
}

export async function savePushSubscription(
  db: DbClient,
  householdId: string,
  userId: string,
  sub: PushSubscriptionInput
): Promise<void> {
  await db.run(
    `INSERT INTO push_subscriptions (household_id, user_id, endpoint, p256dh, auth)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(household_id, endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth`,
    [householdId, userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth]
  );
}

export async function removePushSubscription(
  db: DbClient,
  householdId: string,
  endpoint: string
): Promise<boolean> {
  const res = await db.run(
    'DELETE FROM push_subscriptions WHERE household_id = ? AND endpoint = ?',
    [householdId, endpoint]
  );
  return res.changes > 0;
}

async function sendDigestToSubscriptions(
  db: DbClient,
  householdId: string,
  rows: PushSubscriptionRow[],
  titlePrefix = 'Morning Kitchen Digest'
): Promise<{ sentCount: number; removedCount: number }> {
  if (rows.length === 0) return { sentCount: 0, removedCount: 0 };
  if (!configureWebPush()) {
    throw new Error('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured on the server.');
  }

  const digest = await buildMorningDigest(db, householdId);
  const mealText = digest.todaysMeals
    .filter((m) => m.title && m.title !== 'Unplanned')
    .map((m) => `${m.meal_type}: ${m.title}`)
    .slice(0, 2)
    .join(' · ');

  const summaryParts = [
    `${digest.dueTasks.length} task(s)`,
    `${digest.pendingPrepTasks.length} prep`,
    `${digest.shopSummary.uncheckedCount} to shop`,
  ];
  const body = mealText ? `${mealText}\n${summaryParts.join(' · ')}` : summaryParts.join(' · ');

  const payload = JSON.stringify({
    title: `${titlePrefix} (${digest.weekday})`,
    body,
    url: '/',
  });

  let sentCount = 0;
  let removedCount = 0;

  for (const row of rows) {
    try {
      await getWebPush().sendNotification(
        {
          endpoint: row.endpoint,
          keys: {
            p256dh: row.p256dh,
            auth: row.auth,
          },
        },
        payload
      );
      sentCount += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await removePushSubscription(db, householdId, row.endpoint);
        removedCount += 1;
      }
    }
  }

  return { sentCount, removedCount };
}

export async function sendTestPushForHousehold(
  db: DbClient,
  householdId: string
): Promise<{ sentCount: number; removedCount: number }> {
  const rows = await db.queryAll<PushSubscriptionRow>(
    'SELECT id, household_id, endpoint, p256dh, auth FROM push_subscriptions WHERE household_id = ?',
    [householdId]
  );
  return sendDigestToSubscriptions(db, householdId, rows, 'Test Morning Digest');
}

export async function sendDailyCronPush(
  db: DbClient
): Promise<{ householdsNotified: number; sentCount: number; removedCount: number }> {
  if (!configureWebPush()) {
    return { householdsNotified: 0, sentCount: 0, removedCount: 0 };
  }

  const enabledHouseholds = await db.queryAll<{ household_id: string }>(
    `SELECT household_id FROM app_settings
     WHERE key = 'reminder_enabled' AND value = 'true'`
  );

  let householdsNotified = 0;
  let totalSent = 0;
  let totalRemoved = 0;

  for (const h of enabledHouseholds) {
    const subs = await db.queryAll<PushSubscriptionRow>(
      'SELECT id, household_id, endpoint, p256dh, auth FROM push_subscriptions WHERE household_id = ?',
      [h.household_id]
    );
    if (subs.length === 0) continue;

    const result = await sendDigestToSubscriptions(db, h.household_id, subs);
    if (result.sentCount > 0) householdsNotified += 1;
    totalSent += result.sentCount;
    totalRemoved += result.removedCount;
  }

  return {
    householdsNotified,
    sentCount: totalSent,
    removedCount: totalRemoved,
  };
}
