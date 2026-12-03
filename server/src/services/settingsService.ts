import type { DbClient } from '../db/dbClient.js';
import { SHOP_BUCKETS, type SettingsStatus, type ShopBucket, type ShopLabels } from '../types.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

export const DEFAULT_SHOP_LABELS: ShopLabels = {
  'Sabzi Mandi': 'Sabzi Mandi',
  Kirana: 'Kirana',
  Dairy: 'Dairy',
  'Quick-Commerce': 'Quick-Commerce',
  Supermarket: 'Supermarket',
};

const API_KEY_SETTING = 'gemini_api_key';
const SHOP_LABELS_SETTING = 'shop_labels';

export async function getEffectiveApiKey(
  db: DbClient,
  householdId = 'default-household',
): Promise<{
  apiKey: string | null;
  source: 'env' | 'db' | 'none';
}> {
  const envKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  if (envKey) {
    return { apiKey: envKey, source: 'env' };
  }

  const row = await db.queryOne<{ value: string }>(
    'SELECT value FROM app_settings WHERE household_id = ? AND key = ?',
    [householdId, API_KEY_SETTING],
  );
  const rawDbKey = row?.value?.trim();
  if (rawDbKey) {
    const decrypted = decryptSecret(rawDbKey).trim();
    if (decrypted) {
      return { apiKey: decrypted, source: 'db' };
    }
  }

  return { apiKey: null, source: 'none' };
}

export async function setApiKey(
  db: DbClient,
  apiKey: string,
  householdId = 'default-household',
): Promise<{ hasGeminiKey: boolean; source: 'env' | 'db' | 'none' }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await db.run(
      'DELETE FROM app_settings WHERE household_id = ? AND key = ?',
      [householdId, API_KEY_SETTING],
    );
  } else {
    const encrypted = encryptSecret(trimmed);
    await db.run(
      `INSERT INTO app_settings (household_id, key, value)
       VALUES (?, ?, ?)
       ON CONFLICT (household_id, key) DO UPDATE SET value = excluded.value`,
      [householdId, API_KEY_SETTING, encrypted],
    );
  }

  const effective = await getEffectiveApiKey(db, householdId);
  return {
    hasGeminiKey: effective.source !== 'none',
    source: effective.source,
  };
}

export async function getShopLabels(
  db: DbClient,
  householdId = 'default-household',
): Promise<ShopLabels> {
  const row = await db.queryOne<{ value: string }>(
    'SELECT value FROM app_settings WHERE household_id = ? AND key = ?',
    [householdId, SHOP_LABELS_SETTING],
  );

  if (!row?.value) {
    return { ...DEFAULT_SHOP_LABELS };
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<Record<ShopBucket, string>>;
    const result: ShopLabels = { ...DEFAULT_SHOP_LABELS };
    for (const bucket of SHOP_BUCKETS) {
      const custom = parsed[bucket];
      if (typeof custom === 'string' && custom.trim().length > 0) {
        result[bucket] = custom.trim();
      }
    }
    return result;
  } catch {
    return { ...DEFAULT_SHOP_LABELS };
  }
}

export async function setShopLabels(
  db: DbClient,
  labels: Partial<Record<ShopBucket, string>>,
  householdId = 'default-household',
): Promise<ShopLabels> {
  const current = await getShopLabels(db, householdId);
  const next: ShopLabels = { ...current };

  for (const bucket of SHOP_BUCKETS) {
    const incoming = labels[bucket];
    if (typeof incoming === 'string') {
      const trimmed = incoming.trim();
      next[bucket] = trimmed.length > 0 ? trimmed : DEFAULT_SHOP_LABELS[bucket];
    }
  }

  await db.run(
    `INSERT INTO app_settings (household_id, key, value)
     VALUES (?, ?, ?)
     ON CONFLICT (household_id, key) DO UPDATE SET value = excluded.value`,
    [householdId, SHOP_LABELS_SETTING, JSON.stringify(next)],
  );

  return next;
}

export async function getSettingsStatus(
  db: DbClient,
  householdId = 'default-household',
): Promise<SettingsStatus> {
  const { source } = await getEffectiveApiKey(db, householdId);
  return {
    hasGeminiKey: source !== 'none',
    source,
    model: 'gemini-4-hydrogen',
    shopLabels: await getShopLabels(db, householdId),
  };
}
