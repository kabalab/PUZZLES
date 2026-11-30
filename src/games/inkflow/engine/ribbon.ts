/**
 * The links of a ribbon. A ribbon is an endless column of 6 x 6 boards. The bottom row of one
 * board is the top row of the next: the same ink in the same columns, so the shape visibly
 * flows from board to board. Which cells are inked in that shared row depends only on the
 * ribbon's seed and the board's position, which is why a ribbon can be rebuilt from its seed and
 * why any board of it can be made without making the ones before it.
 *
 * The links are kept simple on purpose, so that a puzzle always exists between any two of them:
 *   one ink   a run of one or two inked cells
 *   two inks  one cell of each ink, the first ink always on one side of the board and the second
 *             on the other with an empty column between, so the two shapes never need to cross
 */
import { mixSeed } from '../../../shared/hash';
import { Rng } from '../../../shared/rng';

/** The shared row after board k: per column 0 (empty), 1 (ink A) or 2 (ink B). */
export function portRow(ribbonSeed: number, k: number, inks: 1 | 2, n: number): number[] {
  const rng = new Rng(mixSeed('ribbon-port', ribbonSeed, k, inks));
  const row = new Array<number>(n).fill(0);
  if (inks === 1) {
    const len = rng.chance(0.4) ? 2 : 1;
    const start = rng.int(n - len + 1);
    for (let c = start; c < start + len; c++) row[c] = 1;
    return row;
  }
  // which side ink A lives on is fixed for the whole ribbon
  const flip = new Rng(mixSeed('ribbon-side', ribbonSeed)).chance(0.5);
  const half = Math.floor((n - 1) / 2);
  const a = rng.int(half); // 0 .. half-1: leaves the middle column free
  const b = n - 1 - rng.int(half);
  row[flip ? n - 1 - a : a] = 1;
  row[flip ? n - 1 - b : b] = 2;
  return row;
}
