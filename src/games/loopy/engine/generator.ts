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
import type { Difficulty } from '../../../kit/def';
import { mixSeed } from '../../../shared/hash';
import { Rng } from '../../../shared/rng';
import { geometry } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { initialState } from './rules';
import { solve } from './solver';
import { SIZES, type LoopyPuzzle } from './types';

export const GENERATOR_V = 1;

/** Why attempts were thrown away (for tuning and tests). */
export const attemptStats = { badBlocks: 0, noCycle: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0, stage0: 0, stage1: 0, stage2: 0, stage3: 0 };

interface Tier {
  /** The stage the puzzle is thinned out with. */
  removeWith: Stage;
  needs: (g: Grade) => boolean;
  /** How many cells are blocked (inclusive range; the parity of the board decides the exact pairs). */
  blocks: [number, number];
}

export const TIER: Record<Difficulty, Tier> = {
  easy: { removeWith: 0, needs: (g) => g.stage === 0, blocks: [1, 3] },
  medium: { removeWith: 1, needs: (g) => g.stage === 1 && g.probes <= 16, blocks: [1, 4] },
  hard: { removeWith: 1, needs: (g) => g.stage >= 1 && g.probes >= 20 && g.probes < 60, blocks: [0, 3] },
  expert: { removeWith: 1, needs: (g) => g.stage >= 1 && g.probes >= 55, blocks: [0, 4] },
};

/** Blocked cells: as many of each chessboard colour as needed so a loop can exist. */
function chooseBlocked(rng: Rng, n: number, rule: Tier): number[] | null {
  for (let tries = 0; tries < 40; tries++) {
    const blocked = tryBlocked(rng, n, rule);
    if (blocked) return blocked;
  }
  return null;
}

function tryBlocked(rng: Rng, n: number, rule: Tier): number[] | null {
  const g = geometry(n);
  const blocked = new Array<number>(g.cells).fill(0);
  const wanted = rule.blocks[0] + rng.int(rule.blocks[1] - rule.blocks[0] + 1);
  // an odd board has one more cell of the first colour, which must be among the blocked
  const extra = n % 2 === 1 ? 1 : 0;
  const second = Math.floor((wanted - extra) / 2);
  const first = second + extra;
  const colour = (i: number): number => (Math.floor(i / n) + (i % n)) % 2;
  const pool = (c: number): number[] => rng.shuffle(Array.from({ length: g.cells }, (_, i) => i).filter((i) => colour(i) === c));
  for (const i of pool(0).slice(0, first)) blocked[i] = 1;
  for (const i of pool(1).slice(0, second)) blocked[i] = 1;
  // every open cell needs two open neighbours, or no loop can pass through it
  for (let i = 0; i < g.cells; i++) {
    if (blocked[i]) continue;
    let open = 0;
    for (const e of g.around[i] as number[]) {
      const other = (g.a[e] as number) === i ? (g.b[e] as number) : (g.a[e] as number);
      if (!blocked[other]) open++;
    }
    if (open < 2) return null;
  }
  return blocked;
}

const uniqueLoop = (p: Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>, solution: number[]): boolean => {
  const r = solve(initialState(p), 2, 60_000);
  const only = r.solutions[0];
  return !r.gaveUp && r.solutions.length === 1 && !!only && only.every((v, i) => v === solution[i]);
};

export function buildPuzzle(difficulty: Difficulty, seed: number, rng: Rng): LoopyPuzzle | null {
  const n = SIZES[difficulty];
  const g = geometry(n);
  const rule = TIER[difficulty];

  const blocked = chooseBlocked(rng, n, rule);
  if (!blocked) {
    attemptStats.badBlocks++;
    return null;
  }
  const free = { n, blocked, walls: new Array<number>(g.edges).fill(0) };
  const found = solve(initialState(free), 1, 4000, rng);
  const solution = found.solutions[0];
  if (!solution) {
    attemptStats.noCycle++;
    return null;
  }

  // wall off every edge between open cells that the loop does not use, then take walls away
  const walls = new Array<number>(g.edges).fill(0);
  const candidates: number[] = [];
  for (let e = 0; e < g.edges; e++) {
    if (blocked[g.a[e] as number] || blocked[g.b[e] as number] || solution[e] === 1) continue;
    walls[e] = 1;
    candidates.push(e);
  }
  const base = { n, blocked, walls };
  rng.shuffle(candidates);
  for (const e of candidates) {
    walls[e] = 0;
    if (!grade(base, rule.removeWith).solved) walls[e] = 1;
  }

  // a puzzle with hardly any walls feels empty: put some back (more walls never make it harder)
  const placed = (): number => walls.reduce((a, b) => a + b, 0);
  for (const e of candidates) {
    if (placed() >= n) break;
    walls[e] = 1;
  }
  const result = grade(base, 3);
  if (!result.solved) {
    attemptStats.ungraded++;
    return null;
  }
  attemptStats[`stage${result.stage}` as 'stage0']++;
  if (!rule.needs(result)) {
    attemptStats.wrongTier++;
    return null;
  }
  if (!uniqueLoop(base, solution)) {
    attemptStats.notUnique++;
    return null;
  }
  attemptStats.ok++;
  return { v: 1, seed, difficulty, variant: 'classic', n, blocked, walls, solution, score: result.score };
}

/** The puzzle of a seed. */
export function generateLoopyPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): LoopyPuzzle {
  const master = new Rng(mixSeed('loopy', GENERATOR_V, difficulty, seed));
  for (let attempt = 0; attempt < 400; attempt++) {
    const p = buildPuzzle(difficulty, seed, master.fork());
    if (p) return p;
  }
  throw new Error(`Loopy River: could not make a ${difficulty} puzzle for seed ${seed}`);
}
