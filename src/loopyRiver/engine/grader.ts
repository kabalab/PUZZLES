/**
 * Grading by what a puzzle demands. The solver works the way a person does and counts how far
 * it had to go:
 *
 *   stage 0  the single-step rules: a full cell, a cell with two ways left, no small loops
 *   stage 1  "what if": a line or a cross is tried and the rules show it cannot be so
 *   stage 2  the same, also noticing when a cell would be cut off from the rest, or hold the loop together
 *   stage 3  "what if" inside "what if"
 */
import { initialState, isLoop, ON, OFF, propagate, State, UNKNOWN } from './rules';
import type { LoopyPuzzle } from './types';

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

type PuzzleShape = Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>;

/** Try each open edge both ways with `check`; apply what fails. */
function probeSweep(state: State, check: (trial: State) => boolean): number {
  let found = 0;
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (state.edgeValues[edge] !== UNKNOWN) continue;
    for (const option of [ON, OFF]) {
      const trial = state.clone();
      trial.edgeValues[edge] = option;
      if (!check(trial)) {
        state.edgeValues[edge] = option === ON ? OFF : ON;
        found++;
        break;
      }
    }
  }
  return found;
}

const passesRules = (trial: State): boolean => propagate(trial, false);
const passesDeepRules = (trial: State): boolean => propagate(trial, true);

/** Rules, then one level of "what if" until it stops helping. */
function passesWithProbes(trial: State): boolean {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(trial, true)) return false;
    if (trial.complete) return true;
    if (probeSweep(trial, passesDeepRules) === 0) return true;
  }
  return true;
}

export function grade(puzzle: PuzzleShape, maxStage: Stage = 3): Grade {
  const state = initialState(puzzle);
  const result: Grade = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
  if (!propagate(state, false)) return finish(result, state);
  const sweepWith = (check: (trial: State) => boolean, stage: Stage, counter: 'probes' | 'deepProbes'): boolean => {
    const found = probeSweep(state, check);
    if (found === 0) return false;
    // the sweep may have contradicted the state itself
    if (!propagate(state, stage >= 2)) return true;
    result[counter] += found;
    result.stage = Math.max(result.stage, stage) as Stage;
    return true;
  };
  for (let guard = 0; guard < 300 && !state.complete && !state.failure; guard++) {
    if (maxStage >= 1 && sweepWith(passesRules, 1, 'probes')) continue;
    if (maxStage >= 2 && sweepWith(passesDeepRules, 2, 'probes')) continue;
    if (maxStage >= 3 && sweepWith(passesWithProbes, 3, 'deepProbes')) continue;
    break;
  }
  return finish(result, state);
}

function finish(result: Grade, state: State): Grade {
  if (!state.failure && state.complete) result.solved = isLoop(state);
  result.score = result.stage * 1000 + result.probes * 25 + result.deepProbes * 120;
  return result;
}
