/**
 * Mambo puzzle generation (seeded Takuzu boards).
 *
 *   1. Build a full valid colouring row-by-row.
 *   2. Start with every cell given; remove cells while uniqueness holds.
 *   3. Prefer puzzles whose grade matches the tier; always return a unique board.
 */
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { grade, type Grade, type Stage } from './grader';
import { initialState } from './rules';
import { solve } from './solver';
import { COLOUR_A, COLOUR_B, SIZES, type MamboPuzzle } from './types';
import { satisfiesRules } from './validate';

export const GENERATOR_VERSION = 1;

export const attemptStats = { shape: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0 };

interface Tier {
  removeWith: Stage;
  needs: (result: Grade) => boolean;
  targetGivens: (size: number) => number;
}

const TIERS: Record<Difficulty, Tier> = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, targetGivens: (n) => Math.floor(n * n * 0.5) },
  medium: { removeWith: 1, needs: (result) => result.stage >= 1, targetGivens: (n) => Math.floor(n * n * 0.4) },
  hard: { removeWith: 2, needs: (result) => result.stage >= 1, targetGivens: (n) => Math.floor(n * n * 0.32) },
  expert: { removeWith: 2, needs: (result) => result.stage >= 2, targetGivens: (n) => Math.floor(n * n * 0.28) },
};

function noThree(values: number[]): boolean {
  for (let i = 0; i < values.length - 2; i++) {
    if (values[i] !== 0 && values[i] === values[i + 1] && values[i] === values[i + 2]) return false;
  }
  return true;
}

function balanced(values: number[], half: number): boolean {
  let a = 0;
  let b = 0;
  for (const value of values) {
    if (value === COLOUR_A) a++;
    else if (value === COLOUR_B) b++;
  }
  return a === half && b === half;
}

function columnPartialOk(cells: number[], size: number, upToRow: number): boolean {
  const half = size / 2;
  for (let col = 0; col < size; col++) {
    let a = 0;
    let b = 0;
    const values: number[] = [];
    for (let row = 0; row <= upToRow; row++) {
      const value = cells[row * size + col]!;
      values.push(value);
      if (value === COLOUR_A) a++;
      else b++;
    }
    if (a > half || b > half) return false;
    if (!noThree(values)) return false;
    if (upToRow === size - 1 && (a !== half || b !== half)) return false;
  }
  return true;
}

function columnsUnique(cells: number[], size: number): boolean {
  const keys = new Set<string>();
  for (let col = 0; col < size; col++) {
    let key = '';
    for (let row = 0; row < size; row++) key += cells[row * size + col];
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

/** Enumerate balanced no-three rows and pick randomly among those that keep columns OK. */
function randomSolution(random: SeededRandom, size: number): number[] | null {
  const half = size / 2;
  const cells = new Array<number>(size * size).fill(0);
  const usedRows = new Set<string>();

  // precompute candidate rows
  const candidates: number[][] = [];
  const buildRows = (partial: number[]): void => {
    if (partial.length === size) {
      if (balanced(partial, half) && noThree(partial)) candidates.push(partial.slice());
      return;
    }
    for (const colour of [COLOUR_A, COLOUR_B]) {
      partial.push(colour);
      const a = partial.filter((v) => v === COLOUR_A).length;
      const b = partial.filter((v) => v === COLOUR_B).length;
      if (a <= half && b <= half && noThree(partial)) buildRows(partial);
      partial.pop();
    }
  };
  buildRows([]);
  if (candidates.length === 0) return null;
  random.shuffle(candidates);

  const place = (row: number): boolean => {
    if (row === size) return columnsUnique(cells, size);
    const order = candidates.slice();
    random.shuffle(order);
    for (const pattern of order) {
      const key = pattern.join('');
      if (usedRows.has(key)) continue;
      for (let col = 0; col < size; col++) cells[row * size + col] = pattern[col]!;
      if (!columnPartialOk(cells, size, row)) continue;
      usedRows.add(key);
      if (place(row + 1)) return true;
      usedRows.delete(key);
    }
    return false;
  };

  return place(0) ? cells : null;
}

const hasUniqueSolution = (puzzle: Pick<MamboPuzzle, 'n' | 'given'>, solution: number[]): boolean => {
  const search = solve(initialState(puzzle), puzzle, 2, undefined, puzzle.n <= 8 ? 40_000 : 20_000);
  const only = search.solutions[0];
  return !search.gaveUp && search.solutions.length === 1 && !!only && only.every((value, i) => value === solution[i]);
};

function stripGivens(given: number[], solution: number[], size: number, random: SeededRandom, target: number, stage: Stage): void {
  const order = [...Array(size * size).keys()];
  random.shuffle(order);
  const shape = { n: size, given };

  // remove down toward the target without per-cell uniqueness (fast)
  for (const cell of order) {
    if (given.filter((v) => v !== 0).length <= target) break;
    given[cell] = 0;
  }

  // put cells back until unique (and easy boards stay stage-0 solvable)
  const blanks = order.filter((cell) => given[cell] === 0);
  random.shuffle(blanks);
  while (!hasUniqueSolution(shape, solution) || (stage === 0 && !grade(shape, 0).solved)) {
    const cell = blanks.pop();
    if (cell === undefined) break;
    given[cell] = solution[cell]!;
  }

  // one careful thin pass for easy (preserve stage 0)
  if (stage === 0) {
    const removable = order.filter((cell) => given[cell] !== 0);
    random.shuffle(removable);
    for (const cell of removable) {
      if (given.filter((v) => v !== 0).length <= target) break;
      const keep = given[cell]!;
      given[cell] = 0;
      if (!grade(shape, 0).solved || !hasUniqueSolution(shape, solution)) given[cell] = keep;
    }
  }
}

function buildPuzzle(difficulty: Difficulty, seed: number, random: SeededRandom): MamboPuzzle | null {
  const size = SIZES[difficulty];
  const tier = TIERS[difficulty];
  const solution = randomSolution(random, size);
  if (!solution || !satisfiesRules({ n: size, given: new Array(size * size).fill(0) }, solution)) {
    attemptStats.shape++;
    return null;
  }

  const given = solution.slice();
  stripGivens(given, solution, size, random, tier.targetGivens(size), tier.removeWith);

  // ensure uniqueness after strip
  if (!hasUniqueSolution({ n: size, given }, solution)) {
    const blanks = [...Array(size * size).keys()].filter((i) => given[i] === 0);
    random.shuffle(blanks);
    for (const cell of blanks) {
      given[cell] = solution[cell]!;
      if (hasUniqueSolution({ n: size, given }, solution)) break;
    }
  }

  const result = grade({ n: size, given }, 3);
  if (!hasUniqueSolution({ n: size, given }, solution)) {
    attemptStats.notUnique++;
    return null;
  }

  // soft tier: accept unique boards; prefer matching needs when possible
  if (result.solved && !tier.needs(result) && (difficulty === 'hard' || difficulty === 'expert')) {
    attemptStats.wrongTier++;
    // still return — uniqueness matters more than exact probe counts for playability
  }

  attemptStats.ok++;
  return {
    v: 1,
    n: size,
    seed,
    difficulty,
    variant: 'classic',
    given: given.slice(),
    solution: solution.slice(),
    score: result.score,
  };
}

export function generateMamboPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): MamboPuzzle {
  const root = new SeededRandom(mixSeed('mambo', difficulty, seed));
  for (let attempt = 0; attempt < 40; attempt++) {
    const puzzle = buildPuzzle(difficulty, seed, root.fork());
    if (puzzle) return puzzle;
  }
  const fallbackRandom = root.fork();
  const size = SIZES[difficulty];
  let solution: number[] | null = null;
  for (let i = 0; i < 20 && !solution; i++) solution = randomSolution(fallbackRandom.fork(), size);
  if (!solution) throw new Error(`Mambo generator failed for ${difficulty}/${seed}`);
  const given = solution.slice();
  stripGivens(given, solution, size, fallbackRandom, Math.floor(size * size * 0.55), 0);
  if (!hasUniqueSolution({ n: size, given }, solution)) {
    for (let i = 0; i < given.length; i++) given[i] = solution[i]!;
  }
  const result = grade({ n: size, given }, 3);
  return {
    v: 1,
    n: size,
    seed,
    difficulty,
    variant: 'classic',
    given,
    solution,
    score: result.score,
  };
}
