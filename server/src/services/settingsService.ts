import type { DatabaseSync } from 'node:sqlite';
import { SHOP_BUCKETS, type SettingsStatus, type ShopBucket, type ShopLabels } from '../types.js';

export const DEFAULT_SHOP_LABELS: ShopLabels = {
  'Sabzi Mandi': 'Sabzi Mandi',
  Kirana: 'Kirana',
  Dairy: 'Dairy',
  'Quick-Commerce': 'Quick-Commerce',
  Supermarket: 'Supermarket',
};

const API_KEY_SETTING = 'gemini_api_key';
const SHOP_LABELS_SETTING = 'shop_labels';

export function getEffectiveApiKey(db: DatabaseSync): {
  apiKey: string | null;
  source: 'env' | 'db' | 'none';
} {
  const envKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  if (envKey) {
    return { apiKey: envKey, source: 'env' };
  }

  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(API_KEY_SETTING) as { value: string } | undefined;
  const dbKey = row?.value?.trim();
  if (dbKey) {
    return { apiKey: dbKey, source: 'db' };
  }

  return { apiKey: null, source: 'none' };
}

export function setApiKey(
  db: DatabaseSync,
  apiKey: string
): { hasGeminiKey: boolean; source: 'env' | 'db' | 'none' } {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    db.prepare('DELETE FROM app_settings WHERE key = ?').run(API_KEY_SETTING);
  } else {
    db.prepare(`
      INSERT INTO app_settings (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(API_KEY_SETTING, trimmed);
  }

  const effective = getEffectiveApiKey(db);
  return {
    hasGeminiKey: effective.source !== 'none',
    source: effective.source,
  };
}

export function getShopLabels(db: DatabaseSync): ShopLabels {
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(SHOP_LABELS_SETTING) as { value: string } | undefined;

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

export function setShopLabels(
  db: DatabaseSync,
  labels: Partial<Record<ShopBucket, string>>
): ShopLabels {
  const current = getShopLabels(db);
  const next: ShopLabels = { ...current };

  for (const bucket of SHOP_BUCKETS) {
    const incoming = labels[bucket];
    if (typeof incoming === 'string') {
      const trimmed = incoming.trim();
      next[bucket] = trimmed.length > 0 ? trimmed : DEFAULT_SHOP_LABELS[bucket];
    }
  }

  db.prepare(`
    INSERT INTO app_settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(SHOP_LABELS_SETTING, JSON.stringify(next));

  return next;
}

export function getSettingsStatus(db: DatabaseSync): SettingsStatus {
  const { source } = getEffectiveApiKey(db);
  return {
    hasGeminiKey: source !== 'none',
    source,
    model: 'gemini-4-hydrogen',
    shopLabels: getShopLabels(db),
  };
}
