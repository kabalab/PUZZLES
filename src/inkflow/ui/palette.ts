import { registerThemeExtension, siteTheme, type Theme } from '../../common/ui/theme';

export interface InkColors {
  inkA: string;
  inkB: string;
}

export interface InkPalette {
  id: string;
  label: string;
  dark: InkColors;
  light: InkColors;
}

/** The inks the player can choose between. Each is tuned for dark and light themes. */
export const PALETTES: readonly InkPalette[] = [
  { id: 'ocean', label: 'Ocean', dark: { inkA: '#4FC3F7', inkB: '#FF8A65' }, light: { inkA: '#0A74B8', inkB: '#C7421A' } },
  { id: 'violet', label: 'Violet', dark: { inkA: '#B794FF', inkB: '#FFD166' }, light: { inkA: '#5B34B5', inkB: '#A8620A' } },
  { id: 'forest', label: 'Forest', dark: { inkA: '#5FE0A0', inkB: '#F59BC0' }, light: { inkA: '#17794A', inkB: '#B0245E' } },
  { id: 'graphite', label: 'Graphite', dark: { inkA: '#ECEFF1', inkB: '#8FA3AD' }, light: { inkA: '#1F2A30', inkB: '#6F8591' } },
];

export const DEFAULT_PALETTE = 'ocean';

export const paletteById = (id: string): InkPalette => PALETTES.find((palette) => palette.id === id) ?? (PALETTES[0] as InkPalette);

export function inkColors(paletteId: string, theme: Theme = siteTheme.get()): InkColors {
  return paletteById(paletteId)[theme];
}

let activePaletteId = DEFAULT_PALETTE;

/** The palette the page is painted with (the player's choice). Returns whether it changed. */
export function setActivePalette(id: string): boolean {
  const next = paletteById(id).id;
  if (next === activePaletteId) return false;
  activePaletteId = next;
  return true;
}

/** Both inks as CSS variables, so every drawing on the page can use them. */
export function inkVariables(theme: Theme): Record<string, string> {
  const colours = inkColors(activePaletteId, theme);
  return { '--ink-a': colours.inkA, '--ink-b': colours.inkB };
}

registerThemeExtension(inkVariables);

/** The little picture shown in the settings picker: two inks as blobs. */
export function paletteSwatch(palette: InkPalette): string {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="9" width="21" height="9" rx="4.5" fill="${colours.inkA}"/><rect x="12" y="19" width="21" height="9" rx="4.5" fill="${colours.inkB}"/></svg>`;
}
