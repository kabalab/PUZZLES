/**
 * Making Inkflow puzzles.
 *
 *   1. Grow a random shape (or two) that obeys the rules, so a solution exists.
 *   2. Print a number on every empty cell. Check by exhaustive search that one solution is left.
 *   3. Take numbers (and given inks) away in random order, keeping each removal only while the
 *      puzzle stays certified: one solution, and solvable by the grader at the wanted level.
 *   4. Grade the result and accept it only if it is the requested difficulty.
 *
 * Everything is driven by the seed, so a seed always gives the same puzzle (this is what makes
 * daily puzzles the same for everyone).
 */
import type { Difficulty } from '../../../kit/def';
import { mixSeed } from '../../../shared/hash';
import { Rng } from '../../../shared/rng';
import { geometry, groupsAround } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { portRow } from './ribbon';
import { initialState } from './rules';
import { solve } from './solver';
import { FIXED_EMPTY, FREE, GIVEN_A, GIVEN_B, inkCount, RIBBON_SIZE, SIZES, type InkPuzzle } from './types';

export const GENERATOR_V = 1;

/** Why attempts were thrown away (for tuning and tests). */
export const attemptStats = { grow: 0, notUnique: 0, ungraded: 0, wrongTier: 0, ok: 0 };

interface Spec {
  difficulty: Difficulty;
  seed: number;
  inks: 1 | 2;
  n: number;
  /** Cells fixed by the ribbon's links (FREE for an ordinary puzzle). */
  fixed: number[];
}

/** Which stage each difficulty is solved with, and the stage it must actually need. */
const TIER: Record<Difficulty, { removeWith: Stage; needs: (g: Grade) => boolean; fill: number }> = {
  easy: { removeWith: 0, needs: (g) => g.stage === 0, fill: 0.42 },
  medium: { removeWith: 1, needs: (g) => g.stage === 1, fill: 0.42 },
  hard: { removeWith: 2, needs: (g) => g.stage === 2, fill: 0.44 },
  expert: { removeWith: 2, needs: (g) => g.stage >= 2 && g.probes + g.deepProbes * 3 >= 12, fill: 0.46 },
};

/* ------------------------------------------------------------------ shapes */

/** Grow a valid solution. Returns null when this attempt gets stuck. */
function growSolution(rng: Rng, spec: Spec): number[] | null {
  const { n, inks, fixed } = spec;
  const g = geometry(n);
  const size = g.size;
  const sol = new Array<number>(size).fill(0);
  for (let i = 0; i < size; i++) {
    if (fixed[i] === GIVEN_A) sol[i] = 1;
    if (fixed[i] === GIVEN_B) sol[i] = 2;
  }
  const free = (i: number): boolean => fixed[i] === FREE || fixed[i] === GIVEN_A || fixed[i] === GIVEN_B;
  const canPlace = (i: number, colour: number): boolean => {
    if (sol[i] !== 0 || fixed[i] !== FREE) return false;
    for (const w of g.side[i] as number[]) {
      const u = sol[w] as number;
      if (u !== 0 && u !== colour) return false;
    }
    for (const bid of g.blocksOf[i] as number[]) {
      let ink = 0;
      for (const c of g.blocks[bid] as number[]) if (c !== i && sol[c] !== 0) ink++;
      if (ink === 3) return false;
    }
    return true;
  };

  const usable = [...Array(size).keys()].filter((i) => fixed[i] !== FIXED_EMPTY).length;
  const targetEach = Math.max(4, Math.round((usable * TIER[spec.difficulty].fill * (0.9 + rng.float() * 0.25)) / inks));

  for (let colour = 1; colour <= inks; colour++) {
    // the cells of this colour so far (the ribbon's links)
    if (!sol.includes(colour)) {
      const starts = [...Array(size).keys()].filter((i) => canPlace(i, colour) && !(colour === 2 && (g.side[i] as number[]).some((w) => sol[w] === 1)));
      if (starts.length === 0) return null;
      sol[rng.pick(starts)] = colour;
    }
    // join separate pieces by the shortest wandering route
    for (let guard = 0; guard < 8; guard++) {
      const pieces = pieceList(g.n, sol, colour);
      if (pieces.length <= 1) break;
      const route = connect(rng, spec, sol, pieces, colour, canPlace);
      if (!route) return null;
      for (const c of route) {
        if (!canPlace(c, colour)) return null;
        sol[c] = colour;
      }
    }
    // then grow it
    let count = sol.filter((v) => v === colour).length;
    for (let guard = 0; guard < size * 6 && count < targetEach; guard++) {
      const options: { cell: number; w: number }[] = [];
      for (let i = 0; i < size; i++) {
        if (sol[i] !== colour) continue;
        for (const w of g.side[i] as number[]) {
          if (!canPlace(w, colour) || !free(w)) continue;
          let touching = 0;
          for (const x of g.side[w] as number[]) if (sol[x] === colour) touching++;
          options.push({ cell: w, w: touching === 1 ? 4 : 1 });
        }
      }
      if (options.length === 0) break;
      const total = options.reduce((sum, o) => sum + o.w, 0);
      let r = rng.float() * total;
      let chosen = options[0] as { cell: number; w: number };
      for (const o of options) {
        r -= o.w;
        if (r <= 0) {
          chosen = o;
          break;
        }
      }
      sol[chosen.cell] = colour;
      count++;
    }
    if (count < Math.min(targetEach, 4)) return null;
  }
  return sol;
}

/** The groups of this colour so far, each a list of cells. */
function pieceList(n: number, sol: number[], colour: number): number[][] {
  const g = geometry(n);
  const seen = new Uint8Array(g.size);
  const pieces: number[][] = [];
  for (let i = 0; i < g.size; i++) {
    if (seen[i] || sol[i] !== colour) continue;
    const piece = [i];
    seen[i] = 1;
    for (let k = 0; k < piece.length; k++) {
      for (const w of g.side[piece[k] as number] as number[]) {
        if (!seen[w] && sol[w] === colour) {
          seen[w] = 1;
          piece.push(w);
        }
      }
    }
    pieces.push(piece);
  }
  return pieces;
}

/** A route of new cells joining the first piece to the nearest other piece (random among equals). */
function connect(
  rng: Rng,
  spec: Spec,
  sol: number[],
  pieces: number[][],
  colour: number,
  canPlace: (i: number, colour: number) => boolean,
): number[] | null {
  const g = geometry(spec.n);
  const from = pieces[0] as number[];
  const owner = new Int32Array(g.size).fill(-1);
  pieces.forEach((piece, k) => piece.forEach((c) => (owner[c] = k)));
  const prev = new Int32Array(g.size).fill(-2);
  const noise = Array.from({ length: g.size }, () => rng.float());
  // a Dijkstra with random small costs, so routes wander instead of always taking the same line
  const dist = new Float64Array(g.size).fill(Infinity);
  const queue: number[] = [];
  for (const c of from) {
    dist[c] = 0;
    prev[c] = -1;
    queue.push(c);
  }
  let goal = -1;
  while (queue.length > 0) {
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if ((dist[queue[i] as number] as number) < (dist[queue[bi] as number] as number)) bi = i;
    const v = queue.splice(bi, 1)[0] as number;
    if (owner[v] > 0) {
      goal = v;
      break;
    }
    for (const w of g.side[v] as number[]) {
      const isPiece = sol[w] === colour;
      if (!isPiece && !canPlace(w, colour)) continue;
      const d = (dist[v] as number) + (isPiece ? 0 : 1 + (noise[w] as number) * 0.9);
      if (d < (dist[w] as number)) {
        dist[w] = d;
        prev[w] = v;
        queue.push(w);
      }
    }
  }
  if (goal < 0) return null;
  const route: number[] = [];
  for (let v = prev[goal] as number; v >= 0 && sol[v] !== colour; v = prev[v] as number) route.push(v);
  return route.reverse();
}

/* ----------------------------------------------------------------- puzzles */

const uniqueSolution = (p: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>, solution: number[]): boolean => {
  const r = solve(initialState(p), p, 2);
  const only = r.solutions[0];
  return r.solutions.length === 1 && !!only && only.every((v, i) => v === solution[i]);
};

function buildPuzzle(spec: Spec, rng: Rng): InkPuzzle | null {
  const { n, inks } = spec;
  const g = geometry(n);
  const size = g.size;
  const solution = growSolution(rng, spec);
  if (!solution) {
    attemptStats.grow++;
    return null;
  }
  const clues = new Array<number>(size).fill(-1);
  for (let i = 0; i < size; i++) {
    if (solution[i] === 0 && spec.fixed[i] === FREE) clues[i] = groupsAround(g, i, (c) => solution[c] !== 0);
  }
  // a given ink for each colour that has none (the ribbon's links already give some)
  const fixed = spec.fixed.slice();
  const base = { n, inks, clues, fixed };
  // start generous: every number, one given ink per colour; take away from there
  for (let colour = 1; colour <= inks; colour++) {
    if (!fixed.some((f) => f === (colour === 1 ? GIVEN_A : GIVEN_B))) {
      const cells = [...Array(size).keys()].filter((i) => solution[i] === colour);
      fixed[rng.pick(cells)] = colour === 1 ? GIVEN_A : GIVEN_B;
    }
  }
  // if the numbers alone leave more than one solution, give away an ink where the two differ
  for (let repair = 0; repair < 16; repair++) {
    const found = solve(initialState(base), base, 2).solutions;
    const other = found.find((s) => s.some((v, i) => v !== solution[i]));
    if (!other) break;
    const cell = other.findIndex((v, i) => v !== solution[i] && solution[i] !== 0 && fixed[i] === FREE);
    if (cell < 0) break;
    fixed[cell] = solution[cell] === 1 ? GIVEN_A : GIVEN_B;
  }
  if (!uniqueSolution(base, solution)) {
    attemptStats.notUnique++;
    return null;
  }

  const rule = TIER[spec.difficulty];
  const removable: { kind: 'clue' | 'given'; cell: number }[] = [];
  for (let i = 0; i < size; i++) {
    if (clues[i]! >= 0) removable.push({ kind: 'clue', cell: i });
    else if (fixed[i] !== FREE && spec.fixed[i] === FREE) removable.push({ kind: 'given', cell: i });
  }
  rng.shuffle(removable);
  const accepts = (): boolean => {
    if (rule.removeWith <= 1) return grade(base, rule.removeWith).solved;
    // for the harder tiers the exhaustive check is the quick one; the grader confirms at the end
    return uniqueSolution(base, solution) && grade(base, rule.removeWith).solved;
  };
  for (const item of removable) {
    const keepClue = clues[item.cell] as number;
    const keepFixed = fixed[item.cell] as number;
    if (item.kind === 'clue') clues[item.cell] = -1;
    else fixed[item.cell] = FREE;
    if (!accepts()) {
      clues[item.cell] = keepClue;
      fixed[item.cell] = keepFixed;
    }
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
  if (!uniqueSolution(base, solution)) return null;
  attemptStats.ok++;
  return {
    v: 1,
    seed: spec.seed,
    difficulty: spec.difficulty,
    variant: inks === 2 ? 'two' : 'one',
    n,
    inks,
    clues,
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
  const n = ribbon ? RIBBON_SIZE : SIZES[difficulty];
  const fixed = new Array<number>(n * n).fill(FREE);
  if (ribbon) {
    const k = Number(index);
    const lay = (row: number, ports: number[]): void => {
      for (let c = 0; c < n; c++) fixed[row * n + c] = ports[c] === 1 ? GIVEN_A : ports[c] === 2 ? GIVEN_B : FIXED_EMPTY;
    };
    if (k > 0) lay(0, portRow(seed, k - 1, inks, n));
    lay(n - 1, portRow(seed, k, inks, n));
  }
  const spec: Spec = { difficulty, seed, inks, n, fixed };
  const master = new Rng(mixSeed('inkflow', GENERATOR_V, kind ?? 'one', difficulty, seed, ribbon ? index : ''));
  let best: InkPuzzle | null = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const p = buildPuzzle(spec, master.fork());
    if (p) {
      best = p;
      break;
    }
  }
  if (!best) throw new Error(`Inkflow: could not make a ${difficulty} puzzle for seed ${seed}`);
  if (ribbon) best.variant = kind ?? 'one';
  return best;
}
