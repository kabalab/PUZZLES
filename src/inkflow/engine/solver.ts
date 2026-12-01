/**
 * An exact solver: depth-first search with the cheap rules between guesses. It is what makes a
 * puzzle certified (exactly one solution), whatever the player is expected to use to solve it.
 */
import { satisfiesRules } from './validate';
import { BASIC_RULES, INK_A_BIT, INK_B_BIT, EMPTY_BIT, initialState, propagate, State, type Rule } from './rules';
import type { InkPuzzle } from './types';

export interface SolveResult {
  /** Up to `limit` solutions, each 0 empty, 1 ink A, 2 ink B per cell. */
  solutions: number[][];
  /** Search nodes visited (a rough measure of how hard it was to prove). */
  nodes: number;
}

const valueOf = (domain: number): number => (domain === INK_A_BIT ? 1 : domain === INK_B_BIT ? 2 : 0);

export function solve(
  start: State,
  puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'cluesB' | 'fixed'>,
  limit = 2,
  rules: readonly Rule[] = BASIC_RULES,
  maxNodes = 200_000,
): SolveResult {
  const solutions: number[][] = [];
  let nodes = 0;
  const geometry = start.geometry;
  // guess first where the numbers are, since that is where the constraints bite
  const weight = new Int32Array(geometry.cellCount);
  for (let i = 0; i < geometry.cellCount; i++) {
    if ((puzzle.clues[i] as number) >= 0) for (const cell of geometry.ring[i] as number[]) if (cell >= 0) weight[cell] = (weight[cell] as number) + 1;
  }

  const search = (state: State): void => {
    if (solutions.length >= limit || nodes > maxNodes) return;
    nodes++;
    if (!propagate(state, rules)) return;
    let branchCell = -1;
    let bestScore = -1;
    for (let i = 0; i < geometry.cellCount; i++) {
      const domain = state.domains[i] as number;
      if (domain === EMPTY_BIT || domain === INK_A_BIT || domain === INK_B_BIT) continue;
      let score = (weight[i] as number) * 4;
      for (const neighbour of geometry.neighbours[i] as number[]) {
        const neighbourDomain = state.domains[neighbour] as number;
        if (neighbourDomain === INK_A_BIT || neighbourDomain === INK_B_BIT) score += 2;
      }
      if (score > bestScore) {
        bestScore = score;
        branchCell = i;
      }
    }
    if (branchCell < 0) {
      const cells = Array.from(state.domains, valueOf);
      if (satisfiesRules(puzzle, cells)) solutions.push(cells);
      return;
    }
    const domain = state.domains[branchCell] as number;
    // try empty first, then each ink
    for (const option of [EMPTY_BIT, INK_A_BIT, INK_B_BIT]) {
      if ((domain & option) === 0) continue;
      const child = state.clone();
      child.domains[branchCell] = option;
      search(child);
      if (solutions.length >= limit || nodes > maxNodes) return;
    }
  };
  search(start.clone());
  return { solutions, nodes };
}

/** Solve a puzzle from scratch (for tests and the generator). */
export function solvePuzzle(puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'cluesB' | 'fixed'>, limit = 2): SolveResult {
  return solve(initialState(puzzle), puzzle, limit);
}
