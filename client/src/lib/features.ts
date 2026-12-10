export type ToggleableFeature =
  | 'cook-now'
  | 'pantry'
  | 'meal-plan'
  | 'shop-list'
  | 'tasks'
  | 'copilot';

export type EnabledFeatures = Record<ToggleableFeature, boolean>;

export interface FeatureMeta {
  key: ToggleableFeature;
  label: string;
  description: string;
}

export const FEATURE_META: readonly FeatureMeta[] = [
  {
    key: 'cook-now',
    label: 'Cook Now & Recipes',
    description: 'Pantry-matched recipe suggestions, custom dishes, and Cook Mode.',
  },
  {
    key: 'pantry',
    label: 'Kitchen Pantry',
    description: 'Ingredient stock tracking, Use Soon alerts, and Masala Dabba staples.',
  },
  {
    key: 'meal-plan',
    label: 'Weekly Meal Plan',
    description: '7-day meal schedule, 6-step kitchen wizard, and slot swapping.',
  },
  {
    key: 'shop-list',
    label: 'Shop List',
    description: 'Store-bucketed shopping checklist, WhatsApp export, and restock.',
  },
  {
    key: 'tasks',
    label: 'Tasks & Meal Prep',
    description: 'Household tasks, member tagging, reminders, and batch meal prep.',
  },
  {
    key: 'copilot',
    label: 'AI & Voice Co-pilot',
    description: 'Floating chat and voice assistant bubble across all tabs.',
  },
] as const;

export interface FeaturePreset {
  id: string;
  label: string;
  description: string;
  features: EnabledFeatures;
}

export const DEFAULT_ENABLED_FEATURES: EnabledFeatures = {
  'cook-now': true,
  pantry: true,
  'meal-plan': true,
  'shop-list': true,
  tasks: true,
  copilot: true,
};

export const FEATURE_PRESETS: readonly FeaturePreset[] = [
  {
    id: 'full',
    label: 'Full Kitchen',
    description: 'Everything enabled',
    features: { ...DEFAULT_ENABLED_FEATURES },
  },
  {
    id: 'groceries-tasks',
    label: 'Groceries & Tasks',
    description: 'Pantry, Shop & Tasks',
    features: {
      'cook-now': false,
      pantry: true,
      'meal-plan': false,
      'shop-list': true,
      tasks: true,
      copilot: true,
    },
  },
  {
    id: 'meal-planner',
    label: 'Meal Planner',
    description: 'Cook Now, Pantry, Plan & Shop',
    features: {
      'cook-now': true,
      pantry: true,
      'meal-plan': true,
      'shop-list': true,
      tasks: false,
      copilot: true,
    },
  },
  {
    id: 'simple-list',
    label: 'Simple Checklist',
    description: 'Shop List & Tasks only',
    features: {
      'cook-now': false,
      pantry: false,
      'meal-plan': false,
      'shop-list': true,
      tasks: true,
      copilot: false,
    },
  },
];

const STORAGE_KEY = 'onestopmealprep:enabledFeatures';

export function loadEnabledFeatures(): EnabledFeatures {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ENABLED_FEATURES };
    const parsed = JSON.parse(raw) as Partial<Record<ToggleableFeature, unknown>>;
    return {
      'cook-now':
        typeof parsed['cook-now'] === 'boolean' ? parsed['cook-now'] : true,
      pantry: typeof parsed.pantry === 'boolean' ? parsed.pantry : true,
      'meal-plan':
        typeof parsed['meal-plan'] === 'boolean' ? parsed['meal-plan'] : true,
      'shop-list':
        typeof parsed['shop-list'] === 'boolean' ? parsed['shop-list'] : true,
      tasks: typeof parsed.tasks === 'boolean' ? parsed.tasks : true,
      copilot: typeof parsed.copilot === 'boolean' ? parsed.copilot : true,
    };
  } catch {
    return { ...DEFAULT_ENABLED_FEATURES };
  }
}

export function saveEnabledFeatures(features: EnabledFeatures): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(features));
  } catch {
    // Ignore storage quota errors
  }
}
