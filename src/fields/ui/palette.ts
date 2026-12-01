import { registerThemeExtension, siteTheme, type Theme } from '../../common/ui/theme';

export interface FieldColours {
  /** The light cells, and the number on them. */
  light: string;
  lightInk: string;
  /** The shadow cells, and the number on them. */
  shadow: string;
  shadowInk: string;
}

export interface FieldsPalette {
  id: string;
  label: string;
  dark: FieldColours;
  light: FieldColours;
}

/** The colour pairs the player can choose between. Each is tuned for dark and light page themes. */
export const PALETTES: readonly FieldsPalette[] = [
  {
    id: 'dusk',
    label: 'Dusk',
    dark: { light: '#E8DFC2', lightInk: '#25232B', shadow: '#3B4270', shadowInk: '#E9EBFF' },
    light: { light: '#F6EDCB', lightInk: '#2A2830', shadow: '#454E8A', shadowInk: '#F1F2FF' },
  },
  {
    id: 'meadow',
    label: 'Meadow',
    dark: { light: '#D4EBD0', lightInk: '#1D2B1F', shadow: '#245A44', shadowInk: '#E3F7EC' },
    light: { light: '#DDF3D8', lightInk: '#1D2B1F', shadow: '#2F7A5C', shadowInk: '#F0FFF7' },
  },
  {
    id: 'rose',
    label: 'Rose',
    dark: { light: '#F2D6DC', lightInk: '#34202A', shadow: '#7A2F52', shadowInk: '#FFE6F0' },
    light: { light: '#FADDE3', lightInk: '#34202A', shadow: '#9B3C68', shadowInk: '#FFF0F6' },
  },
  {
    id: 'mono',
    label: 'Mono',
    dark: { light: '#E9ECEF', lightInk: '#1C1F22', shadow: '#2B3036', shadowInk: '#ECEFF1' },
    light: { light: '#F4F6F7', lightInk: '#1C1F22', shadow: '#3A4048', shadowInk: '#F4F6F7' },
  },
];

export const DEFAULT_PALETTE = 'dusk';

export const paletteById = (id: string): FieldsPalette => PALETTES.find((palette) => palette.id === id) ?? (PALETTES[0] as FieldsPalette);

export function fieldColours(paletteId: string, theme: Theme = siteTheme.get()): FieldColours {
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
export function fieldVariables(theme: Theme): Record<string, string> {
  const colours = fieldColours(activePaletteId, theme);
  return { '--fld-light': colours.light, '--fld-light-ink': colours.lightInk, '--fld-shadow': colours.shadow, '--fld-shadow-ink': colours.shadowInk };
}

registerThemeExtension(fieldVariables);

/** The little picture shown in the settings picker: a light and a shadow field side by side. */
export function paletteSwatch(palette: FieldsPalette): string {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="7" width="15" height="22" rx="4" fill="${colours.light}"/><rect x="18" y="7" width="15" height="22" rx="4" fill="${colours.shadow}"/></svg>`;
}
