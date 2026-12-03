import { registerThemeExtension, siteTheme, type Theme } from '../../common/ui/theme';

export interface AtomColours {
  atom: string;
  atomInk: string;
  bridge: string;
  bridgeHi: string;
}

export interface AtomsPalette {
  id: string;
  label: string;
  dark: AtomColours;
  light: AtomColours;
}

export const PALETTES: readonly AtomsPalette[] = [
  {
    id: 'cobalt',
    label: 'Cobalt',
    dark: { atom: '#6EB6FF', atomInk: '#0B1C2E', bridge: '#9AD0FF', bridgeHi: '#E6F4FF' },
    light: { atom: '#2F7FD1', atomInk: '#F4F9FF', bridge: '#1A5F9E', bridgeHi: '#7EB7E8' },
  },
  {
    id: 'plasma',
    label: 'Plasma',
    dark: { atom: '#FF8AD4', atomInk: '#2A1020', bridge: '#FFB8E4', bridgeHi: '#FFE6F5' },
    light: { atom: '#C94A95', atomInk: '#FFF5FA', bridge: '#9A2F6E', bridgeHi: '#E890C0' },
  },
  {
    id: 'ion',
    label: 'Ion',
    dark: { atom: '#5EE0B5', atomInk: '#0E2A22', bridge: '#9AF0D0', bridgeHi: '#E6FFF6' },
    light: { atom: '#1F9A6F', atomInk: '#F2FFF9', bridge: '#0F6E4D', bridgeHi: '#6FCBAA' },
  },
  {
    id: 'mono',
    label: 'Mono',
    dark: { atom: '#D7DCE2', atomInk: '#1C1F22', bridge: '#AEB6BF', bridgeHi: '#F0F2F4' },
    light: { atom: '#3A4048', atomInk: '#F4F6F7', bridge: '#5A626C', bridgeHi: '#9AA3AD' },
  },
];

export const DEFAULT_PALETTE = 'cobalt';

export const paletteById = (id: string): AtomsPalette => PALETTES.find((palette) => palette.id === id) ?? (PALETTES[0] as AtomsPalette);

export function atomColours(paletteId: string, theme: Theme = siteTheme.get()): AtomColours {
  return paletteById(paletteId)[theme];
}

let activePaletteId = DEFAULT_PALETTE;

export function setActivePalette(id: string): boolean {
  const next = paletteById(id).id;
  if (next === activePaletteId) return false;
  activePaletteId = next;
  return true;
}

export function atomVariables(theme: Theme): Record<string, string> {
  const colours = atomColours(activePaletteId, theme);
  return {
    '--at-atom': colours.atom,
    '--at-atom-ink': colours.atomInk,
    '--at-bridge': colours.bridge,
    '--at-bridge-hi': colours.bridgeHi,
  };
}

registerThemeExtension(atomVariables);

export function paletteSwatch(palette: AtomsPalette): string {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><circle cx="10" cy="18" r="6" fill="${colours.atom}"/><circle cx="26" cy="18" r="6" fill="${colours.atom}"/><path d="M16 18h4" stroke="${colours.bridge}" stroke-width="3" stroke-linecap="round"/></svg>`;
}
