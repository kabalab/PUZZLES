import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/shared/rng';
import { canonicalLayoutKey, findConflicts, isSolved, regionsConnected, touching } from '../../src/games/kings/engine/board';
import {
  countSolutions,
  findSolutions,
  findSolutionsByRows,
  findSolutionsMrv,
  hasUniqueSolution,
  ROW_SEARCH_MAX,
  searchSolutions,
} from '../../src/games/kings/engine/solver';
import { bruteForceSolutions, satisfiesAllRules } from './helpers/bruteforce';

/** Hertzsprung's problem, OEIS A002464: permutations with no two kings touching. */
const HERTZSPRUNG: Record<number, number> = { 4: 2, 5: 14, 6: 90, 7: 646, 8: 5242, 9: 47622, 10: 479306 };

/** regions[r][c] = r makes the region rule vacuous, leaving only the no-touch rule. */
const rowRegions = (n: number): number[] => Array.from({ length: n * n }, (_, i) => Math.floor(i / n));

/** Random layout that is guaranteed to contain a solution (seeded from a random valid permutation). */
function randomSeededLayout(n: number, rng: Rng): number[] {
  // random non-touching permutation by naive retry (fine for the test sizes)
  let perm: number[] = [];
  for (;;) {
    perm = rng.shuffle(Array.from({ length: n }, (_, i) => i));
    let ok = true;
    for (let r = 0; r + 1 < n; r++) if (Math.abs((perm[r] as number) - (perm[r + 1] as number)) < 2) ok = false;
    if (ok) break;
  }
  const regions = Array.from({ length: n * n }, () => rng.int(n));
  for (let r = 0; r < n; r++) regions[r * n + (perm[r] as number)] = r; // king r seeds region r
  return regions;
}

/** Random layout with no guarantee of any solution (every region still appears). */
function randomLayout(n: number, rng: Rng): number[] {
  const regions = Array.from({ length: n * n }, () => rng.int(n));
  const cells = rng.shuffle(Array.from({ length: n * n }, (_, i) => i));
  for (let g = 0; g < n; g++) regions[cells[g] as number] = g;
  return regions;
}

describe('exact solver', () => {
  it('reproduces the known Hertzsprung counts (no-touch permutations)', () => {
    for (const n of [4, 5, 6, 7, 8, 9, 10]) {
      expect(findSolutions(n, rowRegions(n), 1e9).length, `n=${n}`).toBe(HERTZSPRUNG[n]);
    }
  });

  it('agrees with the independent brute force on the Hertzsprung counts', () => {
    for (const n of [4, 5, 6, 7, 8, 9]) {
      expect(bruteForceSolutions(n, rowRegions(n)).length, `n=${n}`).toBe(HERTZSPRUNG[n]);
    }
  });

  it('matches the brute force on thousands of random boards (seeded and unseeded)', () => {
    const rng = new Rng(12345);
    let boards = 0;
    let withSolutions = 0;
    let unique = 0;
    for (let iter = 0; iter < 1500; iter++) {
      const n = 5 + (iter % 4); // 5..8
      const layout = iter % 3 === 0 ? randomLayout(n, rng) : randomSeededLayout(n, rng);
      const fast = findSolutions(n, layout, 1e9);
      const slow = bruteForceSolutions(n, layout);
      const key = (list: number[][]): string[] => list.map((s) => s.join(',')).sort();
      expect(key(fast), `board ${iter}`).toEqual(key(slow));
      boards++;
      if (fast.length > 0) withSolutions++;
      if (fast.length === 1) unique++;
      for (const s of fast) expect(satisfiesAllRules(n, layout, s)).toBe(true);
    }
    // sanity: the sample must actually exercise zero, one and many solutions
    expect(boards).toBe(1500);
    expect(withSolutions).toBeGreaterThan(300);
    expect(unique).toBeGreaterThan(20);
  });

  it('cross-checks larger boards (9 and 10) on a smaller sample', () => {
    const rng = new Rng(777);
    for (let iter = 0; iter < 25; iter++) {
      const n = 9 + (iter % 2);
      const layout = randomSeededLayout(n, rng);
      const fast = findSolutions(n, layout, 1e9);
      const slow = bruteForceSolutions(n, layout);
      expect(fast.length).toBe(slow.length);
      expect(fast.map((s) => s.join(',')).sort()).toEqual(slow.map((s) => s.join(',')).sort());
    }
  });

  it('respects the solution limit', () => {
    const n = 8;
    const layout = rowRegions(n); // 5242 solutions
    expect(countSolutions(n, layout, 1)).toBe(1);
    expect(countSolutions(n, layout, 2)).toBe(2);
    expect(countSolutions(n, layout, 50)).toBe(50);
    expect(hasUniqueSolution(n, layout)).toBe(false);
  });

  it('rejects malformed layouts instead of crashing', () => {
    const n = 6;
    const missingRegion = Array.from({ length: n * n }, () => 0);
    expect(findSolutions(n, missingRegion, 2)).toEqual([]);
    const outOfRange = rowRegions(n);
    outOfRange[3] = 99;
    expect(findSolutions(n, outOfRange, 2)).toEqual([]);
  });
});

/** The solutions of a search as a sorted list of strings, for comparing two searches. */
const key = (list: number[][]): string[] => list.map((s) => s.join(',')).sort();

describe('exact solver for big boards (the most-constrained-unit search)', () => {
  it('is used above 10 x 10 and the row search up to it', () => {
    expect(ROW_SEARCH_MAX).toBe(10);
    const rng = new Rng(5);
    for (const n of [8, 11]) {
      const layout = randomSeededLayout(n, rng);
      const expected = n > ROW_SEARCH_MAX ? findSolutionsMrv(n, layout, 1e9) : findSolutionsByRows(n, layout, 1e9);
      expect(key(findSolutions(n, layout, 1e9))).toEqual(key(expected));
    }
  });

  it('reproduces the Hertzsprung counts, like the row search does', () => {
    for (const n of [4, 5, 6, 7, 8, 9]) {
      expect(findSolutionsMrv(n, rowRegions(n), 1e9).length, `n=${n}`).toBe(HERTZSPRUNG[n]);
    }
  });

  it('matches the independent brute force on every solution of 1,200 random boards', () => {
    const rng = new Rng(2468);
    let withSolutions = 0;
    let unique = 0;
    for (let iter = 0; iter < 1200; iter++) {
      const n = 4 + (iter % 5); // 4..8
      const layout = iter % 3 === 0 ? randomLayout(n, rng) : randomSeededLayout(n, rng);
      const fast = findSolutionsMrv(n, layout, 1e9);
      expect(key(fast), `board ${iter}`).toEqual(key(bruteForceSolutions(n, layout)));
      if (fast.length > 0) withSolutions++;
      if (fast.length === 1) unique++;
      for (const s of fast) expect(satisfiesAllRules(n, layout, s)).toBe(true);
    }
    expect(withSolutions).toBeGreaterThan(250);
    expect(unique).toBeGreaterThan(15);
  });

  it('agrees with the row search on every solution of boards from 9 x 9 to 12 x 12', () => {
    const rng = new Rng(97531);
    let compared = 0;
    for (let iter = 0; iter < 60; iter++) {
      const n = 9 + (iter % 4); // 9..12
      const layout = randomSeededLayout(n, rng);
      expect(key(findSolutionsMrv(n, layout, 1e9)), `board ${iter} (${n}x${n})`).toEqual(key(findSolutionsByRows(n, layout, 1e9)));
      compared++;
    }
    expect(compared).toBe(60);
  });

  it('respects the solution limit and rejects malformed layouts', () => {
    const n = 8;
    expect(findSolutionsMrv(n, rowRegions(n), 1).length).toBe(1);
    expect(findSolutionsMrv(n, rowRegions(n), 2).length).toBe(2);
    expect(findSolutionsMrv(n, rowRegions(n), 50).length).toBe(50);
    expect(findSolutionsMrv(n, rowRegions(n), 0)).toEqual([]);
    expect(findSolutionsMrv(6, Array.from({ length: 36 }, () => 0), 2)).toEqual([]); // regions missing
    const outOfRange = rowRegions(6);
    outOfRange[3] = 99;
    expect(findSolutionsMrv(6, outOfRange, 2)).toEqual([]);
  });

  it('works at 15 x 15, where the row search could not (a layout with the known solution)', () => {
    const rng = new Rng(15);
    const n = 15;
    const layout = randomSeededLayout(n, rng);
    const found = findSolutionsMrv(n, layout, 2);
    expect(found.length).toBeGreaterThan(0);
    for (const s of found) expect(satisfiesAllRules(n, layout, s)).toBe(true);
  });
});

describe('search budget (how much work a candidate board may cost)', () => {
  it('a spent budget stops a search and says so; an ample one changes nothing', () => {
    const n = 12;
    const layout = rowRegions(n); // an enormous number of solutions: only the limit stops it
    const starved = searchSolutions(n, layout, 1e9, { left: 50 });
    expect(starved.complete).toBe(false);
    const ample = searchSolutions(n, layout, 3, { left: 1_000_000 });
    expect(ample.complete).toBe(true);
    expect(ample.solutions.length).toBe(3);
    expect(key(ample.solutions)).toEqual(key(findSolutionsMrv(n, layout, 3)));
  });

  it('the allowance is shared by several searches, and is used up as they go', () => {
    const n = 11;
    const rng = new Rng(8);
    const layout = randomSeededLayout(n, rng);
    const budget = { left: 400 };
    const first = searchSolutions(n, layout, 2, budget);
    const afterFirst = budget.left;
    expect(afterFirst).toBeLessThan(400);
    expect(first.complete || afterFirst < 0).toBe(true);
    searchSolutions(n, layout, 2, budget);
    expect(budget.left).toBeLessThan(afterFirst);
  });

  it('up to 10 x 10 the search is unlimited whatever the budget says', () => {
    const layout = randomSeededLayout(8, new Rng(3));
    const out = searchSolutions(8, layout, 2, { left: 0 });
    expect(out.complete).toBe(true);
    expect(key(out.solutions)).toEqual(key(findSolutions(8, layout, 2)));
  });

  it('a search that finds its solutions before the budget runs out is complete', () => {
    const n = 11;
    const layout = randomSeededLayout(n, new Rng(21));
    const out = searchSolutions(n, layout, 1, { left: 100_000 });
    expect(out.complete).toBe(true);
    expect(out.solutions.length).toBe(1);
  });
});

describe('board helpers', () => {
  it('touching covers all eight neighbours and nothing else', () => {
    const n = 6;
    const centre = 2 * n + 2;
    const touched: number[] = [];
    for (let i = 0; i < n * n; i++) if (touching(n, centre, i)) touched.push(i);
    expect(touched.sort((a, b) => a - b)).toEqual([7, 8, 9, 13, 15, 19, 20, 21]);
    expect(touching(n, centre, centre)).toBe(false);
  });

  it('findConflicts reports row, column, region and touch violations', () => {
    const n = 5;
    const regions = Array.from({ length: n * n }, (_, i) => Math.floor(i / n)); // region = row
    // (0,0) and (1,2) are two columns apart: no conflict at all
    expect(findConflicts(n, regions, [0, 7])).toEqual([]);
    // (0,0) and (1,1) touch diagonally
    expect(findConflicts(n, regions, [0, 6]).map((c) => c.kind)).toEqual(['touch']);
    // (0,0) and (2,0) share a column
    expect(findConflicts(n, regions, [0, 10]).map((c) => c.kind)).toEqual(['col']);
    // (0,0) and (0,3) share a row (and, with region = row, a region)
    expect(findConflicts(n, regions, [0, 3]).map((c) => c.kind).sort()).toEqual(['region', 'row']);
  });

  it('isSolved needs all n kings and no conflicts', () => {
    const n = 5;
    const layout = rowRegions(n);
    const sol = findSolutions(n, layout, 1)[0] as number[];
    const cells = sol.map((c, r) => r * n + c);
    expect(isSolved(n, layout, cells)).toBe(true);
    expect(isSolved(n, layout, cells.slice(1))).toBe(false);
  });

  it('regionsConnected detects split regions and missing regions', () => {
    const n = 4;
    const ok = [0, 0, 1, 1, 0, 0, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3];
    expect(regionsConnected(n, ok)).toBe(true);
    const split = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 3, 3, 2, 2, 3, 3]; // 0 and 1 are columns apart: each connected? 0 col0, 1 col1, 0 col2 -> split
    expect(regionsConnected(n, split)).toBe(false);
    const missing = ok.slice();
    missing[0] = 1;
    missing[1] = 1;
    missing[4] = 1;
    missing[5] = 1; // region 0 vanishes
    expect(regionsConnected(n, missing)).toBe(false);
  });

  it('canonical layout key ignores rotation, reflection and region numbering', () => {
    const n = 4;
    const a = [0, 0, 1, 1, 0, 2, 2, 1, 3, 2, 2, 1, 3, 3, 3, 1];
    const rotate = (src: number[]): number[] => {
      const out = new Array<number>(n * n);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out[c * n + (n - 1 - r)] = src[r * n + c] as number;
      return out;
    };
    const relabel = (src: number[]): number[] => src.map((v) => (v + 2) % 4);
    const mirror = (src: number[]): number[] => src.map((_, i) => src[Math.floor(i / n) * n + (n - 1 - (i % n))] as number);
    const base = canonicalLayoutKey(n, a);
    expect(canonicalLayoutKey(n, rotate(a))).toBe(base);
    expect(canonicalLayoutKey(n, rotate(rotate(a)))).toBe(base);
    expect(canonicalLayoutKey(n, mirror(a))).toBe(base);
    expect(canonicalLayoutKey(n, relabel(a))).toBe(base);
    const different = a.slice();
    different[0] = 3;
    expect(canonicalLayoutKey(n, different)).not.toBe(base);
  });
});
