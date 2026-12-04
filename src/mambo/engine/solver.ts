/**
 * Exact depth-first solver with rule propagation between guesses.
 * Certifies uniqueness (at most `limit` solutions).
 */
import { ANY_COLOUR, initialState, propagate, STAGE_1_RULES, State, type Rule } from './rules';
import { satisfiesRules } from './validate';
import { COLOUR_A, COLOUR_B, type MamboPuzzle } from './types';

type PuzzleShape = Pick<MamboPuzzle, 'n' | 'given' | 'edges'>;

export interface SolveResult {
  solutions: number[][];
  nodes: number;
  gaveUp: boolean;
}

export function solve(start: State, puzzle: PuzzleShape, limit = 2, rules: readonly Rule[] = STAGE_1_RULES, maxNodes = 80_000): SolveResult {
  const solutions: number[][] = [];
  let nodes = 0;
  let gaveUp = false;

  const search = (state: State): void => {
    if (solutions.length >= limit) return;
    if (nodes > maxNodes) {
      gaveUp = true;
      return;
    }
    nodes++;
    if (!propagate(state, rules)) return;
    let branchCell = -1;
    let bestScore = -1;
    for (let i = 0; i < state.geometry.cellCount; i++) {
      if (state.domains[i] !== ANY_COLOUR) continue;
      let score = 0;
      for (const neighbour of state.geometry.neighbours[i] as number[]) if (state.domains[neighbour] !== ANY_COLOUR) score++;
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
    for (const colour of [COLOUR_A, COLOUR_B]) {
      if (((state.domains[branchCell] as number) & colour) === 0) continue;
      const child = state.clone();
      child.domains[branchCell] = colour;
      search(child);
      if (solutions.length >= limit || gaveUp) return;
    }
  };

  search(start.clone());
  return { solutions, nodes, gaveUp };
}

export function solvePuzzle(puzzle: PuzzleShape, limit = 2): SolveResult {
  return solve(initialState(puzzle), puzzle, limit);
}
