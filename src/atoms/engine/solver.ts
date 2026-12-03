import { initialState, propagate, STAGE_1_RULES, State, type Rule } from './rules';
import { satisfiesRules } from './validate';
import type { AtomsPuzzle } from './types';

export interface SolveResult {
  solutions: number[][];
  nodes: number;
  gaveUp: boolean;
}

function materialize(state: State): number[] {
  const bridges: number[] = [];
  for (let i = 0; i < state.domains.length; i++) bridges.push(state.valueOf(i) ?? 0);
  return bridges;
}

export function solve(start: State, puzzle: AtomsPuzzle, limit = 2, rules: readonly Rule[] = STAGE_1_RULES, maxNodes = 100_000): SolveResult {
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
    const open = state.undecided();
    if (open.length === 0) {
      const bridges = materialize(state);
      if (satisfiesRules(puzzle, bridges)) solutions.push(bridges);
      return;
    }
    // branch on corridor with fewest options
    let best = open[0]!;
    let bestCount = 4;
    for (const c of open) {
      const domain = state.domains[c] as number;
      const count = (domain & 1) + ((domain >> 1) & 1) + ((domain >> 2) & 1);
      if (count < bestCount) {
        bestCount = count;
        best = c;
      }
    }
    const domain = state.domains[best] as number;
    for (const value of [0, 1, 2]) {
      if (((domain >> value) & 1) === 0) continue;
      const child = state.clone();
      child.domains[best] = 1 << value;
      search(child);
      if (solutions.length >= limit || gaveUp) return;
    }
  };

  search(start.clone());
  return { solutions, nodes, gaveUp };
}

export function solvePuzzle(puzzle: AtomsPuzzle, limit = 2): SolveResult {
  return solve(initialState(puzzle), puzzle, limit);
}
