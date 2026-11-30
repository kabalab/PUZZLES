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
import { CHEAP, D_E, initialState, propagate, rulePair, State } from './rules';
import { satisfiesRules } from './validate';
import type { InkPuzzle } from './types';

export type Stage = 0 | 1 | 2 | 3;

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

type Shape = Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>;

/** Try each open cell one way and then the other with the single-step rules; apply what fails. */
function probeSweep(s: State, inner: (t: State) => boolean): number {
  let found = 0;
  const open = s.undecided();
  for (const cell of open) {
    const d = s.dom[cell] as number;
    if (d === D_E || [1, 2, 4].includes(d)) continue;
    for (const option of [1, 2, 4]) {
      if ((d & option) === 0) continue;
      const t = s.clone();
      t.dom[cell] = option;
      if (!inner(t)) {
        s.dom[cell] = (s.dom[cell] as number) & ~option;
        if (s.dom[cell] === 0) {
          s.fail = { rule: 'probe', cells: [cell] };
          return found;
        }
        found++;
      }
    }
  }
  return found;
}

const cheap = (t: State): boolean => propagate(t, CHEAP);

/** Cheap rules, then one level of "what if" until it stops helping. */
function withProbes(t: State): boolean {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(t, CHEAP)) return false;
    if (t.complete) return true;
    const found = probeSweep(t, cheap);
    if (t.fail) return false;
    if (found === 0) return true;
  }
  return true;
}

export function grade(p: Shape, maxStage: Stage = 3): Grade {
  const s = initialState(p);
  const out: Grade = { solved: false, stage: 0, pairs: 0, probes: 0, deepProbes: 0, score: 0 };
  for (let guard = 0; guard < 200; guard++) {
    if (!propagate(s, CHEAP)) return finish(out, s, p);
    if (s.complete) break;
    if (maxStage >= 1) {
      const before = s.dom.slice();
      rulePair(s, null);
      if (s.fail) return finish(out, s, p);
      if (!sameDomains(before, s.dom)) {
        out.pairs++;
        out.stage = Math.max(out.stage, 1) as Stage;
        continue;
      }
    }
    if (maxStage >= 2) {
      const found = probeSweep(s, cheap);
      if (s.fail) return finish(out, s, p);
      if (found > 0) {
        out.probes += found;
        out.stage = Math.max(out.stage, 2) as Stage;
        continue;
      }
    }
    if (maxStage >= 3) {
      const found = probeSweep(s, withProbes);
      if (s.fail) return finish(out, s, p);
      if (found > 0) {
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
  if (!s.fail && s.complete) {
    const cells = Array.from(s.dom, (d) => (d === 2 ? 1 : d === 4 ? 2 : 0));
    out.solved = satisfiesRules(p, cells);
  }
  out.score = out.stage * 1000 + out.pairs * 12 + out.probes * 40 + out.deepProbes * 160;
  return out;
}
