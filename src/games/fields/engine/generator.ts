/**
 * Making Fields puzzles.
 *
 *   1. Draw a random light and shadow board and look at its fields. That board is the solution.
 *   2. Put one number in every field (its size), at a random cell of the field.
 *   3. Colour a few plain cells where the rules cannot decide, until the grader can solve the
 *      puzzle with the techniques its tier allows.
 *   4. Take those coloured cells away again in random order, keeping each removal only while the
 *      puzzle stays solvable at that tier.
 *   5. Grade the result and accept it only if it is the requested difficulty; check by exhaustive
 *      search that exactly one solution is left.
 *
 * Everything is driven by the seed, so a seed always gives the same puzzle (this is what makes
 * daily puzzles the same for everyone).
 */
import type { Difficulty } from '../../../kit/def';
import { mixSeed } from '../../../shared/hash';
import { Rng } from '../../../shared/rng';
import { geometry } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { initialState, propagate, STAGE0, STAGE1 } from './rules';
import { solve } from './solver';
import { LIGHT, other, SHADOW, SIZES, type FieldsPuzzle } from './types';
import { fieldsOf } from './validate';

export const GENERATOR_V = 1;

/** Why attempts were thrown away (for tuning and tests). */
export const attemptStats = { shape: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0 };

interface Tier {
  /** The stage the puzzle is made solvable with. */
  removeWith: Stage;
  needs: (g: Grade) => boolean;
  /** The fewest fields a board may have. */
  minFields: number;
  /** The biggest field allowed, and how many one-cell fields. */
  maxField: number;
  maxSingles: (n: number) => number;
}

const TIER: Record<Difficulty, Tier> = {
  easy: { removeWith: 0, needs: (g) => g.stage === 0, minFields: 6, maxField: 7, maxSingles: (n) => n },
  medium: { removeWith: 1, needs: (g) => g.stage === 1, minFields: 7, maxField: 9, maxSingles: (n) => n },
  hard: { removeWith: 2, needs: (g) => g.stage === 2 && g.probes < 30, minFields: 10, maxField: 12, maxSingles: (n) => n - 2 },
  expert: { removeWith: 2, needs: (g) => g.stage >= 2 && g.probes + g.deepProbes * 3 >= 30, minFields: 12, maxField: 14, maxSingles: (n) => n - 3 },
};

/* ------------------------------------------------------------------ boards */

/**
 * A random light and shadow board whose fields are all of a sensible size. Start from noise, then
 * flip cells (mostly inside fields that are too big, or one-cell fields) and keep every flip that
 * does not make things worse.
 */
function randomBoard(rng: Rng, n: number, rule: Tier): number[] | null {
  const g = geometry(n);
  const empty = new Array<number>(g.size).fill(-1);
  const cells: number[] = Array.from({ length: g.size }, () => (rng.chance(0.5) ? LIGHT : SHADOW));
  const maxSingles = rule.maxSingles(n);
  const penalty = (list: ReturnType<typeof fieldsOf>): number => {
    let p = 0;
    let singles = 0;
    for (const f of list) {
      if (f.cells.length > rule.maxField) p += (f.cells.length - rule.maxField) ** 2;
      if (f.cells.length === 1) singles++;
    }
    if (singles > maxSingles) p += 2 * (singles - maxSingles);
    if (list.length < rule.minFields) p += 3 * (rule.minFields - list.length);
    return p;
  };
  let list = fieldsOf(n, cells, empty);
  let now = penalty(list);
  for (let step = 0; step < 40 * g.size && now > 0; step++) {
    let cell: number;
    const roll = rng.float();
    const bad = list.filter((f) => f.cells.length > rule.maxField || f.cells.length === 1);
    if (roll < 0.7 && bad.length > 0) cell = rng.pick(rng.pick(bad).cells);
    else cell = rng.int(g.size);
    cells[cell] = other(cells[cell] as number);
    const nextList = fieldsOf(n, cells, empty);
    const next = penalty(nextList);
    if (next <= now) {
      list = nextList;
      now = next;
    } else cells[cell] = other(cells[cell] as number);
  }
  return now === 0 ? cells : null;
}
const uniqueSolution = (p: Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>, solution: number[]): boolean => {
  const r = solve(initialState(p), p, 2);
  const only = r.solutions[0];
  return !r.gaveUp && r.solutions.length === 1 && !!only && only.every((v, i) => v === solution[i]);
};

function buildPuzzle(difficulty: Difficulty, seed: number, rng: Rng): FieldsPuzzle | null {
  const n = SIZES[difficulty];
  const g = geometry(n);
  const size = g.size;
  const rule = TIER[difficulty];

  const solution = randomBoard(rng, n, rule);
  if (!solution) {
    attemptStats.shape++;
    return null;
  }
  const fieldList = fieldsOf(n, solution, new Array<number>(size).fill(-1));

  // one number per field, at a random cell of it
  const clues = new Array<number>(size).fill(-1);
  const given = new Array<number>(size).fill(0);
  for (const f of fieldList) {
    const cell = rng.pick(f.cells);
    clues[cell] = f.cells.length;
    given[cell] = f.colour;
  }
  const base = { n, clues, given };
  const numbered = given.slice();

  // colour plain cells where the technique allowed for the tier cannot decide, until it can
  for (let repair = 0; repair < size; repair++) {
    if (grade(base, rule.removeWith).solved) break;
    const s = initialState(base);
    propagate(s, rule.removeWith === 0 ? STAGE0 : STAGE1);
    const open = s.undecided();
    const pool = open.length > 0 ? open : [...Array(size).keys()].filter((i) => given[i] === 0);
    const cell = rng.pick(pool);
    given[cell] = solution[cell] as number;
  }
  if (!grade(base, rule.removeWith).solved) {
    attemptStats.ungraded++;
    return null;
  }

  // take the plain coloured cells away again where the puzzle does not need them
  const removable: number[] = [];
  for (let i = 0; i < size; i++) if (given[i] !== 0 && numbered[i] === 0) removable.push(i);
  rng.shuffle(removable);
  for (const cell of removable) {
    const keep = given[cell] as number;
    given[cell] = 0;
    if (!grade(base, rule.removeWith).solved) given[cell] = keep;
  }

  const result = grade(base, 3);
  if (!result.solved) {
    attemptStats.ungraded++;
    return null;
  }
  if (!rule.needs(result)) {
    attemptStats.wrongTier++;
    return null;
  }
  if (!uniqueSolution(base, solution)) {
    attemptStats.notUnique++;
    return null;
  }
  attemptStats.ok++;
  return { v: 1, seed, difficulty, variant: 'classic', n, clues, given, solution, score: result.score };
}


/** The puzzle of a seed. */
export function generateFieldsPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): FieldsPuzzle {
  const master = new Rng(mixSeed('fields', GENERATOR_V, difficulty, seed));
  for (let attempt = 0; attempt < 600; attempt++) {
    const p = buildPuzzle(difficulty, seed, master.fork());
    if (p) return p;
  }
  throw new Error(`Fields: could not make a ${difficulty} puzzle for seed ${seed}`);
}

