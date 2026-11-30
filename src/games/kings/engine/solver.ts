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
export function findSolutions(n: number, regions: ArrayLike<number>, limit = 2): number[][] {
  // Above this size the row-by-row search can take seconds to prove a nearly unique board has
  // no second solution (measured: 15x15 about 8 s per candidate), so those boards use the
  // most-constrained-unit search instead. Up to 10x10 the row search is faster and stays as it
  // is, which also keeps every seeded puzzle of those sizes exactly as it was.
  return n > ROW_SEARCH_MAX ? findSolutionsMrv(n, regions, limit) : findSolutionsByRows(n, regions, limit);
}

/** The row-by-row search described above: exact for any size, fastest up to ROW_SEARCH_MAX. */
export function findSolutionsByRows(n: number, regions: ArrayLike<number>, limit = 2): number[][] {
  const out: number[][] = [];
  if (limit <= 0) return out;

  const full = (1 << n) - 1;
  const reg = new Uint8Array(n * n);
  const lastRow = new Int8Array(n).fill(-1);
  for (let i = 0; i < n * n; i++) {
    const g = regions[i] as number;
    if (g < 0 || g >= n) return out; // malformed layout
    reg[i] = g;
    const r = (i / n) | 0;
    if (r > (lastRow[g] as number)) lastRow[g] = r;
  }
  const endMask = new Int32Array(n);
  for (let g = 0; g < n; g++) {
    const lr = lastRow[g] as number;
    if (lr < 0) return out; // a region that does not exist can never receive a king
    endMask[lr] = (endMask[lr] as number) | (1 << g);
  }

  const cur = new Array<number>(n).fill(-1);

  const dfs = (r: number, colUsed: number, regUsed: number, prevCol: number): boolean => {
    if (r === n) {
      out.push(cur.slice());
      return out.length >= limit;
    }
    let avail = full & ~colUsed;
    if (prevCol >= 0) avail &= ~((7 << prevCol) >> 1);
    const base = r * n;
    const end = endMask[r] as number;
    while (avail) {
      const bit = avail & -avail;
      avail ^= bit;
      const c = 31 - Math.clz32(bit);
      const gbit = 1 << (reg[base + c] as number);
      if (regUsed & gbit) continue;
      const newReg = regUsed | gbit;
      if (end & ~newReg) continue; // some region ends on this row without a king
      cur[r] = c;
      if (dfs(r + 1, colUsed | bit, newReg, c)) return true;
    }
    return false;
  };

  dfs(0, 0, 0, -1);
  return out;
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
export function findSolutionsMrv(n: number, regions: ArrayLike<number>, limit = 2): number[][] {
  return searchMrv(n, regions, limit, null).solutions;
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
  n: number,
  regions: ArrayLike<number>,
  limit: number,
  budget?: SearchBudget,
): { solutions: number[][]; complete: boolean } {
  if (n <= ROW_SEARCH_MAX || !budget) return { solutions: findSolutions(n, regions, limit), complete: true };
  return searchMrv(n, regions, limit, budget);
}

function searchMrv(
  n: number,
  regions: ArrayLike<number>,
  limit: number,
  budget: SearchBudget | null,
): { solutions: number[][]; complete: boolean } {
  const out: number[][] = [];
  if (limit <= 0) return { solutions: out, complete: true };
  let aborted = false;
  const cells = n * n;
  const units = 3 * n;
  const reg = new Uint8Array(cells);
  const regionCells: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < cells; i++) {
    const g = regions[i] as number;
    if (!(g >= 0 && g < n)) return { solutions: out, complete: true }; // malformed layout
    reg[i] = g;
    (regionCells[g] as number[]).push(i);
  }
  for (let g = 0; g < n; g++) {
    if ((regionCells[g] as number[]).length === 0) return { solutions: out, complete: true }; // that region can never get a king
  }

  // unit ids: rows 0..n-1, columns n..2n-1, regions 2n..3n-1
  const openAt = Array.from({ length: n + 1 }, () => new Uint8Array(cells));
  const countAt = Array.from({ length: n + 1 }, () => new Int16Array(units));
  const doneAt = Array.from({ length: n + 1 }, () => new Uint8Array(units));
  (openAt[0] as Uint8Array).fill(1);
  const count0 = countAt[0] as Int16Array;
  for (let k = 0; k < n; k++) {
    count0[k] = n;
    count0[n + k] = n;
    count0[2 * n + k] = (regionCells[k] as number[]).length;
  }
  const placed = new Int32Array(n);

  const close = (open: Uint8Array, count: Int16Array, x: number): void => {
    if (!open[x]) return;
    open[x] = 0;
    count[(x / n) | 0]!--;
    count[n + (x % n)]!--;
    count[2 * n + (reg[x] as number)]!--;
  };

  const dfs = (depth: number): boolean => {
    if (budget && --budget.left < 0) {
      aborted = true;
      return true; // unwind: the allowance is spent
    }
    const open = openAt[depth] as Uint8Array;
    const count = countAt[depth] as Int16Array;
    const done = doneAt[depth] as Uint8Array;
    if (depth === n) {
      const sol = new Array<number>(n);
      for (let k = 0; k < n; k++) {
        const cell = placed[k] as number;
        sol[(cell / n) | 0] = cell % n;
      }
      out.push(sol);
      return out.length >= limit;
    }
    // the unit that still needs a king and has the fewest cells that could hold it
    let best = -1;
    let bestCount = 1 << 20;
    for (let u = 0; u < units; u++) {
      if (done[u]) continue;
      const c = count[u] as number;
      if (c === 0) return false; // a unit with nowhere left for its king
      if (c < bestCount) {
        bestCount = c;
        best = u;
        if (c === 1) break;
      }
    }
    const nextOpen = openAt[depth + 1] as Uint8Array;
    const nextCount = countAt[depth + 1] as Int16Array;
    const nextDone = doneAt[depth + 1] as Uint8Array;
    const row = best < n;
    const col = best >= n && best < 2 * n;
    const list = !row && !col ? (regionCells[best - 2 * n] as number[]) : null;
    for (let k = 0; k < (list ? list.length : n); k++) {
      const cell = list ? (list[k] as number) : row ? best * n + k : k * n + (best - n);
      if (!open[cell]) continue;
      nextOpen.set(open);
      nextCount.set(count);
      nextDone.set(done);
      const r = (cell / n) | 0;
      const c = cell % n;
      const g = reg[cell] as number;
      nextDone[r] = 1;
      nextDone[n + c] = 1;
      nextDone[2 * n + g] = 1;
      for (let j = 0; j < n; j++) {
        close(nextOpen, nextCount, r * n + j);
        close(nextOpen, nextCount, j * n + c);
      }
      for (const y of regionCells[g] as number[]) close(nextOpen, nextCount, y);
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= n) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          if (cc >= 0 && cc < n) close(nextOpen, nextCount, rr * n + cc);
        }
      }
      placed[depth] = cell;
      if (dfs(depth + 1)) return true;
    }
    return false;
  };
  dfs(0);
  return { solutions: out, complete: !aborted };
}

export function countSolutions(n: number, regions: ArrayLike<number>, limit = 2): number {
  return findSolutions(n, regions, limit).length;
}

export function hasUniqueSolution(n: number, regions: ArrayLike<number>): boolean {
  return countSolutions(n, regions, 2) === 1;
}
