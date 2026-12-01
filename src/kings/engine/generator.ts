/**
 * Procedural puzzle generator. Everything runs locally; nothing is looked up.
 *
 * One attempt:
 *   1. pick a random king placement (one per row/column, nobody touching),
 *   2. grow one connected region out of every king (so that placement is a valid solution),
 *   3. count solutions with the exact solver; while there is a second solution, recolour a
 *      boundary cell that kills it (this never disturbs the intended kings),
 *   4. require the human-style ladder to solve it with no guessing,
 *   5. require the ladder-derived tier to equal the requested difficulty,
 *   6. apply shape filters and a duplicate filter.
 * Only a board that passes every check is ever returned.
 *
 * Steps 1 and 2 live in regionGrowth.ts, step 3's repair in uniquenessRepair.ts.
 */
import { canonicalLayoutKey, hashKey, regionSizes } from './board';
import { runLadder, summarize, tierOf } from './grader';
import { growRegions, randomKingPlacement, styleFor, type GrowStyle } from './regionGrowth';
import { SeededRandom, randomSeed } from '../../common/utils/random';
import { ROW_SEARCH_MAX, searchSolutions, type SearchBudget } from './solver';
import { DIFFICULTIES, type Difficulty, type Puzzle } from './types';
import { repairOnce } from './uniquenessRepair';
import { Geometry } from './unitGeometry';

export interface SizeWeight {
  size: number;
  weight: number;
}

export interface DifficultyConfig {
  /** Board sizes this difficulty draws from. Sizes deliberately overlap between difficulties. */
  sizes: SizeWeight[];
}

/**
 * Size ranges per difficulty. Difficulty itself comes from the technique tier (grader.ts),
 * so the ranges overlap on purpose: a dense 8x8 Expert is possible and a sprawling 10x10
 * can still be Hard. Larger boards simply make the harder tiers cheaper to find.
 * Tuned by measurement (see kings/research.md, "Measured results").
 */
export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  easy: { sizes: [{ size: 5, weight: 1 }, { size: 6, weight: 3 }, { size: 7, weight: 2 }] },
  medium: { sizes: [{ size: 6, weight: 1 }, { size: 7, weight: 3 }, { size: 8, weight: 3 }, { size: 9, weight: 1 }] },
  hard: { sizes: [{ size: 7, weight: 1 }, { size: 8, weight: 3 }, { size: 9, weight: 3 }, { size: 10, weight: 1 }] },
  expert: { sizes: [{ size: 8, weight: 2 }, { size: 9, weight: 3 }, { size: 10, weight: 3 }] },
};

/** Why attempts were rejected (and how many were accepted). */
export interface GenerateStats {
  attempts: number;
  accepted: number;
  notUnique: number;
  shape: number;
  unsolved: number;
  tooEasy: number;
  tooHard: number;
  duplicate: number;
}

export function newStats(): GenerateStats {
  return { attempts: 0, accepted: 0, notUnique: 0, shape: 0, unsolved: 0, tooEasy: 0, tooHard: 0, duplicate: 0 };
}

export interface GenerateOptions {
  difficulty: Difficulty;
  /** Same seed (and same `avoid`) gives the same puzzle. Defaults to a fresh random seed. */
  seed?: number;
  /** Force a board size (tests and custom games). */
  size?: number;
  /** Hashes of recent layouts that must not be repeated (see hashKey / canonicalLayoutKey). */
  avoid?: ReadonlySet<string>;
  /** Throw after this many attempts instead of searching forever (tests). */
  maxAttempts?: number;
  stats?: GenerateStats;
}

const MAX_REPAIRS = 200;
const ATTEMPTS_PER_SIZE = 600;
/** Largest share of the board one region may cover. */
const MAX_REGION_SHARE = 0.4;

/**
 * How much solver work one candidate board may use before it is dropped, for boards above
 * ROW_SEARCH_MAX (steps of the search; about 4 microseconds each). Most candidates are settled
 * in a few thousand steps, but a few take seconds (measured at 15x15: median 18 ms, 99th
 * percentile 9 s), and a fresh candidate is cheaper than settling one of those. The yield of
 * usable boards per second was best with a small allowance (15x15, in 40 s: 20 boards at
 * 40,000 steps, 10 at 150,000, 5 at 600,000, 4 at 2,400,000). Tunable.
 */
export const SEARCH_NODES_PER_ATTEMPT = { value: 40_000 };

/* ------------------------------------------------------------------------------------------ */
/* Filters                                                                                      */
/* ------------------------------------------------------------------------------------------ */

function shapeAcceptable(size: number, regions: readonly number[], difficulty: Difficulty): boolean {
  const maxAllowed = Math.floor(size * size * MAX_REGION_SHARE);
  let singletons = 0;
  for (const regionSize of regionSizes(size, regions)) {
    if (regionSize > maxAllowed) return false;
    if (regionSize === 1) singletons++;
  }
  return singletons <= (difficulty === 'easy' ? 1 : 0);
}

const tierIndex = (difficulty: Difficulty): number => DIFFICULTIES.indexOf(difficulty);

function sameSolution(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Give regions random ids so that region number never correlates with the king's row. */
function relabel(regions: readonly number[], size: number, random: SeededRandom): number[] {
  const newIdOf = random.shuffle(Array.from({ length: size }, (_, i) => i));
  return regions.map((region) => newIdOf[region] as number);
}

/* ------------------------------------------------------------------------------------------ */
/* One attempt, and the search loop                                                             */
/* ------------------------------------------------------------------------------------------ */

export type TierTarget = Difficulty | 'any';

/** A candidate that passed every certification step except possibly the tier match. */
export interface Candidate {
  puzzle: Puzzle;
  tier: Difficulty;
}

/**
 * Repair the layout until the seeded kings are its only solution. Returns false when that
 * fails or would cost too much solver work.
 */
function makeUnique(size: number, regions: number[], kingColumns: readonly number[], random: SeededRandom, minSize: number): boolean {
  const budget: SearchBudget | undefined = size > ROW_SEARCH_MAX ? { left: SEARCH_NODES_PER_ATTEMPT.value } : undefined;
  for (let repair = 0; repair <= MAX_REPAIRS; repair++) {
    const found = searchSolutions(size, regions, 2, budget);
    if (!found.complete) return false; // too costly to settle: give up on this layout
    const solutions = found.solutions;
    if (solutions.length === 0) throw new Error('internal error: the seeded placement is no longer a solution');
    if (solutions.length === 1) {
      if (!sameSolution(solutions[0] as number[], kingColumns)) throw new Error('internal error: unique solution differs from the seed');
      return true;
    }
    const otherSolution = solutions.find((solution) => !sameSolution(solution, kingColumns));
    if (!otherSolution || !repairOnce(size, regions, kingColumns, otherSolution, random, minSize)) return false;
  }
  return false;
}

export function attempt(
  size: number,
  target: TierTarget,
  random: SeededRandom,
  stats: GenerateStats,
  avoid?: ReadonlySet<string>,
  style: GrowStyle = styleFor(size),
): Candidate | null {
  stats.attempts++;
  const shapeRules: Difficulty = target === 'any' ? 'medium' : target;
  const minSize = shapeRules === 'easy' ? 1 : 2;
  const kingColumns = randomKingPlacement(size, random);
  const regions = growRegions(size, kingColumns, random, minSize, style);

  if (!makeUnique(size, regions, kingColumns, random, minSize)) {
    stats.notUnique++;
    return null;
  }

  // Relabel BEFORE grading: the ladder scans units in index order, so its path (and therefore
  // the grade) depends on region numbering. We must certify the exact board that ships.
  const labelled = relabel(regions, size, random);
  if (!shapeAcceptable(size, labelled, shapeRules)) {
    stats.shape++;
    return null;
  }

  const result = runLadder(new Geometry(size, labelled));
  if (!result.solved) {
    stats.unsolved++;
    return null;
  }
  const tier = tierOf(result) as Difficulty;
  if (target !== 'any' && tier !== target) {
    if (tierIndex(tier) < tierIndex(target)) stats.tooEasy++;
    else stats.tooHard++;
    return null;
  }

  if (avoid && avoid.has(hashKey(canonicalLayoutKey(size, labelled)))) {
    stats.duplicate++;
    return null;
  }
  stats.accepted++;
  return {
    tier,
    puzzle: { n: size, regions: labelled, solution: kingColumns, difficulty: tier, seed: 0, grade: summarize(result) },
  };
}

function pickSize(config: DifficultyConfig, random: SeededRandom): number {
  const total = config.sizes.reduce((sum, option) => sum + option.weight, 0);
  let roll = random.nextFloat() * total;
  for (const option of config.sizes) {
    roll -= option.weight;
    if (roll <= 0) return option.size;
  }
  return (config.sizes[config.sizes.length - 1] as SizeWeight).size;
}

/**
 * The search as a generator that yields after every attempt, so callers can run it to
 * completion (sync) or in time slices (async, keeping the UI responsive).
 */
export function* generationSteps(options: GenerateOptions): Generator<void, Puzzle, void> {
  const seed = options.seed ?? randomSeed();
  const random = new SeededRandom(seed);
  const config = DIFFICULTY_CONFIG[options.difficulty];
  const stats = options.stats ?? newStats();
  const limit = options.maxAttempts ?? Number.POSITIVE_INFINITY;
  let attempts = 0;
  for (;;) {
    const size = options.size ?? pickSize(config, random);
    for (let i = 0; i < ATTEMPTS_PER_SIZE; i++) {
      if (attempts++ >= limit) {
        throw new Error(`no ${options.difficulty} puzzle found in ${limit} attempts`);
      }
      const found = attempt(size, options.difficulty, random.fork(), stats, options.avoid);
      if (found) {
        found.puzzle.seed = seed;
        return found.puzzle;
      }
      yield;
    }
    // this size is not paying off for the requested tier; draw another size and carry on
  }
}

export function generatePuzzle(options: GenerateOptions): Puzzle {
  const steps = generationSteps(options);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export interface AsyncControl {
  cancelled: boolean;
}

/**
 * Same search, but hands control back to the event loop every `sliceMs`, so the interface
 * stays responsive when this runs on the main thread (the worker path does not need it, but
 * it lets the worker honour a cancel message).
 */
export async function generatePuzzleAsync(
  options: GenerateOptions,
  control: AsyncControl = { cancelled: false },
  sliceMs = 12,
): Promise<Puzzle | null> {
  // Always hand control back once before working, so a cancel issued right after the call
  // (e.g. the player changes difficulty at once) is honoured even for a very fast search.
  await Promise.resolve();
  const steps = generationSteps(options);
  let sliceStart = Date.now();
  for (;;) {
    if (control.cancelled) return null;
    const step = steps.next();
    if (step.done) return step.value;
    if (Date.now() - sliceStart >= sliceMs) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      sliceStart = Date.now();
    }
  }
}
