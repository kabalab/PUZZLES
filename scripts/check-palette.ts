/**
 * Prints a full accessibility report for the palette. The same thresholds are enforced as
 * automated tests in tests/palette.test.ts; this is the human-readable version.
 *
 *   npm run check:palette
 */
import { generatePuzzle } from '../src/games/kings/engine/generator';
import { DIFFICULTIES } from '../src/games/kings/engine/types';
import { contrast, deltaE2000, hexToRgb, simulate, VISIONS } from '../src/games/kings/theme/color';
import { assignColors, assignmentQuality, FILLS, PALETTE_NAMES } from '../src/games/kings/theme/palette';
import { KING_COLORS, SURFACES } from '../src/games/kings/theme/theme';

for (const theme of ['dark', 'light'] as const) {
  console.log(`\n==================== ${theme.toUpperCase()} THEME ====================`);
  console.log('colour    hex      vs background   king fill   king outline   best-of-two');
  const bg = hexToRgb(SURFACES[theme].bg);
  const { fill, outline } = KING_COLORS[theme];
  PALETTE_NAMES.forEach((name, i) => {
    const c = hexToRgb(FILLS[theme][i] as string);
    const cf = contrast(hexToRgb(fill), c);
    const co = contrast(hexToRgb(outline), c);
    console.log(
      `${name.padEnd(8)}  ${FILLS[theme][i]}  ${contrast(c, bg).toFixed(2).padStart(8)}:1   ${cf.toFixed(2).padStart(7)}:1   ${co.toFixed(2).padStart(9)}:1   ${Math.max(cf, co).toFixed(2).padStart(8)}:1`,
    );
  });

  for (const vision of VISIONS) {
    const seen = FILLS[theme].map((h) => simulate(hexToRgb(h), vision));
    const pairs: { d: number; label: string }[] = [];
    for (let i = 0; i < 10; i++) {
      for (let j = i + 1; j < 10; j++) {
        pairs.push({
          d: deltaE2000(seen[i] as [number, number, number], seen[j] as [number, number, number]),
          label: `${PALETTE_NAMES[i]}/${PALETTE_NAMES[j]}`,
        });
      }
    }
    pairs.sort((a, b) => a.d - b.d);
    console.log(
      `${vision.padEnd(7)} closest pairs (CIEDE2000): ` +
        pairs
          .slice(0, 4)
          .map((p) => `${p.label} ${p.d.toFixed(1)}`)
          .join(', '),
    );
  }
}

console.log('\n==================== COLOUR ASSIGNMENT ON REAL PUZZLES ====================');
for (const d of DIFFICULTIES) {
  const adj: number[] = [];
  const any: number[] = [];
  for (let i = 0; i < 40; i++) {
    const p = generatePuzzle({ difficulty: d, seed: 81_000 + i });
    const q = assignmentQuality(p.n, p.regions, assignColors(p.n, p.regions, i + 1));
    adj.push(q.minAdjacent);
    any.push(q.minAny);
  }
  const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(
    `${d.padEnd(7)} 40 boards: touching regions differ by min ${Math.min(...adj).toFixed(1)} (mean ${mean(adj).toFixed(1)}), ` +
      `any two regions by min ${Math.min(...any).toFixed(1)}  [CIEDE2000, worst case over both themes and all vision types]`,
  );
}
