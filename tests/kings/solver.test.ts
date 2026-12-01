import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../../src/common/utils/random';
import { canonicalLayoutKey, findConflicts, isSolved, regionsConnected, touching } from '../../src/kings/engine/board';
import {
  countSolutions,
  findSolutions,
  findSolutionsByRows,
  findSolutionsMrv,
  hasUniqueSolution,
  ROW_SEARCH_MAX,
  searchSolutions,
} from '../../src/kings/engine/solver';
import { bruteForceSolutions, satisfiesAllRules } from './helpers/bruteforce';
import { randomLayout, randomSeededLayout } from './helpers/layouts';

/** Hertzsprung's problem, OEIS A002464: permutations with no two kings touching. */
const HERTZSPRUNG: Record<number, number> = { 4: 2, 5: 14, 6: 90, 7: 646, 8: 5242, 9: 47622, 10: 479306 };

/** regions[r][c] = r makes the region rule vacuous, leaving only the no-touch rule. */
const rowRegions = (size: number): number[] => Array.from({ length: size * size }, (_, i) => Math.floor(i / size));

describe('exact solver', () => {
  it('reproduces the known Hertzsprung counts (no-touch permutations)', () => {
    for (const size of [4, 5, 6, 7, 8, 9, 10]) {
      expect(findSolutions(size, rowRegions(size), 1e9).length, `n=${size}`).toBe(HERTZSPRUNG[size]);
    }
  });

  it('agrees with the independent brute force on the Hertzsprung counts', () => {
    for (const size of [4, 5, 6, 7, 8, 9]) {
      expect(bruteForceSolutions(size, rowRegions(size)).length, `n=${size}`).toBe(HERTZSPRUNG[size]);
    }
  });

  it('matches the brute force on thousands of random boards (seeded and unseeded)', () => {
    const random = new SeededRandom(12345);
    let boards = 0;
    let withSolutions = 0;
    let unique = 0;
    for (let iter = 0; iter < 1500; iter++) {
      const size = 5 + (iter % 4); // 5..8
      const layout = iter % 3 === 0 ? randomLayout(size, random) : randomSeededLayout(size, random);
      const fast = findSolutions(size, layout, 1e9);
      const slow = bruteForceSolutions(size, layout);
      const key = (list: number[][]): string[] => list.map((solution) => solution.join(',')).sort();
      expect(key(fast), `board ${iter}`).toEqual(key(slow));
      boards++;
      if (fast.length > 0) withSolutions++;
      if (fast.length === 1) unique++;
      for (const solution of fast) expect(satisfiesAllRules(size, layout, solution)).toBe(true);
    }
    // sanity: the sample must actually exercise zero, one and many solutions
    expect(boards).toBe(1500);
    expect(withSolutions).toBeGreaterThan(300);
    expect(unique).toBeGreaterThan(20);
  });

  it('cross-checks larger boards (9 and 10) on a smaller sample', () => {
    const random = new SeededRandom(777);
    for (let iter = 0; iter < 25; iter++) {
      const size = 9 + (iter % 2);
      const layout = randomSeededLayout(size, random);
      const fast = findSolutions(size, layout, 1e9);
      const slow = bruteForceSolutions(size, layout);
      expect(fast.length).toBe(slow.length);
      expect(fast.map((solution) => solution.join(',')).sort()).toEqual(slow.map((solution) => solution.join(',')).sort());
    }
  });

  it('respects the solution limit', () => {
    const size = 8;
    const layout = rowRegions(size); // 5242 solutions
    expect(countSolutions(size, layout, 1)).toBe(1);
    expect(countSolutions(size, layout, 2)).toBe(2);
    expect(countSolutions(size, layout, 50)).toBe(50);
    expect(hasUniqueSolution(size, layout)).toBe(false);
  });

  it('rejects malformed layouts instead of crashing', () => {
    const size = 6;
    const missingRegion = Array.from({ length: size * size }, () => 0);
    expect(findSolutions(size, missingRegion, 2)).toEqual([]);
    const outOfRange = rowRegions(size);
    outOfRange[3] = 99;
    expect(findSolutions(size, outOfRange, 2)).toEqual([]);
  });
});

/** The solutions of a search as a sorted list of strings, for comparing two searches. */
const key = (list: number[][]): string[] => list.map((solution) => solution.join(',')).sort();

describe('exact solver for big boards (the most-constrained-unit search)', () => {
  it('is used above 10 x 10 and the row search up to it', () => {
    expect(ROW_SEARCH_MAX).toBe(10);
    const random = new SeededRandom(5);
    for (const size of [8, 11]) {
      const layout = randomSeededLayout(size, random);
      const expected = size > ROW_SEARCH_MAX ? findSolutionsMrv(size, layout, 1e9) : findSolutionsByRows(size, layout, 1e9);
      expect(key(findSolutions(size, layout, 1e9))).toEqual(key(expected));
    }
  });

  it('reproduces the Hertzsprung counts, like the row search does', () => {
    for (const size of [4, 5, 6, 7, 8, 9]) {
      expect(findSolutionsMrv(size, rowRegions(size), 1e9).length, `n=${size}`).toBe(HERTZSPRUNG[size]);
    }
  });

  it('matches the independent brute force on every solution of 1,200 random boards', () => {
    const random = new SeededRandom(2468);
    let withSolutions = 0;
    let unique = 0;
    for (let iter = 0; iter < 1200; iter++) {
      const size = 4 + (iter % 5); // 4..8
      const layout = iter % 3 === 0 ? randomLayout(size, random) : randomSeededLayout(size, random);
      const fast = findSolutionsMrv(size, layout, 1e9);
      expect(key(fast), `board ${iter}`).toEqual(key(bruteForceSolutions(size, layout)));
      if (fast.length > 0) withSolutions++;
      if (fast.length === 1) unique++;
      for (const solution of fast) expect(satisfiesAllRules(size, layout, solution)).toBe(true);
    }
    expect(withSolutions).toBeGreaterThan(250);
    expect(unique).toBeGreaterThan(15);
  });

  it('agrees with the row search on every solution of boards from 9 x 9 to 12 x 12', () => {
    const random = new SeededRandom(97531);
    let compared = 0;
    for (let iter = 0; iter < 60; iter++) {
      const size = 9 + (iter % 4); // 9..12
      const layout = randomSeededLayout(size, random);
      expect(key(findSolutionsMrv(size, layout, 1e9)), `board ${iter} (${size}x${size})`).toEqual(key(findSolutionsByRows(size, layout, 1e9)));
      compared++;
    }
    expect(compared).toBe(60);
  });

  it('respects the solution limit and rejects malformed layouts', () => {
    const size = 8;
    expect(findSolutionsMrv(size, rowRegions(size), 1).length).toBe(1);
    expect(findSolutionsMrv(size, rowRegions(size), 2).length).toBe(2);
    expect(findSolutionsMrv(size, rowRegions(size), 50).length).toBe(50);
    expect(findSolutionsMrv(size, rowRegions(size), 0)).toEqual([]);
    expect(findSolutionsMrv(6, Array.from({ length: 36 }, () => 0), 2)).toEqual([]); // regions missing
    const outOfRange = rowRegions(6);
    outOfRange[3] = 99;
    expect(findSolutionsMrv(6, outOfRange, 2)).toEqual([]);
  });

  it('works at 15 x 15, where the row search could not (a layout with the known solution)', () => {
    const random = new SeededRandom(15);
    const size = 15;
    const layout = randomSeededLayout(size, random);
    const found = findSolutionsMrv(size, layout, 2);
    expect(found.length).toBeGreaterThan(0);
    for (const solution of found) expect(satisfiesAllRules(size, layout, solution)).toBe(true);
  });
});

describe('search budget (how much work a candidate board may cost)', () => {
  it('a spent budget stops a search and says so; an ample one changes nothing', () => {
    const size = 12;
    const layout = rowRegions(size); // an enormous number of solutions: only the limit stops it
    const starved = searchSolutions(size, layout, 1e9, { left: 50 });
    expect(starved.complete).toBe(false);
    const ample = searchSolutions(size, layout, 3, { left: 1_000_000 });
    expect(ample.complete).toBe(true);
    expect(ample.solutions.length).toBe(3);
    expect(key(ample.solutions)).toEqual(key(findSolutionsMrv(size, layout, 3)));
  });

  it('the allowance is shared by several searches, and is used up as they go', () => {
    const size = 11;
    const random = new SeededRandom(8);
    const layout = randomSeededLayout(size, random);
    const budget = { left: 400 };
    const first = searchSolutions(size, layout, 2, budget);
    const afterFirst = budget.left;
    expect(afterFirst).toBeLessThan(400);
    expect(first.complete || afterFirst < 0).toBe(true);
    searchSolutions(size, layout, 2, budget);
    expect(budget.left).toBeLessThan(afterFirst);
  });

  it('up to 10 x 10 the search is unlimited whatever the budget says', () => {
    const layout = randomSeededLayout(8, new SeededRandom(3));
    const out = searchSolutions(8, layout, 2, { left: 0 });
    expect(out.complete).toBe(true);
    expect(key(out.solutions)).toEqual(key(findSolutions(8, layout, 2)));
  });

  it('a search that finds its solutions before the budget runs out is complete', () => {
    const size = 11;
    const layout = randomSeededLayout(size, new SeededRandom(21));
    const out = searchSolutions(size, layout, 1, { left: 100_000 });
    expect(out.complete).toBe(true);
    expect(out.solutions.length).toBe(1);
  });
});

describe('board helpers', () => {
  it('touching covers all eight neighbours and nothing else', () => {
    const size = 6;
    const centre = 2 * size + 2;
    const touched: number[] = [];
    for (let i = 0; i < size * size; i++) if (touching(size, centre, i)) touched.push(i);
    expect(touched.sort((a, b) => a - b)).toEqual([7, 8, 9, 13, 15, 19, 20, 21]);
    expect(touching(size, centre, centre)).toBe(false);
  });

  it('findConflicts reports row, column, region and touch violations', () => {
    const size = 5;
    const regions = Array.from({ length: size * size }, (_, i) => Math.floor(i / size)); // region = row
    // (0,0) and (1,2) are two columns apart: no conflict at all
    expect(findConflicts(size, regions, [0, 7])).toEqual([]);
    // (0,0) and (1,1) touch diagonally
    expect(findConflicts(size, regions, [0, 6]).map((conflict) => conflict.kind)).toEqual(['touch']);
    // (0,0) and (2,0) share a column
    expect(findConflicts(size, regions, [0, 10]).map((conflict) => conflict.kind)).toEqual(['col']);
    // (0,0) and (0,3) share a row (and, with region = row, a region)
    expect(findConflicts(size, regions, [0, 3]).map((conflict) => conflict.kind).sort()).toEqual(['region', 'row']);
  });

  it('isSolved needs all n kings and no conflicts', () => {
    const size = 5;
    const layout = rowRegions(size);
    const solution = findSolutions(size, layout, 1)[0] as number[];
    const cells = solution.map((col, row) => row * size + col);
    expect(isSolved(size, layout, cells)).toBe(true);
    expect(isSolved(size, layout, cells.slice(1))).toBe(false);
  });

  it('regionsConnected detects split regions and missing regions', () => {
    const size = 4;
    const ok = [0, 0, 1, 1, 0, 0, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3];
    expect(regionsConnected(size, ok)).toBe(true);
    const split = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 3, 3, 2, 2, 3, 3]; // 0 and 1 are columns apart: each connected? 0 col0, 1 col1, 0 col2 -> split
    expect(regionsConnected(size, split)).toBe(false);
    const missing = ok.slice();
    missing[0] = 1;
    missing[1] = 1;
    missing[4] = 1;
    missing[5] = 1; // region 0 vanishes
    expect(regionsConnected(size, missing)).toBe(false);
  });

  it('canonical layout key ignores rotation, reflection and region numbering', () => {
    const size = 4;
    const layoutA = [0, 0, 1, 1, 0, 2, 2, 1, 3, 2, 2, 1, 3, 3, 3, 1];
    const rotate = (original: number[]): number[] => {
      const out = new Array<number>(size * size);
      for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) out[col * size + (size - 1 - row)] = original[row * size + col] as number;
      return out;
    };
    const relabel = (original: number[]): number[] => original.map((region) => (region + 2) % 4);
    const mirror = (original: number[]): number[] => original.map((_, i) => original[Math.floor(i / size) * size + (size - 1 - (i % size))] as number);
    const base = canonicalLayoutKey(size, layoutA);
    expect(canonicalLayoutKey(size, rotate(layoutA))).toBe(base);
    expect(canonicalLayoutKey(size, rotate(rotate(layoutA)))).toBe(base);
    expect(canonicalLayoutKey(size, mirror(layoutA))).toBe(base);
    expect(canonicalLayoutKey(size, relabel(layoutA))).toBe(base);
    const different = layoutA.slice();
    different[0] = 3;
    expect(canonicalLayoutKey(size, different)).not.toBe(base);
  });
});
