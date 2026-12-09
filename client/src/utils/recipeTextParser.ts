import type { ShopBucket } from '../types/api';

export interface ParsedRecipeIngredient {
  name: string;
  amount: number;
  unit: string;
  shopBucket: ShopBucket;
}

export interface ParsedRecipeText {
  title: string;
  ingredients: ParsedRecipeIngredient[];
  steps: string[];
  basicDishOnly: boolean;
}

const KNOWN_UNITS = new Set([
  'g', 'gm', 'gms', 'gram', 'grams',
  'kg', 'kgs',
  'ml', 'l', 'ltr', 'liter', 'liters',
  'cup', 'cups', 'tbsp', 'tsp', 'pc', 'pcs', 'piece', 'pieces',
  'bunch', 'bunches', 'pack', 'packs', 'pinch', 'clove', 'cloves', 'slice', 'slices',
]);

function inferShopBucket(name: string): ShopBucket {
  const lower = name.toLowerCase();
  if (/(milk|curd|dahi|paneer|butter|ghee|cheese|cream)/.test(lower)) {
    return 'Dairy';
  }
  if (/(tomato|onion|potato|coriander|chilli|ginger|garlic|spinach|palak|carrot|lemon|mint|pudina|capsicum|bhindi|gobhi|peas|matar|banana|apple)/.test(lower)) {
    return 'Sabzi Mandi';
  }
  if (/(bread|egg|eggs|oats|sauce|noodle|pasta|jam|chocolate)/.test(lower)) {
    return 'Quick-Commerce';
  }
  return 'Kirana';
}

function parseIngredientLine(rawLine: string): ParsedRecipeIngredient | null {
  const cleaned = rawLine
    .replace(/^(?:[-*•\u2022]+\s*|\d+[.)]\s+)/, '')
    .trim();
  if (!cleaned) return null;

  // Match leading quantity + optional unit, e.g. "200g paneer", "1.5 cup rice", "2 onions"
  const match = cleaned.match(
    /^(\d+(?:[./]\d+)?)\s*([a-zA-Z]+)?\s+(.+)$/,
  );

  if (match) {
    const rawNum = match[1];
    let amount = 1;
    if (rawNum.includes('/')) {
      const [a, b] = rawNum.split('/').map(Number);
      if (a && b) amount = Number((a / b).toFixed(2));
    } else {
      amount = Number(rawNum) || 1;
    }

    const maybeUnit = (match[2] ?? '').toLowerCase();
    let unit = 'pcs';
    let name = match[3].trim();

    if (maybeUnit && KNOWN_UNITS.has(maybeUnit)) {
      unit = maybeUnit;
    } else if (maybeUnit) {
      name = `${match[2]} ${name}`.trim();
    }

    return {
      name,
      amount,
      unit,
      shopBucket: inferShopBucket(name),
    };
  }

  return {
    name: cleaned,
    amount: 1,
    unit: 'pcs',
    shopBucket: inferShopBucket(cleaned),
  };
}

export function parseRecipeText(rawText: string): ParsedRecipeText {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { title: '', ingredients: [], steps: [], basicDishOnly: true };
  }

  let title = '';
  let section: 'unknown' | 'ingredients' | 'steps' = 'unknown';
  const ingredients: ParsedRecipeIngredient[] = [];
  const steps: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (/^(ingredients|what you need|items)\s*:?$/i.test(lower)) {
      section = 'ingredients';
      continue;
    }
    if (/^(steps|method|instructions|directions|preparation|how to make)\s*:?$/i.test(lower)) {
      section = 'steps';
      continue;
    }

    if (!title && i === 0 && !/^[-*•\d]/.test(line)) {
      title = line
        .replace(/^(recipe|title|dish)\s*:\s*/i, '')
        .replace(/^#+\s*/, '')
        .trim();
      continue;
    }

    if (section === 'ingredients') {
      const parsed = parseIngredientLine(line);
      if (parsed) ingredients.push(parsed);
      continue;
    }

    if (section === 'steps') {
      const stepText = line.replace(/^(?:step\s*)?\d+[.):-]\s*/i, '').replace(/^[-*•]\s*/, '').trim();
      if (stepText) steps.push(stepText);
      continue;
    }

    // Heuristic when no explicit section headers were provided
    if (/^[-*•]/.test(line) || /^\d+(?:[./]\d+)?\s*[a-zA-Z]*\s+\S+/.test(line)) {
      const parsed = parseIngredientLine(line);
      if (parsed) ingredients.push(parsed);
    } else if (/^\d+[.)]\s+/.test(line)) {
      const stepText = line.replace(/^\d+[.)]\s+/, '').trim();
      if (stepText) steps.push(stepText);
    } else if (line.split(/\s+/).length >= 6) {
      steps.push(line);
    } else {
      const parsed = parseIngredientLine(line);
      if (parsed) ingredients.push(parsed);
    }
  }

  return {
    title,
    ingredients,
    steps,
    basicDishOnly: steps.length === 0,
  };
}
