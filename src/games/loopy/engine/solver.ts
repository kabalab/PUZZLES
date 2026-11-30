/**
 * An exact solver: depth-first search over edges with the rules between guesses. It certifies
 * puzzles (exactly one loop) and, driven by a random generator, finds the loops puzzles are made
 * from.
 */
import type { Rng } from '../../../shared/rng';
import { initialState, isLoop, ON, propagate, State, UNKNOWN } from './rules';
import type { LoopyPuzzle } from './types';

export interface SolveResult {
  /** Up to `limit` solutions, each an array of 0/1 per edge. */
  solutions: number[][];
  /** Search nodes visited (a rough measure of how hard it was to prove). */
  nodes: number;
  /** True if the search stopped at its node limit before it could tell. */
  gaveUp: boolean;
}

export function solve(start: State, limit = 2, maxNodes = 40_000, rng?: Rng): SolveResult {
  const solutions: number[][] = [];
  let nodes = 0;
  let gaveUp = false;
  const g = start.g;

  const search = (s: State): void => {
    if (solutions.length >= limit || gaveUp) return;
    if (nodes > maxNodes) {
      gaveUp = true;
      return;
    }
    nodes++;
    if (!propagate(s, true)) return;
    // branch on an open edge at the cell with the fewest choices left, preferring the end of a path
    let pickEdge = -1;
    let best = 99;
    for (let cell = 0; cell < g.cells; cell++) {
      if (!s.open[cell]) continue;
      const { on, unknown } = s.around(cell);
      if (unknown === 0) continue;
      const score = unknown * 2 - (on === 1 ? 1 : 0) + (rng ? rng.float() * 0.9 : 0);
      if (score < best) {
        best = score;
        pickEdge = (g.around[cell] as number[]).filter((e) => s.val[e] === UNKNOWN)[rng ? rng.int(unknown) : 0] as number;
      }
    }
    if (pickEdge < 0) {
      if (isLoop(s)) solutions.push(Array.from(s.val, (v) => (v === ON ? 1 : 0)));
      return;
    }
    const order = rng && rng.chance(0.5) ? [-1, 1] : [1, -1];
    for (const value of order) {
      const next = s.clone();
      next.val[pickEdge] = value;
      search(next);
      if (solutions.length >= limit || gaveUp) return;
    }
  };
  search(start.clone());
  return { solutions, nodes, gaveUp };
}

/** Solve a puzzle from scratch (for tests and the generator). */
export function solvePuzzle(p: Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>, limit = 2, maxNodes = 40_000): SolveResult {
  return solve(initialState(p), limit, maxNodes);
}
