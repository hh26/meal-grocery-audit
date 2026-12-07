import type { DbClient } from '../db/dbClient.js';
import type { HouseholdTask } from '../types.js';
import { buildMorningDigest } from './reminderService.js';

type WebPushModule = typeof import('web-push');
let cachedWebPush: WebPushModule | null = null;

async function getWebPush(): Promise<WebPushModule> {
  if (!cachedWebPush) {
    cachedWebPush = await import('web-push');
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

interface DueTaskRow {
  id: number | string;
  title: string;
  category: HouseholdTask['category'];
  due_date: string | null;
  due_time: string | null;
  last_notified_date: string | null;
  notes: string;
}

export type CronNotificationType = 'daily_review' | 'tasks' | 'all';

function getIstNow(): { dateIso: string; hhmm: string } {
  const istMs = Date.now() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  return {
    dateIso: ist.toISOString().slice(0, 10),
    hhmm: ist.toISOString().slice(11, 16),
  };
}

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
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

async function configureWebPush(): Promise<WebPushModule | null> {
  const cfg = getVapidConfig();
  if (!cfg.configured || !cfg.publicKey || !cfg.privateKey) return null;
  const wp = await getWebPush();
  wp.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
  return wp;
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

async function deliverPayload(
  db: DbClient,
  wp: WebPushModule,
  householdId: string,
  rows: PushSubscriptionRow[],
  payloadObj: { title: string; body: string; url: string; tag?: string }
): Promise<{ sentCount: number; removedCount: number }> {
  const payload = JSON.stringify(payloadObj);
  let sentCount = 0;
  let removedCount = 0;

  for (const row of rows) {
    try {
      await wp.sendNotification(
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

export async function buildDailyReviewPayload(
  db: DbClient,
  householdId: string,
  dateIso?: string,
  isTest = false
): Promise<{ title: string; body: string; url: string; tag: string }> {
  const digest = await buildMorningDigest(db, householdId, dateIso);
  const plannedMeals = digest.todaysMeals
    .filter((m) => m.title && m.title !== 'Unplanned')
    .map((m) => `${m.meal_type[0].toUpperCase()}: ${m.title}`)
    .slice(0, 2);

  const lines: string[] = [];
  if (plannedMeals.length > 0) {
    lines.push(plannedMeals.join(' · '));
  }
  const counts: string[] = [];
  if (digest.dueTasks.length > 0) counts.push(`${digest.dueTasks.length} task${digest.dueTasks.length === 1 ? '' : 's'}`);
  if (digest.pendingPrepTasks.length > 0) counts.push(`${digest.pendingPrepTasks.length} prep`);
  if (digest.shopSummary.uncheckedCount > 0) {
    counts.push(`${digest.shopSummary.uncheckedCount} to buy (~₹${digest.shopSummary.remainingInr})`);
  }
  lines.push(counts.length > 0 ? counts.join(' · ') : 'Kitchen & tasks are all caught up!');

  return {
    title: `${isTest ? 'Test ' : ''}Daily Review · ${digest.weekday}`,
    body: lines.join('\n'),
    url: '/',
    tag: `daily-review-${digest.date}`,
  };
}

export function buildTaskReminderPayload(
  tasks: DueTaskRow[],
  dateIso: string
): { title: string; body: string; url: string; tag: string } {
  if (tasks.length === 1) {
    const task = tasks[0];
    const effectiveTime = task.due_time || '09:00';
    const timeLabel = formatTime12h(effectiveTime);
    const overdueTag = task.due_date && task.due_date < dateIso ? 'Overdue · ' : '';
    const detail = task.notes ? ` — ${task.notes}` : '';
    return {
      title: `⏰ ${task.title}`,
      body: `${overdueTag}${task.category} · ${timeLabel}${detail}`,
      url: '/',
      tag: `task-${task.id}-${dateIso}`,
    };
  }

  const preview = tasks
    .slice(0, 3)
    .map((t) => `${t.title}${t.due_time ? ` (${formatTime12h(t.due_time)})` : ''}`)
    .join(', ');
  const extra = tasks.length > 3 ? ` +${tasks.length - 3} more` : '';

  return {
    title: `⏰ ${tasks.length} Tasks Due Now`,
    body: `${preview}${extra}`,
    url: '/',
    tag: `tasks-batch-${dateIso}`,
  };
}

export async function sendTestPushForHousehold(
  db: DbClient,
  householdId: string
): Promise<{ sentCount: number; removedCount: number }> {
  const rows = await db.queryAll<PushSubscriptionRow>(
    'SELECT id, household_id, endpoint, p256dh, auth FROM push_subscriptions WHERE household_id = ?',
    [householdId]
  );
  if (rows.length === 0) return { sentCount: 0, removedCount: 0 };

  const wp = await configureWebPush();
  if (!wp) {
    throw new Error('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured on the server.');
  }

  const { dateIso } = getIstNow();
  const payload = await buildDailyReviewPayload(db, householdId, dateIso, true);
  return deliverPayload(db, wp, householdId, rows, payload);
}

export async function sendDailyCronPush(
  db: DbClient,
  type: CronNotificationType = 'all'
): Promise<{
  householdsNotified: number;
  sentCount: number;
  removedCount: number;
  tasksNotified: number;
}> {
  const wp = await configureWebPush();
  if (!wp) {
    return { householdsNotified: 0, sentCount: 0, removedCount: 0, tasksNotified: 0 };
  }

  const { dateIso, hhmm } = getIstNow();
  const subscribedHouseholds = await db.queryAll<{ household_id: string }>(
    'SELECT DISTINCT household_id FROM push_subscriptions'
  );

  let householdsNotified = 0;
  let totalSent = 0;
  let totalRemoved = 0;
  let tasksNotified = 0;

  for (const h of subscribedHouseholds) {
    const subs = await db.queryAll<PushSubscriptionRow>(
      'SELECT id, household_id, endpoint, p256dh, auth FROM push_subscriptions WHERE household_id = ?',
      [h.household_id]
    );
    if (subs.length === 0) continue;

    let householdSent = false;

    if (type === 'daily_review' || type === 'all') {
      const enabledRow = await db.queryOne<{ value: string }>(
        `SELECT value FROM app_settings WHERE household_id = ? AND key = 'reminder_enabled'`,
        [h.household_id]
      );
      if (enabledRow?.value === 'true') {
        const payload = await buildDailyReviewPayload(db, h.household_id, dateIso);
        const res = await deliverPayload(db, wp, h.household_id, subs, payload);
        totalSent += res.sentCount;
        totalRemoved += res.removedCount;
        if (res.sentCount > 0) householdSent = true;
      }
    }

    if (type === 'tasks' || type === 'all') {
      const candidateTasks = await db.queryAll<DueTaskRow>(
        `SELECT id, title, category, due_date, due_time, last_notified_date, notes
         FROM household_tasks
         WHERE household_id = ?
           AND is_done = 0
           AND due_date IS NOT NULL
           AND due_date <= ?
           AND (last_notified_date IS NULL OR last_notified_date < ?)`,
        [h.household_id, dateIso, dateIso]
      );

      const dueNow = candidateTasks.filter((t) => {
        if (t.due_date && t.due_date < dateIso) return true;
        const targetTime = t.due_time || '09:00';
        return hhmm >= targetTime;
      });

      if (dueNow.length > 0) {
        const taskPayload = buildTaskReminderPayload(dueNow, dateIso);
        const res = await deliverPayload(db, wp, h.household_id, subs, taskPayload);
        totalSent += res.sentCount;
        totalRemoved += res.removedCount;
        if (res.sentCount > 0) {
          householdSent = true;
          tasksNotified += dueNow.length;
          const ids = dueNow.map((t) => Number(t.id));
          const placeholders = ids.map(() => '?').join(',');
          await db.run(
            `UPDATE household_tasks SET last_notified_date = ? WHERE household_id = ? AND id IN (${placeholders})`,
            [dateIso, h.household_id, ...ids]
          );
        }
      }
    }

    if (householdSent) householdsNotified += 1;
  }

  return {
    householdsNotified,
    sentCount: totalSent,
    removedCount: totalRemoved,
    tasksNotified,
  };
}
