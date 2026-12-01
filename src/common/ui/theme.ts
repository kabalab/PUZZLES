/**
 * Site-wide theme tokens. Everything the interface colours with comes from here, as CSS
 * variables, so dark and light mode are two complete, separately tuned sets (not an inversion).
 * Games add their own variables (region colours, board colours) through registerThemeExtension.
 */
export type Theme = 'dark' | 'light';

export interface ThemeColors {
  background: string;
  surface: string;
  surface2: string;
  text: string;
  textDim: string;
  accent: string;
  /** Label colour on top of `accent`. */
  onAccent: string;
  danger: string;
  good: string;
  /** Thick line between regions. */
  border: string;
  /** Thin line between cells inside a region. */
  cellLine: string;
  /** Precomputed translucent variants (no CSS color-mix, which older iOS versions lack). */
  hairline: string;
  hairlineStrong: string;
  accentGlow: string;
  onAccentFaint: string;
  switchOff: string;
  grab: string;
  scrim: string;
}

export const THEME_COLORS: Record<Theme, ThemeColors> = {
  dark: {
    background: '#0E1014',
    surface: '#171A21',
    surface2: '#232834',
    text: '#F2F4F8',
    textDim: '#9BA3B2',
    accent: '#F2C14E',
    onAccent: '#14110A',
    danger: '#FF6B6B',
    good: '#5BD39C',
    border: '#06070A',
    cellLine: 'rgba(0,0,0,0.30)',
    hairline: 'rgba(242,244,248,0.08)',
    hairlineStrong: 'rgba(242,244,248,0.12)',
    accentGlow: 'rgba(242,193,78,0.30)',
    onAccentFaint: 'rgba(20,17,10,0.25)',
    switchOff: 'rgba(242,244,248,0.24)',
    grab: 'rgba(242,244,248,0.24)',
    scrim: 'rgba(14,16,20,0.62)',
  },
  light: {
    background: '#F4F5F8',
    surface: '#FFFFFF',
    surface2: '#E8EBF1',
    text: '#12141A',
    textDim: '#545C6B',
    accent: '#E4AA1F',
    onAccent: '#1B1405',
    danger: '#C62828',
    good: '#12805A',
    border: '#14161C',
    cellLine: 'rgba(20,22,28,0.22)',
    hairline: 'rgba(18,20,26,0.09)',
    hairlineStrong: 'rgba(18,20,26,0.13)',
    accentGlow: 'rgba(228,170,31,0.32)',
    onAccentFaint: 'rgba(27,20,5,0.25)',
    switchOff: 'rgba(18,20,26,0.20)',
    grab: 'rgba(18,20,26,0.22)',
    scrim: 'rgba(244,245,248,0.66)',
  },
};

export type ThemeExtension = (theme: Theme) => Record<string, string>;
const themeExtensions: ThemeExtension[] = [];

/** Let a game add CSS variables that depend on the theme. Applied by every applyTheme call. */
export function registerThemeExtension(extension: ThemeExtension): void {
  if (!themeExtensions.includes(extension)) themeExtensions.push(extension);
}

export function baseCssVariables(theme: Theme): Record<string, string> {
  const colors = THEME_COLORS[theme];
  return {
    '--bg': colors.background,
    '--surface': colors.surface,
    '--surface-2': colors.surface2,
    '--text': colors.text,
    '--text-dim': colors.textDim,
    '--accent': colors.accent,
    '--on-accent': colors.onAccent,
    '--danger': colors.danger,
    '--good': colors.good,
    '--region-border': colors.border,
    '--cell-line': colors.cellLine,
    '--hairline': colors.hairline,
    '--hairline-strong': colors.hairlineStrong,
    '--accent-glow': colors.accentGlow,
    '--on-accent-faint': colors.onAccentFaint,
    '--switch-off': colors.switchOff,
    '--grab': colors.grab,
    '--scrim': colors.scrim,
  };
}

export function cssVariablesFor(theme: Theme): Record<string, string> {
  const variables = baseCssVariables(theme);
  for (const extension of themeExtensions) Object.assign(variables, extension(theme));
  return variables;
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  for (const [name, value] of Object.entries(cssVariablesFor(theme))) root.style.setProperty(name, value);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme].background);
}

/* ---- the one site-wide theme choice (remembered in localStorage, read before first paint) ---- */

export const THEME_STORAGE_KEY = 'puzzles.theme';
const LEGACY_THEME_STORAGE_KEY = 'kings.theme';

export function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    if (localStorage.getItem(LEGACY_THEME_STORAGE_KEY) === 'light') return 'light';
  } catch {
    /* storage unavailable */
  }
  return 'dark';
}

export function writeStoredTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    // keep the old hint in step so an older tab or cached page still paints the right colour
    if (theme === 'light') localStorage.setItem(LEGACY_THEME_STORAGE_KEY, 'light');
    else localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

type ThemeListener = (theme: Theme) => void;
const listeners = new Set<ThemeListener>();
let currentTheme: Theme = 'dark';

/** The theme in force. Shell, hub and every game read and change it here. */
export const siteTheme = {
  init(): void {
    currentTheme = readStoredTheme();
    applyTheme(currentTheme);
  },
  get(): Theme {
    return currentTheme;
  },
  set(theme: Theme): void {
    if (theme === currentTheme) return;
    currentTheme = theme;
    writeStoredTheme(theme);
    applyTheme(theme);
    for (const listener of Array.from(listeners)) listener(theme);
  },
  subscribe(listener: ThemeListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
