/**
 * An exact solver: depth-first search with the rules between guesses. It is what makes a puzzle
 * certified (exactly one solution), whatever the player is expected to use to solve it.
 */
import { initialState, propagate, STAGE1, State, type Rule } from './rules';
import { satisfiesRules } from './validate';
import { LIGHT, SHADOW, type FieldsPuzzle } from './types';

type Shape = Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>;

export interface SolveResult {
  /** Up to `limit` solutions, each LIGHT or SHADOW per cell. */
  solutions: number[][];
  /** Search nodes visited (a rough measure of how hard it was to prove). */
  nodes: number;
  /** True if the search stopped at its node limit before it could tell. */
  gaveUp: boolean;
}

export function solve(start: State, puzzle: Shape, limit = 2, rules: readonly Rule[] = STAGE1, maxNodes = 60_000): SolveResult {
  const solutions: number[][] = [];
  let nodes = 0;
  let gaveUp = false;
  const g = start.g;

  const search = (s: State): void => {
    if (solutions.length >= limit) return;
    if (nodes > maxNodes) {
      gaveUp = true;
      return;
    }
    nodes++;
    if (!propagate(s, rules)) return;
    // guess where the most is already known
    let pick = -1;
    let best = -1;
    for (let i = 0; i < g.size; i++) {
      if (s.dom[i] !== 3) continue;
      let score = 0;
      for (const w of g.side[i] as number[]) if (s.dom[w] !== 3) score++;
      if (score > best) {
        best = score;
        pick = i;
      }
    }
    if (pick < 0) {
      const cells = Array.from(s.dom);
      if (satisfiesRules(puzzle, cells)) solutions.push(cells);
      return;
    }
    for (const colour of [LIGHT, SHADOW]) {
      const next = s.clone();
      next.dom[pick] = colour;
      search(next);
      if (solutions.length >= limit || gaveUp) return;
    }
  };
  search(start.clone());
  return { solutions, nodes, gaveUp };
}

/** Solve a puzzle from scratch (for tests and the generator). */
export function solvePuzzle(p: Shape, limit = 2): SolveResult {
  return solve(initialState(p), p, limit);
}
