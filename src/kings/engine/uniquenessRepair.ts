/**
 * Step 3 of generation: while a board has a second solution, recolour one cell to break it.
 */
import { orthNeighborTable } from './board';
import type { SeededRandom } from '../../common/utils/random';

/** Would region(cell) stay one connected piece, with at least `minSizeAfter` cells, without `cell`? */
function removalKeepsConnected(size: number, regions: readonly number[], cell: number, minSizeAfter: number): boolean {
  const region = regions[cell] as number;
  const neighbours = orthNeighborTable(size);
  let regionSize = 0;
  let start = -1;
  for (let i = 0; i < size * size; i++) {
    if (regions[i] === region) {
      regionSize++;
      if (i !== cell && start < 0) start = i;
    }
  }
  if (regionSize - 1 < minSizeAfter || start < 0) return false;
  const seen = new Uint8Array(size * size);
  seen[start] = 1;
  seen[cell] = 1;
  const stack = [start];
  let reached = 1;
  while (stack.length) {
    const current = stack.pop() as number;
    for (const neighbour of neighbours[current] as number[]) {
      if (!seen[neighbour] && regions[neighbour] === region) {
        seen[neighbour] = 1;
        reached++;
        stack.push(neighbour);
      }
    }
  }
  return reached === regionSize - 1;
}

/**
 * Kill the second solution `otherSolution` by moving one of its kings into a neighbouring region:
 * that region would then hold two of its kings, so it becomes invalid. The seeded kings
 * (`kingColumns`) are never moved, so the intended solution stays valid. Returns false if no
 * legal move exists.
 */
export function repairOnce(
  size: number,
  regions: number[],
  kingColumns: readonly number[],
  otherSolution: readonly number[],
  random: SeededRandom,
  minSize: number,
): boolean {
  const neighbours = orthNeighborTable(size);
  const isKing = new Uint8Array(size * size);
  for (let row = 0; row < size; row++) isKing[row * size + (kingColumns[row] as number)] = 1;

  const tryCells = (cells: number[]): boolean => {
    random.shuffle(cells);
    for (const cell of cells) {
      if (isKing[cell]) continue;
      const region = regions[cell] as number;
      const otherRegions = new Set<number>();
      for (const neighbour of neighbours[cell] as number[]) if (regions[neighbour] !== region) otherRegions.add(regions[neighbour] as number);
      if (otherRegions.size === 0) continue;
      if (!removalKeepsConnected(size, regions, cell, minSize)) continue;
      regions[cell] = random.pickOne(Array.from(otherRegions));
      return true;
    }
    return false;
  };

  const otherKings: number[] = [];
  for (let row = 0; row < size; row++) {
    if (otherSolution[row] !== kingColumns[row]) otherKings.push(row * size + (otherSolution[row] as number));
  }
  if (tryCells(otherKings)) return true;
  return tryCells(Array.from({ length: size * size }, (_, i) => i));
}
