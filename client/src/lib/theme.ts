export type ThemeId =
  | 'linen'
  | 'butter-burgundy'
  | 'lime-forest'
  | 'gallery-orange'
  | 'espresso-cardamom'
  | 'terracotta-saffron';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  subtitle: string;
  swatches: [string, string, string];
  themeColor: string;
  isDark?: boolean;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: 'linen',
    label: 'Warm Linen',
    subtitle: 'Default kitchen cream',
    swatches: ['#FAF7F2', '#F2ECE1', '#4D7C0F'],
    themeColor: '#FAF7F2',
  },
  {
    id: 'butter-burgundy',
    label: 'Butter & Burgundy',
    subtitle: 'Velvet burgundy & butter',
    swatches: ['#2D0D16', '#FCEA9C', '#A8D4F9'],
    themeColor: '#1D070D',
    isDark: true,
  },
  {
    id: 'lime-forest',
    label: 'Lime, Blush & Forest',
    subtitle: 'Charcoal pine & lime',
    swatches: ['#0E1711', '#DDFB49', '#FAACCC'],
    themeColor: '#0E1711',
    isDark: true,
  },
  {
    id: 'gallery-orange',
    label: 'Tangerine & Gallery',
    subtitle: 'Midnight navy & orange',
    swatches: ['#0A1522', '#7BBCE5', '#FA6806'],
    themeColor: '#0A1522',
    isDark: true,
  },
  {
    id: 'espresso-cardamom',
    label: 'Espresso & Cardamom',
    subtitle: 'Warm dark mode',
    swatches: ['#161412', '#221E1A', '#84CC16'],
    themeColor: '#161412',
    isDark: true,
  },
  {
    id: 'terracotta-saffron',
    label: 'Terracotta & Saffron',
    subtitle: 'Warm spice & clay',
    swatches: ['#FBF4EC', '#7C2D12', '#FDE68A'],
    themeColor: '#7C2D12',
  },
];

const THEME_STORAGE_KEY = 'osmp_theme';
const AMBIENT_STORAGE_KEY = 'osmp_ambient_enabled';

const VALID_THEME_IDS = new Set<string>(THEME_OPTIONS.map((t) => t.id));

export function getStoredTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && VALID_THEME_IDS.has(raw)) {
      return raw as ThemeId;
    }
  } catch {
    // ignore storage errors
  }
  return 'linen';
}

export function setStoredTheme(themeId: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, themeId);
  } catch {
    // ignore storage errors
  }
}

export function applyTheme(themeId: ThemeId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = themeId;
  const opt = THEME_OPTIONS.find((t) => t.id === themeId) ?? THEME_OPTIONS[0];
  document.documentElement.style.colorScheme = opt.isDark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', opt.themeColor);
  }
}

export function getStoredAmbientEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AMBIENT_STORAGE_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

export function setStoredAmbientEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AMBIENT_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}
