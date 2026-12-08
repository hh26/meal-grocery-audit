import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type {
  PantryCategory,
  PantryItem,
  PantryStatus,
  RecipeSuggestion,
  ShopBucket,
  UpsertPantryInput,
} from '../types/api';
import { api, type CreateRecipeInput } from '../lib/api';
import { SelectField } from './SelectField';

export type BulkUploadMode = 'ingredients' | 'recipes';

interface BulkUploadModalProps {
  open: boolean;
  initialTab?: BulkUploadMode;
  existingPantry?: PantryItem[];
  existingRecipes?: RecipeSuggestion[];
  onClose: () => void;
  onSuccess: (tab: BulkUploadMode) => Promise<void>;
}

const VALID_CATEGORIES = new Set<PantryCategory>([
  'Sabzi & Herbs',
  'Kirana & Grains',
  'Dairy & Paneer',
  'Masala Dabba & Oils',
  'Proteins',
]);

const VALID_BUCKETS = new Set<ShopBucket>([
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
]);

const VALID_STATUSES = new Set<PantryStatus>(['plenty', 'low', 'out']);
const VALID_MEAL_TYPES = new Set(['breakfast', 'lunch', 'dinner', 'snack']);

const SAMPLE_INGREDIENTS_JSON = JSON.stringify(
  [
    {
      name: 'Sesame Oil (Nallennai)',
      category: 'Masala Dabba & Oils',
      shop_bucket: 'Kirana',
      status: 'plenty',
      quantity_label: '500ml',
      default_pack: '500ml',
      is_perishable: false,
      estimated_inr: 220,
    },
    {
      name: 'Small Onion (Sambar Vengayam)',
      category: 'Sabzi & Herbs',
      shop_bucket: 'Sabzi Mandi',
      status: 'plenty',
      quantity_label: '500g',
      default_pack: '500g',
      is_perishable: true,
      estimated_inr: 65,
    },
  ],
  null,
  2,
);

const SAMPLE_RECIPES_JSON = JSON.stringify(
  [
    {
      title: 'Kothamalli Sadam (Coriander Rice)',
      cuisine: 'South Indian',
      meal_types: ['lunch'],
      dietary_tags: ['Vegetarian', 'Vegan'],
      appliances_needed: ['Gas Stove', 'Pressure Cooker'],
      prep_minutes: 10,
      cook_minutes: 15,
      servings: 2,
      protein_grams: 8,
      calories: 370,
      ingredients: [
        { name: 'Coriander Leaves (Kothamalli)', amount: 1, unit: 'bunch', shopBucket: 'Sabzi Mandi' },
        { name: 'Sona Masoori Rice', amount: 1, unit: 'cup', shopBucket: 'Kirana' },
      ],
      steps: [
        { order: 1, instruction: 'Grind fresh coriander leaves, green chilli, and coconut into a paste.', timerSeconds: 120, timerLabel: 'Grind paste' },
        { order: 2, instruction: 'Temper mustard seeds and chana dal, saute paste, and toss with cooked rice.', timerSeconds: 300, timerLabel: 'Toss rice' },
      ],
    },
  ],
  null,
  2,
);

interface ValidationRowResult {
  row: number;
  label: string;
  valid: boolean;
  errors: string[];
  warning?: string;
}

function parseCsvLines(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const vals = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

function parseIngredientInput(
  rawText: string,
  existingPantry: PantryItem[],
  strictMode: boolean,
): {
  parsedItems: UpsertPantryInput[];
  rows: ValidationRowResult[];
  parseError: string | null;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { parsedItems: [], rows: [], parseError: null };
  }

  let rawArray: Record<string, unknown>[] = [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        rawArray = parsed as Record<string, unknown>[];
      } else if (
        parsed &&
        typeof parsed === 'object' &&
        'items' in parsed &&
        Array.isArray((parsed as { items: unknown }).items)
      ) {
        rawArray = (parsed as { items: Record<string, unknown>[] }).items;
      } else {
        return {
          parsedItems: [],
          rows: [],
          parseError: 'JSON must be an array of ingredient objects or { "items": [...] }.',
        };
      }
    } catch (err) {
      return {
        parsedItems: [],
        rows: [],
        parseError: `Invalid JSON: ${err instanceof Error ? err.message : 'Syntax error'}`,
      };
    }
  } else {
    const csvRows = parseCsvLines(trimmed);
    if (csvRows.length === 0) {
      return {
        parsedItems: [],
        rows: [],
        parseError: 'CSV needs a header row (name,category,shop_bucket,...) and at least 1 data row.',
      };
    }
    rawArray = csvRows.map((r) => ({
      name: r.name,
      category: r.category,
      shop_bucket: r.shop_bucket,
      status: r.status || 'plenty',
      quantity_label: r.quantity_label || '',
      default_pack: r.default_pack || '250g',
      is_perishable: r.is_perishable === 'true' || r.is_perishable === '1',
      estimated_inr: r.estimated_inr ? Number(r.estimated_inr) : 40,
    }));
  }

  if (rawArray.length > 200) {
    return {
      parsedItems: [],
      rows: [],
      parseError: `Batch exceeds maximum limit of 200 ingredients (${rawArray.length} provided).`,
    };
  }

  const existingSet = new Set(
    existingPantry.map((p) => p.name.trim().toLowerCase()),
  );
  const existingNormSet = new Set(
    existingPantry.map((p) => p.normalized_name.trim().toLowerCase()),
  );
  const batchSeen = new Map<string, number>();
  const rows: ValidationRowResult[] = [];
  const parsedItems: UpsertPantryInput[] = [];

  rawArray.forEach((raw, idx) => {
    const rowNum = idx + 1;
    const errors: string[] = [];
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const category = String(raw.category ?? '').trim() as PantryCategory;
    const shopBucket = String(raw.shop_bucket ?? '').trim() as ShopBucket;
    const status = String(raw.status ?? 'plenty').trim() as PantryStatus;
    const estimatedInr =
      raw.estimated_inr === undefined ? 40 : Number(raw.estimated_inr);
    const defaultPack = String(raw.default_pack ?? '250g').trim();

    if (name.length < 2 || name.length > 120) {
      errors.push('name must be 2–120 characters');
    }
    if (!VALID_CATEGORIES.has(category)) {
      errors.push(
        'category must be one of: Sabzi & Herbs, Kirana & Grains, Dairy & Paneer, Masala Dabba & Oils, Proteins',
      );
    }
    if (!VALID_BUCKETS.has(shopBucket)) {
      errors.push(
        'shop_bucket must be one of: Sabzi Mandi, Kirana, Dairy, Quick-Commerce',
      );
    }
    if (!VALID_STATUSES.has(status)) {
      errors.push('status must be plenty, low, or out');
    }
    if (!Number.isInteger(estimatedInr) || estimatedInr < 0 || estimatedInr > 50000) {
      errors.push('estimated_inr must be an integer 0–50000');
    }
    if (defaultPack.length < 1 || defaultPack.length > 60) {
      errors.push('default_pack must be 1–60 characters');
    }

    const key = name.toLowerCase();
    if (key) {
      const prev = batchSeen.get(key);
      if (prev !== undefined) {
        errors.push(`Duplicate name in batch (matches row ${prev})`);
      } else {
        batchSeen.set(key, rowNum);
      }
    }

    const existsInDb =
      key && (existingSet.has(key) || existingNormSet.has(key));
    if (existsInDb && strictMode) {
      errors.push('Already exists in pantry (strict mode blocks duplicates)');
    }

    rows.push({
      row: rowNum,
      label: name || `Row ${rowNum}`,
      valid: errors.length === 0,
      errors,
      warning:
        existsInDb && !strictMode
          ? 'Exists in pantry — will update/skip per mode'
          : undefined,
    });

    if (errors.length === 0) {
      parsedItems.push({
        name,
        category,
        shop_bucket: shopBucket,
        status,
        quantity_label:
          typeof raw.quantity_label === 'string' ? raw.quantity_label.trim() : '',
        is_perishable: Boolean(raw.is_perishable),
        use_soon: Boolean(raw.use_soon),
        estimated_inr: estimatedInr,
        default_pack: defaultPack,
      });
    }
  });

  return { parsedItems, rows, parseError: null };
}

type RecipeInputPayload = CreateRecipeInput;

function parseRecipesInput(
  rawText: string,
  existingRecipes: RecipeSuggestion[],
  strictMode: boolean,
): {
  parsedRecipes: RecipeInputPayload[];
  rows: ValidationRowResult[];
  parseError: string | null;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { parsedRecipes: [], rows: [], parseError: null };
  }

  let rawArray: Record<string, unknown>[] = [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        rawArray = parsed as Record<string, unknown>[];
      } else if (
        parsed &&
        typeof parsed === 'object' &&
        'recipes' in parsed &&
        Array.isArray((parsed as { recipes: unknown }).recipes)
      ) {
        rawArray = (parsed as { recipes: Record<string, unknown>[] }).recipes;
      } else {
        return {
          parsedRecipes: [],
          rows: [],
          parseError: 'JSON must be an array of recipe objects or { "recipes": [...] }.',
        };
      }
    } catch (err) {
      return {
        parsedRecipes: [],
        rows: [],
        parseError: `Invalid JSON: ${err instanceof Error ? err.message : 'Syntax error'}`,
      };
    }
  } else {
    return {
      parsedRecipes: [],
      rows: [],
      parseError: 'Recipes require JSON format (nested ingredients & steps arrays). Click "Load Sample" to see the exact schema.',
    };
  }

  if (rawArray.length > 100) {
    return {
      parsedRecipes: [],
      rows: [],
      parseError: `Batch exceeds maximum limit of 100 recipes (${rawArray.length} provided).`,
    };
  }

  const existingTitles = new Set(
    existingRecipes.map((r) => r.title.trim().toLowerCase()),
  );
  const batchTitles = new Map<string, number>();
  const rows: ValidationRowResult[] = [];
  const parsedRecipes: RecipeInputPayload[] = [];

  rawArray.forEach((raw, idx) => {
    const rowNum = idx + 1;
    const errors: string[] = [];
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const cuisine = typeof raw.cuisine === 'string' ? raw.cuisine.trim() : 'South Indian';
    const mealTypes = Array.isArray(raw.meal_types)
      ? raw.meal_types.map((m) => String(m).trim().toLowerCase())
      : [];
    const prepMinutes = raw.prep_minutes === undefined ? 10 : Number(raw.prep_minutes);
    const cookMinutes = raw.cook_minutes === undefined ? 20 : Number(raw.cook_minutes);
    const servings = raw.servings === undefined ? 2 : Number(raw.servings);
    const proteinGrams = raw.protein_grams === undefined ? 0 : Number(raw.protein_grams);
    const calories = raw.calories === undefined ? 0 : Number(raw.calories);
    const ingredients = Array.isArray(raw.ingredients)
      ? (raw.ingredients as Record<string, unknown>[])
      : [];
    const steps = Array.isArray(raw.steps)
      ? (raw.steps as Record<string, unknown>[])
      : [];

    if (title.length < 2 || title.length > 120) {
      errors.push('title must be 2–120 characters');
    }
    if (!cuisine || cuisine.length > 60) {
      errors.push('cuisine is required (max 60 chars)');
    }
    if (
      mealTypes.length === 0 ||
      mealTypes.some((m) => !VALID_MEAL_TYPES.has(m))
    ) {
      errors.push('meal_types needs >=1 of: breakfast, lunch, dinner, snack');
    }
    if (!Number.isInteger(prepMinutes) || prepMinutes < 0 || prepMinutes > 360) {
      errors.push('prep_minutes must be an integer 0–360');
    }
    if (!Number.isInteger(cookMinutes) || cookMinutes < 0 || cookMinutes > 360) {
      errors.push('cook_minutes must be an integer 0–360');
    }
    if (!Number.isInteger(servings) || servings < 1 || servings > 20) {
      errors.push('servings must be an integer 1–20');
    }
    if (!Number.isFinite(proteinGrams) || proteinGrams < 0 || proteinGrams > 300) {
      errors.push('protein_grams must be 0–300');
    }
    if (!Number.isFinite(calories) || calories < 0 || calories > 5000) {
      errors.push('calories must be 0–5000');
    }
    if (ingredients.length === 0) {
      errors.push('at least 1 ingredient is required');
    } else {
      const seenIngs = new Set<string>();
      for (const ing of ingredients) {
        const ingName = typeof ing.name === 'string' ? ing.name.trim() : '';
        if (!ingName) {
          errors.push('every ingredient must have a non-empty name');
          break;
        }
        const key = ingName.toLowerCase();
        if (seenIngs.has(key)) {
          errors.push(`duplicate ingredient "${ingName}" inside recipe`);
          break;
        }
        seenIngs.add(key);
        if (
          ing.shopBucket !== undefined &&
          !VALID_BUCKETS.has(String(ing.shopBucket) as ShopBucket)
        ) {
          errors.push(`invalid shopBucket for "${ingName}"`);
          break;
        }
      }
    }

    if (steps.length === 0) {
      errors.push('at least 1 cooking step is required');
    } else {
      for (const st of steps) {
        const inst = typeof st.instruction === 'string' ? st.instruction.trim() : '';
        if (inst.length < 3) {
          errors.push('every step instruction must be >= 3 characters');
          break;
        }
      }
    }

    const titleKey = title.toLowerCase();
    if (titleKey) {
      const prev = batchTitles.get(titleKey);
      if (prev !== undefined) {
        errors.push(`Duplicate title in batch (matches row ${prev})`);
      } else {
        batchTitles.set(titleKey, rowNum);
      }
    }

    const existsInDb = Boolean(titleKey && existingTitles.has(titleKey));
    if (existsInDb && strictMode) {
      errors.push('Recipe with this title already exists');
    }

    rows.push({
      row: rowNum,
      label: title || `Recipe ${rowNum}`,
      valid: errors.length === 0,
      errors,
      warning:
        existsInDb && !strictMode ? 'Already exists — will be skipped' : undefined,
    });

    if (errors.length === 0) {
      parsedRecipes.push({
        title,
        cuisine,
        meal_types: mealTypes,
        dietary_tags: Array.isArray(raw.dietary_tags)
          ? raw.dietary_tags.map((t) => String(t).trim()).filter(Boolean)
          : ['Vegetarian'],
        appliances_needed: Array.isArray(raw.appliances_needed)
          ? raw.appliances_needed.map((a) => String(a).trim()).filter(Boolean)
          : ['Gas Stove'],
        prep_minutes: prepMinutes,
        cook_minutes: cookMinutes,
        servings,
        protein_grams: proteinGrams,
        calories,
        ingredients: ingredients.map((ing) => ({
          name: String(ing.name).trim(),
          amount: Number(ing.amount) || 0,
          unit: typeof ing.unit === 'string' ? ing.unit.trim() : '',
          shopBucket: (ing.shopBucket as ShopBucket) || 'Kirana',
        })),
        steps: steps.map((st, sIdx) => ({
          order: Number(st.order) || sIdx + 1,
          instruction: String(st.instruction).trim(),
          timerSeconds: Number(st.timerSeconds) || 0,
          timerLabel: typeof st.timerLabel === 'string' ? st.timerLabel.trim() : '',
        })),
      });
    }
  });

  return { parsedRecipes, rows, parseError: null };
}

export function BulkUploadModal({
  open,
  initialTab = 'ingredients',
  existingPantry = [],
  existingRecipes = [],
  onClose,
  onSuccess,
}: BulkUploadModalProps) {
  const [tab, setTab] = useState<BulkUploadMode>(initialTab);
  const [rawText, setRawText] = useState('');
  const [duplicatePolicy, setDuplicatePolicy] = useState<string>('upsert');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setDuplicatePolicy(initialTab === 'ingredients' ? 'upsert' : 'skip_duplicates');
      setServerError(null);
      setResultBanner(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const strictMode = duplicatePolicy === 'strict';

  const ingredientValidation = useMemo(() => {
    if (tab !== 'ingredients') {
      return { parsedItems: [], rows: [], parseError: null };
    }
    return parseIngredientInput(rawText, existingPantry, strictMode);
  }, [tab, rawText, existingPantry, strictMode]);

  const recipeValidation = useMemo(() => {
    if (tab !== 'recipes') {
      return { parsedRecipes: [], rows: [], parseError: null };
    }
    return parseRecipesInput(rawText, existingRecipes, strictMode);
  }, [tab, rawText, existingRecipes, strictMode]);

  if (!open) return null;

  const activeRows =
    tab === 'ingredients' ? ingredientValidation.rows : recipeValidation.rows;
  const activeParseError =
    tab === 'ingredients'
      ? ingredientValidation.parseError
      : recipeValidation.parseError;
  const errorCount = activeRows.filter((r) => !r.valid).length;
  const validCount = activeRows.filter((r) => r.valid).length;
  const canImport =
    !submitting && !activeParseError && activeRows.length > 0 && errorCount === 0;

  function handleTabSwitch(next: BulkUploadMode) {
    setTab(next);
    setRawText('');
    setServerError(null);
    setResultBanner(null);
    setDuplicatePolicy(next === 'ingredients' ? 'upsert' : 'skip_duplicates');
  }

  function handleLoadSample() {
    setRawText(tab === 'ingredients' ? SAMPLE_INGREDIENTS_JSON : SAMPLE_RECIPES_JSON);
    setServerError(null);
    setResultBanner(null);
  }

  function handleDownloadTemplate(format: 'json' | 'csv') {
    const content =
      tab === 'ingredients'
        ? format === 'csv'
          ? 'name,category,shop_bucket,status,quantity_label,default_pack,is_perishable,estimated_inr\nSesame Oil (Nallennai),Masala Dabba & Oils,Kirana,plenty,500ml,500ml,false,220\nSmall Onion (Sambar Vengayam),Sabzi & Herbs,Sabzi Mandi,plenty,500g,500g,true,65\n'
          : SAMPLE_INGREDIENTS_JSON
        : SAMPLE_RECIPES_JSON;
    const blob = new Blob([content], {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onestopmealprep-${tab}-template.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setServerError(null);
    setResultBanner(null);
    e.target.value = '';
  }

  async function handleImport() {
    if (!canImport) return;
    setSubmitting(true);
    setServerError(null);
    setResultBanner(null);
    try {
      if (tab === 'ingredients') {
        const res = await api.bulkUploadPantry({
          items: ingredientValidation.parsedItems,
          mode: duplicatePolicy as 'upsert' | 'skip_duplicates' | 'strict',
        });
        setResultBanner(
          `Imported ${res.createdCount} new, updated ${res.updatedCount}, skipped ${res.skippedCount} ingredient(s).`,
        );
      } else {
        const res = await api.bulkUploadRecipes({
          recipes: recipeValidation.parsedRecipes,
          mode: duplicatePolicy as 'skip_duplicates' | 'strict',
        });
        setResultBanner(
          `Imported ${res.createdCount} new recipe(s)${
            res.skippedCount > 0 ? `, skipped ${res.skippedCount} existing` : ''
          }.`,
        );
      }
      await onSuccess(tab);
      setRawText('');
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Bulk upload failed.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1A17]/35 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-upload-title"
    >
      <div className="w-full max-w-[780px] rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_12px_32px_rgba(28,26,23,0.12)] overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-[#4D7C0F] shrink-0" strokeWidth={1.75} />
            <h2
              id="bulk-upload-title"
              className="font-display font-semibold text-[19px] sm:text-[21px] text-[#1C1A17] truncate"
            >
              Bulk Upload
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk upload"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-[#E4DDD0] bg-[#FFFFFF] px-6 gap-6">
          <button
            type="button"
            onClick={() => handleTabSwitch('ingredients')}
            className={`py-3 text-[13px] font-medium border-b-2 transition-colors ${
              tab === 'ingredients'
                ? 'border-[#4D7C0F] text-[#4D7C0F]'
                : 'border-transparent text-[#575148] hover:text-[#1C1A17]'
            }`}
          >
            Ingredients (JSON or CSV)
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('recipes')}
            className={`py-3 text-[13px] font-medium border-b-2 transition-colors ${
              tab === 'recipes'
                ? 'border-[#4D7C0F] text-[#4D7C0F]'
                : 'border-transparent text-[#575148] hover:text-[#1C1A17]'
            }`}
          >
            Recipes (JSON)
          </button>
        </div>

        <div className="px-6 py-5 max-h-[68dvh] overflow-y-auto space-y-4">
          {/* Validation Constraints Summary */}
          <div className="rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] p-3.5 text-[12px] text-[#575148] space-y-1">
            <div className="font-medium text-[#1C1A17]">
              Validation Constraints ({tab === 'ingredients' ? 'Max 200 items/batch' : 'Max 100 recipes/batch'})
            </div>
            {tab === 'ingredients' ? (
              <p>
                Required: <span className="font-mono-data text-[#1C1A17]">name</span> (2–120 chars, unique in batch),{' '}
                <span className="font-mono-data text-[#1C1A17]">category</span> (Sabzi &amp; Herbs, Kirana &amp; Grains, Dairy &amp; Paneer, Masala Dabba &amp; Oils, Proteins),{' '}
                <span className="font-mono-data text-[#1C1A17]">shop_bucket</span> (Sabzi Mandi, Kirana, Dairy, Quick-Commerce).{' '}
                Optional: <span className="font-mono-data text-[#1C1A17]">status</span> (plenty/low/out),{' '}
                <span className="font-mono-data text-[#1C1A17]">estimated_inr</span> (0–50000).
              </p>
            ) : (
              <p>
                Required: <span className="font-mono-data text-[#1C1A17]">title</span> (2–120 chars, unique in batch),{' '}
                <span className="font-mono-data text-[#1C1A17]">meal_types</span> (&ge;1 of breakfast/lunch/dinner/snack),{' '}
                <span className="font-mono-data text-[#1C1A17]">ingredients</span> (&ge;1, no duplicate names per recipe),{' '}
                <span className="font-mono-data text-[#1C1A17]">steps</span> (&ge;1, instruction &ge;3 chars).{' '}
                Limits: servings 1–20, prep/cook 0–360 min.
              </p>
            )}
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={tab === 'ingredients' ? '.json,.csv,.txt' : '.json,.txt'}
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17] inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-[#4D7C0F]" strokeWidth={1.75} />
                Upload File
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                className="h-9 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[12px] font-medium text-[#1C1A17]"
              >
                Load Sample
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('json')}
                className="h-9 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[12px] font-medium text-[#575148] inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                JSON Template
              </button>
              {tab === 'ingredients' && (
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('csv')}
                  className="h-9 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[12px] font-medium text-[#575148] inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                  CSV Template
                </button>
              )}
            </div>

            <div className="w-48">
              <SelectField
                value={duplicatePolicy}
                onChange={setDuplicatePolicy}
                options={
                  tab === 'ingredients'
                    ? [
                        { value: 'upsert', label: 'Update existing' },
                        { value: 'skip_duplicates', label: 'Skip existing' },
                        { value: 'strict', label: 'Reject duplicates' },
                      ]
                    : [
                        { value: 'skip_duplicates', label: 'Skip existing' },
                        { value: 'strict', label: 'Reject duplicates' },
                      ]
                }
                ariaLabel="Duplicate handling"
                heightClass="h-9"
                textSizeClass="text-[12px]"
              />
            </div>
          </div>

          {/* Paste / Editor Area */}
          <div>
            <textarea
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setServerError(null);
                setResultBanner(null);
              }}
              rows={8}
              placeholder={
                tab === 'ingredients'
                  ? 'Paste JSON array or CSV rows (name,category,shop_bucket,status,quantity_label,default_pack,is_perishable,estimated_inr)…'
                  : 'Paste JSON array of recipes…'
              }
              className="w-full p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[12px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
            />
          </div>

          {/* Parse Error */}
          {activeParseError && (
            <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#F5B5B5] text-[13px] text-[#991B1B] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{activeParseError}</span>
            </div>
          )}

          {/* Live Validation Preview */}
          {activeRows.length > 0 && !activeParseError && (
            <div className="rounded-xl border border-[#E4DDD0] overflow-hidden">
              <div className="px-3.5 py-2.5 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between text-[12px]">
                <span className="font-medium text-[#1C1A17]">
                  Validation Preview ({activeRows.length} rows)
                </span>
                <div className="flex items-center gap-3 font-mono-data">
                  <span className="text-[#365314]">{validCount} valid</span>
                  {errorCount > 0 && (
                    <span className="text-[#B91C1C] font-semibold">
                      {errorCount} invalid
                    </span>
                  )}
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-[#E4DDD0]">
                {activeRows.map((r) => (
                  <div
                    key={r.row}
                    className={`px-3.5 py-2 text-[12px] flex items-start justify-between gap-3 ${
                      r.valid ? 'bg-[#FFFFFF]' : 'bg-[#FEE2E2]/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono-data text-[#6B6358] mr-2">
                        #{r.row}
                      </span>
                      <span className="font-medium text-[#1C1A17]">
                        {r.label}
                      </span>
                      {r.warning && r.valid && (
                        <span className="ml-2 text-[11px] text-[#92400E]">
                          ({r.warning})
                        </span>
                      )}
                      {!r.valid && (
                        <p className="mt-0.5 text-[11px] text-[#B91C1C]">
                          {r.errors.join(' · ')}
                        </p>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border shrink-0 ${
                        r.valid
                          ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                          : 'bg-[#FEE2E2] text-[#991B1B] border-[#F5B5B5]'
                      }`}
                    >
                      {r.valid ? 'Valid' : 'Invalid'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {serverError && (
            <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#F5B5B5] text-[13px] text-[#991B1B]">
              {serverError}
            </div>
          )}

          {resultBanner && (
            <div className="p-3 rounded-xl bg-[#ECFCCB] border border-[#C4E88B] text-[13px] text-[#365314] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
              <span>{resultBanner}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#FAF7F2] border-t border-[#E4DDD0] flex items-center justify-between gap-3">
          <span className="text-[12px] text-[#6B6358]">
            {errorCount > 0
              ? 'Fix validation errors before importing.'
              : validCount > 0
                ? `${validCount} row(s) ready to import.`
                : 'Upload a file, paste data, or click Load Sample.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[13px] font-medium text-[#575148] hover:text-[#1C1A17]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!canImport}
              onClick={handleImport}
              className="h-9 px-5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <Upload className="w-4 h-4" strokeWidth={1.75} />
              {submitting
                ? 'Importing…'
                : `Import ${validCount > 0 ? validCount : ''} ${
                    tab === 'ingredients' ? 'Ingredient(s)' : 'Recipe(s)'
                  }`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
