/**
 * Grading by what a puzzle demands. The solver works the way a person does and counts how far
 * it had to go:
 *
 *   stage 0  the single-step rules: finish a field, avoid joining numbers, grow the only way, reach
 *   stage 1  counting all the light (or shadow) cells, and cells a field cannot do without
 *   stage 2  "what if": a cell is tried and the rules above show it cannot be so
 *   stage 3  "what if" inside "what if": the trial itself needs a trial
 */
import { ANY_COLOUR, initialState, propagate, STAGE_0_RULES, STAGE_1_RULES, State } from './rules';
import { LIGHT, SHADOW } from './types';
import { satisfiesRules } from './validate';
import type { FieldsPuzzle } from './types';

export type Stage = 0 | 1 | 2 | 3;

export interface Grade {
  /** Solved completely, with no guessing beyond the allowed stage. */
  solved: boolean;
  /** The highest stage that was needed. */
  stage: Stage;
  probes: number;
  deepProbes: number;
  /** A single number for ranking puzzles of the same stage. */
  score: number;
}

type PuzzleShape = Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>;

/** Try each open cell both ways with `check`; apply what fails. */
function probeSweep(state: State, check: (trial: State) => boolean): number {
  let found = 0;
  for (const cell of state.undecidedCells()) {
    if (state.domains[cell] !== ANY_COLOUR) continue;
    for (const option of [LIGHT, SHADOW]) {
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

const passesStage1Rules = (trial: State): boolean => propagate(trial, STAGE_1_RULES);

/** Rules, then one level of "what if" until it stops helping. */
function passesWithProbes(trial: State): boolean {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(trial, STAGE_1_RULES)) return false;
    if (trial.complete) return true;
    const found = probeSweep(trial, passesStage1Rules);
    if (found === 0) return true;
  }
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
      const found = probeSweep(state, passesStage1Rules);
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

function sameDomains(before: Uint8Array, after: Uint8Array): boolean {
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) return false;
  return true;
}

function finish(result: Grade, state: State, puzzle: PuzzleShape): Grade {
  if (!state.failure && state.complete) result.solved = satisfiesRules(puzzle, Array.from(state.domains));
  result.score = result.stage * 1000 + result.probes * 40 + result.deepProbes * 160;
  return result;
}
