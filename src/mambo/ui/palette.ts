import { registerThemeExtension, siteTheme, type Theme } from '../../common/ui/theme';

export interface MamboColours {
  a: string;
  aInk: string;
  b: string;
  bInk: string;
}

export interface MamboPalette {
  id: string;
  label: string;
  dark: MamboColours;
  light: MamboColours;
}

export const PALETTES: readonly MamboPalette[] = [
  {
    id: 'ember',
    label: 'Ember',
    dark: { a: '#F0A06A', aInk: '#2A1810', b: '#3D2A55', bInk: '#F3E8FF' },
    light: { a: '#F4B483', aInk: '#2A1810', b: '#5A3D78', bInk: '#F8F0FF' },
  },
  {
    id: 'tide',
    label: 'Tide',
    dark: { a: '#7EC8C4', aInk: '#12302E', b: '#1F3A5F', bInk: '#E6F2FF' },
    light: { a: '#9AD6D2', aInk: '#12302E', b: '#2C527F', bInk: '#F0F7FF' },
  },
  {
    id: 'orchid',
    label: 'Orchid',
    dark: { a: '#E8B4D4', aInk: '#2E1524', b: '#3A4A2E', bInk: '#EAF5DF' },
    light: { a: '#F0C6DF', aInk: '#2E1524', b: '#4E6340', bInk: '#F4FAEC' },
  },
  {
    id: 'mono',
    label: 'Mono',
    dark: { a: '#E8EAED', aInk: '#1C1F22', b: '#2B3036', bInk: '#ECEFF1' },
    light: { a: '#F4F6F7', aInk: '#1C1F22', b: '#3A4048', bInk: '#F4F6F7' },
  },
];

export const DEFAULT_PALETTE = 'ember';

export const paletteById = (id: string): MamboPalette => PALETTES.find((palette) => palette.id === id) ?? (PALETTES[0] as MamboPalette);

export function mamboColours(paletteId: string, theme: Theme = siteTheme.get()): MamboColours {
  return paletteById(paletteId)[theme];
}

let activePaletteId = DEFAULT_PALETTE;

export function setActivePalette(id: string): boolean {
  const next = paletteById(id).id;
  if (next === activePaletteId) return false;
  activePaletteId = next;
  return true;
}

export function mamboVariables(theme: Theme): Record<string, string> {
  const colours = mamboColours(activePaletteId, theme);
  return { '--mb-a': colours.a, '--mb-a-ink': colours.aInk, '--mb-b': colours.b, '--mb-b-ink': colours.bInk };
}

registerThemeExtension(mamboVariables);

export function paletteSwatch(palette: MamboPalette): string {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="7" width="15" height="22" rx="4" fill="${colours.a}"/><rect x="18" y="7" width="15" height="22" rx="4" fill="${colours.b}"/></svg>`;
}
