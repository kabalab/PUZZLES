/**
 * Mambo puzzle generation (seeded Takuzu boards with = / ≠ edge clues).
 *
 *   1. Build a full valid colouring row-by-row.
 *   2. Place ~15% of shared edges as = or ≠ from the solution.
 *   3. Strip givens while uniqueness holds under those edges.
 *   4. Drop edge clues that are not needed for uniqueness (so the ones kept matter).
 */
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { grade, type Grade, type Stage } from './grader';
import { initialState } from './rules';
import { solve } from './solver';
import { allAdjacencies, COLOUR_A, COLOUR_B, SIZES, type MamboEdge, type MamboPuzzle } from './types';
import { satisfiesRules } from './validate';

export const GENERATOR_VERSION = 2;

export const attemptStats = { shape: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0 };

/** Target fraction of all adjacencies that carry an = / ≠ clue. */
const EDGE_RATE = 0.15;

interface Tier {
  removeWith: Stage;
  needs: (result: Grade) => boolean;
  targetGivens: (size: number) => number;
}

const TIERS: Record<Difficulty, Tier> = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, targetGivens: (n) => Math.floor(n * n * 0.48) },
  medium: { removeWith: 1, needs: (result) => result.stage >= 1, targetGivens: (n) => Math.floor(n * n * 0.38) },
  hard: { removeWith: 2, needs: (result) => result.stage >= 1, targetGivens: (n) => Math.floor(n * n * 0.3) },
  expert: { removeWith: 2, needs: (result) => result.stage >= 2, targetGivens: (n) => Math.floor(n * n * 0.26) },
};

type Shape = Pick<MamboPuzzle, 'n' | 'given' | 'edges'>;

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

const hasUniqueSolution = (puzzle: Shape, solution: number[]): boolean => {
  const search = solve(initialState(puzzle), puzzle, 2, undefined, puzzle.n <= 8 ? 40_000 : 20_000);
  const only = search.solutions[0];
  return !search.gaveUp && search.solutions.length === 1 && !!only && only.every((value, i) => value === solution[i]);
};

/** Place ~15% of adjacencies as = / ≠ matching the solution. */
function placeEdges(solution: number[], size: number, random: SeededRandom): MamboEdge[] {
  const pairs = allAdjacencies(size);
  random.shuffle(pairs);
  const count = Math.max(1, Math.round(pairs.length * EDGE_RATE));
  const edges: MamboEdge[] = [];
  for (let i = 0; i < count && i < pairs.length; i++) {
    const { a, b } = pairs[i]!;
    edges.push({ a, b, kind: solution[a] === solution[b] ? 'eq' : 'neq' });
  }
  return edges;
}

/**
 * Keep edges that matter: removing one would make the board non-unique (or unsolvable at the
 * strip stage). Soft extras are trimmed so clues teach something.
 */
function trimRedundantEdges(given: number[], solution: number[], size: number, edges: MamboEdge[], random: SeededRandom): MamboEdge[] {
  if (edges.length === 0) return edges;
  const kept = edges.slice();
  random.shuffle(kept);
  const floor = Math.max(1, Math.round(allAdjacencies(size).length * 0.06));
  for (let i = kept.length - 1; i >= 0 && kept.length > floor; i--) {
    const trial = kept.slice(0, i).concat(kept.slice(i + 1));
    const shape: Shape = { n: size, given, edges: trial };
    if (hasUniqueSolution(shape, solution)) kept.splice(i, 1);
  }
  // if we trimmed too hard and uniqueness broke, put them all back
  if (!hasUniqueSolution({ n: size, given, edges: kept }, solution)) return edges;
  return kept;
}

function stripGivens(given: number[], solution: number[], size: number, edges: MamboEdge[], random: SeededRandom, target: number, stage: Stage): void {
  const order = [...Array(size * size).keys()];
  random.shuffle(order);
  const shape: Shape = { n: size, given, edges };

  for (const cell of order) {
    if (given.filter((v) => v !== 0).length <= target) break;
    given[cell] = 0;
  }

  const blanks = order.filter((cell) => given[cell] === 0);
  random.shuffle(blanks);
  while (!hasUniqueSolution(shape, solution) || (stage === 0 && !grade(shape, 0).solved)) {
    const cell = blanks.pop();
    if (cell === undefined) break;
    given[cell] = solution[cell]!;
  }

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
  if (!solution || !satisfiesRules({ n: size, given: new Array(size * size).fill(0), edges: [] }, solution)) {
    attemptStats.shape++;
    return null;
  }

  let edges = placeEdges(solution, size, random.fork());
  const given = solution.slice();
  stripGivens(given, solution, size, edges, random.fork(), tier.targetGivens(size), tier.removeWith);
  edges = trimRedundantEdges(given, solution, size, edges, random.fork());

  if (!hasUniqueSolution({ n: size, given, edges }, solution)) {
    const blanks = [...Array(size * size).keys()].filter((i) => given[i] === 0);
    random.shuffle(blanks);
    for (const cell of blanks) {
      given[cell] = solution[cell]!;
      if (hasUniqueSolution({ n: size, given, edges }, solution)) break;
    }
  }

  const result = grade({ n: size, given, edges }, 3);
  if (!hasUniqueSolution({ n: size, given, edges }, solution)) {
    attemptStats.notUnique++;
    return null;
  }

  if (result.solved && !tier.needs(result) && (difficulty === 'hard' || difficulty === 'expert')) {
    attemptStats.wrongTier++;
  }

  attemptStats.ok++;
  return {
    v: 2,
    n: size,
    seed,
    difficulty,
    variant: 'classic',
    given: given.slice(),
    solution: solution.slice(),
    edges,
    score: result.score,
  };
}

export function generateMamboPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): MamboPuzzle {
  const root = new SeededRandom(mixSeed('mambo', difficulty, seed, `v${GENERATOR_VERSION}`));
  for (let attempt = 0; attempt < 40; attempt++) {
    const puzzle = buildPuzzle(difficulty, seed, root.fork());
    if (puzzle) return puzzle;
  }
  const fallbackRandom = root.fork();
  const size = SIZES[difficulty];
  let solution: number[] | null = null;
  for (let i = 0; i < 20 && !solution; i++) solution = randomSolution(fallbackRandom.fork(), size);
  if (!solution) throw new Error(`Mambo generator failed for ${difficulty}/${seed}`);
  let edges = placeEdges(solution, size, fallbackRandom.fork());
  const given = solution.slice();
  stripGivens(given, solution, size, edges, fallbackRandom, Math.floor(size * size * 0.55), 0);
  edges = trimRedundantEdges(given, solution, size, edges, fallbackRandom.fork());
  if (!hasUniqueSolution({ n: size, given, edges }, solution)) {
    for (let i = 0; i < given.length; i++) given[i] = solution[i]!;
  }
  const result = grade({ n: size, given, edges }, 3);
  return {
    v: 2,
    n: size,
    seed,
    difficulty,
    variant: 'classic',
    given,
    solution,
    edges,
    score: result.score,
  };
}
