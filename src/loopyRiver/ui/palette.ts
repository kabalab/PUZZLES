import { registerThemeExtension, siteTheme, type Theme } from '../../common/ui/theme';

export interface RiverColours {
  /** The river (the loop), and a lighter streak along it. */
  river: string;
  riverHighlight: string;
  /** The walls. */
  wall: string;
}

export interface RiverPalette {
  id: string;
  label: string;
  dark: RiverColours;
  light: RiverColours;
}

/** The rivers the player can choose between. Each is tuned for dark and light page themes. */
export const PALETTES: readonly RiverPalette[] = [
  {
    id: 'stream',
    label: 'Stream',
    dark: { river: '#3FA7F5', riverHighlight: '#9AD4FF', wall: '#C9A06B' },
    light: { river: '#1478C9', riverHighlight: '#7DBDF0', wall: '#8A5A22' },
  },
  {
    id: 'jade',
    label: 'Jade',
    dark: { river: '#2FCBA0', riverHighlight: '#98EBD2', wall: '#D2A9C9' },
    light: { river: '#0E8F6D', riverHighlight: '#6CCFB1', wall: '#8A3F7E' },
  },
  {
    id: 'sunset',
    label: 'Sunset',
    dark: { river: '#FF8A5C', riverHighlight: '#FFC4A8', wall: '#8FB8E8' },
    light: { river: '#D9501F', riverHighlight: '#F4A582', wall: '#2F5F9E' },
  },
  {
    id: 'violet',
    label: 'Violet',
    dark: { river: '#A98BFF', riverHighlight: '#D6C8FF', wall: '#E0C86B' },
    light: { river: '#6A45D6', riverHighlight: '#B5A0F0', wall: '#8C6D0A' },
  },
];

export const DEFAULT_PALETTE = 'stream';

export const paletteById = (id: string): RiverPalette => PALETTES.find((palette) => palette.id === id) ?? (PALETTES[0] as RiverPalette);

export function riverColours(paletteId: string, theme: Theme = siteTheme.get()): RiverColours {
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

/** The colours as CSS variables, so every picture of a board on the page can use them. */
export function riverVariables(theme: Theme): Record<string, string> {
  const colours = riverColours(activePaletteId, theme);
  return { '--lp-river': colours.river, '--lp-river-hi': colours.riverHighlight, '--lp-wall': colours.wall };
}

registerThemeExtension(riverVariables);

/** The little picture shown in the settings picker: a bend of river beside a wall. */
export function paletteSwatch(palette: RiverPalette): string {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><path d="M5 26h12V12h14" fill="none" stroke="${colours.river}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 26h12V12h14" fill="none" stroke="${colours.riverHighlight}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/><path d="M24 22v10" stroke="${colours.wall}" stroke-width="4" stroke-linecap="round"/></svg>`;
}
