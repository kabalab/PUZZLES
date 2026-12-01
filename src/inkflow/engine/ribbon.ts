/**
 * The links of a ribbon. A ribbon is an endless column of 6 x 6 boards. The bottom row of one
 * board is the top row of the next: the same ink in the same columns, so the shape visibly
 * flows from board to board. Which cells are inked in that shared row depends only on the
 * ribbon's seed and the board's position, which is why a ribbon can be rebuilt from its seed and
 * why any board of it can be made without making the ones before it.
 *
 * The links are kept simple on purpose, so that a puzzle always exists between any two of them:
 *   one ink   a run of one or two inked cells
 *   two inks  a run of one or two cells of each ink, the first ink always on one side of the other
 *             (so the two shapes never need to cross) but otherwise anywhere, with at least an empty column between them
 */
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';

/** The shared row after board k: per column 0 (empty), 1 (ink A) or 2 (ink B). */
export function portRow(ribbonSeed: number, boardIndex: number, inks: 1 | 2, size: number): number[] {
  const random = new SeededRandom(mixSeed('ribbon-port', ribbonSeed, boardIndex, inks));
  const row = new Array<number>(size).fill(0);
  if (inks === 1) {
    const runLength = random.chance(0.4) ? 2 : 1;
    const start = random.nextInt(size - runLength + 1);
    for (let col = start; col < start + runLength; col++) row[col] = 1;
    return row;
  }
  // Which ink is on the left is fixed for the whole ribbon (two shapes that run from the top of a
  // board to its bottom cannot swap sides inside it). Within that, the two strands can sit
  // anywhere, even right beside each other, so they wander and wind round each other.
  const mirrored = new SeededRandom(mixSeed('ribbon-side', ribbonSeed)).chance(0.5);
  // (there is always an empty cell between them in the shared row: two single cells side by side
  // there could only both reach the board through the cells next to them, which would make a block)
  const left = random.nextInt(size - 2); // 0 .. size-3
  const right = left + 2 + random.nextInt(size - 2 - left); // left+2 .. size-1
  // each strand is sometimes two cells wide, as long as it keeps off the other strand
  const leftWide = left + 2 < right && random.chance(0.3);
  const rightWide = right + 1 < size && random.chance(0.3);
  const columnsOf = (first: number, wide: boolean): number[] => (wide ? [first, first + 1] : [first]);
  const leftColumns = columnsOf(left, leftWide);
  const rightColumns = columnsOf(right, rightWide);
  for (const col of leftColumns) row[mirrored ? size - 1 - col : col] = 1;
  for (const col of rightColumns) row[mirrored ? size - 1 - col : col] = 2;
  return row;
}
