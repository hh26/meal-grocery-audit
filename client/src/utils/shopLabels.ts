import type { ShopBucket, ShopLabels } from '../types/api';

export const SHOP_BUCKET_KEYS: readonly ShopBucket[] = [
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
  'Supermarket',
];

export const INDIAN_LOCAL_SHOP_LABELS: ShopLabels = {
  'Sabzi Mandi': 'Sabzi Mandi',
  Kirana: 'Kirana',
  Dairy: 'Dairy',
  'Quick-Commerce': 'Quick-Commerce',
  Supermarket: 'Supermarket',
};

export const SIMPLE_SHOP_LABELS: ShopLabels = {
  'Sabzi Mandi': 'Vegetable Shop',
  Kirana: 'Grocery Store',
  Dairy: 'Milk & Dairy',
  'Quick-Commerce': 'Quick Delivery',
  Supermarket: 'Supermarket',
};

const STORAGE_KEY = 'onestopmealprep:shopLabels';

export function normalizeShopLabels(
  raw?: Partial<Record<string, unknown>> | null,
): ShopLabels {
  return {
    'Sabzi Mandi':
      typeof raw?.['Sabzi Mandi'] === 'string' && raw['Sabzi Mandi'].trim()
        ? raw['Sabzi Mandi'].trim()
        : SIMPLE_SHOP_LABELS['Sabzi Mandi'],
    Kirana:
      typeof raw?.Kirana === 'string' && raw.Kirana.trim()
        ? raw.Kirana.trim()
        : SIMPLE_SHOP_LABELS.Kirana,
    Dairy:
      typeof raw?.Dairy === 'string' && raw.Dairy.trim()
        ? raw.Dairy.trim()
        : SIMPLE_SHOP_LABELS.Dairy,
    'Quick-Commerce':
      typeof raw?.['Quick-Commerce'] === 'string' &&
      raw['Quick-Commerce'].trim()
        ? raw['Quick-Commerce'].trim()
        : SIMPLE_SHOP_LABELS['Quick-Commerce'],
    Supermarket:
      typeof raw?.Supermarket === 'string' && raw.Supermarket.trim()
        ? raw.Supermarket.trim()
        : SIMPLE_SHOP_LABELS.Supermarket,
  };
}

export function loadCachedShopLabels(): ShopLabels {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...SIMPLE_SHOP_LABELS };
    return normalizeShopLabels(JSON.parse(raw) as Partial<ShopLabels>);
  } catch {
    return { ...SIMPLE_SHOP_LABELS };
  }
}

export function saveCachedShopLabels(labels: ShopLabels): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(labels));
  } catch {
    // Ignore storage quota errors
  }
}

export function getShopLabel(bucket: ShopBucket, labels: ShopLabels): string {
  return labels[bucket]?.trim() || bucket;
}
