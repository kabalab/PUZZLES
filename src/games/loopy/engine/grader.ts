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

type Shape = Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>;

/** Try each open edge both ways with `inner`; apply what fails. */
function probeSweep(s: State, inner: (t: State) => boolean): number {
  let found = 0;
  for (let e = 0; e < s.val.length; e++) {
    if (s.val[e] !== UNKNOWN) continue;
    for (const option of [ON, OFF]) {
      const t = s.clone();
      t.val[e] = option;
      if (!inner(t)) {
        s.val[e] = option === ON ? OFF : ON;
        found++;
        break;
      }
    }
  }
  return found;
}

const plain = (t: State): boolean => propagate(t, false);
const deep = (t: State): boolean => propagate(t, true);

/** Rules, then one level of "what if" until it stops helping. */
function withProbes(t: State): boolean {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(t, true)) return false;
    if (t.complete) return true;
    if (probeSweep(t, deep) === 0) return true;
  }
  return true;
}

export function grade(p: Shape, maxStage: Stage = 3): Grade {
  const s = initialState(p);
  const out: Grade = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
  if (!propagate(s, false)) return finish(out, s);
  const run = (inner: (t: State) => boolean, stage: Stage, counter: 'probes' | 'deepProbes'): boolean => {
    const found = probeSweep(s, inner);
    if (found === 0) return false;
    // the sweep may have contradicted the state itself
    if (!propagate(s, stage >= 2)) return true;
    out[counter] += found;
    out.stage = Math.max(out.stage, stage) as Stage;
    return true;
  };
  for (let guard = 0; guard < 300 && !s.complete && !s.fail; guard++) {
    if (maxStage >= 1 && run(plain, 1, 'probes')) continue;
    if (maxStage >= 2 && run(deep, 2, 'probes')) continue;
    if (maxStage >= 3 && run(withProbes, 3, 'deepProbes')) continue;
    break;
  }
  return finish(out, s);
}

function finish(out: Grade, s: State): Grade {
  if (!s.fail && s.complete) out.solved = isLoop(s);
  out.score = out.stage * 1000 + out.probes * 25 + out.deepProbes * 120;
  return out;
}
