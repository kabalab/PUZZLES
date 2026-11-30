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
 */
import { canonicalLayoutKey, hashKey, orthNeighborTable, regionSizes } from './board';
import { runLadder, summarize, tierOf } from './grader';
import { Geometry } from './logic';
import { Rng, randomSeed } from '../../../shared/rng';
import { ROW_SEARCH_MAX, searchSolutions, type SearchBudget } from './solver';
import { DIFFICULTIES, type Difficulty, type Puzzle } from './types';

export interface SizeWeight {
  n: number;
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
 * Tuned with scripts/benchmark.ts (see research/kings.md, "Measured results").
 */
export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  easy: { sizes: [{ n: 5, weight: 1 }, { n: 6, weight: 3 }, { n: 7, weight: 2 }] },
  medium: { sizes: [{ n: 6, weight: 1 }, { n: 7, weight: 3 }, { n: 8, weight: 3 }, { n: 9, weight: 1 }] },
  hard: { sizes: [{ n: 7, weight: 1 }, { n: 8, weight: 3 }, { n: 9, weight: 3 }, { n: 10, weight: 1 }] },
  expert: { sizes: [{ n: 8, weight: 2 }, { n: 9, weight: 3 }, { n: 10, weight: 3 }] },
};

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
  /** Force a board size (tests and benchmarks). */
  size?: number;
  /** Hashes of recent layouts that must not be repeated (see hashKey / canonicalLayoutKey). */
  avoid?: ReadonlySet<string>;
  /** Throw after this many attempts instead of searching forever (tests and benchmarks). */
  maxAttempts?: number;
  stats?: GenerateStats;
}

const MAX_REPAIRS = 200;
const ATTEMPTS_PER_SIZE = 600;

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
/* Step 1: kings                                                                                */
/* ------------------------------------------------------------------------------------------ */

/** Uniformly random column permutation in which consecutive rows differ by at least 2 columns. */
export function randomKingPlacement(n: number, rng: Rng): number[] {
  const perm = Array.from({ length: n }, (_, i) => i);
  for (;;) {
    rng.shuffle(perm);
    let ok = true;
    for (let r = 0; r + 1 < n; r++) {
      if (Math.abs((perm[r] as number) - (perm[r + 1] as number)) < 2) {
        ok = false;
        break;
      }
    }
    if (ok) return perm.slice();
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Step 2: regions                                                                              */
/* ------------------------------------------------------------------------------------------ */

/**
 * How regions are grown. `snake` is how likely a region is to continue from its newest cell
 * (long thin shapes) rather than from anywhere on its edge (blobs); `spread` is how uneven the
 * region sizes are. Each is drawn from its range, per board (spread) or per region (snake).
 */
export interface GrowStyle {
  snake: readonly [number, number];
  spread: readonly [number, number];
}
export const DEFAULT_STYLE: GrowStyle = { snake: [0, 0.8], spread: [0.3, 0.9] };

/**
 * The growth style for a board size. Up to 12x12 it is the default, exactly as it always was.
 * Balanced layouts almost never have a unique solution on bigger boards, and when they do
 * they are almost all Hard or Expert (measured at 15x15: 17 usable boards in 30 s, 1 of them
 * Easy and none Medium). Letting the region sizes differ a lot (a few big regions, some tiny)
 * makes unique boards about seven times as common and brings Easy and Medium back, so the
 * unevenness is faded in from 13x13 up to full strength at 15x15.
 */
export function styleFor(n: number): GrowStyle {
  const t = Math.max(0, Math.min(1, (n - 12) / 3));
  return { snake: DEFAULT_STYLE.snake, spread: [0.3 + 0.7 * t, 0.9 + 0.8 * t] };
}

/**
 * Grow one orthogonally connected region from every king until the board is covered.
 * Each region gets a random target size and a random "stringiness", so layouts range from
 * compact blobs to long winding shapes.
 */
export function growRegions(
  n: number,
  perm: readonly number[],
  rng: Rng,
  minSize: number,
  style: GrowStyle = DEFAULT_STYLE,
): number[] {
  const total = n * n;
  const orth = orthNeighborTable(n);
  const regions = new Array<number>(total).fill(-1);
  const sizes = new Array<number>(n).fill(0);
  const frontier: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  const last = new Array<number>(n).fill(-1);
  const snake = Array.from({ length: n }, () => rng.range(style.snake[0], style.snake[1]));

  const spread = rng.range(style.spread[0], style.spread[1]);
  const weights = Array.from({ length: n }, () => Math.exp(rng.range(-spread, spread) * 2));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const spare = total - n * minSize;
  const quota = weights.map((w) => minSize + Math.floor((spare * w) / wsum));
  for (let deficit = total - quota.reduce((a, b) => a + b, 0); deficit > 0; deficit--) {
    const g = rng.int(n);
    quota[g] = (quota[g] as number) + 1;
  }

  const assign = (cell: number, g: number): void => {
    regions[cell] = g;
    sizes[g] = (sizes[g] as number) + 1;
    last[g] = cell;
    for (const f of frontier) f.delete(cell);
    for (const nb of orth[cell] as number[]) if (regions[nb] === -1) (frontier[g] as Set<number>).add(nb);
  };
  for (let g = 0; g < n; g++) assign(g * n + (perm[g] as number), g);

  let remaining = total - n;
  const live = new Array<number>(n);
  while (remaining > 0) {
    let totalWeight = 0;
    let anyLive = 0;
    for (let g = 0; g < n; g++) {
      if ((frontier[g] as Set<number>).size === 0) {
        live[g] = -1;
        continue;
      }
      anyLive++;
      const w = Math.max(0, (quota[g] as number) - (sizes[g] as number));
      live[g] = w;
      totalWeight += w;
    }
    if (anyLive === 0) break; // cannot happen on a connected grid
    let g = -1;
    if (totalWeight > 0) {
      let roll = rng.float() * totalWeight;
      for (let i = 0; i < n; i++) {
        const w = live[i] as number;
        if (w <= 0) continue;
        roll -= w;
        if (roll <= 0 || g === -1) g = i;
        if (roll <= 0) break;
      }
    } else {
      const open: number[] = [];
      for (let i = 0; i < n; i++) if ((live[i] as number) >= 0) open.push(i);
      g = rng.pick(open);
    }
    let cell = -1;
    const lastCell = last[g] as number;
    if (lastCell >= 0 && rng.chance(snake[g] as number)) {
      const near = (orth[lastCell] as number[]).filter((nb) => regions[nb] === -1);
      if (near.length) cell = rng.pick(near);
    }
    if (cell < 0) cell = rng.pick(Array.from(frontier[g] as Set<number>));
    assign(cell, g);
    remaining--;
  }
  return regions;
}

/* ------------------------------------------------------------------------------------------ */
/* Step 3: uniqueness repair                                                                    */
/* ------------------------------------------------------------------------------------------ */

/** Would region(cell) stay one connected piece, with at least `minSizeAfter` cells, without `cell`? */
function removalKeepsConnected(n: number, regions: readonly number[], cell: number, minSizeAfter: number): boolean {
  const g = regions[cell] as number;
  const orth = orthNeighborTable(n);
  let count = 0;
  let start = -1;
  for (let i = 0; i < n * n; i++) {
    if (regions[i] === g) {
      count++;
      if (i !== cell && start < 0) start = i;
    }
  }
  if (count - 1 < minSizeAfter || start < 0) return false;
  const seen = new Uint8Array(n * n);
  seen[start] = 1;
  seen[cell] = 1;
  const stack = [start];
  let reached = 1;
  while (stack.length) {
    const cur = stack.pop() as number;
    for (const nb of orth[cur] as number[]) {
      if (!seen[nb] && regions[nb] === g) {
        seen[nb] = 1;
        reached++;
        stack.push(nb);
      }
    }
  }
  return reached === count - 1;
}

/**
 * Kill the second solution `other` by moving one of its kings into a neighbouring region:
 * that region would then hold two of `other`'s kings, so `other` becomes invalid. The seeded
 * kings are never moved, so the intended solution stays valid. Returns false if no legal move.
 */
function repairOnce(
  n: number,
  regions: number[],
  perm: readonly number[],
  other: readonly number[],
  rng: Rng,
  minSize: number,
): boolean {
  const orth = orthNeighborTable(n);
  const isKing = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) isKing[r * n + (perm[r] as number)] = 1;

  const tryCells = (cells: number[]): boolean => {
    rng.shuffle(cells);
    for (const x of cells) {
      if (isKing[x]) continue;
      const g = regions[x] as number;
      const targets = new Set<number>();
      for (const nb of orth[x] as number[]) if (regions[nb] !== g) targets.add(regions[nb] as number);
      if (targets.size === 0) continue;
      if (!removalKeepsConnected(n, regions, x, minSize)) continue;
      regions[x] = rng.pick(Array.from(targets));
      return true;
    }
    return false;
  };

  const primary: number[] = [];
  for (let r = 0; r < n; r++) if (other[r] !== perm[r]) primary.push(r * n + (other[r] as number));
  if (tryCells(primary)) return true;
  return tryCells(Array.from({ length: n * n }, (_, i) => i));
}

/* ------------------------------------------------------------------------------------------ */
/* Filters                                                                                      */
/* ------------------------------------------------------------------------------------------ */

function shapeAcceptable(n: number, regions: readonly number[], difficulty: Difficulty): boolean {
  const sizes = regionSizes(n, regions);
  const maxAllowed = Math.floor(n * n * 0.4);
  let singletons = 0;
  for (const s of sizes) {
    if (s > maxAllowed) return false;
    if (s === 1) singletons++;
  }
  return singletons <= (difficulty === 'easy' ? 1 : 0);
}

const tierIndex = (d: Difficulty): number => DIFFICULTIES.indexOf(d);

function sameSolution(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Give regions random ids so that region number never correlates with the king's row. */
function relabel(regions: readonly number[], n: number, rng: Rng): number[] {
  const map = rng.shuffle(Array.from({ length: n }, (_, i) => i));
  return regions.map((g) => map[g] as number);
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

export function attempt(
  n: number,
  target: TierTarget,
  rng: Rng,
  stats: GenerateStats,
  avoid?: ReadonlySet<string>,
  style: GrowStyle = styleFor(n),
): Candidate | null {
  stats.attempts++;
  const shapeRules: Difficulty = target === 'any' ? 'medium' : target;
  const minSize = shapeRules === 'easy' ? 1 : 2;
  const perm = randomKingPlacement(n, rng);
  const regions = growRegions(n, perm, rng, minSize, style);

  let unique = false;
  const budget: SearchBudget | undefined = n > ROW_SEARCH_MAX ? { left: SEARCH_NODES_PER_ATTEMPT.value } : undefined;
  for (let i = 0; i <= MAX_REPAIRS; i++) {
    const found = searchSolutions(n, regions, 2, budget);
    if (!found.complete) break; // too costly to settle: give up on this layout
    const sols = found.solutions;
    if (sols.length === 0) throw new Error('internal error: the seeded placement is no longer a solution');
    if (sols.length === 1) {
      if (!sameSolution(sols[0] as number[], perm)) throw new Error('internal error: unique solution differs from the seed');
      unique = true;
      break;
    }
    const other = sols.find((s) => !sameSolution(s, perm));
    if (!other || !repairOnce(n, regions, perm, other, rng, minSize)) break;
  }
  if (!unique) {
    stats.notUnique++;
    return null;
  }

  // Relabel BEFORE grading: the ladder scans units in index order, so its path (and therefore
  // the grade) depends on region numbering. We must certify the exact board that ships.
  const labelled = relabel(regions, n, rng);
  if (!shapeAcceptable(n, labelled, shapeRules)) {
    stats.shape++;
    return null;
  }

  const result = runLadder(new Geometry(n, labelled));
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

  if (avoid && avoid.has(hashKey(canonicalLayoutKey(n, labelled)))) {
    stats.duplicate++;
    return null;
  }
  stats.accepted++;
  return {
    tier,
    puzzle: { n, regions: labelled, solution: perm, difficulty: tier, seed: 0, grade: summarize(result) },
  };
}

function pickSize(config: DifficultyConfig, rng: Rng): number {
  const total = config.sizes.reduce((a, s) => a + s.weight, 0);
  let roll = rng.float() * total;
  for (const s of config.sizes) {
    roll -= s.weight;
    if (roll <= 0) return s.n;
  }
  return (config.sizes[config.sizes.length - 1] as SizeWeight).n;
}

/**
 * The search as a generator that yields after every attempt, so callers can run it to
 * completion (sync) or in time slices (async, keeping the UI responsive).
 */
export function* generationSteps(options: GenerateOptions): Generator<void, Puzzle, void> {
  const seed = options.seed ?? randomSeed();
  const rng = new Rng(seed);
  const config = DIFFICULTY_CONFIG[options.difficulty];
  const stats = options.stats ?? newStats();
  const limit = options.maxAttempts ?? Number.POSITIVE_INFINITY;
  let attempts = 0;
  for (;;) {
    const n = options.size ?? pickSize(config, rng);
    for (let i = 0; i < ATTEMPTS_PER_SIZE; i++) {
      if (attempts++ >= limit) {
        throw new Error(`no ${options.difficulty} puzzle found in ${limit} attempts`);
      }
      const found = attempt(n, options.difficulty, rng.fork(), stats, options.avoid);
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
  const it = generationSteps(options);
  for (;;) {
    const step = it.next();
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
  const it = generationSteps(options);
  let sliceStart = Date.now();
  for (;;) {
    if (control.cancelled) return null;
    const step = it.next();
    if (step.done) return step.value;
    if (Date.now() - sliceStart >= sliceMs) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      sliceStart = Date.now();
    }
  }
}
