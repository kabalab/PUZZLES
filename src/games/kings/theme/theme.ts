/**
 * Kings' own theme tokens: the crown colours and the ten region fills. The site-wide surface
 * colours live in src/shared/theme.ts; this module adds Kings' variables on top of them.
 */
import { registerThemeExtension, SURFACES, type Surfaces, type Theme } from '../../../shared/theme';
import { FILLS } from './palette';

export { SURFACES };
export type { Surfaces };

/**
 * The crown is drawn in two tones so it reads on every region colour: a fill and an outline of
 * opposite lightness. At least one of the two always contrasts strongly with the region
 * (verified for all ten colours in both themes by tests/palette.test.ts).
 */
export const KING_COLORS: Record<Theme, { fill: string; outline: string }> = {
  dark: { fill: '#FFFFFF', outline: '#10131A' },
  light: { fill: '#14161C', outline: '#FFFFFF' },
};

export function kingVariables(theme: Theme): Record<string, string> {
  const vars: Record<string, string> = {
    '--king-fill': KING_COLORS[theme].fill,
    '--king-outline': KING_COLORS[theme].outline,
  };
  FILLS[theme].forEach((hex, i) => (vars[`--r${i}`] = hex));
  return vars;
}

registerThemeExtension(kingVariables);
