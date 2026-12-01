/**
 * Region colours.
 *
 * Ten colours, one per colour FAMILY (no two blues, greens or purples), chosen by an
 * offline search to be as different from each other as possible for normal
 * vision and for protanopia, deuteranopia and tritanopia, while staying inside their family
 * and legible against the board. Dark and light themes have separately tuned values.
 *
 * Boards bigger than 10 x 10 have more than ten regions, so five more colours exist for them
 * (Green, Sky, Magenta, Olive, Indigo). They are searched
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
import { SeededRandom } from '../../common/utils/random';
import { deltaE2000, hexToRgb, simulate, VISIONS } from './colorMath';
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
  const distances = Array.from({ length: PALETTE_SIZE }, () => new Array<number>(PALETTE_SIZE).fill(Infinity));
  for (const theme of ['dark', 'light'] as const) {
    const rgbs = FILLS[theme].map(hexToRgb);
    for (const vision of VISIONS) {
      const seen = rgbs.map((colour) => simulate(colour, vision));
      for (let i = 0; i < PALETTE_SIZE; i++) {
        for (let j = i + 1; j < PALETTE_SIZE; j++) {
          const difference = deltaE2000(seen[i] as [number, number, number], seen[j] as [number, number, number]);
          distances[i]![j] = Math.min(distances[i]![j] as number, difference);
          distances[j]![i] = distances[i]![j] as number;
        }
      }
    }
  }
  cachedDistances = distances;
  return distances;
}

export interface AssignmentQuality {
  /** Smallest worst-case difference between two TOUCHING regions. */
  minAdjacent: number;
  /** Smallest worst-case difference between ANY two regions on the board. */
  minAny: number;
  meanAdjacent: number;
}

export function assignmentQuality(size: number, regions: readonly number[], palette: readonly number[]): AssignmentQuality {
  const adjacent = regionAdjacency(size, regions);
  const distances = paletteDistances();
  let minAdjacent = Infinity;
  let minAny = Infinity;
  let sum = 0;
  let edges = 0;
  for (let regionA = 0; regionA < size; regionA++) {
    for (let regionB = regionA + 1; regionB < size; regionB++) {
      const distance = (distances[palette[regionA] as number] as number[])[palette[regionB] as number] as number;
      minAny = Math.min(minAny, distance);
      if ((adjacent[regionA] as boolean[])[regionB]) {
        minAdjacent = Math.min(minAdjacent, distance);
        sum += distance;
        edges++;
      }
    }
  }
  return { minAdjacent, minAny, meanAdjacent: edges ? sum / edges : 0 };
}

const scoreOf = (quality: AssignmentQuality): number => 100 * quality.minAdjacent + 10 * quality.minAny + quality.meanAdjacent;

/**
 * Choose a distinct palette colour for every region. Hill-climbing from several random starts
 * (swap two regions' colours, or swap in an unused colour); of the near-best results one is
 * picked at random, so different levels do not all look alike. Deterministic for a seed.
 */
export function assignColors(size: number, regions: readonly number[], seed = 1): number[] {
  const random = new SeededRandom(seed);
  const results: { palette: number[]; score: number }[] = [];
  const restarts = 18;
  // the five extra colours are only drawn on when there are more than ten regions to colour
  const pool = size <= BASE_PALETTE_SIZE ? BASE_PALETTE_SIZE : PALETTE_SIZE;
  for (let restart = 0; restart < restarts; restart++) {
    const order = random.shuffle(Array.from({ length: pool }, (_, i) => i));
    const palette = order.slice(0, size);
    const unused = order.slice(size);
    let score = scoreOf(assignmentQuality(size, regions, palette));
    for (let step = 0; step < 400; step++) {
      let improved = false;
      for (let regionA = 0; regionA < size && !improved; regionA++) {
        for (let regionB = regionA + 1; regionB < size; regionB++) {
          [palette[regionA], palette[regionB]] = [palette[regionB] as number, palette[regionA] as number];
          const candidateScore = scoreOf(assignmentQuality(size, regions, palette));
          if (candidateScore > score + 1e-9) {
            score = candidateScore;
            improved = true;
            break;
          }
          [palette[regionA], palette[regionB]] = [palette[regionB] as number, palette[regionA] as number];
        }
        for (let unusedIndex = 0; unusedIndex < unused.length && !improved; unusedIndex++) {
          const old = palette[regionA] as number;
          palette[regionA] = unused[unusedIndex] as number;
          const candidateScore = scoreOf(assignmentQuality(size, regions, palette));
          if (candidateScore > score + 1e-9) {
            unused[unusedIndex] = old;
            score = candidateScore;
            improved = true;
          } else palette[regionA] = old;
        }
      }
      if (!improved) break;
    }
    results.push({ palette: palette.slice(), score });
  }
  const best = Math.max(...results.map((result) => result.score));
  // within ~18% of the best score still means touching regions differ by 17+ on the
  // CIEDE2000 scale (measured: tests/kings/palette.test.ts) in every vision type, and it gives each
  // level its own colour arrangement instead of one fixed "best" layout
  const near = results.filter((result) => result.score >= best * 0.82);
  return (random.pickOne(near) as { palette: number[] }).palette;
}
