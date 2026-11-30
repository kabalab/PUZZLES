/**
 * Region colours.
 *
 * Ten colours, one per colour FAMILY (no two blues, greens or purples), chosen by
 * scripts/optimize-palette.ts to be as different from each other as possible for normal
 * vision and for protanopia, deuteranopia and tritanopia, while staying inside their family
 * and legible against the board. Dark and light themes have separately tuned values.
 *
 * Boards bigger than 10 x 10 have more than ten regions, so five more colours exist for them
 * (Green, Sky, Magenta, Olive, Indigo; scripts/optimize-palette-extra.ts). They are searched
 * the same way but there is less room left in colour space, so they are a little closer to the
 * others than the original ten are to each other (worst colour-blind pair about 6, against
 * about 10). That is why boards up to 10 x 10 never use them, and why a board always has
 * thick borders between regions as well: colour is never the only thing that separates two.
 *
 * Because an N x N board only uses N of the colours, and only neighbouring regions have to
 * be told apart at a glance, assignColors() picks the colours and the arrangement that make
 * touching regions as distinguishable as possible.
 */
import { regionAdjacency } from '../engine/board';
import { Rng } from '../../../shared/rng';
import { deltaE2000, hexToRgb, simulate, VISIONS } from './color';
import { PALETTE_SIZE, type Theme } from '../state/types';

/** The original colours, enough for every board up to 10 x 10. */
export const BASE_PALETTE_SIZE = 10;

export const PALETTE_NAMES = [
  'Red', 'Orange', 'Yellow', 'Lime', 'Teal', 'Blue', 'Violet', 'Pink', 'Brown', 'Gray',
  'Green', 'Sky', 'Magenta', 'Olive', 'Indigo',
] as const;

export const FILLS: Record<Theme, readonly string[]> = {
  dark: [
    '#C44D56', '#E08800', '#F7E057', '#83C37C', '#0A919C', '#0160A5', '#9171FF', '#F09FD9', '#76501B', '#A9A39E',
    '#0DA985', '#33DCFF', '#A31898', '#897401', '#5348DF',
  ],
  light: [
    '#F46A6D', '#FEA34E', '#FDE748', '#ADF0A5', '#61BCBD', '#98B4FE', '#B270DD', '#F7BCE6', '#9B693C', '#CECAC3',
    '#5DAB7F', '#89E8FF', '#E086D5', '#AD8A23', '#7061E9',
  ],
};

export function regionName(paletteIndex: number): string {
  return PALETTE_NAMES[paletteIndex] ?? `Colour ${paletteIndex + 1}`;
}

let cachedDistances: number[][] | null = null;

/**
 * distance[i][j]: the WORST (smallest) CIEDE2000 difference between palette colours i and j,
 * over both themes and over normal vision plus the three colour-blindness simulations.
 */
export function paletteDistances(): number[][] {
  if (cachedDistances) return cachedDistances;
  const d = Array.from({ length: PALETTE_SIZE }, () => new Array<number>(PALETTE_SIZE).fill(Infinity));
  for (const theme of ['dark', 'light'] as const) {
    const rgbs = FILLS[theme].map(hexToRgb);
    for (const vision of VISIONS) {
      const seen = rgbs.map((c) => simulate(c, vision));
      for (let i = 0; i < PALETTE_SIZE; i++) {
        for (let j = i + 1; j < PALETTE_SIZE; j++) {
          const v = deltaE2000(seen[i] as [number, number, number], seen[j] as [number, number, number]);
          d[i]![j] = Math.min(d[i]![j] as number, v);
          d[j]![i] = d[i]![j] as number;
        }
      }
    }
  }
  cachedDistances = d;
  return d;
}

export interface AssignmentQuality {
  /** Smallest worst-case difference between two TOUCHING regions. */
  minAdjacent: number;
  /** Smallest worst-case difference between ANY two regions on the board. */
  minAny: number;
  meanAdjacent: number;
}

export function assignmentQuality(n: number, regions: readonly number[], palette: readonly number[]): AssignmentQuality {
  const adj = regionAdjacency(n, regions);
  const dist = paletteDistances();
  let minAdjacent = Infinity;
  let minAny = Infinity;
  let sum = 0;
  let edges = 0;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      const d = (dist[palette[a] as number] as number[])[palette[b] as number] as number;
      minAny = Math.min(minAny, d);
      if ((adj[a] as boolean[])[b]) {
        minAdjacent = Math.min(minAdjacent, d);
        sum += d;
        edges++;
      }
    }
  }
  return { minAdjacent, minAny, meanAdjacent: edges ? sum / edges : 0 };
}

const scoreOf = (q: AssignmentQuality): number => 100 * q.minAdjacent + 10 * q.minAny + q.meanAdjacent;

/**
 * Choose a distinct palette colour for every region. Hill-climbing from several random starts
 * (swap two regions' colours, or swap in an unused colour); of the near-best results one is
 * picked at random, so different levels do not all look alike. Deterministic for a seed.
 */
export function assignColors(n: number, regions: readonly number[], seed = 1): number[] {
  const rng = new Rng(seed);
  const results: { palette: number[]; score: number }[] = [];
  const restarts = 18;
  // the five extra colours are only drawn on when there are more than ten regions to colour
  const pool = n <= BASE_PALETTE_SIZE ? BASE_PALETTE_SIZE : PALETTE_SIZE;
  for (let r = 0; r < restarts; r++) {
    const order = rng.shuffle(Array.from({ length: pool }, (_, i) => i));
    const palette = order.slice(0, n);
    const unused = order.slice(n);
    let score = scoreOf(assignmentQuality(n, regions, palette));
    for (let step = 0; step < 400; step++) {
      let improved = false;
      for (let a = 0; a < n && !improved; a++) {
        for (let b = a + 1; b < n; b++) {
          [palette[a], palette[b]] = [palette[b] as number, palette[a] as number];
          const s = scoreOf(assignmentQuality(n, regions, palette));
          if (s > score + 1e-9) {
            score = s;
            improved = true;
            break;
          }
          [palette[a], palette[b]] = [palette[b] as number, palette[a] as number];
        }
        for (let u = 0; u < unused.length && !improved; u++) {
          const old = palette[a] as number;
          palette[a] = unused[u] as number;
          const s = scoreOf(assignmentQuality(n, regions, palette));
          if (s > score + 1e-9) {
            unused[u] = old;
            score = s;
            improved = true;
          } else palette[a] = old;
        }
      }
      if (!improved) break;
    }
    results.push({ palette: palette.slice(), score });
  }
  const best = Math.max(...results.map((x) => x.score));
  // within ~18% of the best score still means touching regions differ by 17+ on the
  // CIEDE2000 scale (measured: tests/palette.test.ts) in every vision type, and it gives each
  // level its own colour arrangement instead of one fixed "best" layout
  const near = results.filter((x) => x.score >= best * 0.82);
  return (rng.pick(near) as { palette: number[] }).palette;
}
