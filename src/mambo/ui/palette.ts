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
    id: 'tide',
    label: 'Tide',
    dark: { a: '#7EC8C4', aInk: '#12302E', b: '#1F3A5F', bInk: '#E6F2FF' },
    light: { a: '#9AD6D2', aInk: '#12302E', b: '#2C527F', bInk: '#F0F7FF' },
  },
  {
    id: 'ember',
    label: 'Ember',
    dark: { a: '#F0A06A', aInk: '#2A1810', b: '#3D2A55', bInk: '#F3E8FF' },
    light: { a: '#F4B483', aInk: '#2A1810', b: '#5A3D78', bInk: '#F8F0FF' },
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

export const CUSTOM_PALETTE_ID = 'custom';
export const DEFAULT_PALETTE = 'tide';
export const DEFAULT_CUSTOM_A = '#7EC8C4';
export const DEFAULT_CUSTOM_B = '#1F3A5F';

export const SETTING_CUSTOM_A = 'customA';
export const SETTING_CUSTOM_B = 'customB';

const HEX = /^#([0-9a-fA-F]{6})$/;

export function isHexColour(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

export function normalizeHex(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (HEX.test(trimmed)) return trimmed.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  return fallback;
}

/** Black or white ink that stays readable on `hex`. */
export function contrastInk(hex: string): string {
  const match = HEX.exec(hex);
  if (!match) return '#1C1F22';
  const value = Number.parseInt(match[1]!, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.55 ? '#1C1F22' : '#F4F6F7';
}

export function customColours(a: string, b: string): MamboColours {
  const colourA = normalizeHex(a, DEFAULT_CUSTOM_A);
  const colourB = normalizeHex(b, DEFAULT_CUSTOM_B);
  return { a: colourA, aInk: contrastInk(colourA), b: colourB, bInk: contrastInk(colourB) };
}

export const paletteById = (id: string): MamboPalette => PALETTES.find((palette) => palette.id === id) ?? (PALETTES[0] as MamboPalette);

let activePaletteId = DEFAULT_PALETTE;
let activeCustomA = DEFAULT_CUSTOM_A;
let activeCustomB = DEFAULT_CUSTOM_B;

export function setActivePalette(id: string, customA = activeCustomA, customB = activeCustomB): boolean {
  const nextId = id === CUSTOM_PALETTE_ID || PALETTES.some((palette) => palette.id === id) ? id : DEFAULT_PALETTE;
  const nextA = normalizeHex(customA, DEFAULT_CUSTOM_A);
  const nextB = normalizeHex(customB, DEFAULT_CUSTOM_B);
  if (nextId === activePaletteId && nextA === activeCustomA && nextB === activeCustomB) return false;
  activePaletteId = nextId;
  activeCustomA = nextA;
  activeCustomB = nextB;
  return true;
}

export function mamboColours(
  paletteId: string,
  theme: Theme = siteTheme.get(),
  customA: string = activeCustomA,
  customB: string = activeCustomB,
): MamboColours {
  if (paletteId === CUSTOM_PALETTE_ID) return customColours(customA, customB);
  return paletteById(paletteId)[theme];
}

export function mamboVariables(theme: Theme): Record<string, string> {
  const colours = mamboColours(activePaletteId, theme, activeCustomA, activeCustomB);
  return { '--mb-a': colours.a, '--mb-a-ink': colours.aInk, '--mb-b': colours.b, '--mb-b-ink': colours.bInk };
}

registerThemeExtension(mamboVariables);

export function paletteSwatch(palette: MamboPalette): string {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="7" width="15" height="22" rx="4" fill="${colours.a}"/><rect x="18" y="7" width="15" height="22" rx="4" fill="${colours.b}"/></svg>`;
}

export function customSwatch(a = activeCustomA, b = activeCustomB): string {
  const colours = customColours(a, b);
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="7" width="15" height="22" rx="4" fill="${colours.a}"/><rect x="18" y="7" width="15" height="22" rx="4" fill="${colours.b}"/></svg>`;
}
