/**
 * Grading by what a puzzle demands. The solver below works the way a person does and counts
 * how far it had to go:
 *
 *   stage 0  the single-step rules: 2 x 2 blocks, one number at a time, touching inks, joining the shape
 *   stage 1  two numbers read together
 *   stage 2  "what if": a cell is tried and the single-step rules show it cannot be so
 *   stage 3  "what if" inside "what if": the trial itself needs a trial
 *
 * A puzzle's difficulty is the highest stage it needs, and how often it needs it.
 */
import { BASIC_RULES, EMPTY_BIT, INK_A_BIT, INK_B_BIT, initialState, propagate, rulePair, State } from './rules';
import { satisfiesRules } from './validate';
import type { InkPuzzle } from './types';

export type Stage = 0 | 1 | 2 | 3;

/** The domains that hold exactly one possibility. */
const SINGLE_VALUES = [EMPTY_BIT, INK_A_BIT, INK_B_BIT];

export interface Grade {
  /** Solved completely, with no guessing beyond the allowed stage. */
  solved: boolean;
  /** The highest stage that was needed. */
  stage: Stage;
  pairs: number;
  probes: number;
  deepProbes: number;
  /** A single number for ranking puzzles of the same stage. */
  score: number;
}

type PuzzleShape = Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>;

/** Try each open cell one way and then the other with the single-step rules; apply what fails. */
function probeSweep(state: State, check: (trial: State) => boolean): number {
  let found = 0;
  const openCells = state.undecidedCells();
  for (const cell of openCells) {
    const domain = state.domains[cell] as number;
    if (SINGLE_VALUES.includes(domain)) continue;
    for (const option of SINGLE_VALUES) {
      if ((domain & option) === 0) continue;
      const trial = state.clone();
      trial.domains[cell] = option;
      if (!check(trial)) {
        state.domains[cell] = (state.domains[cell] as number) & ~option;
        if (state.domains[cell] === 0) {
          state.failure = { rule: 'probe', cells: [cell] };
          return found;
        }
        found++;
      }
    }
  }
  return found;
}

const passesBasicRules = (trial: State): boolean => propagate(trial, BASIC_RULES);

/** Cheap rules, then one level of "what if" until it stops helping. */
function passesWithProbes(trial: State): boolean {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(trial, BASIC_RULES)) return false;
    if (trial.complete) return true;
    const found = probeSweep(trial, passesBasicRules);
    if (trial.failure) return false;
    if (found === 0) return true;
  }
  return true;
}

export function grade(puzzle: PuzzleShape, maxStage: Stage = 3): Grade {
  const state = initialState(puzzle);
  const result: Grade = { solved: false, stage: 0, pairs: 0, probes: 0, deepProbes: 0, score: 0 };
  for (let guard = 0; guard < 200; guard++) {
    if (!propagate(state, BASIC_RULES)) return finish(result, state, puzzle);
    if (state.complete) break;
    if (maxStage >= 1) {
      const before = state.domains.slice();
      rulePair(state, null);
      if (state.failure) return finish(result, state, puzzle);
      if (!sameDomains(before, state.domains)) {
        result.pairs++;
        result.stage = Math.max(result.stage, 1) as Stage;
        continue;
      }
    }
    if (maxStage >= 2) {
      const found = probeSweep(state, passesBasicRules);
      if (state.failure) return finish(result, state, puzzle);
      if (found > 0) {
        result.probes += found;
        result.stage = Math.max(result.stage, 2) as Stage;
        continue;
      }
    }
    if (maxStage >= 3) {
      const found = probeSweep(state, passesWithProbes);
      if (state.failure) return finish(result, state, puzzle);
      if (found > 0) {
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
  if (!state.failure && state.complete) {
    const cells = Array.from(state.domains, (domain) => (domain === INK_A_BIT ? 1 : domain === INK_B_BIT ? 2 : 0));
    result.solved = satisfiesRules(puzzle, cells);
  }
  result.score = result.stage * 1000 + result.pairs * 12 + result.probes * 40 + result.deepProbes * 160;
  return result;
}
