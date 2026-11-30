import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/shared/rng';
import { geometry, across } from '../../src/games/loopy/engine/geometry';
import { grade } from '../../src/games/loopy/engine/grader';
import { applyRule, initialState, ON, OFF, propagate, ruleForced, ruleFull, ruleLoop, UNKNOWN, viable, type State } from '../../src/games/loopy/engine/rules';
import { solvePuzzle } from '../../src/games/loopy/engine/solver';

interface Shape {
  n: number;
  blocked: number[];
  walls: number[];
}

/** Every loop through all open cells, found with a plain search that shares no code with the solver. */
function bruteLoops(p: Shape): number[][] {
  const g = geometry(p.n);
  const open = (i: number): boolean => p.blocked[i] === 0;
  const usable = (e: number): boolean => open(g.a[e] as number) && open(g.b[e] as number) && p.walls[e] === 0;
  const cells = Array.from({ length: g.cells }, (_, i) => i).filter(open);
  const out = new Map<string, number[]>();
  if (cells.length < 4) return [];
  const start = cells[0] as number;
  const seen = new Uint8Array(g.cells);
  const path: number[] = [];
  const dfs = (cell: number): void => {
    path.push(cell);
    seen[cell] = 1;
    if (path.length === cells.length) {
      // back to the start?
      const last = cell;
      for (const e of g.around[last] as number[]) {
        if (usable(e) && across(g, e, last) === start) {
          const sol = new Array<number>(g.edges).fill(0);
          for (let k = 0; k < path.length; k++) {
            const x = path[k] as number;
            const y = path[(k + 1) % path.length] as number;
            for (const f of g.around[x] as number[]) if (usable(f) && across(g, f, x) === y) sol[f] = 1;
          }
          out.set(sol.join(''), sol);
        }
      }
    } else {
      for (const e of g.around[cell] as number[]) {
        if (!usable(e)) continue;
        const next = across(g, e, cell);
        if (!seen[next]) dfs(next);
      }
    }
    seen[cell] = 0;
    path.pop();
  };
  dfs(start);
  return Array.from(out.values());
}

function randomShape(rng: Rng, n: number): Shape {
  const g = geometry(n);
  const blocked = Array.from({ length: g.cells }, () => (rng.chance(0.07) ? 1 : 0));
  const walls = Array.from({ length: g.edges }, (_, e) => (blocked[g.a[e] as number] || blocked[g.b[e] as number] ? 0 : rng.chance(0.14) ? 1 : 0));
  return { n, blocked, walls };
}

/** Random shapes that really do have loops (most random ones do not). */
function shapesWithLoops(rng: Rng, n: number, want: number): { p: Shape; loops: number[][] }[] {
  const out: { p: Shape; loops: number[][] }[] = [];
  for (let k = 0; out.length < want && k < 4000; k++) {
    const p = randomShape(rng, n);
    const loops = bruteLoops(p);
    if (loops.length > 0) out.push({ p, loops });
  }
  return out;
}

describe('loopy rules are sound', () => {
  it('the exact solver finds exactly the loops a plain search finds', () => {
    const rng = new Rng(11);
    let withLoops = 0;
    for (let k = 0; k < 120; k++) {
      const p = randomShape(rng, k % 2 === 0 ? 4 : 5);
      const brute = bruteLoops(p);
      const r = solvePuzzle(p, 50_000, 200_000);
      expect(r.gaveUp).toBe(false);
      const key = (s: number[][]): string[] => s.map((x) => x.join('')).sort();
      expect(key(r.solutions)).toEqual(key(brute));
      if (brute.length > 0) withLoops++;
    }
    // shapes that are known to have loops, so the comparison is not only "none and none"
    for (const { p, loops } of shapesWithLoops(rng, 5, 12)) {
      const r = solvePuzzle(p, 50_000, 200_000);
      expect(r.gaveUp).toBe(false);
      expect(r.solutions.length).toBe(loops.length);
      withLoops++;
    }
    expect(withLoops).toBeGreaterThan(8);
  });

  it('no rule ever contradicts a real loop, from any partly-known state', () => {
    const rng = new Rng(2025);
    let applied = 0;
    for (const { p, loops } of shapesWithLoops(rng, 4, 25).concat(shapesWithLoops(rng, 5, 15))) {
      for (const loop of loops.slice(0, 3)) {
        const start = initialState(p);
        for (let e = 0; e < loop.length; e++) if (start.val[e] === UNKNOWN && rng.chance(0.3)) start.val[e] = loop[e] === 1 ? ON : OFF;
        const consistent = (s: State): void => {
          expect(s.fail).toBeNull();
          for (let e = 0; e < loop.length; e++) {
            if (s.val[e] === ON) expect(loop[e]).toBe(1);
            if (s.val[e] === OFF) expect(loop[e]).toBe(0);
          }
        };
        for (const rule of [ruleFull, ruleForced, ruleLoop]) {
          const s = start.clone();
          if (applyRule(s, rule)) applied++;
          consistent(s);
        }
        for (const deep of [false, true]) {
          const s = start.clone();
          expect(propagate(s, deep)).toBe(true);
          consistent(s);
          expect(viable(s, deep)).toBe(true);
        }
      }
    }
    expect(applied).toBeGreaterThan(30);
  });

  it('a puzzle the grader solves has exactly one loop, and probes only conclude true things', () => {
    const rng = new Rng(8);
    let solved = 0;
    for (const { p, loops } of shapesWithLoops(rng, 4, 40).concat(shapesWithLoops(rng, 5, 25))) {
      for (const stage of [0, 1, 3] as const) {
        const g = grade(p, stage);
        if (g.solved) {
          expect(loops.length).toBe(1);
          solved++;
        }
      }
    }
    expect(solved).toBeGreaterThan(10);
  });
});
