/**
 * Grade by technique depth:
 *   stage 0  three + balance
 *   stage 1  uniqueness
 *   stage 2  single-cell probes
 *   stage 3  probes that themselves need probes
 */
import { ANY_COLOUR, initialState, propagate, STAGE_0_RULES, STAGE_1_RULES, State } from './rules';
import { COLOUR_A, COLOUR_B, type MamboPuzzle } from './types';
import { satisfiesRules } from './validate';

export type Stage = 0 | 1 | 2 | 3;

export interface Grade {
  solved: boolean;
  stage: Stage;
  probes: number;
  deepProbes: number;
  score: number;
}

type PuzzleShape = Pick<MamboPuzzle, 'n' | 'given' | 'edges'>;

function probeSweep(state: State, check: (trial: State) => boolean): number {
  let found = 0;
  for (const cell of state.undecidedCells()) {
    if (state.domains[cell] !== ANY_COLOUR) continue;
    for (const option of [COLOUR_A, COLOUR_B]) {
      if (((state.domains[cell] as number) & option) === 0) continue;
      const trial = state.clone();
      trial.domains[cell] = option;
      if (!check(trial)) {
        state.domains[cell] = (state.domains[cell] as number) & ~option;
        found++;
        break;
      }
    }
  }
  return found;
}

const passesStage1 = (trial: State): boolean => propagate(trial, STAGE_1_RULES);

function passesWithProbes(trial: State): boolean {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(trial, STAGE_1_RULES)) return false;
    if (trial.complete) return true;
    if (probeSweep(trial, passesStage1) === 0) return true;
  }
  return true;
}

function sameDomains(before: Uint8Array, after: Uint8Array): boolean {
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) return false;
  return true;
}

export function grade(puzzle: PuzzleShape, maxStage: Stage = 3): Grade {
  const state = initialState(puzzle);
  const result: Grade = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
  if (!propagate(state, STAGE_0_RULES)) return finish(result, state, puzzle);
  for (let guard = 0; guard < 200 && !state.complete; guard++) {
    if (maxStage >= 1) {
      const before = state.domains.slice();
      if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
      if (!sameDomains(before, state.domains)) {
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
      const found = probeSweep(state, passesWithProbes);
      if (found > 0) {
        if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
        result.deepProbes += found;
        result.stage = 3;
        continue;
      }
    }
    break;
  }
  return finish(result, state, puzzle);
}

function finish(result: Grade, state: State, puzzle: PuzzleShape): Grade {
  if (!state.failure && state.complete) result.solved = satisfiesRules(puzzle, Array.from(state.domains));
  result.score = result.stage * 1000 + result.probes * 40 + result.deepProbes * 160;
  return result;
}
