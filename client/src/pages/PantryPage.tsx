import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Loader2,
  MoreHorizontal,
  PackagePlus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  PantryCategory,
  PantryItem,
  PantryStatus,
  PantrySummary,
  PatchPantryInput,
  RecipeSuggestion,
  ShopBucket,
  ShopLabels,
  UpsertPantryInput,
} from '../types/api';
import {
  SearchableCombobox,
  type ComboboxOption,
} from '../components/SearchableCombobox';
import { SelectField } from '../components/SelectField';
import { useToast } from '../components/ToastProvider';
import { getShopLabel } from '../utils/shopLabels';

export type PantryStatusFilter = 'all' | 'plenty' | 'low' | 'out' | 'use_soon';

export const PANTRY_CATEGORIES: readonly ('All' | PantryCategory)[] = [
  'All',
  'Sabzi & Herbs',
  'Kirana & Grains',
  'Dairy & Paneer',
  'Masala Dabba & Oils',
  'Proteins',
];

export function getCategoryDisplayLabel(cat: 'All' | PantryCategory): string {
  switch (cat) {
    case 'Sabzi & Herbs':
      return 'Vegetables & Herbs';
    case 'Kirana & Grains':
      return 'Groceries & Grains';
    case 'Masala Dabba & Oils':
      return 'Spice Box & Oils';
    default:
      return cat;
  }
}

const SHOP_BUCKETS: readonly ShopBucket[] = [
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
];

interface QuickPickPreset {
  name: string;
  category: PantryCategory;
  shop_bucket: ShopBucket;
  quantity_label: string;
  is_perishable: boolean;
  estimated_inr: number;
}

const INDIAN_QUICK_PICKS: QuickPickPreset[] = [
  {
    name: 'Paneer',
    category: 'Dairy & Paneer',
    shop_bucket: 'Dairy',
    quantity_label: '200g',
    is_perishable: true,
    estimated_inr: 90,
  },
  {
    name: 'Coriander (Kothamalli)',
    category: 'Sabzi & Herbs',
    shop_bucket: 'Sabzi Mandi',
    quantity_label: '1 bunch',
    is_perishable: true,
    estimated_inr: 20,
  },
  {
    name: 'Okra (Vendakkai)',
    category: 'Sabzi & Herbs',
    shop_bucket: 'Sabzi Mandi',
    quantity_label: '500g',
    is_perishable: true,
    estimated_inr: 45,
  },
  {
    name: 'Toor Dal',
    category: 'Kirana & Grains',
    shop_bucket: 'Kirana',
    quantity_label: '1kg',
    is_perishable: false,
    estimated_inr: 165,
  },
  {
    name: 'Curd (Thayir)',
    category: 'Dairy & Paneer',
    shop_bucket: 'Dairy',
    quantity_label: '400g',
    is_perishable: true,
    estimated_inr: 45,
  },
  {
    name: 'Onion (Vengayam)',
    category: 'Sabzi & Herbs',
    shop_bucket: 'Sabzi Mandi',
    quantity_label: '1kg',
    is_perishable: false,
    estimated_inr: 45,
  },
  {
    name: 'Tomato (Thakkali)',
    category: 'Sabzi & Herbs',
    shop_bucket: 'Sabzi Mandi',
    quantity_label: '500g',
    is_perishable: true,
    estimated_inr: 35,
  },
  {
    name: 'Potato (Urulaikizhangu)',
    category: 'Sabzi & Herbs',
    shop_bucket: 'Sabzi Mandi',
    quantity_label: '1kg',
    is_perishable: false,
    estimated_inr: 35,
  },
  {
    name: 'Spinach (Keerai)',
    category: 'Sabzi & Herbs',
    shop_bucket: 'Sabzi Mandi',
    quantity_label: '1 bunch',
    is_perishable: true,
    estimated_inr: 30,
  },
  {
    name: 'Flattened Rice (Aval)',
    category: 'Kirana & Grains',
    shop_bucket: 'Kirana',
    quantity_label: '500g',
    is_perishable: false,
    estimated_inr: 45,
  },
];

interface PantryPageProps {
  items: PantryItem[];
  allRecipes?: RecipeSuggestion[];
  shopLabels: ShopLabels;
  summary: PantrySummary;
  loading: boolean;
  error: string | null;
  activeCategory: 'All' | PantryCategory;
  onCategoryChange: (cat: 'All' | PantryCategory) => void;
  activeStatus: PantryStatusFilter;
  onStatusChange: (status: PantryStatusFilter) => void;
  searchQuery: string;
  onUpsertItem: (input: UpsertPantryInput) => Promise<void>;
  onUpdateItem: (id: number, patch: PatchPantryInput) => Promise<void>;
  onDeleteItem: (id: number) => Promise<void>;
  onBulkDelete?: (ids: number[]) => Promise<void>;
  onStockMasalaDabba: () => Promise<number>;
  onAddToShopList?: (item: PantryItem) => Promise<void>;
  onRetry: () => void;
  onBulkUpload?: () => void;
}

export function PantryPage({
  items,
  allRecipes = [],
  shopLabels,
  summary,
  loading,
  error,
  activeCategory,
  onCategoryChange,
  activeStatus,
  onStatusChange,
  searchQuery,
  onUpsertItem,
  onUpdateItem,
  onDeleteItem,
  onBulkDelete,
  onStockMasalaDabba,
  onAddToShopList,
  onRetry,
  onBulkUpload,
}: PantryPageProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<PantryCategory>('Sabzi & Herbs');
  const [shopBucket, setShopBucket] = useState<ShopBucket>('Sabzi Mandi');
  const [quantityLabel, setQuantityLabel] = useState('250g');
  const [brand, setBrand] = useState('');
  const [isPerishable, setIsPerishable] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [stockingDabba, setStockingDabba] = useState(false);
  const [dabbaMessage, setDabbaMessage] = useState<string | null>(null);
  const [dabbaShimmerActive, setDabbaShimmerActive] = useState(false);
  const [quickPickBusy, setQuickPickBusy] = useState<string | null>(null);

  const [editingQtyId, setEditingQtyId] = useState<number | null>(null);
  const [editingQtyValue, setEditingQtyValue] = useState('');
  const [busyRowId, setBusyRowId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const { showToast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  useEffect(() => {
    if (!menuOpen && !addOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setAddOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, addOpen]);

  useEffect(() => {
    function onQuickAdd() {
      setAddOpen(true);
    }
    window.addEventListener('osmp:quick-add', onQuickAdd);
    return () => window.removeEventListener('osmp:quick-add', onQuickAdd);
  }, []);

  const existingNamesSet = useMemo(
    () => new Set(items.map((i) => i.name.trim().toLowerCase())),
    [items],
  );

  const pantryComboboxOptions = useMemo<
    ComboboxOption<{
      category: PantryCategory;
      shop_bucket: ShopBucket;
      quantity_label: string;
      is_perishable: boolean;
      existsInPantry: boolean;
    }>[]
  >(() => {
    const map = new Map<
      string,
      ComboboxOption<{
        category: PantryCategory;
        shop_bucket: ShopBucket;
        quantity_label: string;
        is_perishable: boolean;
        existsInPantry: boolean;
      }>
    >();

    for (const item of items) {
      const key = (item.normalized_name || item.name).trim().toLowerCase();
      if (!key) continue;
      map.set(key, {
        id: `pantry-${item.id}`,
        label: item.name,
        normalized: item.normalized_name,
        meta: `${item.category} · ${getShopLabel(item.shop_bucket, shopLabels)}`,
        badge: `In Pantry · ${item.status === 'plenty' ? 'Plenty' : item.status === 'low' ? 'Low' : 'Out'}`,
        badgeTone:
          item.status === 'plenty'
            ? 'green'
            : item.status === 'low'
              ? 'amber'
              : 'neutral',
        data: {
          category: item.category,
          shop_bucket: item.shop_bucket,
          quantity_label: item.quantity_label || item.default_pack || '250g',
          is_perishable: Boolean(item.is_perishable),
          existsInPantry: true,
        },
      });
    }

    for (const recipe of allRecipes) {
      for (const ing of recipe.ingredients) {
        const key = (ing.normalizedName || ing.name).trim().toLowerCase();
        if (!key || map.has(key)) continue;
        const cat = (
          PANTRY_CATEGORIES.includes(ing.category as PantryCategory) &&
          ing.category !== 'All'
            ? ing.category
            : 'Kirana & Grains'
        ) as PantryCategory;
        map.set(key, {
          id: `rec-ing-${key}`,
          label: ing.name,
          normalized: ing.normalizedName,
          meta: `${getCategoryDisplayLabel(cat)} · ${getShopLabel(ing.shopBucket, shopLabels)}`,
          badge: 'From Recipes',
          badgeTone: 'neutral',
          data: {
            category: cat,
            shop_bucket: ing.shopBucket,
            quantity_label: ing.packSize || '250g',
            is_perishable:
              ing.shopBucket === 'Sabzi Mandi' || ing.shopBucket === 'Dairy',
            existsInPantry: false,
          },
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [items, allRecipes, shopLabels]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeCategory !== 'All' && item.category !== activeCategory) {
        return false;
      }
      if (activeStatus === 'use_soon') {
        if (!item.use_soon) return false;
      } else if (activeStatus !== 'all' && item.status !== activeStatus) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.category} ${item.shop_bucket}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, activeCategory, activeStatus, searchQuery]);

  function handleCategorySelect(nextCat: PantryCategory) {
    setCategory(nextCat);
    if (nextCat === 'Sabzi & Herbs') {
      setShopBucket('Sabzi Mandi');
      setIsPerishable(true);
    } else if (nextCat === 'Dairy & Paneer') {
      setShopBucket('Dairy');
      setIsPerishable(true);
    } else if (nextCat === 'Kirana & Grains' || nextCat === 'Masala Dabba & Oils') {
      setShopBucket('Kirana');
      setIsPerishable(false);
    } else if (nextCat === 'Proteins') {
      setShopBucket('Quick-Commerce');
      setIsPerishable(true);
    }
  }

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Enter an ingredient name before adding.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await onUpsertItem({
        name: trimmed,
        category,
        shop_bucket: shopBucket,
        status: 'plenty',
        quantity_label: quantityLabel.trim() || '250g',
        default_pack: quantityLabel.trim() || '250g',
        brand: brand.trim(),
        is_perishable: isPerishable,
      });
      setName('');
      setBrand('');
      setAddOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not add pantry item.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickPick(preset: QuickPickPreset) {
    setQuickPickBusy(preset.name);
    setFormError(null);
    try {
      await onUpsertItem({
        name: preset.name,
        category: preset.category,
        shop_bucket: preset.shop_bucket,
        status: 'plenty',
        quantity_label: preset.quantity_label,
        default_pack: preset.quantity_label,
        is_perishable: preset.is_perishable,
        estimated_inr: preset.estimated_inr,
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : `Could not add ${preset.name}.`,
      );
    } finally {
      setQuickPickBusy(null);
    }
  }

  async function handleStockDabba() {
    setStockingDabba(true);
    setDabbaMessage(null);
    try {
      const count = await onStockMasalaDabba();
      setDabbaMessage(`${count} Masala Dabba staples stocked as Plenty.`);
      setDabbaShimmerActive(true);
      window.setTimeout(() => setDabbaShimmerActive(false), 1600);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not stock Masala Dabba.',
      );
    } finally {
      setStockingDabba(false);
    }
  }

  async function handleStatusSet(item: PantryItem, nextStatus: PantryStatus) {
    if (item.status === nextStatus) return;
    setBusyRowId(item.id);
    try {
      await onUpdateItem(item.id, { status: nextStatus });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update pantry status.', 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleUseSoonToggle(item: PantryItem) {
    setBusyRowId(item.id);
    try {
      await onUpdateItem(item.id, { use_soon: !Boolean(item.use_soon) });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update Use Soon flag.', 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  function startEditQty(item: PantryItem) {
    setEditingQtyId(item.id);
    setEditingQtyValue(item.quantity_label || item.default_pack || '');
  }

  async function commitEditQty(item: PantryItem) {
    const trimmed = editingQtyValue.trim();
    setEditingQtyId(null);
    if (trimmed === (item.quantity_label || '')) return;
    setBusyRowId(item.id);
    try {
      await onUpdateItem(item.id, { quantity_label: trimmed });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update quantity.', 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleDelete(item: PantryItem) {
    if (confirmDeleteId !== item.id) {
      setConfirmDeleteId(item.id);
      return;
    }
    setConfirmDeleteId(null);
    setBusyRowId(item.id);
    try {
      await onDeleteItem(item.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete pantry item.', 'error');
    } finally {
      setBusyRowId(null);
    }
  }

  const statusFilters: { key: PantryStatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: summary.total },
    { key: 'plenty', label: 'Plenty', count: summary.plenty },
    { key: 'low', label: 'Running Low', count: summary.low },
    { key: 'out', label: 'Out', count: summary.out },
    { key: 'use_soon', label: 'Use Soon', count: summary.useSoon },
  ];

  return (
    <div className="space-y-6">
      {/* Calm Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-semibold text-[26px] sm:text-[28px] leading-tight text-[#1C1A17]">
            Pantry
          </h1>
          <p className="mt-1 text-[14px] text-[#6B6358]">
            {summary.total} tracked · {summary.low} running low · {summary.useSoon} use soon
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 relative">
          {stockingDabba && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFCCB] border border-[#BEF264] text-[12px] font-medium text-[#365314]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F]" strokeWidth={2} />
              <span>Stocking…</span>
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
                disabled={stockingDabba}
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="More pantry actions"
                aria-expanded={menuOpen}
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {stockingDabba ? (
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
                  <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-56 max-w-[calc(100vw-2rem)] rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-lg py-1.5 z-20 text-[13px]">
                    <button
                      type="button"
                      disabled={stockingDabba}
                      onClick={() => {
                        setMenuOpen(false);
                        void handleStockDabba();
                      }}
                      className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2 disabled:opacity-50"
                    >
                      {stockingDabba ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F]" strokeWidth={1.75} />
                      ) : (
                        <PackagePlus className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                      )}
                      <span>{stockingDabba ? 'Stocking Spice Box…' : 'Stock Masala Dabba (14)'}</span>
                    </button>
                  {onBulkUpload && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onBulkUpload();
                      }}
                      className="w-full px-3.5 py-2 text-left text-[#1C1A17] hover:bg-[#FAF7F2] flex items-center gap-2"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#575148]" strokeWidth={1.75} />
                      <span>Bulk Upload Items</span>
                    </button>
                  )}
                  {onBulkDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setSelectMode((prev) => !prev);
                        setSelectedIds(new Set());
                      }}
                      className="w-full px-3.5 py-2 text-left text-[#991B1B] hover:bg-[#FEE2E2]/40 flex items-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{selectMode ? 'Exit Select Mode' : 'Select & Delete Items'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {dabbaMessage && (
        <div className="px-4 py-2.5 rounded-lg bg-[#ECFCCB] border border-[#C4E88B] text-[#365314] text-[13px] font-medium flex items-center gap-2 animate-celebrate-banner">
          <Check className="w-4 h-4 shrink-0" strokeWidth={2.5} />
          <span>{dabbaMessage}</span>
        </div>
      )}

      {/* Add Pantry Item Popup Modal */}
      {addOpen && (
      <div
        className="fixed inset-0 z-50 bg-[#1C1A17]/40 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pantry-add-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) setAddOpen(false);
        }}
      >
        <div className="w-full max-w-[680px] rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_12px_36px_rgba(28,26,23,0.14)] overflow-hidden my-auto">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between gap-3">
            <h2
              id="pantry-add-modal-title"
              className="font-display font-semibold text-[19px] sm:text-[21px] text-[#1C1A17]"
            >
              Add Pantry Item
            </h2>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              aria-label="Close add pantry item"
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          <div className="p-4 sm:p-6 space-y-4 max-h-[78dvh] overflow-y-auto">
        <form
          onSubmit={handleAddSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end"
        >
          <div>
            <label
              htmlFor="pantry-add-name"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Ingredient
            </label>
            <SearchableCombobox
              id="pantry-add-name"
              value={name}
              onChange={setName}
              onSelectOption={(opt) => {
                setName(opt.label);
                if (opt.data) {
                  setCategory(opt.data.category);
                  setShopBucket(opt.data.shop_bucket);
                  setQuantityLabel(opt.data.quantity_label);
                  setIsPerishable(opt.data.is_perishable);
                }
              }}
              options={pantryComboboxOptions}
              placeholder="Search pantry or add new…"
              ariaLabel="Ingredient"
              allowCreate
              createLabel={(q) => `Add new ingredient "${q}"`}
              heightClass="h-10"
            />
          </div>

          <div>
            <label
              htmlFor="pantry-add-category"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Category
            </label>
            <SelectField
              id="pantry-add-category"
              value={category}
              onChange={(val) => handleCategorySelect(val as PantryCategory)}
              options={PANTRY_CATEGORIES.filter((c) => c !== 'All').map((cat) => ({
                value: cat,
                label: getCategoryDisplayLabel(cat),
              }))}
              ariaLabel="Category"
              heightClass="h-10"
              textSizeClass="text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="pantry-add-bucket"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Shop Bucket
            </label>
            <SelectField
              id="pantry-add-bucket"
              value={shopBucket}
              onChange={(val) => setShopBucket(val as ShopBucket)}
              options={SHOP_BUCKETS.map((bucket) => ({
                value: bucket,
                label: getShopLabel(bucket, shopLabels),
              }))}
              ariaLabel="Shop Bucket"
              heightClass="h-10"
              textSizeClass="text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="pantry-add-qty"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Pack / Qty
            </label>
            <SelectField
              id="pantry-add-qty"
              value={quantityLabel}
              onChange={(val) => setQuantityLabel(val)}
              options={[
                '100g',
                '200g',
                '250g',
                '400g',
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
              ].map((q) => ({ value: q, label: q }))}
              ariaLabel="Pack or Quantity"
              heightClass="h-10"
              textSizeClass="text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="pantry-add-brand"
              className="block text-[12px] font-medium text-[#575148] mb-1"
            >
              Brand (for Shop List)
            </label>
            <input
              id="pantry-add-brand"
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Optional (e.g. Amul, Aashirvaad)"
              className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
            />
          </div>

          <label className="h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] inline-flex items-center gap-2 text-[13px] text-[#1C1A17] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPerishable}
              onChange={(e) => setIsPerishable(e.target.checked)}
              className="accent-[#4D7C0F] w-4 h-4"
            />
            <span>Perishable</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="h-10 px-4 rounded-lg bg-[#1C1A17] hover:bg-[#575148] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>{submitting ? 'Adding…' : 'Add'}</span>
          </button>
        </form>

        {formError && (
          <p className="text-[13px] text-[#B91C1C]" role="alert">
            {formError}
          </p>
        )}

        {/* Common Indian Quick-Picks */}
        <div className="pt-2 border-t border-[#E4DDD0] flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-[#575148] mr-1">Quick-add:</span>
          {INDIAN_QUICK_PICKS.map((preset) => {
            const alreadyInPantry = existingNamesSet.has(
              preset.name.toLowerCase(),
            );
            const isBusy = quickPickBusy === preset.name;
            return (
              <button
                key={preset.name}
                type="button"
                disabled={isBusy}
                onClick={() => handleQuickPick(preset)}
                className={`h-8 px-2.5 rounded-md text-[12px] font-medium border inline-flex items-center gap-1 transition-colors ${
                  alreadyInPantry
                    ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                    : 'bg-[#FAF7F2] text-[#1C1A17] border-[#E4DDD0] hover:border-[#4D7C0F]'
                }`}
              >
                {alreadyInPantry ? (
                  <Check className="w-3 h-3" strokeWidth={2} />
                ) : (
                  <Plus className="w-3 h-3 text-[#4D7C0F]" strokeWidth={1.75} />
                )}
                <span>{isBusy ? 'Saving…' : preset.name}</span>
              </button>
            );
          })}
        </div>
          </div>
        </div>
      </div>
      )}

      {/* Single Slim Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Stock status filter"
        >
          {statusFilters.map((st) => {
            const active = activeStatus === st.key;
            return (
              <button
                key={st.key}
                type="button"
                aria-pressed={active}
                onClick={() => onStatusChange(st.key)}
                className={`h-10 sm:h-8 px-3 rounded-full text-[12px] font-medium border inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#1C1A17] text-[#FAF7F2] border-[#1C1A17]'
                    : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4] hover:text-[#1C1A17]'
                }`}
              >
                <span>{st.label}</span>
                <span className="font-mono-data text-[11px] opacity-75">
                  {st.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="w-48">
          <SelectField
            value={activeCategory}
            onChange={(val) => onCategoryChange(val as 'All' | PantryCategory)}
            options={PANTRY_CATEGORIES.map((cat) => ({
              value: cat,
              label: cat === 'All' ? 'All Categories' : getCategoryDisplayLabel(cat),
            }))}
            ariaLabel="Filter by pantry category"
            heightClass="h-8"
            textSizeClass="text-[12px]"
          />
        </div>
      </div>

      {/* API Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-[#FEE2E2] border border-[#F5B5B5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-[#7F1D1D]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="h-8 px-3 rounded-lg bg-[#FFFFFF] border border-[#F5B5B5] text-[#991B1B] text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            Retry
          </button>
        </div>
      )}

      {/* Operational Pantry Rows */}
      <section className="rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-6 space-y-3">
            <div className="h-10 rounded bg-[#F2ECE1]/70 animate-pulse" />
            <div className="h-10 rounded bg-[#F2ECE1]/50 animate-pulse" />
            <div className="h-10 rounded bg-[#F2ECE1]/70 animate-pulse" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-[15px] font-medium text-[#1C1A17]">
              {items.length === 0
                ? 'Your kitchen pantry is empty.'
                : 'No pantry items match your current filter.'}
            </p>
            <p className="mt-1 text-[13px] text-[#575148]">
              {items.length === 0
                ? 'Tap "Stock Spice Box (14 Staples)" above or pick common essentials to get started.'
                : 'Try clearing the search query or switching category/status tabs.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E4DDD0]">
            {selectMode && onBulkDelete && (
              <div className="mb-3 px-4 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] text-[#991B1B] font-medium">
                  <span>{selectedIds.size} selected</span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set(filteredItems.map((i) => i.id)))}
                    className="underline text-[12px] text-[#575148] hover:text-[#1C1A17]"
                  >
                    Select all ({filteredItems.length})
                  </button>
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="underline text-[12px] text-[#575148] hover:text-[#1C1A17]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedIds.size === 0 || bulkDeleting}
                    onClick={async () => {
                      if (selectedIds.size === 0) return;
                      setBulkDeleting(true);
                      try {
                        await onBulkDelete(Array.from(selectedIds));
                        setSelectedIds(new Set());
                        setSelectMode(false);
                      } finally {
                        setBulkDeleting(false);
                      }
                    }}
                    className="h-8 px-3 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-[#FFFFFF] text-[12.5px] font-semibold disabled:opacity-50"
                  >
                    {bulkDeleting ? 'Deleting…' : `Delete (${selectedIds.size})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode(false);
                      setSelectedIds(new Set());
                    }}
                    className="h-8 px-3 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[12.5px] font-medium text-[#575148]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {filteredItems.map((item) => {
              const isBusy = busyRowId === item.id;
              const useSoonActive = Boolean(item.use_soon);
              const isEditingQty = editingQtyId === item.id;
              const isSelected = selectedIds.has(item.id);

              return (
                <div
                  key={item.id}
                  className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF7F2]/50 transition-colors"
                >
                  {/* Item Identity & Pills */}
                  <div className="min-w-0 space-y-1 flex items-start gap-3">
                    {selectMode && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          });
                        }}
                        aria-label={`Select ${item.name}`}
                        className="mt-1 w-4 h-4 rounded border-[#D0C6B4] accent-[#B91C1C] shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-medium text-[15px] text-[#1C1A17]">
                        {item.name}
                      </span>

                      <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#F2ECE1] text-[#575148] border border-[#E4DDD0]">
                        {getShopLabel(item.shop_bucket, shopLabels)}
                      </span>

                      {Boolean(item.is_masala_staple) && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] border ${
                            dabbaShimmerActive
                              ? 'animate-dabba-shimmer text-[#365314]'
                              : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0]'
                          }`}
                        >
                          Spice Box
                        </span>
                      )}

                      {(() => {
                        if (!Boolean(item.is_perishable) || item.status === 'out' || useSoonActive) {
                          return null;
                        }
                        const ts = Date.parse(item.updated_at.replace(' ', 'T') + (item.updated_at.includes('Z') ? '' : 'Z'));
                        if (!Number.isFinite(ts)) return null;
                        const ageDays = Math.floor((Date.now() - ts) / 86_400_000);
                        if (ageDays < 3) return null;
                        return (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUseSoonToggle(item)}
                            className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#FEF3C7] text-[#92400E] border border-[#F5D07A] hover:border-[#D97706] transition-colors"
                          >
                            {ageDays}d old · Flag Use Soon?
                          </button>
                        );
                      })()}
                    </div>

                    <div className="text-[12px] text-[#6B6358]">
                      {getCategoryDisplayLabel(item.category)}
                    </div>
                    </div>
                  </div>

                  {/* Operational Controls */}
                  <div className="w-full lg:w-auto flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-2 shrink-0">
                    <div className="flex items-center gap-2">
                      {/* Inline Editable Quantity Label */}
                      {isEditingQty ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingQtyValue}
                          onChange={(e) => setEditingQtyValue(e.target.value)}
                          onBlur={() => commitEditQty(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            } else if (e.key === 'Escape') {
                              setEditingQtyId(null);
                            }
                          }}
                          aria-label={`Quantity for ${item.name}`}
                          className="w-24 h-9 sm:h-8 px-2 rounded border border-[#4D7C0F] bg-[#FFFFFF] font-mono-data text-[12px] text-[#1C1A17] focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditQty(item)}
                          title="Click to edit quantity"
                          className="min-w-[68px] h-9 sm:h-8 px-2.5 rounded border border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#D0C6B4] font-mono-data text-[12px] text-[#1C1A17] text-left"
                        >
                          {item.quantity_label || item.default_pack || 'Set qty'}
                        </button>
                      )}

                      {/* Use Soon Toggle */}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUseSoonToggle(item)}
                        aria-pressed={useSoonActive}
                        title={
                          Boolean(item.is_perishable)
                            ? 'Flag perishable to use soon'
                            : 'Flag to prioritize using soon'
                        }
                        className={`h-9 sm:h-8 px-2.5 rounded-md text-[12px] font-medium border inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                          useSoonActive
                            ? 'bg-[#FFEDD5] text-[#C2410C] border-[#FDBA74]'
                            : 'bg-[#FFFFFF] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4]'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Use Soon</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto sm:ml-0">
                    {onAddToShopList && (item.status === 'low' || item.status === 'out') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyRowId(item.id);
                          try {
                            await onAddToShopList(item);
                            showToast(`Added ${item.name} to Shop list`, 'success');
                          } catch (err) {
                            showToast(
                              err instanceof Error ? err.message : 'Could not add to Shop list.',
                              'error',
                            );
                          } finally {
                            setBusyRowId(null);
                          }
                        }}
                        title="Add to Shopping List"
                        className="h-10 sm:h-7 px-2.5 rounded-md border border-[#BEF264] bg-[#ECFCCB] hover:bg-[#D9F99D] text-[#365314] text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        <ShoppingBag className="w-3 h-3" strokeWidth={1.75} />
                        <span className="hidden sm:inline">+ Shop</span>
                      </button>
                    )}

                    {/* Segmented Plenty / Low / Out Buttons */}
                    <div
                      className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] p-0.5"
                      role="group"
                      aria-label={`Stock status for ${item.name}`}
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusSet(item, 'plenty')}
                        className={`h-10 sm:h-7 px-3 sm:px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                          item.status === 'plenty'
                            ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                            : 'text-[#575148] hover:text-[#1C1A17]'
                        }`}
                      >
                        Plenty
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusSet(item, 'low')}
                        className={`h-10 sm:h-7 px-3 sm:px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                          item.status === 'low'
                            ? 'bg-[#B45309] text-[#FAF7F2]'
                            : 'text-[#575148] hover:text-[#1C1A17]'
                        }`}
                      >
                        Low
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusSet(item, 'out')}
                        className={`h-10 sm:h-7 px-3 sm:px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                          item.status === 'out'
                            ? 'bg-[#B91C1C] text-[#FAF7F2]'
                            : 'text-[#575148] hover:text-[#1C1A17]'
                        }`}
                      >
                        Out
                      </button>
                    </div>

                    {/* Delete Button */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(item)}
                      aria-label={
                        confirmDeleteId === item.id
                          ? `Confirm delete ${item.name}`
                          : `Delete ${item.name}`
                      }
                      className={`h-10 sm:h-8 rounded-md border flex items-center justify-center transition-colors disabled:opacity-40 ${
                        confirmDeleteId === item.id
                          ? 'px-2.5 bg-[#B91C1C] border-[#B91C1C] text-[#FAF7F2] text-[12px] font-medium'
                          : 'w-10 sm:w-8 border-transparent hover:border-[#F5B5B5] hover:bg-[#FEE2E2] text-[#6B6358] hover:text-[#B91C1C]'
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
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
