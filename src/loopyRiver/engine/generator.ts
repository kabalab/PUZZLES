/**
 * Making Loopy River puzzles.
 *
 *   1. Choose blocked cells so that the open cells could hold a loop (a loop alternates between
 *      the two colours of a chessboard, so the open cells must have as many of each).
 *   2. Find a random loop through every open cell (the exact solver with random choices).
 *   3. Put a wall on every edge the loop does not use: the puzzle is now certainly unique.
 *   4. Take walls away again in random order, keeping each removal only while the puzzle can
 *      still be solved with the techniques the difficulty allows.
 *   5. Grade the result and accept it only if it is the requested difficulty; check by exhaustive
 *      search that exactly one loop is left.
 *
 * Everything is driven by the seed, so a seed always gives the same puzzle (this is what makes
 * daily puzzles the same for everyone).
 */
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { boardGeometry } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { initialState } from './rules';
import { solve } from './solver';
import { SIZES, type LoopyPuzzle } from './types';

export const GENERATOR_VERSION = 1;

/** Why attempts were thrown away (for tuning and tests). */
export const attemptStats = { badBlocks: 0, noCycle: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0, stage0: 0, stage1: 0, stage2: 0, stage3: 0 };

interface Tier {
  /** The stage the puzzle is thinned out with. */
  removeWith: Stage;
  needs: (result: Grade) => boolean;
  /** How many cells are blocked (inclusive range; the parity of the board decides the exact pairs). */
  blockedRange: [number, number];
}

export const TIERS: Record<Difficulty, Tier> = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, blockedRange: [1, 3] },
  medium: { removeWith: 1, needs: (result) => result.stage === 1 && result.probes <= 16, blockedRange: [1, 4] },
  hard: { removeWith: 1, needs: (result) => result.stage >= 1 && result.probes >= 20 && result.probes < 60, blockedRange: [0, 3] },
  expert: { removeWith: 1, needs: (result) => result.stage >= 1 && result.probes >= 55, blockedRange: [0, 4] },
};

/** Blocked cells: as many of each chessboard colour as needed so a loop can exist. */
function chooseBlocked(random: SeededRandom, size: number, tier: Tier): number[] | null {
  for (let tries = 0; tries < 40; tries++) {
    const blocked = tryChooseBlocked(random, size, tier);
    if (blocked) return blocked;
  }
  return null;
}

function tryChooseBlocked(random: SeededRandom, size: number, tier: Tier): number[] | null {
  const geometry = boardGeometry(size);
  const blocked = new Array<number>(geometry.cellCount).fill(0);
  const wanted = tier.blockedRange[0] + random.nextInt(tier.blockedRange[1] - tier.blockedRange[0] + 1);
  // an odd board has one more cell of the first colour, which must be among the blocked
  const oddCellExtra = size % 2 === 1 ? 1 : 0;
  const secondColourCount = Math.floor((wanted - oddCellExtra) / 2);
  const firstColourCount = secondColourCount + oddCellExtra;
  const colourOf = (i: number): number => (Math.floor(i / size) + (i % size)) % 2;
  const cellsOfColour = (wantedColour: number): number[] => random.shuffle(Array.from({ length: geometry.cellCount }, (_, i) => i).filter((i) => colourOf(i) === wantedColour));
  for (const i of cellsOfColour(0).slice(0, firstColourCount)) blocked[i] = 1;
  for (const i of cellsOfColour(1).slice(0, secondColourCount)) blocked[i] = 1;
  // every open cell needs two open neighbours, or no loop can pass through it
  for (let i = 0; i < geometry.cellCount; i++) {
    if (blocked[i]) continue;
    let openNeighbours = 0;
    for (const edge of geometry.edgesAround[i] as number[]) {
      const other = (geometry.firstCellOf[edge] as number) === i ? (geometry.secondCellOf[edge] as number) : (geometry.firstCellOf[edge] as number);
      if (!blocked[other]) openNeighbours++;
    }
    if (openNeighbours < 2) return null;
  }
  return blocked;
}

const hasUniqueLoop = (puzzle: Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>, solution: number[]): boolean => {
  const search = solve(initialState(puzzle), 2, 60_000);
  const onlySolution = search.solutions[0];
  return !search.gaveUp && search.solutions.length === 1 && !!onlySolution && onlySolution.every((value, i) => value === solution[i]);
};

export function buildPuzzle(difficulty: Difficulty, seed: number, random: SeededRandom): LoopyPuzzle | null {
  const size = SIZES[difficulty];
  const geometry = boardGeometry(size);
  const tier = TIERS[difficulty];

  const blocked = chooseBlocked(random, size, tier);
  if (!blocked) {
    attemptStats.badBlocks++;
    return null;
  }
  const unwalled = { n: size, blocked, walls: new Array<number>(geometry.edgeCount).fill(0) };
  const loopSearch = solve(initialState(unwalled), 1, 4000, random);
  const solution = loopSearch.solutions[0];
  if (!solution) {
    attemptStats.noCycle++;
    return null;
  }

  // wall off every edge between open cells that the loop does not use, then take walls away
  const walls = new Array<number>(geometry.edgeCount).fill(0);
  const candidates: number[] = [];
  for (let edge = 0; edge < geometry.edgeCount; edge++) {
    if (blocked[geometry.firstCellOf[edge] as number] || blocked[geometry.secondCellOf[edge] as number] || solution[edge] === 1) continue;
    walls[edge] = 1;
    candidates.push(edge);
  }
  const shape = { n: size, blocked, walls };
  random.shuffle(candidates);
  for (const edge of candidates) {
    walls[edge] = 0;
    if (!grade(shape, tier.removeWith).solved) walls[edge] = 1;
  }

  // a puzzle with hardly any walls feels empty: put some back (more walls never make it harder)
  const wallCount = (): number => walls.reduce((total, wall) => total + wall, 0);
  for (const edge of candidates) {
    if (wallCount() >= size) break;
    walls[edge] = 1;
  }
  const result = grade(shape, 3);
  if (!result.solved) {
    attemptStats.ungraded++;
    return null;
  }
  attemptStats[`stage${result.stage}` as 'stage0']++;
  if (!tier.needs(result)) {
    attemptStats.wrongTier++;
    return null;
  }
  if (!hasUniqueLoop(shape, solution)) {
    attemptStats.notUnique++;
    return null;
  }
  attemptStats.ok++;
  return { v: 1, seed, difficulty, variant: 'classic', n: size, blocked, walls, solution, score: result.score };
}

/** The puzzle of a seed. */
export function generateLoopyPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): LoopyPuzzle {
  const seedRandom = new SeededRandom(mixSeed('loopy', GENERATOR_VERSION, difficulty, seed));
  for (let attempt = 0; attempt < 400; attempt++) {
    const puzzle = buildPuzzle(difficulty, seed, seedRandom.fork());
    if (puzzle) return puzzle;
  }
  throw new Error(`Loopy River: could not make a ${difficulty} puzzle for seed ${seed}`);
}
