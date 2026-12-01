/**
 * Exact solver used to certify puzzles.
 *
 * Structure exploited: with one king per row and per column a solution is a permutation of
 * the columns, and two kings can only touch when they sit in consecutive rows with columns
 * at most 1 apart. So the search goes row by row and only needs
 *   - a bitmask of used columns,
 *   - a bitmask of used regions,
 *   - the previous row's column (|col - prevCol| >= 2).
 * A region whose last row has been passed without receiving a king prunes the branch.
 * The search stops as soon as `limit` solutions are found, so "is it unique?" costs at most
 * the work to find two solutions or to exhaust the tree.
 */
export function findSolutions(size: number, regions: ArrayLike<number>, limit = 2): number[][] {
  // Above this size the row-by-row search can take seconds to prove a nearly unique board has
  // no second solution (measured: 15x15 about 8 s per candidate), so those boards use the
  // most-constrained-unit search instead. Up to 10x10 the row search is faster and stays as it
  // is, which also keeps every seeded puzzle of those sizes exactly as it was.
  return size > ROW_SEARCH_MAX ? findSolutionsMrv(size, regions, limit) : findSolutionsByRows(size, regions, limit);
}

/** The row-by-row search described above: exact for any size, fastest up to ROW_SEARCH_MAX. */
export function findSolutionsByRows(size: number, regions: ArrayLike<number>, limit = 2): number[][] {
  const solutions: number[][] = [];
  if (limit <= 0) return solutions;

  const allColumns = (1 << size) - 1;
  const regionOf = new Uint8Array(size * size);
  const lastRow = new Int8Array(size).fill(-1);
  for (let i = 0; i < size * size; i++) {
    const region = regions[i] as number;
    if (region < 0 || region >= size) return solutions; // malformed layout
    regionOf[i] = region;
    const row = (i / size) | 0;
    if (row > (lastRow[region] as number)) lastRow[region] = row;
  }
  const endMask = new Int32Array(size);
  for (let region = 0; region < size; region++) {
    const regionLastRow = lastRow[region] as number;
    if (regionLastRow < 0) return solutions; // a region that does not exist can never receive a king
    endMask[regionLastRow] = (endMask[regionLastRow] as number) | (1 << region);
  }

  const partial = new Array<number>(size).fill(-1);

  const placeRow = (row: number, columnsUsed: number, regionsUsed: number, prevCol: number): boolean => {
    if (row === size) {
      solutions.push(partial.slice());
      return solutions.length >= limit;
    }
    let available = allColumns & ~columnsUsed;
    if (prevCol >= 0) available &= ~((7 << prevCol) >> 1);
    const base = row * size;
    const end = endMask[row] as number;
    while (available) {
      const bit = available & -available;
      available ^= bit;
      const col = 31 - Math.clz32(bit);
      const regionBit = 1 << (regionOf[base + col] as number);
      if (regionsUsed & regionBit) continue;
      const usedRegions = regionsUsed | regionBit;
      if (end & ~usedRegions) continue; // some region ends on this row without a king
      partial[row] = col;
      if (placeRow(row + 1, columnsUsed | bit, usedRegions, col)) return true;
    }
    return false;
  };

  placeRow(0, 0, 0, -1);
  return solutions;
}

/** Boards up to this size use the row-by-row search; larger ones use findSolutionsMrv. */
export const ROW_SEARCH_MAX = 10;

/**
 * The same answer as the row search, found by branching on whichever row, column or region
 * has the fewest cells left that could still hold its king (so forced kings are taken at
 * once, and a unit with no cell left ends the branch). Placing a king closes its row, column,
 * region and the cells touching it. State is copied per depth, so there is nothing to undo.
 * Solutions are returned in the same shape: the king's column for every row.
 */
export function findSolutionsMrv(size: number, regions: ArrayLike<number>, limit = 2): number[][] {
  return searchMrv(size, regions, limit, null).solutions;
}

/** An allowance of search steps that several searches can draw on. */
export interface SearchBudget {
  left: number;
}

/**
 * findSolutions with an effort limit, for the generator. A big board whose uniqueness is hard
 * to settle is not worth settling (a fresh random board is far cheaper), so once the shared
 * `budget` runs out the search stops and says it is not `complete`. Up to ROW_SEARCH_MAX it
 * is always complete: those searches are cheap and unlimited.
 */
export function searchSolutions(
  size: number,
  regions: ArrayLike<number>,
  limit: number,
  budget?: SearchBudget,
): { solutions: number[][]; complete: boolean } {
  if (size <= ROW_SEARCH_MAX || !budget) return { solutions: findSolutions(size, regions, limit), complete: true };
  return searchMrv(size, regions, limit, budget);
}

function searchMrv(
  size: number,
  regions: ArrayLike<number>,
  limit: number,
  budget: SearchBudget | null,
): { solutions: number[][]; complete: boolean } {
  const solutions: number[][] = [];
  if (limit <= 0) return { solutions, complete: true };
  let aborted = false;
  const cellCount = size * size;
  const unitCount = 3 * size;
  const regionOf = new Uint8Array(cellCount);
  const regionCells: number[][] = Array.from({ length: size }, () => []);
  for (let i = 0; i < cellCount; i++) {
    const region = regions[i] as number;
    if (!(region >= 0 && region < size)) return { solutions, complete: true }; // malformed layout
    regionOf[i] = region;
    (regionCells[region] as number[]).push(i);
  }
  for (let region = 0; region < size; region++) {
    if ((regionCells[region] as number[]).length === 0) return { solutions, complete: true }; // that region can never get a king
  }

  // unit ids: rows 0..n-1, columns n..2n-1, regions 2n..3n-1
  const openAt = Array.from({ length: size + 1 }, () => new Uint8Array(cellCount));
  const countAt = Array.from({ length: size + 1 }, () => new Int16Array(unitCount));
  const doneAt = Array.from({ length: size + 1 }, () => new Uint8Array(unitCount));
  (openAt[0] as Uint8Array).fill(1);
  const initialCount = countAt[0] as Int16Array;
  for (let index = 0; index < size; index++) {
    initialCount[index] = size;
    initialCount[size + index] = size;
    initialCount[2 * size + index] = (regionCells[index] as number[]).length;
  }
  const placed = new Int32Array(size);

  const close = (open: Uint8Array, count: Int16Array, cell: number): void => {
    if (!open[cell]) return;
    open[cell] = 0;
    count[(cell / size) | 0]!--;
    count[size + (cell % size)]!--;
    count[2 * size + (regionOf[cell] as number)]!--;
  };

  const branch = (depth: number): boolean => {
    if (budget && --budget.left < 0) {
      aborted = true;
      return true; // unwind: the allowance is spent
    }
    const open = openAt[depth] as Uint8Array;
    const count = countAt[depth] as Int16Array;
    const done = doneAt[depth] as Uint8Array;
    if (depth === size) {
      const solution = new Array<number>(size);
      for (let index = 0; index < size; index++) {
        const cell = placed[index] as number;
        solution[(cell / size) | 0] = cell % size;
      }
      solutions.push(solution);
      return solutions.length >= limit;
    }
    // the unit that still needs a king and has the fewest cells that could hold it
    let best = -1;
    let bestCount = 1 << 20;
    for (let unit = 0; unit < unitCount; unit++) {
      if (done[unit]) continue;
      const openCount = count[unit] as number;
      if (openCount === 0) return false; // a unit with nowhere left for its king
      if (openCount < bestCount) {
        bestCount = openCount;
        best = unit;
        if (openCount === 1) break;
      }
    }
    const nextOpen = openAt[depth + 1] as Uint8Array;
    const nextCount = countAt[depth + 1] as Int16Array;
    const nextDone = doneAt[depth + 1] as Uint8Array;
    const isRow = best < size;
    const isCol = best >= size && best < 2 * size;
    const list = !isRow && !isCol ? (regionCells[best - 2 * size] as number[]) : null;
    for (let index = 0; index < (list ? list.length : size); index++) {
      const cell = list ? (list[index] as number) : isRow ? best * size + index : index * size + (best - size);
      if (!open[cell]) continue;
      nextOpen.set(open);
      nextCount.set(count);
      nextDone.set(done);
      const row = (cell / size) | 0;
      const col = cell % size;
      const region = regionOf[cell] as number;
      nextDone[row] = 1;
      nextDone[size + col] = 1;
      nextDone[2 * size + region] = 1;
      for (let j = 0; j < size; j++) {
        close(nextOpen, nextCount, row * size + j);
        close(nextOpen, nextCount, j * size + col);
      }
      for (const regionCell of regionCells[region] as number[]) close(nextOpen, nextCount, regionCell);
      for (let rowStep = -1; rowStep <= 1; rowStep++) {
        const neighbourRow = row + rowStep;
        if (neighbourRow < 0 || neighbourRow >= size) continue;
        for (let colStep = -1; colStep <= 1; colStep++) {
          const neighbourCol = col + colStep;
          if (neighbourCol >= 0 && neighbourCol < size) close(nextOpen, nextCount, neighbourRow * size + neighbourCol);
        }
      }
      placed[depth] = cell;
      if (branch(depth + 1)) return true;
    }
    return false;
  };
  branch(0);
  return { solutions, complete: !aborted };
}

export function countSolutions(size: number, regions: ArrayLike<number>, limit = 2): number {
  return findSolutions(size, regions, limit).length;
}

export function hasUniqueSolution(size: number, regions: ArrayLike<number>): boolean {
  return countSolutions(size, regions, 2) === 1;
}
