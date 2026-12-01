import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../../src/common/utils/random';
import { boardGeometry, across } from '../../src/loopyRiver/engine/geometry';
import { grade } from '../../src/loopyRiver/engine/grader';
import { applyRule, initialState, ON, OFF, propagate, ruleForced, ruleFull, ruleLoop, UNKNOWN, canStillFinish, type State } from '../../src/loopyRiver/engine/rules';
import { solvePuzzle } from '../../src/loopyRiver/engine/solver';

interface Shape {
  n: number;
  blocked: number[];
  walls: number[];
}

/** Every loop through all open cells, found with a plain search that shares no code with the solver. */
function bruteLoops(shape: Shape): number[][] {
  const geometry = boardGeometry(shape.n);
  const open = (i: number): boolean => shape.blocked[i] === 0;
  const usable = (edge: number): boolean => open(geometry.firstCellOf[edge] as number) && open(geometry.secondCellOf[edge] as number) && shape.walls[edge] === 0;
  const cells = Array.from({ length: geometry.cellCount }, (_, i) => i).filter(open);
  const out = new Map<string, number[]>();
  if (cells.length < 4) return [];
  const start = cells[0] as number;
  const seen = new Uint8Array(geometry.cellCount);
  const path: number[] = [];
  const dfs = (cell: number): void => {
    path.push(cell);
    seen[cell] = 1;
    if (path.length === cells.length) {
      // back to the start?
      const last = cell;
      for (const edge of geometry.edgesAround[last] as number[]) {
        if (usable(edge) && across(geometry, edge, last) === start) {
          const solution = new Array<number>(geometry.edgeCount).fill(0);
          for (let index = 0; index < path.length; index++) {
            const x = path[index] as number;
            const y = path[(index + 1) % path.length] as number;
            for (const candidate of geometry.edgesAround[x] as number[]) if (usable(candidate) && across(geometry, candidate, x) === y) solution[candidate] = 1;
          }
          out.set(solution.join(''), solution);
        }
      }
    } else {
      for (const edge of geometry.edgesAround[cell] as number[]) {
        if (!usable(edge)) continue;
        const next = across(geometry, edge, cell);
        if (!seen[next]) dfs(next);
      }
    }
    seen[cell] = 0;
    path.pop();
  };
  dfs(start);
  return Array.from(out.values());
}

function randomShape(random: SeededRandom, size: number): Shape {
  const geometry = boardGeometry(size);
  const blocked = Array.from({ length: geometry.cellCount }, () => (random.chance(0.07) ? 1 : 0));
  const walls = Array.from({ length: geometry.edgeCount }, (_, edge) => (blocked[geometry.firstCellOf[edge] as number] || blocked[geometry.secondCellOf[edge] as number] ? 0 : random.chance(0.14) ? 1 : 0));
  return { n: size, blocked, walls };
}

/** Random shapes that really do have loops (most random ones do not). */
function shapesWithLoops(random: SeededRandom, size: number, want: number): { shape: Shape; loops: number[][] }[] {
  const found: { shape: Shape; loops: number[][] }[] = [];
  for (let attempt = 0; found.length < want && attempt < 4000; attempt++) {
    const shape = randomShape(random, size);
    const loops = bruteLoops(shape);
    if (loops.length > 0) found.push({ shape, loops });
  }
  return found;
}

describe('loopy rules are sound', () => {
  it('the exact solver finds exactly the loops a plain search finds', () => {
    const random = new SeededRandom(11);
    let withLoops = 0;
    for (let attempt = 0; attempt < 120; attempt++) {
      const shape = randomShape(random, attempt % 2 === 0 ? 4 : 5);
      const brute = bruteLoops(shape);
      const result = solvePuzzle(shape, 50_000, 200_000);
      expect(result.gaveUp).toBe(false);
      const key = (solutions: number[][]): string[] => solutions.map((x) => x.join('')).sort();
      expect(key(result.solutions)).toEqual(key(brute));
      if (brute.length > 0) withLoops++;
    }
    // shapes that are known to have loops, so the comparison is not only "none and none"
    for (const { shape, loops } of shapesWithLoops(random, 5, 12)) {
      const result = solvePuzzle(shape, 50_000, 200_000);
      expect(result.gaveUp).toBe(false);
      expect(result.solutions.length).toBe(loops.length);
      withLoops++;
    }
    expect(withLoops).toBeGreaterThan(8);
  });

  it('no rule ever contradicts a real loop, from any partly-known state', () => {
    const random = new SeededRandom(2025);
    let applied = 0;
    for (const { shape, loops } of shapesWithLoops(random, 4, 25).concat(shapesWithLoops(random, 5, 15))) {
      for (const loop of loops.slice(0, 3)) {
        const start = initialState(shape);
        for (let edge = 0; edge < loop.length; edge++) if (start.edgeValues[edge] === UNKNOWN && random.chance(0.3)) start.edgeValues[edge] = loop[edge] === 1 ? ON : OFF;
        const consistent = (state: State): void => {
          expect(state.failure).toBeNull();
          for (let edge = 0; edge < loop.length; edge++) {
            if (state.edgeValues[edge] === ON) expect(loop[edge]).toBe(1);
            if (state.edgeValues[edge] === OFF) expect(loop[edge]).toBe(0);
          }
        };
        for (const rule of [ruleFull, ruleForced, ruleLoop]) {
          const state = start.clone();
          if (applyRule(state, rule)) applied++;
          consistent(state);
        }
        for (const deep of [false, true]) {
          const state = start.clone();
          expect(propagate(state, deep)).toBe(true);
          consistent(state);
          expect(canStillFinish(state, deep)).toBe(true);
        }
      }
    }
    expect(applied).toBeGreaterThan(30);
  });

  it('a puzzle the grader solves has exactly one loop, and probes only conclude true things', () => {
    const random = new SeededRandom(8);
    let solved = 0;
    for (const { shape, loops } of shapesWithLoops(random, 4, 40).concat(shapesWithLoops(random, 5, 25))) {
      for (const stage of [0, 1, 3] as const) {
        const geometry = grade(shape, stage);
        if (geometry.solved) {
          expect(loops.length).toBe(1);
          solved++;
        }
      }
    }
    expect(solved).toBeGreaterThan(10);
  });
});
