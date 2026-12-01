/**
 * Making Inkflow puzzles.
 *
 *   1. Grow a random shape (or two) that obeys the rules, so a solution exists.
 *   2. Print a number on every empty cell: the run lengths of ink around it (per colour with two
 *      inks). Check by exhaustive search that one solution is left.
 *   3. Take numbers (and given inks) away in random order, keeping each removal only while the
 *      puzzle stays certified: one solution, and solvable by the grader at the wanted level.
 *   4. Grade the result and accept it only if it is the requested difficulty.
 *
 * Everything is driven by the seed, so a seed always gives the same puzzle (this is what makes
 * daily puzzles the same for everyone).
 */
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { boardGeometry, runCodeAround } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { portRow } from './ribbon';
import { initialState } from './rules';
import { solve } from './solver';
import { FIXED_EMPTY, FREE, GIVEN_A, GIVEN_B, inkCount, PUZZLE_FORMAT, RIBBON_SIZE, SIZES, type InkPuzzle } from './types';

export const GENERATOR_VERSION = 3;

/** Why attempts were thrown away (for tuning and tests). */
export const attemptStats = { grow: 0, notUnique: 0, ungraded: 0, wrongTier: 0, ok: 0 };

interface PuzzleSpec {
  difficulty: Difficulty;
  seed: number;
  inks: 1 | 2;
  size: number;
  /** Cells fixed by the ribbon's link from the board above (FREE for an ordinary puzzle). */
  fixed: number[];
  /**
   * A ribbon board's bottom row: what the solution must hold there (0 empty, 1 ink A, 2 ink B)
   * so the next board can continue it. It is not given to the player. Null for other puzzles.
   */
  bottomRow: number[] | null;
  /** May the puzzle give away inked cells to make its solution unique? (Never on a ribbon.) */
  allowGivens: boolean;
  /** Accept any certified puzzle, not only one of the requested grade (the last resort). */
  relaxed?: boolean;
}

/** Which stage each difficulty is solved with, and the stage it must actually need. */
const TIERS: Record<Difficulty, { removeWith: Stage; needs: (result: Grade) => boolean; inkFraction: number }> = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, inkFraction: 0.42 },
  medium: { removeWith: 1, needs: (result) => result.stage === 1, inkFraction: 0.42 },
  hard: { removeWith: 2, needs: (result) => result.stage === 2, inkFraction: 0.44 },
  expert: { removeWith: 2, needs: (result) => result.stage >= 2 && result.probes + result.deepProbes * 3 >= 12, inkFraction: 0.46 },
};

/* ------------------------------------------------------------------ shapes */

/** A cell the shape could grow into, and how likely it is to be picked. */
interface GrowthOption {
  cell: number;
  weight: number;
}

/** Grow a valid solution. Returns null when this attempt gets stuck. */
function growSolution(random: SeededRandom, spec: PuzzleSpec): number[] | null {
  const { size, inks, fixed } = spec;
  const geometry = boardGeometry(size);
  const cellCount = geometry.cellCount;
  const solution = new Array<number>(cellCount).fill(0);
  for (let i = 0; i < cellCount; i++) {
    if (fixed[i] === GIVEN_A) solution[i] = 1;
    if (fixed[i] === GIVEN_B) solution[i] = 2;
  }
  // the bottom row of a ribbon board is decided in advance; nothing else may grow into it
  const bottomStart = cellCount - size;
  const settled = (i: number): boolean => fixed[i] !== FREE || (spec.bottomRow !== null && i >= bottomStart);
  if (spec.bottomRow) spec.bottomRow.forEach((value, col) => (solution[bottomStart + col] = value));
  const isFreeOrGiven = (i: number): boolean => fixed[i] === FREE || fixed[i] === GIVEN_A || fixed[i] === GIVEN_B;
  // the two inks may touch freely; the only thing a new cell must avoid is a full 2 x 2 block
  const canPlace = (i: number, _colour: number): boolean => {
    if (solution[i] !== 0 || settled(i)) return false;
    for (const blockId of geometry.blocksOf[i] as number[]) {
      let inkedCells = 0;
      for (const cell of geometry.blocks[blockId] as number[]) if (cell !== i && solution[cell] !== 0) inkedCells++;
      if (inkedCells === 3) return false;
    }
    return true;
  };

  const usableCount = [...Array(cellCount).keys()].filter((i) => !settled(i)).length + size;
  const targetEach = Math.max(4, Math.round((usableCount * TIERS[spec.difficulty].inkFraction * (0.9 + random.nextFloat() * 0.25)) / inks));

  for (let colour = 1; colour <= inks; colour++) {
    // the cells of this colour so far (the ribbon's links)
    if (!solution.includes(colour)) {
      const starts = [...Array(cellCount).keys()].filter((i) => canPlace(i, colour));
      if (starts.length === 0) return null;
      solution[random.pickOne(starts)] = colour;
    }
    // join separate pieces by the shortest wandering route
    for (let guard = 0; guard < 8; guard++) {
      const pieces = pieceList(geometry.size, solution, colour);
      if (pieces.length <= 1) break;
      const route = connect(random, spec, solution, pieces, colour, canPlace);
      if (!route) return null;
      for (const cell of route) {
        if (!canPlace(cell, colour)) return null;
        solution[cell] = colour;
      }
    }
  }

  // then grow the inks in turn, so that they weave around each other instead of one taking
  // all the room; a cell beside the other ink is favoured, so the two shapes hug and wind together
  const grow = (colour: number): boolean => {
    const options: GrowthOption[] = [];
    for (let i = 0; i < cellCount; i++) {
      if (solution[i] !== colour) continue;
      for (const neighbour of geometry.neighbours[i] as number[]) {
        if (!canPlace(neighbour, colour) || !isFreeOrGiven(neighbour)) continue;
        let touching = 0;
        let touchingOther = 0;
        for (const nextNeighbour of geometry.neighbours[neighbour] as number[]) {
          if (solution[nextNeighbour] === colour) touching++;
          else if (solution[nextNeighbour] !== 0) touchingOther++;
        }
        // cells that touch the shape at only one side are favoured, so it grows in branches
        options.push({ cell: neighbour, weight: (touching === 1 ? 4 : 1) * (touchingOther > 0 ? 5 : 1) });
      }
    }
    if (options.length === 0) return false;
    const total = options.reduce((sum, option) => sum + option.weight, 0);
    let remaining = random.nextFloat() * total;
    let chosen = options[0] as GrowthOption;
    for (const option of options) {
      remaining -= option.weight;
      if (remaining <= 0) {
        chosen = option;
        break;
      }
    }
    solution[chosen.cell] = colour;
    return true;
  };
  const counts = new Array<number>(inks + 1).fill(0);
  for (const value of solution) if (value > 0) counts[value] = (counts[value] as number) + 1;
  const stuck = new Array<boolean>(inks + 1).fill(false);
  for (let guard = 0; guard < cellCount * 6 * inks; guard++) {
    let any = false;
    for (let colour = 1; colour <= inks; colour++) {
      if (stuck[colour] || (counts[colour] as number) >= targetEach) continue;
      if (grow(colour)) {
        counts[colour] = (counts[colour] as number) + 1;
        any = true;
      } else stuck[colour] = true;
    }
    if (!any) break;
  }
  for (let colour = 1; colour <= inks; colour++) if ((counts[colour] as number) < Math.min(targetEach, 4)) return null;
  return solution;
}

/** The groups of this colour so far, each a list of cells. */
function pieceList(size: number, solution: number[], colour: number): number[][] {
  const geometry = boardGeometry(size);
  const seen = new Uint8Array(geometry.cellCount);
  const pieces: number[][] = [];
  for (let i = 0; i < geometry.cellCount; i++) {
    if (seen[i] || solution[i] !== colour) continue;
    const piece = [i];
    seen[i] = 1;
    for (let k = 0; k < piece.length; k++) {
      for (const neighbour of geometry.neighbours[piece[k] as number] as number[]) {
        if (!seen[neighbour] && solution[neighbour] === colour) {
          seen[neighbour] = 1;
          piece.push(neighbour);
        }
      }
    }
    pieces.push(piece);
  }
  return pieces;
}

/** A route of new cells joining the first piece to the nearest other piece (random among equals). */
function connect(
  random: SeededRandom,
  spec: PuzzleSpec,
  solution: number[],
  pieces: number[][],
  colour: number,
  canPlace: (i: number, colour: number) => boolean,
): number[] | null {
  const geometry = boardGeometry(spec.size);
  const from = pieces[0] as number[];
  const owner = new Int32Array(geometry.cellCount).fill(-1);
  pieces.forEach((piece, pieceIndex) => piece.forEach((cell) => (owner[cell] = pieceIndex)));
  const previous = new Int32Array(geometry.cellCount).fill(-2);
  const noise = Array.from({ length: geometry.cellCount }, () => random.nextFloat());
  // a Dijkstra with random small costs, so routes wander instead of always taking the same line
  const distance = new Float64Array(geometry.cellCount).fill(Infinity);
  const queue: number[] = [];
  for (const cell of from) {
    distance[cell] = 0;
    previous[cell] = -1;
    queue.push(cell);
  }
  let goal = -1;
  while (queue.length > 0) {
    let bestIndex = 0;
    for (let i = 1; i < queue.length; i++) if ((distance[queue[i] as number] as number) < (distance[queue[bestIndex] as number] as number)) bestIndex = i;
    const current = queue.splice(bestIndex, 1)[0] as number;
    if (owner[current] > 0) {
      goal = current;
      break;
    }
    for (const neighbour of geometry.neighbours[current] as number[]) {
      const isPiece = solution[neighbour] === colour;
      if (!isPiece && !canPlace(neighbour, colour)) continue;
      const newDistance = (distance[current] as number) + (isPiece ? 0 : 1 + (noise[neighbour] as number) * 0.9);
      if (newDistance < (distance[neighbour] as number)) {
        distance[neighbour] = newDistance;
        previous[neighbour] = current;
        queue.push(neighbour);
      }
    }
  }
  if (goal < 0) return null;
  const route: number[] = [];
  for (let cell = previous[goal] as number; cell >= 0 && solution[cell] !== colour; cell = previous[cell] as number) route.push(cell);
  return route.reverse();
}

/* ----------------------------------------------------------------- puzzles */

const hasUniqueSolution = (puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'cluesB' | 'fixed'>, solution: number[]): boolean => {
  const search = solve(initialState(puzzle), puzzle, 2);
  const onlySolution = search.solutions[0];
  return search.solutions.length === 1 && !!onlySolution && onlySolution.every((value, i) => value === solution[i]);
};

function buildPuzzle(spec: PuzzleSpec, random: SeededRandom): InkPuzzle | null {
  const { size, inks } = spec;
  const geometry = boardGeometry(size);
  const cellCount = geometry.cellCount;
  const solution = growSolution(random, spec);
  if (!solution) {
    attemptStats.grow++;
    return null;
  }
  // every empty cell that is not part of a link starts with its number; one ink's runs
  // count any ink, two inks count each colour separately. A ribbon board's bottom row is the
  // next board's top row, drawn once with the next board's cells under it, so it carries no
  // numbers (they would seem to count cells they do not).
  const clues = new Array<number>(cellCount).fill(-1);
  const cluesB = new Array<number>(cellCount).fill(-1);
  for (let i = 0; i < cellCount; i++) {
    if (solution[i] !== 0 || spec.fixed[i] !== FREE) continue;
    if (spec.bottomRow && i >= cellCount - size) continue;
    if (inks === 1) {
      clues[i] = runCodeAround(geometry, i, (cell) => solution[cell] !== 0);
      cluesB[i] = 0;
    } else {
      clues[i] = runCodeAround(geometry, i, (cell) => solution[cell] === 1);
      cluesB[i] = runCodeAround(geometry, i, (cell) => solution[cell] === 2);
    }
  }
  const fixed = spec.fixed.slice();
  const shape = { n: size, inks, clues, cluesB, fixed };
  // if the numbers alone leave more than one solution, give away an ink where the two differ
  // (an ordinary puzzle only; a ribbon board throws the attempt away instead)
  for (let repair = 0; repair < 16; repair++) {
    const solutions = solve(initialState(shape), shape, 2).solutions;
    const alternative = solutions.find((candidate) => candidate.some((value, i) => value !== solution[i]));
    if (!alternative || !spec.allowGivens) break;
    const cell = alternative.findIndex((value, i) => value !== solution[i] && solution[i] !== 0 && fixed[i] === FREE);
    if (cell < 0) break;
    fixed[cell] = solution[cell] === 1 ? GIVEN_A : GIVEN_B;
  }
  if (!hasUniqueSolution(shape, solution)) {
    attemptStats.notUnique++;
    return null;
  }

  const tier = TIERS[spec.difficulty];
  const removable: { kind: 'clue' | 'given'; cell: number }[] = [];
  for (let i = 0; i < cellCount; i++) {
    if (clues[i]! >= 0) removable.push({ kind: 'clue', cell: i });
    else if (fixed[i] !== FREE && spec.fixed[i] === FREE) removable.push({ kind: 'given', cell: i });
  }
  random.shuffle(removable);
  const accepts = (): boolean => {
    if (tier.removeWith <= 1) return grade(shape, tier.removeWith).solved;
    // for the harder tiers the exhaustive check is the quick one; the grader confirms at the end
    return hasUniqueSolution(shape, solution) && grade(shape, tier.removeWith).solved;
  };
  for (const item of removable) {
    const keepClue = clues[item.cell] as number;
    const keepClueB = cluesB[item.cell] as number;
    const keepFixed = fixed[item.cell] as number;
    if (item.kind === 'clue') {
      clues[item.cell] = -1;
      cluesB[item.cell] = -1;
    } else fixed[item.cell] = FREE;
    if (!accepts()) {
      clues[item.cell] = keepClue;
      cluesB[item.cell] = keepClueB;
      fixed[item.cell] = keepFixed;
    }
  }
  const result = grade(shape, 3);
  if (!result.solved) {
    attemptStats.ungraded++;
    return null;
  }
  if (!spec.relaxed && !tier.needs(result)) {
    attemptStats.wrongTier++;
    return null;
  }
  if (!hasUniqueSolution(shape, solution)) return null;
  attemptStats.ok++;
  return {
    v: PUZZLE_FORMAT,
    seed: spec.seed,
    difficulty: spec.difficulty,
    variant: inks === 2 ? 'two' : 'one',
    n: size,
    inks,
    clues,
    cluesB,
    fixed,
    solution,
    score: result.score,
  };
}

/**
 * The puzzle of a seed. `variant` is "one" or "two" (the number of inks); a ribbon board is
 * written "one#12": board 12 of the ribbon whose seed this is.
 */
export function generateInkPuzzle(difficulty: Difficulty, seed: number, variant: string): InkPuzzle {
  const [kind, index] = variant.split('#');
  const inks = inkCount(kind ?? 'one');
  const ribbon = index !== undefined;
  const size = ribbon ? RIBBON_SIZE : SIZES[difficulty];
  const fixed = new Array<number>(size * size).fill(FREE);
  let bottomRow: number[] | null = null;
  if (ribbon) {
    const boardIndex = Number(index);
    if (boardIndex > 0) {
      const ports = portRow(seed, boardIndex - 1, inks, size);
      for (let col = 0; col < size; col++) fixed[col] = ports[col] === 1 ? GIVEN_A : ports[col] === 2 ? GIVEN_B : FIXED_EMPTY;
    }
    bottomRow = portRow(seed, boardIndex, inks, size);
  }
  const spec: PuzzleSpec = { difficulty, seed, inks, size, fixed, bottomRow, allowGivens: !ribbon };
  // two inks may touch since version 3; one ink is made exactly as before
  const version = inks === 2 ? GENERATOR_VERSION : 2;
  const seedRandom = new SeededRandom(mixSeed('inkflow', version, kind ?? 'one', difficulty, seed, ribbon ? index : ''));
  let best: InkPuzzle | null = null;
  // a small board (a ribbon's two inks especially) cannot always reach the hardest grades
  const relaxedAfter = ribbon ? 120 : 400;
  for (let attempt = 0; attempt < relaxedAfter + 200 && !best; attempt++) {
    best = buildPuzzle(attempt < relaxedAfter ? spec : { ...spec, relaxed: true }, seedRandom.fork());
  }
  if (!best) throw new Error(`Inkflow: could not make a ${difficulty} puzzle for seed ${seed}`);
  if (ribbon) best.variant = kind ?? 'one';
  return best;
}
