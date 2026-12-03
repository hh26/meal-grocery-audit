import {
  deriveSearchName,
  type ChatAction,
  ChatMessage,
  ChecklistItem,
  ChecklistSource,
  KitchenProfile,
  PantryCategory,
  PantryItem,
  PantryStatus,
  PrepCategory,
  PrepTask,
  Recipe,
  RecipeIngredient,
  RecipePrepTask,
  RecipeStep,
  ShopBucket,
} from '../types.js';

export interface PantryItemRow {
  id: number;
  name: string;
  normalized_name: string;
  search_name?: string;
  brand?: string;
  category: PantryCategory;
  shop_bucket: ShopBucket;
  status: PantryStatus;
  quantity_label: string;
  is_perishable: number;
  use_soon: number;
  is_masala_staple: number;
  estimated_inr: number;
  default_pack: string;
  updated_at: string;
}

export interface RecipeRow {
  id: number;
  slug: string;
  title: string;
  cuisine: string;
  meal_types: string;
  dietary_tags: string;
  appliances_needed: string;
  prep_minutes: number;
  cook_minutes: number;
  servings: number;
  protein_grams: number;
  calories: number;
  dish_role?: 'main' | 'side';
  is_favorite?: number;
  ingredients_json: string;
  steps_json: string;
  prep_tasks_json: string;
}

export interface KitchenProfileRow {
  id: number;
  servings: number;
  cooking_days: string;
  priorities: string;
  appliances: string;
  dietary: string;
  dislikes: string;
  cuisines: string;
  onboarding_completed: number;
  updated_at: string;
}

export function mapPantryRow(row: PantryItemRow): PantryItem {
  return {
    id: row.id,
    name: row.name,
    normalized_name: row.normalized_name,
    search_name: row.search_name?.trim() || deriveSearchName(row.name),
    brand: row.brand ?? '',
    category: row.category,
    shop_bucket: row.shop_bucket,
    status: row.status,
    quantity_label: row.quantity_label,
    is_perishable: Boolean(row.is_perishable),
    use_soon: Boolean(row.use_soon),
    is_masala_staple: Boolean(row.is_masala_staple),
    estimated_inr: row.estimated_inr,
    default_pack: row.default_pack,
    updated_at: row.updated_at,
  };
}

export function mapRecipeRow(row: RecipeRow): Recipe {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    cuisine: row.cuisine,
    meal_types: JSON.parse(row.meal_types) as string[],
    dietary_tags: JSON.parse(row.dietary_tags) as string[],
    appliances_needed: JSON.parse(row.appliances_needed) as string[],
    prep_minutes: row.prep_minutes,
    cook_minutes: row.cook_minutes,
    servings: row.servings,
    protein_grams: row.protein_grams,
    calories: row.calories,
    dish_role: row.dish_role === 'side' ? 'side' : 'main',
    is_favorite: Boolean(row.is_favorite),
    ingredients: JSON.parse(row.ingredients_json) as RecipeIngredient[],
    steps: JSON.parse(row.steps_json) as RecipeStep[],
    prep_tasks: JSON.parse(row.prep_tasks_json) as RecipePrepTask[],
  };
}

export function mapProfileRow(row: KitchenProfileRow): KitchenProfile {
  return {
    id: row.id,
    servings: row.servings,
    cooking_days: JSON.parse(row.cooking_days) as string[],
    priorities: JSON.parse(row.priorities) as string[],
    appliances: JSON.parse(row.appliances) as string[],
    dietary: JSON.parse(row.dietary) as string[],
    dislikes: JSON.parse(row.dislikes) as string[],
    cuisines: JSON.parse(row.cuisines) as string[],
    onboarding_completed: Boolean(row.onboarding_completed),
    updated_at: row.updated_at,
  };
}

export interface ChecklistItemRow {
  id: number;
  ingredient_name: string;
  normalized_name: string;
  search_name?: string;
  brand?: string;
  item_type?: 'grocery' | 'household';
  shop_bucket: ShopBucket;
  pack_label: string;
  estimated_inr: number;
  source: ChecklistSource;
  is_checked: number;
  created_at: string;
}

export function mapChecklistRow(row: ChecklistItemRow): ChecklistItem {
  return {
    id: row.id,
    ingredient_name: row.ingredient_name,
    normalized_name: row.normalized_name,
    search_name: row.search_name?.trim() || deriveSearchName(row.ingredient_name),
    brand: row.brand ?? '',
    item_type: row.item_type === 'household' ? 'household' : 'grocery',
    shop_bucket: row.shop_bucket,
    pack_label: row.pack_label,
    estimated_inr: row.estimated_inr,
    source: row.source,
    is_checked: Boolean(row.is_checked),
    created_at: row.created_at,
  };
}

export interface PrepTaskRow {
  id: number;
  title: string;
  category: PrepCategory;
  lead_time: string;
  storage_note: string;
  linked_recipes: string;
  is_done: number;
}

export function mapPrepTaskRow(row: PrepTaskRow): PrepTask {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    lead_time: row.lead_time,
    storage_note: row.storage_note,
    linked_recipes: JSON.parse(row.linked_recipes) as string[],
    is_done: Boolean(row.is_done),
  };
}

export interface ChatHistoryRow {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  actions_json: string;
  interaction_id: string | null;
  created_at: string;
}

export function mapChatHistoryRow(row: ChatHistoryRow): ChatMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    actions: JSON.parse(row.actions_json) as ChatAction[],
    interaction_id: row.interaction_id,
    created_at: row.created_at,
  };
}
