import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  ListPlus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Trash2,
} from 'lucide-react';
import type {
  AddChecklistItemInput,
  ChecklistItem,
  ChecklistResponse,
  ChecklistSource,
  PantryItem,
  RecipeSuggestion,
  ShopBucket,
  ShopLabels,
  UpdateChecklistItemInput,
} from '../types/api';
import {
  SearchableCombobox,
  type ComboboxOption,
} from '../components/SearchableCombobox';
import { SelectField } from '../components/SelectField';
import { ShopLabelsEditor } from '../components/ShopLabelsEditor';
import { getQuickCommerceLinks } from '../utils/indianShopLinks';
import { getShopLabel } from '../utils/shopLabels';

export type ChecklistBucketFilter = 'All Shops' | ShopBucket;

const BUCKET_ORDER: readonly ShopBucket[] = [
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
];

const BUCKET_TABS: readonly ChecklistBucketFilter[] = [
  'All Shops',
  ...BUCKET_ORDER,
];

function formatSourceLabel(source: ChecklistSource): string {
  switch (source) {
    case 'meal_plan':
      return 'Meal Plan';
    case 'pantry_low':
      return 'Low Stock';
    case 'chat':
      return 'Co-pilot';
    default:
      return 'Manual';
  }
}

interface ChecklistPageProps {
  data: ChecklistResponse;
  pantryItems?: PantryItem[];
  allRecipes?: RecipeSuggestion[];
  shopLabels: ShopLabels;
  loading: boolean;
  error: string | null;
  searchQuery: string;
  activeBucket: ChecklistBucketFilter;
  onBucketChange: (bucket: ChecklistBucketFilter) => void;
  onSaveShopLabels: (labels: ShopLabels) => Promise<void>;
  onAddItem: (input: AddChecklistItemInput) => Promise<void>;
  onUpdateItem: (id: number, patch: UpdateChecklistItemInput) => Promise<void>;
  onDeleteItem: (id: number) => Promise<void>;
  onSyncChecklist: () => Promise<number>;
  onCompletePurchase: () => Promise<number>;
  onGetWhatsAppText: () => Promise<string>;
  onRetry: () => void;
}

export function ChecklistPage({
  data,
  pantryItems = [],
  allRecipes = [],
  shopLabels,
  loading,
  error,
  searchQuery,
  activeBucket,
  onBucketChange,
  onSaveShopLabels,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onSyncChecklist,
  onCompletePurchase,
  onGetWhatsAppText,
  onRetry,
}: ChecklistPageProps) {
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [ingredientName, setIngredientName] = useState('');
  const [shopBucket, setShopBucket] = useState<ShopBucket>('Sabzi Mandi');
  const [packLabel, setPackLabel] = useState('500g');
  const [estimatedInr, setEstimatedInr] = useState('45');
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<number | null>(null);

  const { items, totals } = data;
  const itemsLeft = Math.max(0, totals.totalCount - totals.checkedCount);

  const groceryOptions = useMemo<
    ComboboxOption<{
      shopBucket: ShopBucket;
      packLabel: string;
      estimatedInr: number;
      onList: boolean;
    }>[]
  >(() => {
    const map = new Map<
      string,
      ComboboxOption<{
        shopBucket: ShopBucket;
        packLabel: string;
        estimatedInr: number;
        onList: boolean;
      }>
    >();

    for (const item of items) {
      const key = (item.normalized_name || item.ingredient_name)
        .trim()
        .toLowerCase();
      if (!key) continue;
      map.set(key, {
        id: `list-${item.id}`,
        label: item.ingredient_name,
        normalized: item.normalized_name,
        meta: `${getShopLabel(item.shop_bucket, shopLabels)} · ${item.pack_label}`,
        badge: item.is_checked ? 'Checked' : 'Already on list',
        badgeTone: item.is_checked ? 'green' : 'amber',
        data: {
          shopBucket: item.shop_bucket,
          packLabel: item.pack_label,
          estimatedInr: item.estimated_inr,
          onList: true,
        },
      });
    }

    for (const p of pantryItems) {
      const key = (p.normalized_name || p.name).trim().toLowerCase();
      if (!key || map.has(key)) continue;
      map.set(key, {
        id: `pantry-${p.id}`,
        label: p.name,
        normalized: p.normalized_name,
        meta: `${getShopLabel(p.shop_bucket, shopLabels)} · ${p.default_pack || '250g'}`,
        badge:
          p.status === 'out'
            ? 'Out in Pantry'
            : p.status === 'low'
              ? 'Low in Pantry'
              : 'In Pantry',
        badgeTone:
          p.status === 'out' || p.status === 'low' ? 'amber' : 'neutral',
        data: {
          shopBucket: p.shop_bucket,
          packLabel: p.default_pack || p.quantity_label || '250g',
          estimatedInr: p.estimated_inr || 40,
          onList: false,
        },
      });
    }

    for (const r of allRecipes) {
      for (const ing of r.ingredients) {
        const key = (ing.normalizedName || ing.name).trim().toLowerCase();
        if (!key || map.has(key)) continue;
        map.set(key, {
          id: `rec-${key}`,
          label: ing.name,
          normalized: ing.normalizedName,
          meta: `${getShopLabel(ing.shopBucket, shopLabels)} · ${ing.packSize || '1 pack'}`,
          badge: 'From Recipes',
          badgeTone: 'neutral',
          data: {
            shopBucket: ing.shopBucket,
            packLabel: ing.packSize || '1 pack',
            estimatedInr: ing.estimatedInr || 40,
            onList: false,
          },
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [items, pantryItems, allRecipes, shopLabels]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeBucket !== 'All Shops' && item.shop_bucket !== activeBucket) {
        return false;
      }
      if (q) {
        const hay = `${item.ingredient_name} ${item.shop_bucket} ${item.pack_label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, activeBucket, searchQuery]);

  const groupedSections = useMemo(() => {
    const bucketsToRender =
      activeBucket === 'All Shops' ? BUCKET_ORDER : [activeBucket];
    return bucketsToRender
      .map((bucket) => ({
        bucket,
        items: visibleItems.filter((item) => item.shop_bucket === bucket),
      }))
      .filter((group) => group.items.length > 0);
  }, [visibleItems, activeBucket]);

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = ingredientName.trim();
    if (!trimmed) {
      setFormError('Enter an item name to add to your shop list.');
      return;
    }
    const parsedInr = Number(estimatedInr);
    setFormError(null);
    setAdding(true);
    try {
      await onAddItem({
        ingredient_name: trimmed,
        shop_bucket: shopBucket,
        pack_label: packLabel.trim() || '1 pack',
        estimated_inr:
          Number.isFinite(parsedInr) && parsedInr >= 0 ? Math.round(parsedInr) : 40,
        source: 'manual',
      });
      setIngredientName('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not add checklist item.',
      );
    } finally {
      setAdding(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    setStatusMessage(null);
    try {
      const addedCount = await onSyncChecklist();
      setStatusMessage(
        addedCount > 0
          ? `Added ${addedCount} missing items from your meal plan and low pantry stock.`
          : 'Checklist is already up to date with your meal plan and pantry.',
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not sync checklist.',
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleCompletePurchase() {
    setCompleting(true);
    setStatusMessage(null);
    try {
      const restockedCount = await onCompletePurchase();
      setStatusMessage(
        `Restocked ${restockedCount} purchased items back to Plenty in your pantry.`,
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not restock purchased items.',
      );
    } finally {
      setCompleting(false);
    }
  }

  async function handleCopyWhatsApp() {
    setCopying(true);
    try {
      const text = await onGetWhatsAppText();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not copy WhatsApp list.',
      );
    } finally {
      setCopying(false);
    }
  }

  async function handleToggleChecked(item: ChecklistItem) {
    setBusyRowId(item.id);
    try {
      await onUpdateItem(item.id, { is_checked: !item.is_checked });
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleDelete(item: ChecklistItem) {
    setBusyRowId(item.id);
    try {
      await onDeleteItem(item.id);
    } finally {
      setBusyRowId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[30px] leading-tight text-[#1C1A17]">
            Indian Shops Checklist
          </h1>
          <p className="mt-1 text-[14px] text-[#575148]">
            Grouped by {BUCKET_ORDER.map((b) => getShopLabel(b, shopLabels)).join(', ')}. Prices are approximate estimates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCustomizeOpen((prev) => !prev)}
            aria-expanded={customizeOpen}
            className={`h-10 px-3.5 rounded-lg border text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors ${
              customizeOpen
                ? 'bg-[#F2ECE1] border-[#4D7C0F] text-[#1C1A17]'
                : 'bg-[#FFFFFF] border-[#E4DDD0] hover:border-[#D0C6B4] text-[#1C1A17]'
            }`}
          >
            <Store className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
            <span>Customize Shops</span>
          </button>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            disabled={copying || totals.totalCount === 0}
            className="h-10 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#1C1A17] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#4D7C0F]" strokeWidth={2} />
                <span className="text-[#365314]">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#575148]" strokeWidth={1.75} />
                <span>{copying ? 'Copying…' : 'Copy for WhatsApp'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
          >
            <ListPlus className="w-4 h-4" strokeWidth={1.75} />
            <span>
              {syncing ? 'Syncing…' : 'Sync from Plan & Low Stock'}
            </span>
          </button>
        </div>
      </div>

      {/* Customize Shop Names Panel */}
      {customizeOpen && (
        <section className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] p-4 sm:p-5">
          <ShopLabelsEditor
            labels={shopLabels}
            onSave={async (next) => {
              await onSaveShopLabels(next);
              setCustomizeOpen(false);
            }}
            onCancel={() => setCustomizeOpen(false)}
          />
        </section>
      )}

      {/* Header Summary Strip (Flat hairline ledger bar, zero nested cards) */}
      <div className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] grid grid-cols-3 divide-x divide-[#E4DDD0]">
        <div className="px-4 py-3">
          <div className="text-[12px] text-[#575148]">Est. Total</div>
          <div className="mt-0.5 font-mono-data text-[18px] sm:text-[20px] font-semibold text-[#1C1A17]">
            ~₹{totals.totalInr}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[12px] text-[#575148]">Remaining</div>
          <div className="mt-0.5 font-mono-data text-[18px] sm:text-[20px] font-semibold text-[#4D7C0F]">
            ~₹{totals.remainingInr}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[12px] text-[#575148]">Items Left</div>
          <div className="mt-0.5 font-mono-data text-[18px] sm:text-[20px] font-semibold text-[#1C1A17]">
            {itemsLeft}
            <span className="text-[13px] font-normal text-[#7A7267]">
              /{totals.totalCount}
            </span>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="px-4 py-2.5 rounded-lg bg-[#ECFCCB] border border-[#C4E88B] text-[#365314] text-[13px] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Prominent Finish Shopping & Restock Pantry Bar */}
      {totals.checkedCount > 0 && (
        <div className="px-4 py-3 rounded-xl bg-[#ECFCCB] border border-[#4D7C0F] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[14px] text-[#1C1A17] font-medium">
            <ShoppingBag className="w-4 h-4 text-[#4D7C0F] shrink-0" strokeWidth={1.75} />
            <span>
              <span className="font-mono-data font-semibold">{totals.checkedCount}</span>{' '}
              {totals.checkedCount === 1 ? 'item' : 'items'} in your basket ready to restock.
            </span>
          </div>
          <button
            type="button"
            onClick={handleCompletePurchase}
            disabled={completing}
            className="min-h-[44px] px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors disabled:opacity-60"
          >
            <Check className="w-4 h-4" strokeWidth={2} />
            <span>
              {completing
                ? 'Restocking Pantry…'
                : `Finish Shopping & Restock Pantry (${totals.checkedCount})`}
            </span>
          </button>
        </div>
      )}

      {/* Quick-Add Grocery Bar */}
      <section className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] p-4 sm:p-5 space-y-3">
        <form
          onSubmit={handleAddSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_0.8fr_0.6fr_auto] gap-2.5 items-end"
        >
          <div>
            <label
              htmlFor="shop-add-name"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Grocery Item
            </label>
            <SearchableCombobox
              id="shop-add-name"
              value={ingredientName}
              onChange={setIngredientName}
              onSelectOption={(opt) => {
                setIngredientName(opt.label);
                if (opt.data) {
                  setShopBucket(opt.data.shopBucket);
                  setPackLabel(opt.data.packLabel);
                  setEstimatedInr(String(opt.data.estimatedInr));
                }
              }}
              options={groceryOptions}
              placeholder="Search items or add new…"
              ariaLabel="Grocery Item"
              allowCreate
              createLabel={(q) => `Add new item "${q}"`}
              heightClass="h-11"
            />
          </div>

          <div>
            <label
              htmlFor="shop-add-bucket"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Shop Bucket
            </label>
            <SelectField
              id="shop-add-bucket"
              value={shopBucket}
              onChange={(val) => setShopBucket(val as ShopBucket)}
              options={BUCKET_ORDER.map((b) => ({
                value: b,
                label: getShopLabel(b, shopLabels),
              }))}
              ariaLabel="Shop Bucket"
              heightClass="h-11"
              textSizeClass="text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="shop-add-pack"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Pack
            </label>
            <input
              id="shop-add-pack"
              type="text"
              value={packLabel}
              onChange={(e) => setPackLabel(e.target.value)}
              placeholder="500g"
              className="w-full h-11 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="shop-add-inr"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Approx ₹
            </label>
            <input
              id="shop-add-inr"
              type="number"
              min="0"
              step="5"
              value={estimatedInr}
              onChange={(e) => setEstimatedInr(e.target.value)}
              className="w-full h-11 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={adding}
            className="h-11 px-4 rounded-lg bg-[#1C1A17] hover:bg-[#575148] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>{adding ? 'Adding…' : 'Add Item'}</span>
          </button>
        </form>

        {formError && (
          <p className="text-[13px] text-[#B91C1C]" role="alert">
            {formError}
          </p>
        )}
      </section>

      {/* Shop Bucket Filter Tabs */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Shop bucket filter"
      >
        {BUCKET_TABS.map((bucket) => {
          const active = activeBucket === bucket;
          const stats =
            bucket === 'All Shops'
              ? { count: totals.totalCount, inr: totals.totalInr }
              : totals.byBucket[bucket] ?? { count: 0, inr: 0 };

          return (
            <button
              key={bucket}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onBucketChange(bucket)}
              className={`min-h-[40px] px-3.5 rounded-lg text-[13px] font-medium border inline-flex items-center gap-2 transition-colors ${
                active
                  ? 'bg-[#4D7C0F] text-[#FAF7F2] border-[#4D7C0F]'
                  : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
              }`}
            >
              <span>
                {bucket === 'All Shops'
                  ? 'All Shops'
                  : getShopLabel(bucket, shopLabels)}
              </span>
              <span
                className={`font-mono-data text-[11px] px-1.5 py-0.5 rounded ${
                  active
                    ? 'bg-[#365314] text-[#FAF7F2]'
                    : 'bg-[#FAF7F2] text-[#575148]'
                }`}
              >
                {stats.count} · ₹{stats.inr}
              </span>
            </button>
          );
        })}
      </div>

      {/* API Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-[#FEE2E2] border border-[#F5B5B5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-[#7F1D1D]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#F5B5B5] text-[#991B1B] text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            Retry
          </button>
        </div>
      )}

      {/* Checklist Operational Groups */}
      {loading && items.length === 0 ? (
        <div className="space-y-3">
          <div className="h-14 rounded-xl bg-[#F2ECE1]/70 border border-[#E4DDD0] animate-pulse" />
          <div className="h-14 rounded-xl bg-[#F2ECE1]/50 border border-[#E4DDD0] animate-pulse" />
        </div>
      ) : groupedSections.length === 0 ? (
        <div className="p-8 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] text-center max-w-xl mx-auto">
          <ShoppingBag
            className="w-8 h-8 text-[#575148] mx-auto mb-3"
            strokeWidth={1.75}
          />
          <h2 className="font-display font-semibold text-[19px] text-[#1C1A17]">
            {items.length === 0
              ? 'Your shopping checklist is empty'
              : 'No items match this shop bucket or search'}
          </h2>
          <p className="mt-1.5 text-[14px] text-[#575148]">
            {items.length === 0
              ? 'Tap "Sync from Plan & Low Stock" to pull missing ingredients from your weekly plan and low-stock pantry items.'
              : 'Switch to All Shops or clear your search query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedSections.map(({ bucket, items: bucketItems }) => {
            const bucketTotal = bucketItems.reduce(
              (acc, item) => acc + item.estimated_inr,
              0,
            );

            return (
              <section
                key={bucket}
                className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden"
              >
                {/* Group Header */}
                <div className="px-4 py-2.5 bg-[#F2ECE1] border-b border-[#E4DDD0] flex items-center justify-between gap-2">
                  <h2 className="font-display font-semibold text-[16px] text-[#1C1A17]">
                    {getShopLabel(bucket, shopLabels)}
                  </h2>
                  <span className="font-mono-data text-[12px] text-[#575148]">
                    {bucketItems.length} {bucketItems.length === 1 ? 'item' : 'items'} · ~₹
                    {bucketTotal}
                  </span>
                </div>

                {/* Flat Hairline Rows */}
                <div className="divide-y divide-[#E4DDD0]">
                  {bucketItems.map((item) => {
                    const isBusy = busyRowId === item.id;
                    const links = getQuickCommerceLinks(item.ingredient_name);

                    return (
                      <div
                        key={item.id}
                        className={`px-3 sm:px-4 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors ${
                          item.is_checked ? 'bg-[#FAF7F2]/80' : 'hover:bg-[#FAF7F2]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {/* ≥44px Touch Checkbox */}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleChecked(item)}
                            role="checkbox"
                            aria-checked={item.is_checked}
                            aria-label={`Mark ${item.ingredient_name} as ${
                              item.is_checked ? 'unchecked' : 'checked'
                            }`}
                            className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 hover:bg-[#F2ECE1]/60 transition-colors"
                          >
                            <span
                              className={`w-6 h-6 rounded-md border flex items-center justify-center transition-colors ${
                                item.is_checked
                                  ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                                  : 'bg-[#FFFFFF] border-[#D0C6B4]'
                              }`}
                            >
                              {item.is_checked && (
                                <Check className="w-4 h-4" strokeWidth={2.5} />
                              )}
                            </span>
                          </button>

                          <div className="min-w-0 flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[15px] font-medium ${
                                item.is_checked
                                  ? 'line-through text-[#7A7267]'
                                  : 'text-[#1C1A17]'
                              }`}
                            >
                              {item.ingredient_name}
                            </span>

                            <span className="px-2 py-0.5 rounded font-mono-data text-[11px] bg-[#FAF7F2] border border-[#E4DDD0] text-[#1C1A17]">
                              {item.pack_label}
                            </span>

                            <span className="px-2 py-0.5 rounded text-[11px] bg-[#F2ECE1] text-[#575148] border border-[#E4DDD0]">
                              {formatSourceLabel(item.source)}
                            </span>

                            <span className="font-mono-data text-[12px] font-medium text-[#575148]">
                              ~₹{item.estimated_inr}
                            </span>
                          </div>
                        </div>

                        {/* Quick-Commerce Links & Delete */}
                        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-1.5 pl-11 lg:pl-0 shrink-0">
                          <div className="flex flex-wrap items-center gap-1">
                            {links.map((link) => (
                              <a
                                key={link.id}
                                href={link.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] px-2 py-1 rounded-md border border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#4D7C0F] text-[11px] font-medium text-[#575148] hover:text-[#1C1A17] inline-flex items-center gap-1 transition-colors"
                              >
                                <span>{link.label}</span>
                                <ExternalLink className="w-2.5 h-2.5" strokeWidth={1.75} />
                              </a>
                            ))}
                          </div>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(item)}
                            aria-label={`Delete ${item.ingredient_name}`}
                            className="w-11 h-11 rounded-lg border border-transparent hover:border-[#F5B5B5] hover:bg-[#FEE2E2] text-[#7A7267] hover:text-[#B91C1C] flex items-center justify-center transition-colors disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
