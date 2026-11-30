/**
 * Grading by what a puzzle demands. The solver works the way a person does and counts how far
 * it had to go:
 *
 *   stage 0  the single-step rules: finish a field, avoid joining numbers, grow the only way, reach
 *   stage 1  counting all the light (or shadow) cells, and cells a field cannot do without
 *   stage 2  "what if": a cell is tried and the rules above show it cannot be so
 *   stage 3  "what if" inside "what if": the trial itself needs a trial
 */
import { initialState, propagate, STAGE0, STAGE1, State } from './rules';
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

type Shape = Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>;

/** Try each open cell both ways with `inner`; apply what fails. */
function probeSweep(s: State, inner: (t: State) => boolean): number {
  let found = 0;
  for (const cell of s.undecided()) {
    if (s.dom[cell] !== 3) continue;
    for (const option of [1, 2]) {
      const t = s.clone();
      t.dom[cell] = option;
      if (!inner(t)) {
        s.dom[cell] = (s.dom[cell] as number) & ~option;
        found++;
        break;
      }
    }
  }
  return found;
}

const stage1 = (t: State): boolean => propagate(t, STAGE1);

/** Rules, then one level of "what if" until it stops helping. */
function withProbes(t: State): boolean {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(t, STAGE1)) return false;
    if (t.complete) return true;
    const found = probeSweep(t, stage1);
    if (found === 0) return true;
  }
  return true;
}

export function grade(p: Shape, maxStage: Stage = 3): Grade {
  const s = initialState(p);
  const out: Grade = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
  if (!propagate(s, STAGE0)) return finish(out, s, p);
  for (let guard = 0; guard < 200 && !s.complete; guard++) {
    if (maxStage >= 1) {
      const before = s.dom.slice();
      if (!propagate(s, STAGE1)) return finish(out, s, p);
      if (!sameDomains(before, s.dom)) {
        out.stage = Math.max(out.stage, 1) as Stage;
        continue;
      }
    }
    if (maxStage >= 2) {
      const found = probeSweep(s, stage1);
      if (found > 0) {
        if (!propagate(s, STAGE1)) return finish(out, s, p);
        out.probes += found;
        out.stage = Math.max(out.stage, 2) as Stage;
        continue;
      }
    }
    if (maxStage >= 3) {
      const found = probeSweep(s, withProbes);
      if (found > 0) {
        if (!propagate(s, STAGE1)) return finish(out, s, p);
        out.deepProbes += found;
        out.stage = 3;
        continue;
      }
    }
    break;
  }
  return finish(out, s, p);
}

function sameDomains(a: Uint8Array, b: Uint8Array): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function finish(out: Grade, s: State, p: Shape): Grade {
  if (!s.fail && s.complete) out.solved = satisfiesRules(p, Array.from(s.dom));
  out.score = out.stage * 1000 + out.probes * 40 + out.deepProbes * 160;
  return out;
}
