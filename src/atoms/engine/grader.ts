import { initialState, propagate, STAGE_0_RULES, STAGE_1_RULES, State } from './rules';
import { solve } from './solver';
import { satisfiesRules } from './validate';
import type { AtomsPuzzle } from './types';

export type Stage = 0 | 1 | 2 | 3;

export interface Grade {
  solved: boolean;
  stage: Stage;
  probes: number;
  deepProbes: number;
  score: number;
}

function materialize(state: State): number[] {
  return Array.from(state.domains, (_, i) => state.valueOf(i) ?? -1);
}

function probeSweep(state: State, check: (trial: State) => boolean): number {
  let found = 0;
  for (const corridor of state.undecided()) {
    const domain = state.domains[corridor] as number;
    for (const value of [0, 1, 2]) {
      if (((domain >> value) & 1) === 0) continue;
      const trial = state.clone();
      trial.domains[corridor] = 1 << value;
      if (!check(trial)) {
        state.domains[corridor] = domain & ~(1 << value);
        found++;
        break;
      }
    }
  }
  return found;
}

const passesStage1 = (trial: State): boolean => propagate(trial, STAGE_1_RULES);

export function grade(puzzle: AtomsPuzzle, maxStage: Stage = 3): Grade {
  const state = initialState(puzzle);
  const result: Grade = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
  if (!propagate(state, STAGE_0_RULES)) return finish(result, state, puzzle);

  for (let guard = 0; guard < 200 && !state.complete; guard++) {
    if (maxStage >= 1) {
      const before = state.domains.slice();
      if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
      if (!same(before, state.domains)) {
        result.stage = Math.max(result.stage, 1) as Stage;
        continue;
      }
    }
    if (maxStage >= 2) {
      const found = probeSweep(state, passesStage1);
      if (found > 0) {
        if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
        result.probes += found;
        result.stage = Math.max(result.stage, 2) as Stage;
        continue;
      }
    }
    if (maxStage >= 3) {
      // fall back to exact search remaining — count as deep
      const partial = materialize(state);
      const open = state.undecided();
      if (open.length === 0) break;
      const search = solve(state, puzzle, 2);
      if (!search.gaveUp && search.solutions.length === 1) {
        result.deepProbes += open.length;
        result.stage = 3;
        const sol = search.solutions[0]!;
        for (let i = 0; i < state.domains.length; i++) state.domains[i] = 1 << sol[i]!;
        void partial;
        break;
      }
    }
    break;
  }
  return finish(result, state, puzzle);
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function finish(result: Grade, state: State, puzzle: AtomsPuzzle): Grade {
  if (!state.failure && state.complete) {
    const bridges = materialize(state);
    result.solved = bridges.every((v) => v >= 0) && satisfiesRules(puzzle, bridges);
  }
  result.score = result.stage * 1000 + result.probes * 40 + result.deepProbes * 80 + puzzle.atoms.length * 5;
  return result;
}
