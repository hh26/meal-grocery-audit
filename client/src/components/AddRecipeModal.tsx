import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChefHat,
  Clock,
  Flame,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  PantryItem,
  RecipeSuggestion,
  ShopBucket,
  ShopLabels,
} from '../types/api';
import {
  INDIAN_LOCAL_SHOP_LABELS,
  getShopLabel,
} from '../utils/shopLabels';
import {
  SearchableCombobox,
  type ComboboxOption,
} from './SearchableCombobox';
import { SelectField } from './SelectField';
import { parseRecipeText } from '../utils/recipeTextParser';

const CUISINES = [
  'North Indian',
  'South Indian',
  'West Indian',
  'East Indian',
  'Indo-Chinese',
  'Pan-Indian',
  'Bengali',
  'Gujarati',
  'Punjabi',
  'Rajasthani',
  'Other',
] as const;

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

const DIETARY_TAGS = [
  'Vegetarian',
  'Vegan',
  'Jain',
  'Eggetarian',
  'Non-Vegetarian',
  'High-Protein',
  'Gluten-Free',
  'No Onion-Garlic',
] as const;

const APPLIANCES = [
  'Gas Stove',
  'Pressure Cooker',
  'Kadai / Tawa',
  'Mixie',
  'Air Fryer',
  'Microwave / OTG',
  'Instant Pot',
  'Tandoor',
] as const;

const SHOP_BUCKETS: ShopBucket[] = [
  'Sabzi Mandi',
  'Kirana',
  'Dairy',
  'Quick-Commerce',
];

interface IngredientRow {
  name: string;
  amount: string;
  unit: string;
  shopBucket: ShopBucket;
  optional: boolean;
}

interface StepRow {
  instruction: string;
  timerLabel: string;
  timerSeconds: string;
}

interface PrepTaskRow {
  title: string;
  category: string;
  storageNote: string;
}

import type { CreateRecipeInput } from '../lib/api';

interface AddRecipeModalProps {
  open: boolean;
  editingRecipe?: RecipeSuggestion | null;
  pantryItems?: PantryItem[];
  allRecipes?: RecipeSuggestion[];
  shopLabels?: ShopLabels;
  onClose: () => void;
  onSave: (recipe: RecipeSuggestion) => void;
  onCreateRecipe: (body: CreateRecipeInput) => Promise<{ recipe: RecipeSuggestion }>;
  onUpdateRecipe?: (id: number, body: CreateRecipeInput) => Promise<{ recipe: RecipeSuggestion }>;
}

const EMPTY_INGREDIENT: IngredientRow = {
  name: '',
  amount: '',
  unit: '',
  shopBucket: 'Kirana',
  optional: false,
};

const EMPTY_STEP: StepRow = { instruction: '', timerLabel: '', timerSeconds: '' };
const EMPTY_PREP_TASK: PrepTaskRow = { title: '', category: 'Chopping', storageNote: '' };

export function AddRecipeModal({
  open,
  editingRecipe = null,
  pantryItems = [],
  allRecipes = [],
  shopLabels = INDIAN_LOCAL_SHOP_LABELS,
  onClose,
  onSave,
  onCreateRecipe,
  onUpdateRecipe,
}: AddRecipeModalProps) {
  const [title, setTitle] = useState('');
  const [cuisine, setCuisine] = useState<string>('North Indian');
  const [mealTypes, setMealTypes] = useState<string[]>(['dinner']);
  const [dietaryTags, setDietaryTags] = useState<string[]>(['Vegetarian']);
  const [appliances, setAppliances] = useState<string[]>(['Kadai / Tawa']);
  const [prepMinutes, setPrepMinutes] = useState('10');
  const [cookMinutes, setCookMinutes] = useState('20');
  const [servings, setServings] = useState('2');
  const [proteinGrams, setProteinGrams] = useState('');
  const [calories, setCalories] = useState('');
  const [dishRole, setDishRole] = useState<'main' | 'side'>('main');
  const [basicDishOnly, setBasicDishOnly] = useState(false);
  const [ingredients, setIngredients] = useState<IngredientRow[]>([{ ...EMPTY_INGREDIENT }]);
  const [steps, setSteps] = useState<StepRow[]>([{ ...EMPTY_STEP }]);
  const [prepTasks, setPrepTasks] = useState<PrepTaskRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'basics' | 'ingredients' | 'steps' | 'prep'>('basics');

  useEffect(() => {
    if (!open) return;
    setError(null);
    setActiveSection('basics');
    if (editingRecipe) {
      setTitle(editingRecipe.title);
      setCuisine(editingRecipe.cuisine || 'South Indian');
      setMealTypes(
        editingRecipe.meal_types.length > 0 ? [...editingRecipe.meal_types] : ['dinner'],
      );
      setDietaryTags(
        editingRecipe.dietary_tags.length > 0 ? [...editingRecipe.dietary_tags] : ['Vegetarian'],
      );
      setAppliances(
        editingRecipe.appliances_needed.length > 0
          ? [...editingRecipe.appliances_needed]
          : ['Gas Stove'],
      );
      setPrepMinutes(String(editingRecipe.prep_minutes ?? 10));
      setCookMinutes(String(editingRecipe.cook_minutes ?? 20));
      setServings(String(editingRecipe.servings ?? 2));
      setProteinGrams(editingRecipe.protein_grams ? String(editingRecipe.protein_grams) : '');
      setCalories(editingRecipe.calories ? String(editingRecipe.calories) : '');
      setDishRole(editingRecipe.dish_role === 'side' ? 'side' : 'main');
      setBasicDishOnly(editingRecipe.steps.length === 0);
      setIngredients(
        editingRecipe.ingredients.length > 0
          ? editingRecipe.ingredients.map((ing) => ({
              name: ing.name,
              amount: ing.amount ? String(ing.amount) : '',
              unit: ing.unit || '',
              shopBucket: ing.shopBucket || 'Kirana',
              optional: Boolean(ing.optional),
            }))
          : [{ ...EMPTY_INGREDIENT }],
      );
      setSteps(
        editingRecipe.steps.length > 0
          ? editingRecipe.steps.map((st) => ({
              instruction: st.instruction,
              timerLabel: st.timerLabel || '',
              timerSeconds: st.timerSeconds ? String(st.timerSeconds) : '',
            }))
          : [{ ...EMPTY_STEP }],
      );
      setPrepTasks(
        (editingRecipe.prep_tasks ?? []).map((pt) => ({
          title: pt.title,
          category: pt.category || 'Chopping',
          storageNote: pt.storageNote || '',
        })),
      );
    } else {
      setTitle('');
      setCuisine('South Indian');
      setMealTypes(['dinner']);
      setDietaryTags(['Vegetarian']);
      setAppliances(['Kadai / Tawa']);
      setPrepMinutes('10');
      setCookMinutes('20');
      setServings('2');
      setProteinGrams('');
      setCalories('');
      setIngredients([{ ...EMPTY_INGREDIENT }]);
      setSteps([{ ...EMPTY_STEP }]);
      setPrepTasks([]);
    }
  }, [open, editingRecipe]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const cuisineOptions = useMemo<ComboboxOption[]>(() => {
    const seen = new Set<string>();
    const list: ComboboxOption[] = [];
    for (const c of [...CUISINES, ...allRecipes.map((r) => r.cuisine)]) {
      const trimmed = c.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ id: `cuisine-${key}`, label: trimmed, normalized: key });
    }
    return list;
  }, [allRecipes]);

  const ingredientOptions = useMemo<
    ComboboxOption<{ shopBucket: ShopBucket; unit?: string }>[]
  >(() => {
    const map = new Map<
      string,
      ComboboxOption<{ shopBucket: ShopBucket; unit?: string }>
    >();
    for (const item of pantryItems) {
      const key = (item.normalized_name || item.name).trim().toLowerCase();
      if (!key) continue;
      map.set(key, {
        id: `pantry-${item.id}`,
        label: item.name,
        normalized: item.normalized_name,
        meta: `${item.category} · ${getShopLabel(item.shop_bucket, shopLabels)}`,
        badge:
          item.status === 'plenty'
            ? 'In Pantry'
            : item.status === 'low'
              ? 'Low Stock'
              : 'Out',
        badgeTone:
          item.status === 'plenty'
            ? 'green'
            : item.status === 'low'
              ? 'amber'
              : 'neutral',
        data: { shopBucket: item.shop_bucket },
      });
    }
    for (const recipe of allRecipes) {
      for (const ing of recipe.ingredients) {
        const key = (ing.normalizedName || ing.name).trim().toLowerCase();
        if (!key || map.has(key)) continue;
        map.set(key, {
          id: `recipe-ing-${key}`,
          label: ing.name,
          normalized: ing.normalizedName,
          meta: `${ing.category || 'Ingredient'} · ${getShopLabel(ing.shopBucket, shopLabels)}`,
          badge: 'From Recipes',
          badgeTone: 'neutral',
          data: { shopBucket: ing.shopBucket, unit: ing.unit },
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [pantryItems, allRecipes, shopLabels]);

  if (!open) return null;

  function toggleMulti<T extends string>(
    _list: T[],
    setList: React.Dispatch<React.SetStateAction<T[]>>,
    value: T,
  ) {
    setList((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    );
  }

  // ── Ingredients ──────────────────────────────────────────────────────────
  function updateIngredient<K extends keyof IngredientRow>(
    idx: number,
    key: K,
    value: IngredientRow[K],
  ) {
    setIngredients((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
  }
  function addIngredient() {
    setIngredients((prev) => [...prev, { ...EMPTY_INGREDIENT }]);
  }
  function removeIngredient(idx: number) {
    setIngredients((prev) => prev.filter((_, i) => i !== idx));
  }

  // ── Steps ─────────────────────────────────────────────────────────────────
  function updateStep<K extends keyof StepRow>(idx: number, key: K, value: StepRow[K]) {
    setSteps((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
  }
  function addStep() {
    setSteps((prev) => [...prev, { ...EMPTY_STEP }]);
  }
  function removeStep(idx: number) {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  }

  // ── Prep Tasks ────────────────────────────────────────────────────────────
  function updatePrepTask<K extends keyof PrepTaskRow>(idx: number, key: K, value: PrepTaskRow[K]) {
    setPrepTasks((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
  }
  function addPrepTask() {
    setPrepTasks((prev) => [...prev, { ...EMPTY_PREP_TASK }]);
  }
  function removePrepTask(idx: number) {
    setPrepTasks((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Recipe title is required.');
      setActiveSection('basics');
      return;
    }
    if (mealTypes.length === 0) {
      setError('Select at least one meal type.');
      setActiveSection('basics');
      return;
    }

    const validIngredients = ingredients.filter((ing) => ing.name.trim());
    const seenIng = new Set<string>();
    for (const ing of validIngredients) {
      const key = ing.name.trim().toLowerCase();
      if (seenIng.has(key)) {
        setError(`Duplicate ingredient "${ing.name.trim()}". Combine amounts or remove the duplicate row.`);
        setActiveSection('ingredients');
        return;
      }
      seenIng.add(key);
    }
    const validSteps = basicDishOnly
      ? []
      : steps
          .filter((s) => s.instruction.trim())
          .map((s, i) => ({
            order: i + 1,
            instruction: s.instruction.trim(),
            timerSeconds: s.timerSeconds ? Number(s.timerSeconds) : 0,
            timerLabel: s.timerLabel.trim(),
          }));
    const validPrepTasks = prepTasks
      .filter((pt) => pt.title.trim())
      .map((pt) => ({
        title: pt.title.trim(),
        category: pt.category,
        storageNote: pt.storageNote.trim(),
      }));

    setSaving(true);
    setError(null);
    try {
      const payload: CreateRecipeInput = {
        title: title.trim(),
        cuisine,
        meal_types: mealTypes,
        dietary_tags: dietaryTags,
        appliances_needed: appliances,
        prep_minutes: Number(prepMinutes) || 10,
        cook_minutes: Number(cookMinutes) || 20,
        servings: Number(servings) || 2,
        protein_grams: Number(proteinGrams) || 0,
        calories: Number(calories) || 0,
        dish_role: dishRole,
        ingredients: validIngredients.map((ing) => ({
          name: ing.name.trim(),
          normalizedName: ing.name.trim().toLowerCase(),
          amount: Number(ing.amount) || 0,
          unit: ing.unit.trim(),
          shopBucket: ing.shopBucket,
          optional: ing.optional,
        })),
        steps: validSteps,
        prep_tasks: validPrepTasks,
      };
      const res =
        editingRecipe && onUpdateRecipe
          ? await onUpdateRecipe(editingRecipe.id, payload)
          : await onCreateRecipe(payload);
      onSave(res.recipe);
      onClose();
      // Reset form
      setTitle('');
      setCuisine('North Indian');
      setMealTypes(['dinner']);
      setDietaryTags(['Vegetarian']);
      setAppliances(['Kadai / Tawa']);
      setPrepMinutes('10');
      setCookMinutes('20');
      setServings('2');
      setProteinGrams('');
      setCalories('');
      setIngredients([{ ...EMPTY_INGREDIENT }]);
      setSteps([{ ...EMPTY_STEP }]);
      setPrepTasks([]);
      setBasicDishOnly(false);
      setActiveSection('basics');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save recipe.');
    } finally {
      setSaving(false);
    }
  }

  const SECTIONS: { key: typeof activeSection; label: string }[] = [
    { key: 'basics', label: 'Basics' },
    { key: 'ingredients', label: `Ingredients (${ingredients.filter((i) => i.name.trim()).length})` },
    ...(!basicDishOnly
      ? [{ key: 'steps' as const, label: `Steps (${steps.filter((s) => s.instruction.trim()).length}) · optional` }]
      : []),
    { key: 'prep', label: `Prep Tasks (${prepTasks.filter((p) => p.title.trim()).length})` },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1A17]/35 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-recipe-modal-title"
    >
      <div className="w-full max-w-[720px] rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_8px_32px_rgba(28,26,23,0.10)] overflow-hidden my-auto">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ChefHat className="w-5 h-5 text-[#4D7C0F] shrink-0" strokeWidth={1.75} />
            <h2
              id="add-recipe-modal-title"
              className="font-display font-semibold text-[19px] sm:text-[21px] text-[#1C1A17] truncate"
            >
              {editingRecipe ? 'Edit Recipe' : 'Add Custom Recipe'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Section tabs */}
        <div className="flex flex-wrap items-center justify-between border-b border-[#E4DDD0] bg-[#FFFFFF] pr-3">
          <div className="flex flex-wrap">
            {SECTIONS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setActiveSection(s.key)}
                className={`px-4 py-3 text-[13px] font-medium border-b-2 shrink-0 transition-colors ${
                  activeSection === s.key
                    ? 'border-[#4D7C0F] text-[#4D7C0F]'
                    : 'border-transparent text-[#575148] hover:text-[#1C1A17]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          {!editingRecipe && (
            <button
              type="button"
              onClick={() => {
                setPasteOpen((prev) => !prev);
                setPasteFeedback(null);
              }}
              className={`h-8 px-2.5 rounded-lg border text-[12px] font-medium transition-colors ${
                pasteOpen
                  ? 'bg-[#ECFCCB] text-[#365314] border-[#4D7C0F]'
                  : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:text-[#1C1A17]'
              }`}
            >
              Paste Recipe
            </button>
          )}
        </div>

        {pasteOpen && (
          <div className="px-6 py-3 bg-[#FAF7F2] border-b border-[#E4DDD0] space-y-2">
            <textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={"Paste WhatsApp or blog recipe text...\nExample:\nPaneer Bhurji\nIngredients:\n- 200g paneer\n- 2 onion\nSteps:\n1. Sauté onions and spices.\n2. Crumble paneer and cook 4 mins."}
              className="w-full p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[12.5px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-[#4D7C0F]">
                {pasteFeedback ?? 'Works offline — auto-fills title, ingredients & steps.'}
              </span>
              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={() => {
                  const parsed = parseRecipeText(pasteText);
                  if (parsed.title) setTitle(parsed.title);
                  if (parsed.ingredients.length > 0) {
                    setIngredients(
                      parsed.ingredients.map((ing) => ({
                        name: ing.name,
                        amount: String(ing.amount),
                        unit: ing.unit,
                        shopBucket: ing.shopBucket,
                        optional: false,
                      })),
                    );
                  }
                  if (parsed.steps.length > 0) {
                    setSteps(
                      parsed.steps.map((instruction) => ({
                        instruction,
                        timerLabel: '',
                        timerSeconds: '',
                      })),
                    );
                    setBasicDishOnly(false);
                  } else {
                    setBasicDishOnly(true);
                  }
                  setPasteFeedback(
                    `Filled ${parsed.ingredients.length} ingredient(s) and ${parsed.steps.length} step(s).`,
                  );
                }}
                className="h-8 px-3 rounded-lg bg-[#4D7C0F] text-[#FAF7F2] text-[12px] font-medium disabled:opacity-40 shrink-0"
              >
                Auto-Fill
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="px-6 py-5 max-h-[60dvh] overflow-y-auto space-y-4 pb-36">

            {/* ── BASICS ── */}
            {activeSection === 'basics' && (
              <div className="space-y-4">
                {/* Title */}
                <div>
                  <label className="block text-[12px] font-medium text-[#575148] mb-1">
                    Recipe Title <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Methi Thepla, Boiled Eggs, Curd Rice"
                    className="w-full h-11 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[15px] font-medium text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                    autoFocus
                  />
                </div>

                {/* Basic Dish toggle (ingredients only, no steps) */}
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={basicDishOnly}
                    onChange={(e) => {
                      setBasicDishOnly(e.target.checked);
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#4D7C0F]"
                  />
                  <span className="text-[12.5px] leading-snug text-[#1C1A17]">
                    <span className="font-semibold">Basic dish (ingredients only)</span>
                    <span className="block text-[#6B6358]">
                      Skip cooking steps for simple staples like Boiled Eggs, Curd Rice, or Fruit Bowl.
                    </span>
                  </span>
                </label>

                {/* Cuisine + Times row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#575148] mb-1">Cuisine</label>
                    <SearchableCombobox
                      value={cuisine}
                      onChange={setCuisine}
                      options={cuisineOptions}
                      placeholder="Search or type cuisine…"
                      ariaLabel="Cuisine"
                      allowCreate
                      createLabel={(q) => `Use cuisine "${q}"`}
                      heightClass="h-10"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#575148] mb-1">
                      <Clock className="inline w-3 h-3 mr-0.5" strokeWidth={1.75} />
                      Prep (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={prepMinutes}
                      onChange={(e) => setPrepMinutes(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#575148] mb-1">
                      <Flame className="inline w-3 h-3 mr-0.5" strokeWidth={1.75} />
                      Cook (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cookMinutes}
                      onChange={(e) => setCookMinutes(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Servings + Protein + Calories */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#575148] mb-1">
                      <Users className="inline w-3 h-3 mr-0.5" strokeWidth={1.75} />
                      Servings
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={servings}
                      onChange={(e) => setServings(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#575148] mb-1">Protein (g)</label>
                    <input
                      type="number"
                      min={0}
                      value={proteinGrams}
                      onChange={(e) => setProteinGrams(e.target.value)}
                      placeholder="0"
                      className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#575148] mb-1">Calories</label>
                    <input
                      type="number"
                      min={0}
                      value={calories}
                      onChange={(e) => setCalories(e.target.value)}
                      placeholder="0"
                      className="w-full h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Dish Role (Main vs Side / Accompaniment) */}
                <div>
                  <label className="block text-[12px] font-medium text-[#575148] mb-1.5">Dish Role</label>
                  <div className="inline-flex rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] p-0.5 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setDishRole('main')}
                      className={`h-8 px-3 rounded-md font-medium transition-colors ${
                        dishRole === 'main'
                          ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                          : 'text-[#575148] hover:text-[#1C1A17]'
                      }`}
                    >
                      Main Dish
                    </button>
                    <button
                      type="button"
                      onClick={() => setDishRole('side')}
                      className={`h-8 px-3 rounded-md font-medium transition-colors ${
                        dishRole === 'side'
                          ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                          : 'text-[#575148] hover:text-[#1C1A17]'
                      }`}
                    >
                      Side / Chutney / Raita
                    </button>
                  </div>
                </div>

                {/* Meal Types */}
                <div>
                  <label className="block text-[12px] font-medium text-[#575148] mb-1.5">Meal Type</label>
                  <div className="flex flex-wrap gap-1.5">
                    {MEAL_TYPES.map((mt) => (
                      <button
                        key={mt}
                        type="button"
                        onClick={() => toggleMulti(mealTypes, setMealTypes, mt)}
                        className={`h-8 px-3 rounded-lg text-[12px] font-medium border capitalize transition-colors ${
                          mealTypes.includes(mt)
                            ? 'bg-[#4D7C0F] text-[#FAF7F2] border-[#4D7C0F]'
                            : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:border-[#4D7C0F]'
                        }`}
                      >
                        {mt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dietary Tags */}
                <div>
                  <label className="block text-[12px] font-medium text-[#575148] mb-1.5">Dietary Tags</label>
                  <div className="flex flex-wrap gap-1.5">
                    {DIETARY_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleMulti(dietaryTags, setDietaryTags, tag)}
                        className={`h-8 px-3 rounded-lg text-[12px] font-medium border transition-colors ${
                          dietaryTags.includes(tag)
                            ? 'bg-[#1C1A17] text-[#FAF7F2] border-[#1C1A17]'
                            : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:border-[#575148]'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Appliances */}
                <div>
                  <label className="block text-[12px] font-medium text-[#575148] mb-1.5">Appliances Needed</label>
                  <div className="flex flex-wrap gap-1.5">
                    {APPLIANCES.map((ap) => (
                      <button
                        key={ap}
                        type="button"
                        onClick={() => toggleMulti(appliances, setAppliances, ap)}
                        className={`h-8 px-3 rounded-lg text-[12px] font-medium border transition-colors ${
                          appliances.includes(ap)
                            ? 'bg-[#F2ECE1] text-[#1C1A17] border-[#D0C6B4] font-semibold'
                            : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0] hover:border-[#D0C6B4]'
                        }`}
                      >
                        {ap}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── INGREDIENTS ── */}
            {activeSection === 'ingredients' && (
              <div className="space-y-3">
                <p className="text-[13px] text-[#575148]">
                  List the ingredients. The app uses these to match your pantry and generate your shopping list.
                </p>
                {ingredients.map((ing, idx) => {
                  const selectedNames = new Set(
                    ingredients
                      .filter((_, i) => i !== idx)
                      .map((r) => r.name.trim().toLowerCase())
                      .filter(Boolean),
                  );
                  const rowOptions = ingredientOptions.filter(
                    (opt) => !selectedNames.has(opt.label.trim().toLowerCase()),
                  );
                  const isKnownInPantry = pantryItems.some(
                    (p) => p.name.trim().toLowerCase() === ing.name.trim().toLowerCase(),
                  );
                  const showBucketPicker = Boolean(ing.name.trim()) && !isKnownInPantry;
                  const baseUnits = ['g', 'kg', 'ml', 'L', 'cup', 'tbsp', 'tsp', 'pcs', 'bunch', 'pinch', 'to taste'];
                  const unitChoices =
                    ing.unit && !baseUnits.includes(ing.unit)
                      ? [ing.unit, ...baseUnits]
                      : baseUnits;
                  return (
                  <div
                    key={idx}
                    className={`grid grid-cols-1 gap-2 items-center ${
                      showBucketPicker
                        ? 'sm:grid-cols-[minmax(0,2.5fr)_minmax(0,0.55fr)_minmax(0,0.85fr)_minmax(0,1.25fr)_auto]'
                        : 'sm:grid-cols-[minmax(0,2.8fr)_minmax(0,0.6fr)_minmax(0,0.9fr)_auto]'
                    }`}
                  >
                    <div className="min-w-0 w-full">
                      <SearchableCombobox
                        value={ing.name}
                        onChange={(val) => updateIngredient(idx, 'name', val)}
                        onSelectOption={(opt) => {
                          setIngredients((prev) =>
                            prev.map((row, i) => {
                              if (i !== idx) return row;
                              return {
                                ...row,
                                name: opt.label,
                                shopBucket: opt.data?.shopBucket ?? row.shopBucket,
                                unit: row.unit || opt.data?.unit || 'g',
                              };
                            }),
                          );
                        }}
                        options={rowOptions}
                        placeholder="Search pantry or type new…"
                        ariaLabel={`Ingredient ${idx + 1}`}
                        allowCreate
                        createLabel={(q) => `Add new ingredient "${q}"`}
                        heightClass="h-9"
                      />
                    </div>
                    <input
                      type="text"
                      value={ing.amount}
                      onChange={(e) => updateIngredient(idx, 'amount', e.target.value)}
                      placeholder="1"
                      className="min-w-0 w-full h-9 px-2.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                    />
                    <SelectField
                      value={ing.unit || 'g'}
                      onChange={(val) => updateIngredient(idx, 'unit', val)}
                      options={unitChoices.map((u) => ({ value: u, label: u }))}
                      ariaLabel={`Unit for ingredient ${idx + 1}`}
                      heightClass="h-9"
                      textSizeClass="text-[12px]"
                    />
                    {showBucketPicker && (
                      <SelectField
                        value={ing.shopBucket}
                        onChange={(val) => updateIngredient(idx, 'shopBucket', val as ShopBucket)}
                        options={SHOP_BUCKETS.map((b) => ({
                          value: b,
                          label: getShopLabel(b, shopLabels),
                        }))}
                        ariaLabel={`Shop bucket for new ingredient ${idx + 1}`}
                        heightClass="h-9"
                        textSizeClass="text-[12px]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeIngredient(idx)}
                      disabled={ingredients.length === 1}
                      className="w-8 h-9 rounded-md border border-transparent hover:border-[#F5B5B5] hover:bg-[#FEE2E2] text-[#6B6358] hover:text-[#B91C1C] flex items-center justify-center transition-colors disabled:opacity-30 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                  );
                })}
                <div className="text-[11px] text-[#6B6358] mb-1">Name · Amount · Unit · Shop bucket</div>
                <button
                  type="button"
                  onClick={addIngredient}
                  className="h-9 px-4 rounded-lg bg-[#FAF7F2] border border-dashed border-[#D0C6B4] hover:border-[#4D7C0F] text-[13px] text-[#575148] hover:text-[#4D7C0F] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Add Ingredient
                </button>
              </div>
            )}

            {/* ── STEPS ── */}
            {activeSection === 'steps' && (
              <div className="space-y-3">
                <p className="text-[13px] text-[#575148]">
                  Write step-by-step cooking instructions. Set a timer for steps that need one (e.g. "simmer for 5 min").
                </p>
                {steps.map((step, idx) => (
                  <div key={idx} className="rounded-xl border border-[#E4DDD0] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-data text-[11px] text-[#575148] shrink-0">Step {idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => removeStep(idx)}
                        disabled={steps.length === 1}
                        className="w-7 h-7 rounded-md border border-transparent hover:border-[#F5B5B5] hover:bg-[#FEE2E2] text-[#6B6358] hover:text-[#B91C1C] flex items-center justify-center transition-colors disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                    <textarea
                      value={step.instruction}
                      onChange={(e) => updateStep(idx, 'instruction', e.target.value)}
                      rows={2}
                      placeholder="e.g. Heat oil in a kadai, add jeera and let it splutter…"
                      className="w-full px-3 py-2 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none resize-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={step.timerLabel}
                        onChange={(e) => updateStep(idx, 'timerLabel', e.target.value)}
                        placeholder="Timer label (e.g. Simmer)"
                        className="h-8 px-2.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[12px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        value={step.timerSeconds}
                        onChange={(e) => updateStep(idx, 'timerSeconds', e.target.value)}
                        placeholder="Timer seconds (0 = none)"
                        className="h-8 px-2.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[12px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addStep}
                  className="h-9 px-4 rounded-lg bg-[#FAF7F2] border border-dashed border-[#D0C6B4] hover:border-[#4D7C0F] text-[13px] text-[#575148] hover:text-[#4D7C0F] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Add Step
                </button>
              </div>
            )}

            {/* ── PREP TASKS ── */}
            {activeSection === 'prep' && (
              <div className="space-y-3">
                <p className="text-[13px] text-[#575148]">
                  Optional batch prep tasks (e.g. soak dals overnight, make masala base ahead). These appear in the Meal Prep page.
                </p>
                {prepTasks.length === 0 && (
                  <p className="text-[13px] text-[#6B6358] italic">No prep tasks yet — add one below.</p>
                )}
                {prepTasks.map((pt, idx) => (
                  <div key={idx} className="rounded-xl border border-[#E4DDD0] p-3 space-y-2">
                    <div className="flex gap-2 items-start">
                      <input
                        type="text"
                        value={pt.title}
                        onChange={(e) => updatePrepTask(idx, 'title', e.target.value)}
                        placeholder="e.g. Soak Rajma overnight"
                        className="flex-1 h-9 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                      />
                      <div className="w-40 shrink-0">
                        <SelectField
                          value={pt.category}
                          onChange={(val) => updatePrepTask(idx, 'category', val)}
                          options={[
                            'Soaking',
                            'Gravy Base',
                            'Batter',
                            'Chutney & Paste',
                            'Chopping',
                          ].map((c) => ({ value: c, label: c }))}
                          ariaLabel={`Prep task ${idx + 1} category`}
                          heightClass="h-9"
                          textSizeClass="text-[12px]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removePrepTask(idx)}
                        className="w-9 h-9 rounded-md border border-transparent hover:border-[#F5B5B5] hover:bg-[#FEE2E2] text-[#6B6358] hover:text-[#B91C1C] flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={pt.storageNote}
                      onChange={(e) => updatePrepTask(idx, 'storageNote', e.target.value)}
                      placeholder="Storage note (e.g. Keep soaked, drain before cooking)"
                      className="w-full h-8 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[12px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addPrepTask}
                  className="h-9 px-4 rounded-lg bg-[#FAF7F2] border border-dashed border-[#D0C6B4] hover:border-[#4D7C0F] text-[13px] text-[#575148] hover:text-[#4D7C0F] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Add Prep Task
                </button>
              </div>
            )}

            {error && (
              <p className="text-[13px] text-[#B91C1C] mt-2" role="alert">{error}</p>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-4 bg-[#FAF7F2] border-t border-[#E4DDD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[12px] text-[#6B6358]">
              Fill <strong>Basics</strong> then add ingredients &amp; steps for best results.
            </p>
            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="h-10 sm:h-9 px-4 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[13px] font-medium text-[#575148] hover:text-[#1C1A17] whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !title.trim()}
                className="h-10 sm:h-9 px-4 sm:px-5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
              >
                <ChefHat className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                {saving
                  ? editingRecipe
                    ? 'Saving Changes…'
                    : 'Saving Recipe…'
                  : editingRecipe
                    ? 'Save Changes'
                    : 'Save Recipe'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
