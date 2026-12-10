import type { DbClient } from '../db/dbClient.js';
import type { DayOfWeek, MorningDigest, ReminderSettings } from '../types.js';
import { getMealPlan } from './mealPlanService.js';
import { getPrepTasks } from './prepService.js';
import { getChecklist } from './shopSyncService.js';
import { getTasks } from './tasksService.js';

const JS_DAY_TO_DAY_OF_WEEK: DayOfWeek[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

const MEAL_ORDER: Record<string, number> = {
  breakfast: 0,
  lunch: 1,
  dinner: 2,
};

export async function getReminderSettings(
  db: DbClient,
  householdId: string
): Promise<ReminderSettings> {
  const rows = await db.queryAll<{ key: string; value: string }>(
    `SELECT key, value FROM app_settings
     WHERE household_id = ? AND key IN ('reminder_enabled', 'reminder_email', 'reminder_time')`,
    [householdId]
  );

  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    enabled: map.get('reminder_enabled') === 'true',
    email: map.get('reminder_email') ?? '',
    time: map.get('reminder_time') || '07:30',
  };
}

export async function updateReminderSettings(
  db: DbClient,
  householdId: string,
  patch: Partial<ReminderSettings>
): Promise<ReminderSettings> {
  const current = await getReminderSettings(db, householdId);
  const next: ReminderSettings = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    email: patch.email !== undefined ? patch.email.trim() : current.email,
    time: patch.time !== undefined && /^\d{2}:\d{2}$/.test(patch.time) ? patch.time : current.time,
  };

  const upsertSql = `
    INSERT INTO app_settings (household_id, key, value)
    VALUES (?, ?, ?)
    ON CONFLICT(household_id, key) DO UPDATE SET value = excluded.value
  `;

  await db.transaction(async (tx) => {
    await tx.run(upsertSql, [householdId, 'reminder_enabled', next.enabled ? 'true' : 'false']);
    await tx.run(upsertSql, [householdId, 'reminder_email', next.email]);
    await tx.run(upsertSql, [householdId, 'reminder_time', next.time]);
  });

  return next;
}

export async function buildMorningDigest(
  db: DbClient,
  householdId: string,
  dateIso?: string
): Promise<MorningDigest> {
  const today = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
    ? dateIso
    : new Date().toISOString().slice(0, 10);

  const [y, m, d] = today.split('-').map(Number);
  const weekday = JS_DAY_TO_DAY_OF_WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];

  const [allTasks, allPrep, mealPlan, checklist] = await Promise.all([
    getTasks(db, householdId),
    getPrepTasks(db, householdId),
    getMealPlan(db, householdId),
    getChecklist(db, householdId),
  ]);

  const dueTasks = allTasks.filter(
    (t) => !t.is_done && (!t.due_date || t.due_date <= today)
  );
  const pendingPrepTasks = allPrep.filter((p) => !p.is_done);

  const todaysMeals = mealPlan
    .filter((slot) => slot.day_of_week === weekday)
    .sort((a, b) => (MEAL_ORDER[a.meal_type] ?? 9) - (MEAL_ORDER[b.meal_type] ?? 9))
    .map((slot) => {
      const dishes = slot.dishes ?? [];
      const title =
        dishes.length > 0
          ? dishes.map((dish) => dish.recipe?.title || dish.custom_title || 'Custom dish').join(' + ')
          : slot.recipe?.title || slot.custom_title || 'Unplanned';
      return {
        meal_type: slot.meal_type,
        title,
        is_cooked: slot.is_cooked,
      };
    });

  const uncheckedCount = checklist.items.filter((i) => !i.is_checked).length;
  const remainingInr = checklist.totals.remainingInr;

  const plainLines: string[] = [
    `OneStopMealPrep Morning Digest (${today} · ${weekday})`,
    '',
    'TODAY\'S MEALS',
    ...todaysMeals.map(
      (meal) =>
        `- ${meal.meal_type.toUpperCase()}: ${meal.title}${meal.is_cooked ? ' (Cooked)' : ''}`
    ),
    '',
    `TASKS DUE / ACTIVE (${dueTasks.length})`,
    ...(dueTasks.length > 0
      ? dueTasks.map(
          (t) =>
            `- [${t.category}] ${t.title}${t.assigned_to_name ? ` (@${t.assigned_to_name})` : ''}${t.due_date ? ` (due ${t.due_date})` : ''}`
        )
      : ['- No pending household tasks due today.']),
    '',
    `BATCH MEAL PREP (${pendingPrepTasks.length})`,
    ...(pendingPrepTasks.length > 0
      ? pendingPrepTasks.map((p) => `- ${p.title} (${p.lead_time})`)
      : ['- No pending meal prep tasks.']),
    '',
    `SHOPPING LIST: ${uncheckedCount} item(s) remaining (~Rs. ${remainingInr})`,
  ];

  const waLines: string[] = [
    `*Morning Kitchen & Home Digest (${weekday}, ${today})*`,
    '',
    `*Today's Meals:*`,
    ...todaysMeals.map(
      (meal) => `• ${meal.meal_type}: ${meal.title}${meal.is_cooked ? ' ✓' : ''}`
    ),
    '',
    `*Tasks (${dueTasks.length}):*`,
    ...(dueTasks.length > 0
      ? dueTasks.slice(0, 6).map(
          (t) =>
            `• ${t.title}${t.assigned_to_name ? ` (@${t.assigned_to_name})` : ''} _(${t.category})_`
        )
      : ['• All caught up!']),
    '',
    `*Prep (${pendingPrepTasks.length}):*`,
    ...(pendingPrepTasks.length > 0
      ? pendingPrepTasks.slice(0, 5).map((p) => `• ${p.title}`)
      : ['• None pending']),
    '',
    `*Shop List:* ${uncheckedCount} item(s) (~₹${remainingInr})`,
  ];

  return {
    date: today,
    weekday,
    dueTasks,
    pendingPrepTasks,
    todaysMeals,
    shopSummary: {
      uncheckedCount,
      remainingInr,
    },
    plainText: plainLines.join('\n'),
    whatsappText: waLines.join('\n'),
  };
}
