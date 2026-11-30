/**
 * An exact solver: depth-first search with the cheap rules between guesses. It is what makes a
 * puzzle certified (exactly one solution), whatever the player is expected to use to solve it.
 */
import { satisfiesRules } from './validate';
import { CHEAP, D_A, D_B, D_E, initialState, propagate, State, type Rule } from './rules';
import type { InkPuzzle } from './types';

export interface SolveResult {
  /** Up to `limit` solutions, each 0 empty, 1 ink A, 2 ink B per cell. */
  solutions: number[][];
  /** Search nodes visited (a rough measure of how hard it was to prove). */
  nodes: number;
}

const valueOf = (d: number): number => (d === D_A ? 1 : d === D_B ? 2 : 0);

export function solve(
  start: State,
  puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>,
  limit = 2,
  rules: readonly Rule[] = CHEAP,
  maxNodes = 200_000,
): SolveResult {
  const solutions: number[][] = [];
  let nodes = 0;
  const g = start.g;
  // guess first where the numbers are, since that is where the constraints bite
  const weight = new Int32Array(g.size);
  for (let i = 0; i < g.size; i++) {
    if ((puzzle.clues[i] as number) >= 0) for (const c of g.ring[i] as number[]) if (c >= 0) weight[c] = (weight[c] as number) + 1;
  }

  const search = (s: State): void => {
    if (solutions.length >= limit || nodes > maxNodes) return;
    nodes++;
    if (!propagate(s, rules)) return;
    let pick = -1;
    let best = -1;
    for (let i = 0; i < g.size; i++) {
      const d = s.dom[i] as number;
      if (d === D_E || d === D_A || d === D_B) continue;
      let score = (weight[i] as number) * 4;
      for (const w of g.side[i] as number[]) {
        const dw = s.dom[w] as number;
        if (dw === D_A || dw === D_B) score += 2;
      }
      if (score > best) {
        best = score;
        pick = i;
      }
    }
    if (pick < 0) {
      const cells = Array.from(s.dom, valueOf);
      if (satisfiesRules(puzzle, cells)) solutions.push(cells);
      return;
    }
    const d = s.dom[pick] as number;
    // try empty first, then each ink
    for (const option of [D_E, D_A, D_B]) {
      if ((d & option) === 0) continue;
      const next = s.clone();
      next.dom[pick] = option;
      search(next);
      if (solutions.length >= limit || nodes > maxNodes) return;
    }
  };
  search(start.clone());
  return { solutions, nodes };
}

/** Solve a puzzle from scratch (for tests and the generator). */
export function solvePuzzle(p: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>, limit = 2): SolveResult {
  return solve(initialState(p), p, limit);
}
