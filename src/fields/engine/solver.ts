/**
 * An exact solver: depth-first search with the rules between guesses. It is what makes a puzzle
 * certified (exactly one solution), whatever the player is expected to use to solve it.
 */
import { ANY_COLOUR, initialState, propagate, STAGE_1_RULES, State, type Rule } from './rules';
import { satisfiesRules } from './validate';
import { LIGHT, SHADOW, type FieldsPuzzle } from './types';

type PuzzleShape = Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>;

export interface SolveResult {
  /** Up to `limit` solutions, each LIGHT or SHADOW per cell. */
  solutions: number[][];
  /** Search nodes visited (a rough measure of how hard it was to prove). */
  nodes: number;
  /** True if the search stopped at its node limit before it could tell. */
  gaveUp: boolean;
}

export function solve(start: State, puzzle: PuzzleShape, limit = 2, rules: readonly Rule[] = STAGE_1_RULES, maxNodes = 60_000): SolveResult {
  const solutions: number[][] = [];
  let nodes = 0;
  let gaveUp = false;
  const geometry = start.geometry;

  const search = (state: State): void => {
    if (solutions.length >= limit) return;
    if (nodes > maxNodes) {
      gaveUp = true;
      return;
    }
    nodes++;
    if (!propagate(state, rules)) return;
    // guess where the most is already known
    let branchCell = -1;
    let bestScore = -1;
    for (let i = 0; i < geometry.cellCount; i++) {
      if (state.domains[i] !== ANY_COLOUR) continue;
      let score = 0;
      for (const neighbour of geometry.neighbours[i] as number[]) if (state.domains[neighbour] !== ANY_COLOUR) score++;
      if (score > bestScore) {
        bestScore = score;
        branchCell = i;
      }
    }
    if (branchCell < 0) {
      const cells = Array.from(state.domains);
      if (satisfiesRules(puzzle, cells)) solutions.push(cells);
      return;
    }
    for (const colour of [LIGHT, SHADOW]) {
      const child = state.clone();
      child.domains[branchCell] = colour;
      search(child);
      if (solutions.length >= limit || gaveUp) return;
    }
  };
  search(start.clone());
  return { solutions, nodes, gaveUp };
}

/** Solve a puzzle from scratch (for tests and the generator). */
export function solvePuzzle(puzzle: PuzzleShape, limit = 2): SolveResult {
  return solve(initialState(puzzle), puzzle, limit);
}
