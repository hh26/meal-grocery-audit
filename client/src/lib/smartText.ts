import type { RecipeSuggestion } from '../types/api';

export interface SmartCommand {
  command: string;
  label: string;
  description: string;
  /** If true, inserts template into input instead of immediately sending */
  needsArgs?: boolean;
  template: string;
}

export const SLASH_COMMANDS: readonly SmartCommand[] = [
  {
    command: '/cook',
    label: 'Cook Now',
    description: 'Suggest recipes from your current pantry',
    template: 'What can I cook right now?',
  },
  {
    command: '/breakfast',
    label: 'High-Protein Veg Breakfast',
    description: 'High-protein vegetarian breakfast ideas',
    template: 'High-protein veg breakfast ideas',
  },
  {
    command: '/bought',
    label: 'Log Bought Groceries',
    description: 'Mark items as Plenty in Pantry (e.g. /bought 1kg tomato, 250g paneer)',
    needsArgs: true,
    template: 'I bought ',
  },
  {
    command: '/add',
    label: 'Add to Shopping List',
    description: 'Add items to your Indian Shops checklist (e.g. /add 1L milk, bhindi)',
    needsArgs: true,
    template: 'Add ',
  },
  {
    command: '/low',
    label: 'Mark Running Low',
    description: 'Mark pantry items as Low (e.g. /low onion, curd)',
    needsArgs: true,
    template: 'Running low on ',
  },
  {
    command: '/out',
    label: 'Mark Out of Stock',
    description: 'Mark pantry items as Out (e.g. /out oil, milk)',
    needsArgs: true,
    template: 'Out of ',
  },
  {
    command: '/swap',
    label: 'Swap Meal Slot',
    description: 'Replace a weekly meal (e.g. /swap Tue dinner to Dal Tadka)',
    needsArgs: true,
    template: 'Swap Tue dinner to ',
  },
  {
    command: '/plan',
    label: 'Generate Meal Plan',
    description: 'Build weekly meal plan from pantry & profile',
    template: 'Generate my weekly meal plan',
  },
  {
    command: '/prep',
    label: 'Generate Batch Prep',
    description: 'Create Indian batch prep tasks',
    template: 'Generate my batch prep tasks',
  },
  {
    command: '/sync',
    label: 'Sync Shopping List',
    description: 'Refresh checklist from meal plan & low pantry items',
    template: 'Sync my shopping list',
  },
  {
    command: '/masala',
    label: 'Stock Masala Dabba',
    description: 'Mark all 14 core spice staples as Plenty',
    template: 'Stock my masala dabba',
  },
] as const;

const COMMON_STAPLES = [
  '1kg thakkali',
  '1kg vengayam',
  '250g paneer',
  '1L milk',
  '500g curd',
  '1 bunch kothamalli',
  '500g vendakkai',
  '200g spinach',
  '1kg atta',
  '500g moong dal',
] as const;

const NUMBER_WORDS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  ten: '10',
};

/**
 * Clean up spoken/typed quantities and Indian / Tamil-English ingredient aliases.
 */
export function normalizeKitchenText(raw: string): string {
  let text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return '';

  text = text
    .replace(/\bhalf\s+(?:a\s+)?(?:kg|kilo|kilogram|kilograms)\b/gi, '500g')
    .replace(/\bquarter\s+(?:a\s+)?(?:kg|kilo|kilogram|kilograms)\b/gi, '250g')
    .replace(/\btwo\s+fifty\s*(?:g|gm|gms|gram|grams)\b/gi, '250g')
    .replace(/\bfive\s+hundred\s*(?:g|gm|gms|gram|grams)\b/gi, '500g')
    .replace(/\bhalf\s+(?:a\s+)?(?:l|litre|liter|litres|liters)\b/gi, '500ml');

  text = text.replace(
    /\b(one|two|three|four|five|six|ten)\s+(kg|kilo|kilogram|kilograms|g|gm|gms|gram|grams|l|litre|liter|litres|liters|ml|bunch|bunches|pack|packs|pc|pcs|piece|pieces)\b/gi,
    (_m, num: string, unit: string) => {
      const digit = NUMBER_WORDS[num.toLowerCase()] ?? num;
      const u = unit.toLowerCase();
      if (u.startsWith('k')) return `${digit}kg`;
      if (u === 'l' || u.startsWith('lit')) return `${digit}L`;
      if (u === 'g' || u.startsWith('gm') || u.startsWith('gram')) return `${digit}g`;
      if (u === 'ml') return `${digit}ml`;
      if (u.startsWith('piece')) return `${digit} pcs`;
      return `${digit} ${u}`;
    },
  );

  text = text
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilograms)\b/gi, '$1kg')
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:litres?|liters?)\b/gi, '$1L')
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:grams?|gms?)\b/gi, '$1g');

  text = text
    .replace(/\bhigh[\s-]+proteins\b/gi, 'high protein')
    .replace(/\b(?:takali|takkali)\b/gi, 'thakkali')
    .replace(/\b(?:vendakai)\b/gi, 'vendakkai')
    .replace(/\b(?:kotthamalli|kothambari)\b/gi, 'kothamalli')
    .replace(/\b(?:karuvepilai|kariveppilai)\b/gi, 'karuveppilai')
    .replace(/\b(?:murungakai)\b/gi, 'murungakkai');

  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Expand slash commands and quick shorthand (+milk, /bought ...) into clean
 * natural-language commands before sending to the Co-pilot API.
 */
export function expandSmartText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Leading + shorthand: "+1L milk, bhindi" -> "Add 1L milk, bhindi to list"
  if (trimmed.startsWith('+') && trimmed.length > 1) {
    const items = trimmed
      .slice(1)
      .split(',')
      .map((s) => s.replace(/^\s*\+\s*/, '').trim())
      .filter(Boolean)
      .join(', ');
    if (items) {
      return normalizeKitchenText(`Add ${items} to list`);
    }
  }

  if (trimmed.startsWith('/')) {
    const [head, ...restParts] = trimmed.split(/\s+/);
    const cmd = head.toLowerCase();
    const rest = restParts.join(' ').trim();

    switch (cmd) {
      case '/cook':
        return rest ? normalizeKitchenText(`What can I cook with ${rest}?`) : 'What can I cook right now?';
      case '/breakfast':
        return rest
          ? normalizeKitchenText(`High-protein veg breakfast ideas with ${rest}`)
          : 'High-protein veg breakfast ideas';
      case '/bought':
        return rest ? normalizeKitchenText(`I bought ${rest}`) : 'I bought ';
      case '/add':
        return rest
          ? normalizeKitchenText(/\bto\s+(?:the\s+)?list\b/i.test(rest) ? `Add ${rest}` : `Add ${rest} to list`)
          : 'Add ';
      case '/low':
        return rest ? normalizeKitchenText(`Running low on ${rest}`) : 'Running low on ';
      case '/out':
        return rest ? normalizeKitchenText(`Out of ${rest}`) : 'Out of ';
      case '/swap':
        return rest ? normalizeKitchenText(`Swap ${rest}`) : 'Swap Tue dinner to ';
      case '/plan':
        return 'Generate my weekly meal plan';
      case '/prep':
        return 'Generate my batch prep tasks';
      case '/sync':
        return 'Sync my shopping list';
      case '/masala':
        return 'Stock my masala dabba';
      default:
        break;
    }
  }

  return normalizeKitchenText(trimmed);
}

export interface SmartSuggestionItem {
  id: string;
  label: string;
  hint?: string;
  /** Value to put into draft (or submit if autoSubmit is true) */
  applyText: string;
  autoSubmit: boolean;
}

/**
 * Compute live autocomplete / command palette suggestions for the current input draft.
 */
export function getSmartSuggestions(
  draft: string,
  recipes: RecipeSuggestion[],
): SmartSuggestionItem[] {
  const trimmedStart = draft.trimStart();
  if (!trimmedStart) return [];

  // 1. Slash command palette
  if (trimmedStart.startsWith('/') && !trimmedStart.includes(' ')) {
    const q = trimmedStart.toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.command.startsWith(q)).map((c) => ({
      id: `cmd:${c.command}`,
      label: `${c.command}  ·  ${c.label}`,
      hint: c.description,
      applyText: c.template,
      autoSubmit: !c.needsArgs,
    }));
  }

  // 2. Recipe title completion for "swap ... to <partial>" or "how to make <partial>"
  const swapTarget = trimmedStart.match(/^(.*?\bto\s+)([^,]*)$/i);
  if (swapTarget && /\bswap\b|^\/swap\b/i.test(trimmedStart)) {
    const prefix = swapTarget[1];
    const query = swapTarget[2].trim().toLowerCase();
    return recipes
      .filter((r) => !query || r.title.toLowerCase().includes(query))
      .slice(0, 5)
      .map((r) => ({
        id: `recipe:${r.id}`,
        label: r.title,
        hint: `${r.protein_grams}g protein · ${r.prep_minutes}m`,
        applyText: `${prefix}${r.title}`,
        autoSubmit: false,
      }));
  }

  // 3. Staple ingredient completion after bought / add / low / out / +
  const itemContext = trimmedStart.match(
    /^((?:i\s+bought|bought|add|put|running\s+low\s+on|low\s+on|out\s+of|\/bought|\/add|\/low|\/out|\+)\s*(?:.*,\s*)?)([a-z0-9 ]*)$/i,
  );
  if (itemContext) {
    const prefix = itemContext[1];
    const partial = itemContext[2].trim().toLowerCase();
    if (partial.length <= 16) {
      const matches = COMMON_STAPLES.filter(
        (s) => !partial || s.toLowerCase().includes(partial),
      ).slice(0, 5);
      return matches.map((staple) => ({
        id: `staple:${staple}`,
        label: staple,
        hint: 'Tap or Tab to insert',
        applyText: `${prefix}${staple}`,
        autoSubmit: false,
      }));
    }
  }

  return [];
}
