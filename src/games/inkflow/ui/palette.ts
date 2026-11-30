import { registerThemeExtension, siteTheme, type Theme } from '../../../shared/theme';

export interface InkColors {
  a: string;
  b: string;
}

export interface InkPalette {
  id: string;
  label: string;
  dark: InkColors;
  light: InkColors;
}

/** The inks the player can choose between. Each is tuned for dark and light themes. */
export const PALETTES: readonly InkPalette[] = [
  { id: 'ocean', label: 'Ocean', dark: { a: '#4FC3F7', b: '#FF8A65' }, light: { a: '#0A74B8', b: '#C7421A' } },
  { id: 'violet', label: 'Violet', dark: { a: '#B794FF', b: '#FFD166' }, light: { a: '#5B34B5', b: '#A8620A' } },
  { id: 'forest', label: 'Forest', dark: { a: '#5FE0A0', b: '#F59BC0' }, light: { a: '#17794A', b: '#B0245E' } },
  { id: 'graphite', label: 'Graphite', dark: { a: '#ECEFF1', b: '#8FA3AD' }, light: { a: '#1F2A30', b: '#6F8591' } },
];

export const DEFAULT_PALETTE = 'ocean';

export const paletteById = (id: string): InkPalette => PALETTES.find((p) => p.id === id) ?? (PALETTES[0] as InkPalette);

export function inkColors(paletteId: string, theme: Theme = siteTheme.get()): InkColors {
  return paletteById(paletteId)[theme];
}

let active = DEFAULT_PALETTE;

/** The palette the page is painted with (the player's choice). Returns whether it changed. */
export function setActivePalette(id: string): boolean {
  const next = paletteById(id).id;
  if (next === active) return false;
  active = next;
  return true;
}

/** Both inks as CSS variables, so every drawing on the page can use them. */
export function inkVariables(theme: Theme): Record<string, string> {
  const c = inkColors(active, theme);
  return { '--ink-a': c.a, '--ink-b': c.b };
}

registerThemeExtension(inkVariables);

/** The little picture shown in the settings picker: two inks as blobs. */
export function paletteSwatch(p: InkPalette): string {
  const c = p.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="9" width="21" height="9" rx="4.5" fill="${c.a}"/><rect x="12" y="19" width="21" height="9" rx="4.5" fill="${c.b}"/></svg>`;
}
