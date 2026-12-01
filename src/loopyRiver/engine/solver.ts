/**
 * An exact solver: depth-first search over edges with the rules between guesses. It certifies
 * puzzles (exactly one loop) and, driven by a random generator, finds the loops puzzles are made
 * from.
 */
import type { SeededRandom } from '../../common/utils/random';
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

export function solve(start: State, limit = 2, maxNodes = 40_000, random?: SeededRandom): SolveResult {
  const solutions: number[][] = [];
  let nodes = 0;
  let gaveUp = false;
  const geometry = start.geometry;

  const search = (state: State): void => {
    if (solutions.length >= limit || gaveUp) return;
    if (nodes > maxNodes) {
      gaveUp = true;
      return;
    }
    nodes++;
    if (!propagate(state, true)) return;
    // branch on an open edge at the cell with the fewest choices left, preferring the end of a path
    let branchEdge = -1;
    let bestScore = 99;
    for (let cell = 0; cell < geometry.cellCount; cell++) {
      if (!state.openCells[cell]) continue;
      const { on, unknown } = state.countAround(cell);
      if (unknown === 0) continue;
      const score = unknown * 2 - (on === 1 ? 1 : 0) + (random ? random.nextFloat() * 0.9 : 0);
      if (score < bestScore) {
        bestScore = score;
        branchEdge = (geometry.edgesAround[cell] as number[]).filter((edge) => state.edgeValues[edge] === UNKNOWN)[random ? random.nextInt(unknown) : 0] as number;
      }
    }
    if (branchEdge < 0) {
      if (isLoop(state)) solutions.push(Array.from(state.edgeValues, (value) => (value === ON ? 1 : 0)));
      return;
    }
    const order = random && random.chance(0.5) ? [-1, 1] : [1, -1];
    for (const value of order) {
      const child = state.clone();
      child.edgeValues[branchEdge] = value;
      search(child);
      if (solutions.length >= limit || gaveUp) return;
    }
  };
  search(start.clone());
  return { solutions, nodes, gaveUp };
}

/** Solve a puzzle from scratch (for tests and the generator). */
export function solvePuzzle(puzzle: Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>, limit = 2, maxNodes = 40_000): SolveResult {
  return solve(initialState(puzzle), limit, maxNodes);
}
