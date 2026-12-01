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
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { boardGeometry } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { initialState, propagate, STAGE_0_RULES, STAGE_1_RULES } from './rules';
import { solve } from './solver';
import { LIGHT, otherColour, SHADOW, SIZES, type FieldsPuzzle } from './types';
import { fieldsOf } from './validate';

export const GENERATOR_VERSION = 1;

/** Why attempts were thrown away (for tuning and tests). */
export const attemptStats = { shape: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0 };

interface Tier {
  /** The stage the puzzle is made solvable with. */
  removeWith: Stage;
  needs: (result: Grade) => boolean;
  /** The fewest fields a board may have. */
  minFields: number;
  /** The biggest field allowed, and how many one-cell fields. */
  maxField: number;
  maxSingles: (size: number) => number;
}

const TIERS: Record<Difficulty, Tier> = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, minFields: 6, maxField: 7, maxSingles: (size) => size },
  medium: { removeWith: 1, needs: (result) => result.stage === 1, minFields: 7, maxField: 9, maxSingles: (size) => size },
  hard: { removeWith: 2, needs: (result) => result.stage === 2 && result.probes < 30, minFields: 10, maxField: 12, maxSingles: (size) => size - 2 },
  expert: { removeWith: 2, needs: (result) => result.stage >= 2 && result.probes + result.deepProbes * 3 >= 30, minFields: 12, maxField: 14, maxSingles: (size) => size - 3 },
};

/* ------------------------------------------------------------------ boards */

/**
 * A random light and shadow board whose fields are all of a sensible size. Start from noise, then
 * flip cells (mostly inside fields that are too big, or one-cell fields) and keep every flip that
 * does not make things worse.
 */
function randomBoard(random: SeededRandom, size: number, tier: Tier): number[] | null {
  const geometry = boardGeometry(size);
  const noClues = new Array<number>(geometry.cellCount).fill(-1);
  const cells: number[] = Array.from({ length: geometry.cellCount }, () => (random.chance(0.5) ? LIGHT : SHADOW));
  const maxSingles = tier.maxSingles(size);
  const penalty = (list: ReturnType<typeof fieldsOf>): number => {
    let total = 0;
    let singles = 0;
    for (const field of list) {
      if (field.cells.length > tier.maxField) total += (field.cells.length - tier.maxField) ** 2;
      if (field.cells.length === 1) singles++;
    }
    if (singles > maxSingles) total += 2 * (singles - maxSingles);
    if (list.length < tier.minFields) total += 3 * (tier.minFields - list.length);
    return total;
  };
  let fields = fieldsOf(size, cells, noClues);
  let currentPenalty = penalty(fields);
  for (let step = 0; step < 40 * geometry.cellCount && currentPenalty > 0; step++) {
    let cell: number;
    const roll = random.nextFloat();
    const badFields = fields.filter((field) => field.cells.length > tier.maxField || field.cells.length === 1);
    if (roll < 0.7 && badFields.length > 0) cell = random.pickOne(random.pickOne(badFields).cells);
    else cell = random.nextInt(geometry.cellCount);
    cells[cell] = otherColour(cells[cell] as number);
    const nextFields = fieldsOf(size, cells, noClues);
    const nextPenalty = penalty(nextFields);
    if (nextPenalty <= currentPenalty) {
      fields = nextFields;
      currentPenalty = nextPenalty;
    } else cells[cell] = otherColour(cells[cell] as number);
  }
  return currentPenalty === 0 ? cells : null;
}
const hasUniqueSolution = (puzzle: Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>, solution: number[]): boolean => {
  const search = solve(initialState(puzzle), puzzle, 2);
  const onlySolution = search.solutions[0];
  return !search.gaveUp && search.solutions.length === 1 && !!onlySolution && onlySolution.every((value, i) => value === solution[i]);
};

function buildPuzzle(difficulty: Difficulty, seed: number, random: SeededRandom): FieldsPuzzle | null {
  const size = SIZES[difficulty];
  const geometry = boardGeometry(size);
  const cellCount = geometry.cellCount;
  const tier = TIERS[difficulty];

  const solution = randomBoard(random, size, tier);
  if (!solution) {
    attemptStats.shape++;
    return null;
  }
  const fieldList = fieldsOf(size, solution, new Array<number>(cellCount).fill(-1));

  // one number per field, at a random cell of it
  const clues = new Array<number>(cellCount).fill(-1);
  const given = new Array<number>(cellCount).fill(0);
  for (const field of fieldList) {
    const cell = random.pickOne(field.cells);
    clues[cell] = field.cells.length;
    given[cell] = field.colour;
  }
  const shape = { n: size, clues, given };
  const numbered = given.slice();

  // colour plain cells where the technique allowed for the tier cannot decide, until it can
  for (let repair = 0; repair < cellCount; repair++) {
    if (grade(shape, tier.removeWith).solved) break;
    const state = initialState(shape);
    propagate(state, tier.removeWith === 0 ? STAGE_0_RULES : STAGE_1_RULES);
    const undecided = state.undecidedCells();
    const pool = undecided.length > 0 ? undecided : [...Array(cellCount).keys()].filter((i) => given[i] === 0);
    const cell = random.pickOne(pool);
    given[cell] = solution[cell] as number;
  }
  if (!grade(shape, tier.removeWith).solved) {
    attemptStats.ungraded++;
    return null;
  }

  // take the plain coloured cells away again where the puzzle does not need them
  const removable: number[] = [];
  for (let i = 0; i < cellCount; i++) if (given[i] !== 0 && numbered[i] === 0) removable.push(i);
  random.shuffle(removable);
  for (const cell of removable) {
    const keep = given[cell] as number;
    given[cell] = 0;
    if (!grade(shape, tier.removeWith).solved) given[cell] = keep;
  }

  const result = grade(shape, 3);
  if (!result.solved) {
    attemptStats.ungraded++;
    return null;
  }
  if (!tier.needs(result)) {
    attemptStats.wrongTier++;
    return null;
  }
  if (!hasUniqueSolution(shape, solution)) {
    attemptStats.notUnique++;
    return null;
  }
  attemptStats.ok++;
  return { v: 1, seed, difficulty, variant: 'classic', n: size, clues, given, solution, score: result.score };
}


/** The puzzle of a seed. */
export function generateFieldsPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): FieldsPuzzle {
  const seedRandom = new SeededRandom(mixSeed('fields', GENERATOR_VERSION, difficulty, seed));
  for (let attempt = 0; attempt < 600; attempt++) {
    const puzzle = buildPuzzle(difficulty, seed, seedRandom.fork());
    if (puzzle) return puzzle;
  }
  throw new Error(`Fields: could not make a ${difficulty} puzzle for seed ${seed}`);
}

