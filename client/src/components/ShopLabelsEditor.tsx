import { useEffect, useState, type FormEvent } from 'react';
import { Check, Store } from 'lucide-react';
import type { ShopBucket, ShopLabels } from '../types/api';
import {
  INDIAN_LOCAL_SHOP_LABELS,
  SHOP_BUCKET_KEYS,
  SIMPLE_SHOP_LABELS,
  normalizeShopLabels,
} from '../utils/shopLabels';

interface ShopLabelsEditorProps {
  labels: ShopLabels;
  onSave: (nextLabels: ShopLabels) => Promise<void>;
  onCancel?: () => void;
}

const BUCKET_HINTS: Record<ShopBucket, string> = {
  'Sabzi Mandi': 'Fresh vegetables & herbs (e.g. Vegetable Shop, Farmers Market)',
  Kirana: 'Grains, dals & staples (e.g. Grocery Store, Kirana)',
  Dairy: 'Milk, curd & paneer (e.g. Milk & Dairy, Aavin)',
  'Quick-Commerce': 'Instant delivery apps (e.g. Quick Delivery, Blinkit, Zepto)',
  Supermarket: 'Household, toiletries & bulk items (e.g. Supermarket, Hypermarket)',
};

export function ShopLabelsEditor({
  labels,
  onSave,
  onCancel,
}: ShopLabelsEditorProps) {
  const [draft, setDraft] = useState<ShopLabels>(labels);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(labels);
  }, [labels]);

  function applyPreset(preset: ShopLabels) {
    setDraft({ ...preset });
    setSavedToast(false);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedToast(false);
    try {
      const normalized = normalizeShopLabels(draft);
      await onSave(normalized);
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save custom shop names.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px] font-medium text-[#1C1A17]">
          <Store className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
          <span>1-Tap Presets</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset(SIMPLE_SHOP_LABELS)}
            className="h-8 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17] transition-colors"
          >
            Simple Names
          </button>
          <button
            type="button"
            onClick={() => applyPreset(INDIAN_LOCAL_SHOP_LABELS)}
            className="h-8 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17] transition-colors"
          >
            Indian Local
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SHOP_BUCKET_KEYS.map((bucket) => (
          <div key={bucket}>
            <label
              htmlFor={`shop-label-${bucket}`}
              className="block text-[12px] font-medium text-[#1C1A17] mb-1"
            >
              {bucket}
            </label>
            <input
              id={`shop-label-${bucket}`}
              type="text"
              value={draft[bucket]}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, [bucket]: e.target.value }))
              }
              placeholder={INDIAN_LOCAL_SHOP_LABELS[bucket]}
              className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[14px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#6B6358]">
              {BUCKET_HINTS[bucket]}
            </p>
          </div>
        ))}
      </div>

      {error && (
        <p className="text-[13px] text-[#B91C1C]" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[13px] font-medium text-[#575148] hover:text-[#1C1A17]"
          >
            Close
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
        >
          {savedToast && <Check className="w-3.5 h-3.5" strokeWidth={2} />}
          <span>
            {saving
              ? 'Saving…'
              : savedToast
                ? 'Saved Shop Names'
                : 'Save Shop Names'}
          </span>
        </button>
      </div>
    </form>
  );
}
