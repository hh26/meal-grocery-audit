import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AddChecklistItemInput,
  ChecklistItem,
  ChecklistItemType,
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
import { useToast } from '../components/ToastProvider';
import { ShopLabelsEditor } from '../components/ShopLabelsEditor';
import { getQuickCommerceLinks } from '../utils/indianShopLinks';
import { getShopLabel } from '../utils/shopLabels';

export type ChecklistBucketFilter = 'All Shops' | ShopBucket;

const BUCKET_ORDER: readonly ShopBucket[] = [
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
  'Supermarket',
];

const BUCKET_TABS: readonly ChecklistBucketFilter[] = [
  'All Shops',
  ...BUCKET_ORDER,
];

const PACK_OPTIONS = [
  '100g',
  '250g',
  '500g',
  '1 kg',
  '2 kg',
  '5 kg',
  '250ml',
  '500ml',
  '1L',
  '1 bunch',
  '1 pack',
  '1 pc',
  '6 pcs',
  '12 pcs',
] as const;

interface HouseholdCatalogEntry {
  name: string;
  packLabel: string;
  estimatedInr: number;
}

const HOUSEHOLD_CATALOG_KEY = 'onestopmealprep:householdCatalog';

const DEFAULT_HOUSEHOLD_CATALOG: HouseholdCatalogEntry[] = [
  { name: 'Shampoo', packLabel: '500ml', estimatedInr: 0 },
  { name: 'Detergent', packLabel: '1 kg', estimatedInr: 0 },
  { name: 'Dishwash Liquid', packLabel: '500ml', estimatedInr: 0 },
  { name: 'Bath Soap', packLabel: '1 pack', estimatedInr: 0 },
  { name: 'Toothpaste', packLabel: '250g', estimatedInr: 0 },
  { name: 'Garbage Bags', packLabel: '1 pack', estimatedInr: 0 },
  { name: 'Floor Cleaner', packLabel: '1L', estimatedInr: 0 },
  { name: 'Handwash', packLabel: '500ml', estimatedInr: 0 },
  { name: 'Toilet Paper', packLabel: '1 pack', estimatedInr: 0 },
  { name: 'Scrubber', packLabel: '1 pack', estimatedInr: 0 },
];

const FREQUENT_STAPLES: Array<{
  name: string;
  shopBucket: ShopBucket;
  packLabel: string;
  estimatedInr: number;
}> = [
  { name: 'Milk', shopBucket: 'Dairy', packLabel: '1L', estimatedInr: 65 },
  { name: 'Curd / Dahi', shopBucket: 'Dairy', packLabel: '500g', estimatedInr: 45 },
  { name: 'Coriander', shopBucket: 'Sabzi Mandi', packLabel: '1 bunch', estimatedInr: 20 },
  { name: 'Tomato', shopBucket: 'Sabzi Mandi', packLabel: '1 kg', estimatedInr: 40 },
  { name: 'Onion', shopBucket: 'Sabzi Mandi', packLabel: '1 kg', estimatedInr: 45 },
  { name: 'Bread', shopBucket: 'Quick-Commerce', packLabel: '1 pack', estimatedInr: 45 },
  { name: 'Eggs', shopBucket: 'Quick-Commerce', packLabel: '6 pcs', estimatedInr: 50 },
  { name: 'Paneer', shopBucket: 'Dairy', packLabel: '200g', estimatedInr: 95 },
];

function loadHouseholdCatalog(): HouseholdCatalogEntry[] {
  if (typeof window === 'undefined') return DEFAULT_HOUSEHOLD_CATALOG;
  try {
    const raw = window.localStorage.getItem(HOUSEHOLD_CATALOG_KEY);
    if (!raw) return DEFAULT_HOUSEHOLD_CATALOG;
    const parsed = JSON.parse(raw) as HouseholdCatalogEntry[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_HOUSEHOLD_CATALOG;
  } catch {
    return DEFAULT_HOUSEHOLD_CATALOG;
  }
}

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
  onBulkDelete?: (ids: number[]) => Promise<void>;
  onToggleAll?: (input: {
    is_checked: boolean;
    shop_bucket?: ShopBucket;
    item_type?: ChecklistItemType;
  }) => Promise<void>;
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
  onBulkDelete,
  onToggleAll,
  onGetWhatsAppText,
  onRetry,
}: ChecklistPageProps) {
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openBuyItemId, setOpenBuyItemId] = useState<number | null>(null);
  const [openBuyUpward, setOpenBuyUpward] = useState(false);

  useEffect(() => {
    if (!menuOpen && openBuyItemId === null && !addOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setOpenBuyItemId(null);
        setAddOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, openBuyItemId, addOpen]);
  const [itemTypeFilter, setItemTypeFilter] = useState<'grocery' | 'household' | 'all'>('grocery');
  const [addItemType, setAddItemType] = useState<ChecklistItemType>('grocery');
  const [ingredientName, setIngredientName] = useState('');
  const [brand, setBrand] = useState('');
  const [shopBucket, setShopBucket] = useState<ShopBucket>('Sabzi Mandi');
  const [packLabel, setPackLabel] = useState('500g');
  const [estimatedInr, setEstimatedInr] = useState('');
  const [householdCatalog, setHouseholdCatalog] = useState<HouseholdCatalogEntry[]>(() =>
    loadHouseholdCatalog(),
  );
  const [adding, setAdding] = useState(false);
  const [quickAddingStaple, setQuickAddingStaple] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [togglingAll, setTogglingAll] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const { showToast } = useToast();

  const { items, totals } = data;
  const itemsLeft = Math.max(0, totals.totalCount - totals.checkedCount);
  const groceryCount = useMemo(
    () => items.filter((i) => i.item_type !== 'household').length,
    [items],
  );
  const householdCount = useMemo(
    () => items.filter((i) => i.item_type === 'household').length,
    [items],
  );

  const groceryOptions = useMemo<
    ComboboxOption<{
      shopBucket: ShopBucket;
      packLabel: string;
      estimatedInr: number;
      brand?: string;
      onList: boolean;
    }>[]
  >(() => {
    const map = new Map<
      string,
      ComboboxOption<{
        shopBucket: ShopBucket;
        packLabel: string;
        estimatedInr: number;
        brand?: string;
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
        meta: `${getShopLabel(item.shop_bucket, shopLabels)} · ${item.pack_label}${item.brand ? ` · ${item.brand}` : ''}`,
        badge: item.is_checked ? 'Checked' : 'Already on list',
        badgeTone: item.is_checked ? 'green' : 'amber',
        data: {
          shopBucket: item.shop_bucket,
          packLabel: item.pack_label,
          estimatedInr: item.estimated_inr,
          brand: item.brand,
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
          brand: p.brand,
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

  const householdOptions = useMemo<
    ComboboxOption<{
      shopBucket: ShopBucket;
      packLabel: string;
      estimatedInr: number;
      brand?: string;
      onList: boolean;
    }>[]
  >(() => {
    const map = new Map<
      string,
      ComboboxOption<{
        shopBucket: ShopBucket;
        packLabel: string;
        estimatedInr: number;
        brand?: string;
        onList: boolean;
      }>
    >();

    for (const item of items) {
      if (item.item_type !== 'household') continue;
      const key = item.ingredient_name.trim().toLowerCase();
      map.set(key, {
        id: `hh-list-${item.id}`,
        label: item.ingredient_name,
        normalized: item.normalized_name,
        meta: `${getShopLabel(item.shop_bucket, shopLabels)} · ${item.pack_label}${item.brand ? ` · ${item.brand}` : ''}`,
        badge: item.is_checked ? 'Checked' : 'On list',
        badgeTone: item.is_checked ? 'green' : 'amber',
        data: {
          shopBucket: item.shop_bucket,
          packLabel: item.pack_label,
          estimatedInr: item.estimated_inr,
          brand: item.brand,
          onList: true,
        },
      });
    }

    for (const dbCat of data.householdCatalog ?? []) {
      const key = dbCat.name.trim().toLowerCase();
      if (!key || map.has(key)) continue;
      map.set(key, {
        id: `hh-db-${dbCat.id}`,
        label: dbCat.name,
        normalized: dbCat.normalized_name,
        meta: `${getShopLabel(dbCat.shop_bucket, shopLabels)} · ${dbCat.default_pack}${dbCat.brand ? ` · ${dbCat.brand}` : ''}`,
        data: {
          shopBucket: dbCat.shop_bucket,
          packLabel: dbCat.default_pack,
          estimatedInr: dbCat.estimated_inr,
          brand: dbCat.brand,
          onList: false,
        },
      });
    }

    for (const entry of householdCatalog) {
      const key = entry.name.trim().toLowerCase();
      if (!key || map.has(key)) continue;
      map.set(key, {
        id: `hh-cat-${key}`,
        label: entry.name,
        meta: `${getShopLabel('Supermarket', shopLabels)} · ${entry.packLabel}`,
        data: {
          shopBucket: 'Supermarket',
          packLabel: entry.packLabel,
          estimatedInr: entry.estimatedInr,
          onList: false,
        },
      });
    }

    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [items, data.householdCatalog, householdCatalog, shopLabels]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (itemTypeFilter !== 'all' && item.item_type !== itemTypeFilter) {
        return false;
      }
      if (activeBucket !== 'All Shops' && item.shop_bucket !== activeBucket) {
        return false;
      }
      if (q) {
        const hay = `${item.ingredient_name} ${item.shop_bucket} ${item.pack_label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, itemTypeFilter, activeBucket, searchQuery]);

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
    const parsedInr = estimatedInr.trim() ? Number(estimatedInr) : 0;
    const finalInr = Number.isFinite(parsedInr) && parsedInr >= 0 ? Math.round(parsedInr) : 0;
    setFormError(null);
    setAdding(true);
    try {
      await onAddItem({
        ingredient_name: trimmed,
        brand: brand.trim(),
        item_type: addItemType,
        shop_bucket: shopBucket,
        pack_label: packLabel.trim() || '1 pack',
        estimated_inr: finalInr,
        source: 'manual',
      });
      if (addItemType === 'household') {
        setHouseholdCatalog((prev) => {
          const exists = prev.some((e) => e.name.trim().toLowerCase() === trimmed.toLowerCase());
          const next = exists
            ? prev
            : [...prev, { name: trimmed, packLabel: packLabel.trim() || '1 pack', estimatedInr: finalInr }];
          try {
            window.localStorage.setItem(HOUSEHOLD_CATALOG_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      }
      setIngredientName('');
      setBrand('');
      setEstimatedInr('');
      setAddOpen(false);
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update shopping item.', 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleDelete(item: ChecklistItem) {
    if (confirmDeleteId !== item.id) {
      setConfirmDeleteId(item.id);
      return;
    }
    setConfirmDeleteId(null);
    setBusyRowId(item.id);
    try {
      await onDeleteItem(item.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete shopping item.', 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Calm Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[28px] leading-tight text-[#1C1A17]">
            Shop List
          </h1>
          <p className="mt-1 text-[14px] text-[#6B6358]">
            ~₹{totals.remainingInr} remaining · {itemsLeft} of {totals.totalCount} items left
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 relative">
          {syncing && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFCCB] border border-[#BEF264] text-[12px] font-medium text-[#365314]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F]" strokeWidth={2} />
              <span>Syncing…</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => setAddOpen((prev) => !prev)}
            aria-expanded={addOpen}
            className="h-10 sm:h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            {addOpen ? <X className="w-4 h-4" strokeWidth={1.75} /> : <Plus className="w-4 h-4" strokeWidth={1.75} />}
            <span>{addOpen ? 'Close' : 'Add Item'}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={syncing || completing || copying}
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="More shopping list actions"
              aria-expanded={menuOpen}
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {syncing || completing || copying ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#4D7C0F]" strokeWidth={1.75} />
              ) : (
                <MoreHorizontal className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setMenuOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-60 max-w-[calc(100vw-2rem)] rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-lg py-1.5 z-20 text-[13px]">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => {
                      setMenuOpen(false);
                      void handleSync();
                    }}
                    className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2 disabled:opacity-50"
                  >
                    {syncing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F]" strokeWidth={1.75} />
                    ) : (
                      <ListPlus className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                    )}
                    <span>{syncing ? 'Syncing…' : 'Sync from Plan & Low Stock'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={copying || totals.totalCount === 0}
                    onClick={() => {
                      setMenuOpen(false);
                      void handleCopyWhatsApp();
                    }}
                    className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2 disabled:opacity-50"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
                    <span>{copied ? 'Copied for WhatsApp!' : 'Copy for WhatsApp'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setCustomizeOpen((prev) => !prev);
                    }}
                    className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2"
                  >
                    <Store className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
                    <span>Customize Shop Names</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Quick-add Usually Bought staples */}
      {itemTypeFilter !== 'household' && (() => {
        const activeNames = new Set(
          items
            .filter((i) => !i.is_checked)
            .map((i) => i.ingredient_name.trim().toLowerCase()),
        );
        const availableStaples = FREQUENT_STAPLES.filter(
          (s) => !activeNames.has(s.name.toLowerCase()),
        );
        if (availableStaples.length === 0) return null;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] font-medium text-[#6B6358] mr-1">
              Usually bought:
            </span>
            {availableStaples.map((staple) => {
              const isBusy = quickAddingStaple === staple.name;
              return (
                <button
                  key={staple.name}
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    setQuickAddingStaple(staple.name);
                    try {
                      await onAddItem({
                        ingredient_name: staple.name,
                        item_type: 'grocery',
                        shop_bucket: staple.shopBucket,
                        pack_label: staple.packLabel,
                        estimated_inr: staple.estimatedInr,
                        source: 'manual',
                      });
                      showToast(`Added ${staple.name}`, 'success');
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : `Could not add ${staple.name}`,
                        'error',
                      );
                    } finally {
                      setQuickAddingStaple(null);
                    }
                  }}
                  className="h-8 px-2.5 rounded-full bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] hover:bg-[#ECFCCB]/50 text-[12px] text-[#1C1A17] inline-flex items-center gap-1 transition-colors disabled:opacity-60"
                >
                  {isBusy ? (
                    <Loader2 className="w-3 h-3 animate-spin text-[#4D7C0F]" strokeWidth={2} />
                  ) : (
                    <Plus className="w-3 h-3 text-[#4D7C0F]" strokeWidth={2} />
                  )}
                  <span>{staple.name}</span>
                </button>
              );
            })}
          </div>
        );
      })()}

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

      {statusMessage && (
        <div className="px-4 py-2.5 rounded-lg bg-[#ECFCCB] border border-[#C4E88B] text-[#365314] text-[13px] font-medium flex items-center gap-2 animate-celebrate-banner">
          <Check className="w-4 h-4 shrink-0" strokeWidth={2.5} />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Add Shop List Item Popup Modal */}
      {addOpen && (
      <div
        className="fixed inset-0 z-50 bg-[#1C1A17]/40 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shop-add-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) setAddOpen(false);
        }}
      >
        <div className="w-full max-w-[680px] rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_12px_36px_rgba(28,26,23,0.14)] overflow-hidden my-auto">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between gap-3">
            <h2
              id="shop-add-modal-title"
              className="font-display font-semibold text-[19px] sm:text-[21px] text-[#1C1A17]"
            >
              Add Shop List Item
            </h2>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              aria-label="Close add shop item"
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          <div className="p-4 sm:p-6 space-y-4 max-h-[78dvh] overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] p-0.5 text-[12px]">
            <button
              type="button"
              onClick={() => {
                setAddItemType('grocery');
                setShopBucket('Sabzi Mandi');
              }}
              className={`px-3 py-1 rounded-md font-medium transition-colors ${
                addItemType === 'grocery'
                  ? 'bg-[#FFFFFF] text-[#1C1A17] shadow-sm'
                  : 'text-[#575148] hover:text-[#1C1A17]'
              }`}
            >
              Grocery
            </button>
            <button
              type="button"
              onClick={() => {
                setAddItemType('household');
                setShopBucket('Supermarket');
              }}
              className={`px-3 py-1 rounded-md font-medium transition-colors ${
                addItemType === 'household'
                  ? 'bg-[#FFFFFF] text-[#1C1A17] shadow-sm'
                  : 'text-[#575148] hover:text-[#1C1A17]'
              }`}
            >
              Household
            </button>
          </div>
        </div>

        <form
          onSubmit={handleAddSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end"
        >
          <div className="sm:col-span-2">
            <label
              htmlFor="shop-add-name"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              {addItemType === 'household' ? 'Household Item' : 'Grocery Item'}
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
                  setBrand(opt.data.brand ?? '');
                  setEstimatedInr(opt.data.estimatedInr > 0 ? String(opt.data.estimatedInr) : '');
                }
              }}
              options={addItemType === 'household' ? householdOptions : groceryOptions}
              placeholder={
                addItemType === 'household'
                  ? 'Search household items or add new…'
                  : 'Search items or add new…'
              }
              ariaLabel={addItemType === 'household' ? 'Household Item' : 'Grocery Item'}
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
            <SelectField
              id="shop-add-pack"
              value={packLabel}
              onChange={(val) => setPackLabel(val)}
              options={(PACK_OPTIONS.includes(packLabel as (typeof PACK_OPTIONS)[number])
                ? [...PACK_OPTIONS]
                : [packLabel, ...PACK_OPTIONS]
              ).map((p) => ({
                value: p,
                label: p,
              }))}
              ariaLabel="Pack size"
              heightClass="h-11"
              textSizeClass="text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="shop-add-brand"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Brand (optional)
            </label>
            <input
              id="shop-add-brand"
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Surf Excel, Amul"
              className="w-full h-11 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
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
              placeholder="-"
              className="w-full h-11 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end pt-1">
            <button
              type="submit"
              disabled={adding}
              className="w-full sm:w-auto h-10 px-5 rounded-lg bg-[#1C1A17] hover:bg-[#575148] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60"
            >
              <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{adding ? 'Adding…' : 'Add Item'}</span>
            </button>
          </div>
        </form>

        {formError && (
          <p className="text-[13px] text-[#B91C1C]" role="alert">
            {formError}
          </p>
        )}
          </div>
        </div>
      </div>
      )}

      {/* Groceries / Household / All Toggle + Global Select All + Shop Bucket Filter */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5">
          <div
            className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] p-0.5 text-[12px]"
            role="group"
            aria-label="Checklist item type"
          >
            {(
              [
                { key: 'grocery', label: `Groceries (${groceryCount})` },
                { key: 'household', label: `Household (${householdCount})` },
                { key: 'all', label: `All (${items.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-pressed={itemTypeFilter === tab.key}
                onClick={() => {
                  setItemTypeFilter(tab.key);
                  if (tab.key === 'household') {
                    setAddItemType('household');
                    setShopBucket('Supermarket');
                  } else if (tab.key === 'grocery') {
                    setAddItemType('grocery');
                  }
                }}
                className={`min-h-[40px] sm:min-h-[32px] px-3 py-1.5 rounded-md font-medium transition-colors ${
                  itemTypeFilter === tab.key
                    ? 'bg-[#1C1A17] text-[#FAF7F2]'
                    : 'text-[#575148] hover:text-[#1C1A17]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

        </div>

        {/* Mobile: Single Compact Dropdown (zero stacking) */}
        <div className="sm:hidden w-full">
          <SelectField
            value={activeBucket}
            onChange={(val) => onBucketChange(val as ChecklistBucketFilter)}
            options={BUCKET_TABS.map((bucket) => {
              const stats =
                bucket === 'All Shops'
                  ? { count: totals.totalCount, inr: totals.totalInr }
                  : totals.byBucket[bucket] ?? { count: 0, inr: 0 };
              const label =
                bucket === 'All Shops'
                  ? 'All Shops'
                  : getShopLabel(bucket, shopLabels);
              return {
                value: bucket,
                label: `${label} (${stats.count} · ₹${stats.inr})`,
              };
            })}
            ariaLabel="Shop bucket filter"
            heightClass="h-10"
            textSizeClass="text-[13px]"
          />
        </div>

        {/* Desktop: Compact Inline Tabs */}
        <div
          className="hidden sm:flex sm:flex-wrap items-center gap-1.5"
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
              className={`min-h-[40px] sm:min-h-[38px] px-3 rounded-lg text-[12px] sm:text-[13px] font-medium border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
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
      </div>

      {/* Quick-add Usually Bought staples */}
      {itemTypeFilter !== 'household' && (() => {
        const activeNames = new Set(
          items
            .filter((i) => !i.is_checked)
            .map((i) => i.ingredient_name.trim().toLowerCase()),
        );
        const availableStaples = FREQUENT_STAPLES.filter(
          (s) => !activeNames.has(s.name.toLowerCase()),
        );
        if (availableStaples.length === 0) return null;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] font-medium text-[#6B6358] mr-1">
              Usually bought:
            </span>
            {availableStaples.map((staple) => {
              const isBusy = quickAddingStaple === staple.name;
              return (
                <button
                  key={staple.name}
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    setQuickAddingStaple(staple.name);
                    try {
                      await onAddItem({
                        ingredient_name: staple.name,
                        item_type: 'grocery',
                        shop_bucket: staple.shopBucket,
                        pack_label: staple.packLabel,
                        estimated_inr: staple.estimatedInr,
                        source: 'manual',
                      });
                      showToast(`Added ${staple.name}`, 'success');
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : `Could not add ${staple.name}`,
                        'error',
                      );
                    } finally {
                      setQuickAddingStaple(null);
                    }
                  }}
                  className="h-8 px-2.5 rounded-full bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] hover:bg-[#ECFCCB]/50 text-[12px] text-[#1C1A17] inline-flex items-center gap-1 transition-colors disabled:opacity-60"
                >
                  {isBusy ? (
                    <Loader2 className="w-3 h-3 animate-spin text-[#4D7C0F]" strokeWidth={2} />
                  ) : (
                    <Plus className="w-3 h-3 text-[#4D7C0F]" strokeWidth={2} />
                  )}
                  <span>{staple.name}</span>
                </button>
              );
            })}
          </div>
        );
      })()}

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
          {/* Clean Selection & Bulk Delete Bar directly above shop groups */}
          {(onToggleAll || onBulkDelete) && visibleItems.length > 0 && (() => {
            const allFilteredChecked = visibleItems.every((i) => i.is_checked);
            const checkedVisibleIds = visibleItems.filter((i) => i.is_checked).map((i) => i.id);
            return (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] flex flex-wrap items-center justify-between gap-2">
                {onToggleAll ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={allFilteredChecked}
                    disabled={togglingAll}
                    onClick={async () => {
                      setTogglingAll(true);
                      try {
                        await onToggleAll({
                          is_checked: !allFilteredChecked,
                          shop_bucket: activeBucket === 'All Shops' ? undefined : activeBucket,
                          item_type: itemTypeFilter === 'all' ? undefined : itemTypeFilter,
                        });
                      } finally {
                        setTogglingAll(false);
                      }
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg hover:bg-[#FAF7F2] text-[13px] font-medium text-[#1C1A17] inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center ${
                        allFilteredChecked
                          ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                          : 'bg-[#FFFFFF] border-[#D0C6B4]'
                      }`}
                    >
                      {togglingAll ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        allFilteredChecked && <Check className="w-3 h-3" strokeWidth={2.5} />
                      )}
                    </span>
                    <span>
                      {allFilteredChecked
                        ? `Unselect All (${visibleItems.length})`
                        : `Select All (${visibleItems.length})`}
                    </span>
                  </button>
                ) : (
                  <span className="text-[13px] text-[#575148]">
                    {checkedVisibleIds.length} checked
                  </span>
                )}

                {onBulkDelete && checkedVisibleIds.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={async () => {
                      setBulkDeleting(true);
                      try {
                        await onBulkDelete(checkedVisibleIds);
                      } finally {
                        setBulkDeleting(false);
                      }
                    }}
                    className="h-9 px-3 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {bulkDeleting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>
                      {bulkDeleting
                        ? 'Deleting…'
                        : `Delete Selected (${checkedVisibleIds.length})`}
                    </span>
                  </button>
                )}
              </div>
            );
          })()}

          {groupedSections.map(({ bucket, items: bucketItems }) => {
            const bucketTotal = bucketItems.reduce(
              (acc, item) => acc + item.estimated_inr,
              0,
            );
            const allInBucketChecked =
              bucketItems.length > 0 && bucketItems.every((i) => i.is_checked);

            return (
              <section
                key={bucket}
                className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden"
              >
                {/* Group Header with Per-Shop Select All */}
                <div className="px-3 sm:px-4 py-2.5 bg-[#F2ECE1] border-b border-[#E4DDD0] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {onToggleAll && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={allInBucketChecked}
                        aria-label={`Select all in ${getShopLabel(bucket, shopLabels)}`}
                        onClick={() =>
                          void onToggleAll({
                            is_checked: !allInBucketChecked,
                            shop_bucket: bucket,
                            item_type: itemTypeFilter === 'all' ? undefined : itemTypeFilter,
                          })
                        }
                        className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-[#E4DDD0]/60 transition-colors shrink-0"
                      >
                        <span
                          className={`w-5 h-5 rounded border flex items-center justify-center ${
                            allInBucketChecked
                              ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                              : 'bg-[#FFFFFF] border-[#D0C6B4]'
                          }`}
                        >
                          {allInBucketChecked && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                        </span>
                      </button>
                    )}
                    <h2 className="font-display font-semibold text-[16px] text-[#1C1A17] truncate">
                      {getShopLabel(bucket, shopLabels)}
                    </h2>
                  </div>
                  <span className="font-mono-data text-[12px] text-[#575148] shrink-0">
                    {bucketItems.length} {bucketItems.length === 1 ? 'item' : 'items'} · ~₹
                    {bucketTotal}
                  </span>
                </div>

                {/* Flat Hairline Rows */}
                <div className="divide-y divide-[#E4DDD0]">
                  {bucketItems.map((item) => {
                    const isBusy = busyRowId === item.id;
                    const searchTerm = `${item.brand ? `${item.brand} ` : ''}${
                      item.search_name || item.ingredient_name
                    }`.trim();
                    const links = getQuickCommerceLinks(searchTerm);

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
                                <Check className="w-4 h-4 animate-pop-in" strokeWidth={2.5} />
                              )}
                            </span>
                          </button>

                          <div className="min-w-0 flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[15px] font-medium ${
                                item.is_checked
                                  ? 'line-through text-[#6B6358]'
                                  : 'text-[#1C1A17]'
                              }`}
                            >
                              {item.ingredient_name}
                            </span>

                            {item.brand && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#F2ECE1] text-[#365314] border border-[#DCE7C5]">
                                {item.brand}
                              </span>
                            )}

                            <span className="px-2 py-0.5 rounded font-mono-data text-[11px] bg-[#FAF7F2] border border-[#E4DDD0] text-[#1C1A17]">
                              {item.pack_label}
                            </span>

                            <span
                              className={`px-2 py-0.5 rounded text-[11px] border ${
                                item.item_type === 'household'
                                  ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B] font-medium'
                                  : 'bg-[#F2ECE1] text-[#575148] border-[#E4DDD0]'
                              }`}
                            >
                              {item.item_type === 'household'
                                ? 'Household'
                                : formatSourceLabel(item.source)}
                            </span>

                            <span className="font-mono-data text-[12px] font-medium text-[#575148]">
                              {item.estimated_inr > 0 ? `~₹${item.estimated_inr}` : '-'}
                            </span>
                          </div>
                        </div>

                        {/* Quick-Commerce Links & Delete */}
                        <div className="flex items-center justify-between lg:justify-end gap-1.5 pl-11 lg:pl-0 shrink-0">
                          <div className="relative">
                            <button
                              type="button"
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setOpenBuyUpward(window.innerHeight - rect.bottom < 250);
                                setOpenBuyItemId((prev) =>
                                  prev === item.id ? null : item.id,
                                );
                              }}
                              aria-expanded={openBuyItemId === item.id}
                              aria-label={`Buy ${item.ingredient_name} online`}
                              className={`min-h-[40px] sm:min-h-[34px] px-2.5 py-1 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                                openBuyItemId === item.id
                                  ? 'border-[#4D7C0F] bg-[#ECFCCB] text-[#3F6212]'
                                  : 'border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#4D7C0F] text-[#575148] hover:text-[#1C1A17]'
                              }`}
                            >
                              <span>Buy</span>
                              <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                            </button>

                            {openBuyItemId === item.id && (
                              <>
                                <div
                                  className="fixed inset-0 z-20"
                                  onClick={() => setOpenBuyItemId(null)}
                                  aria-hidden="true"
                                />
                                <div
                                  className={`absolute left-0 lg:left-auto lg:right-0 ${
                                    openBuyUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                                  } w-44 rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-lg py-1 z-30`}
                                >
                                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B6358] border-b border-[#EFE9DC]">
                                    Order on
                                  </div>
                                  {links.map((link) => (
                                    <a
                                      key={link.id}
                                      href={link.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => setOpenBuyItemId(null)}
                                      className="w-full px-3 py-2 text-[12px] font-medium text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center justify-between transition-colors"
                                    >
                                      <span>{link.label}</span>
                                      <ExternalLink className="w-3 h-3 text-[#6B6358]" strokeWidth={1.75} />
                                    </a>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(item)}
                            aria-label={
                              confirmDeleteId === item.id
                                ? `Confirm delete ${item.ingredient_name}`
                                : `Delete ${item.ingredient_name}`
                            }
                            className={`h-10 rounded-lg border flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
                              confirmDeleteId === item.id
                                ? 'px-2.5 bg-[#B91C1C] border-[#B91C1C] text-[#FAF7F2] text-[12px] font-medium'
                                : 'w-10 border-transparent hover:border-[#F5B5B5] hover:bg-[#FEE2E2] text-[#6B6358] hover:text-[#B91C1C]'
                            }`}
                          >
                            {confirmDeleteId === item.id ? (
                              <span>Delete?</span>
                            ) : (
                              <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                            )}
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

      {/* Sticky Purchase Banner above mobile bottom nav when items are checked */}
      {totals.checkedCount > 0 && (
        <div className="sticky bottom-[68px] md:bottom-4 z-20 px-4 py-3 rounded-xl bg-[#ECFCCB] border border-[#4D7C0F] shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
            className="min-h-[40px] px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors disabled:opacity-60"
          >
            <Check className="w-4 h-4" strokeWidth={2} />
            <span>
              {completing
                ? 'Restocking Pantry…'
                : `Finish Shopping & Restock (${totals.checkedCount})`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
