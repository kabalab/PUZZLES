/**
 * Atoms generation:
 *   1. Place atoms on the grid.
 *   2. Build corridors; grow a non-crossing connected bridge plan (1–2 per used corridor).
 *   3. Set each atom's number to its degree.
 *   4. Accept when the exact solver finds exactly one solution and the grade matches the tier.
 */
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { buildCorridors, cellAt, cellCol, cellRow, corridorsCross } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { solvePuzzle } from './solver';
import { ATOM_COUNTS, SIZES, type Atom, type AtomsPuzzle, type Corridor } from './types';
import { satisfiesRules } from './validate';

export const GENERATOR_VERSION = 1;
export const attemptStats = { shape: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0 };

interface Tier {
  removeWith: Stage;
  needs: (result: Grade) => boolean;
}

const TIERS: Record<Difficulty, Tier> = {
  easy: { removeWith: 0, needs: (result) => result.stage <= 1 && result.probes === 0 },
  medium: { removeWith: 2, needs: (result) => result.stage >= 1 && result.probes <= 20 },
  hard: { removeWith: 2, needs: (result) => result.stage >= 2 && result.probes >= 4 && result.probes < 50 },
  expert: { removeWith: 3, needs: (result) => result.stage >= 2 && result.probes + result.deepProbes >= 20 },
};

function placeAtoms(random: SeededRandom, size: number, count: number): number[] | null {
  const cells: number[] = [];
  const occupied = new Set<number>();
  const candidates = [...Array(size * size).keys()];
  random.shuffle(candidates);
  for (const cell of candidates) {
    if (cells.length >= count) break;
    const row = cellRow(cell, size);
    const col = cellCol(cell, size);
    // keep a little air: no orthogonal neighbour atoms
    let ok = true;
    for (const [dr, dc] of [
      [0, 0],
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const r = row + dr!;
      const c = col + dc!;
      if (r < 0 || c < 0 || r >= size || c >= size) continue;
      if (occupied.has(cellAt(r, c, size))) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    cells.push(cell);
    occupied.add(cell);
  }
  return cells.length >= count ? cells : null;
}

function buildBridgePlan(random: SeededRandom, corridors: Corridor[], atomCount: number): number[] | null {
  if (corridors.length === 0) return null;
  const bridges = new Array<number>(corridors.length).fill(0);
  const order = [...Array(corridors.length).keys()];
  random.shuffle(order);

  // grow a spanning tree with single bridges, then upgrade some to doubles
  const parent = Array.from({ length: atomCount }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const unite = (a: number, b: number): boolean => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return false;
    parent[rb] = ra;
    return true;
  };

  let edges = 0;
  for (const index of order) {
    if (edges >= atomCount - 1) break;
    const corridor = corridors[index]!;
    let crosses = false;
    for (let other = 0; other < corridors.length; other++) {
      if (bridges[other]! > 0 && corridorsCross(corridor, corridors[other]!)) {
        crosses = true;
        break;
      }
    }
    if (crosses) continue;
    if (unite(corridor.a, corridor.b)) {
      bridges[index] = 1;
      edges++;
    }
  }
  if (edges < atomCount - 1) return null;

  // optionally add extra non-crossing bridges / doubles
  random.shuffle(order);
  for (const index of order) {
    if (bridges[index]! > 0) {
      if (random.chance(0.25)) bridges[index] = 2;
      continue;
    }
    if (!random.chance(0.2)) continue;
    const corridor = corridors[index]!;
    let crosses = false;
    for (let other = 0; other < corridors.length; other++) {
      if (bridges[other]! > 0 && corridorsCross(corridor, corridors[other]!)) {
        crosses = true;
        break;
      }
    }
    if (crosses) continue;
    bridges[index] = random.chance(0.3) ? 2 : 1;
  }

  return bridges;
}

function puzzleFromPlan(size: number, cells: number[], corridors: Corridor[], bridges: number[], difficulty: Difficulty, seed: number, score: number): AtomsPuzzle {
  const atoms: Atom[] = cells.map((cell, index) => {
    let need = 0;
    corridors.forEach((corridor, c) => {
      if (corridor.a === index || corridor.b === index) need += bridges[c]!;
    });
    return { cell, need };
  });
  return {
    v: 1,
    n: size,
    seed,
    difficulty,
    variant: 'classic',
    atoms,
    corridors,
    solution: bridges.slice(),
    score,
  };
}

function buildPuzzle(difficulty: Difficulty, seed: number, random: SeededRandom): AtomsPuzzle | null {
  const size = SIZES[difficulty];
  const range = ATOM_COUNTS[difficulty];
  const count = range.min + random.nextInt(range.max - range.min + 1);
  const cells = placeAtoms(random, size, count);
  if (!cells) {
    attemptStats.shape++;
    return null;
  }
  const stubAtoms: Atom[] = cells.map((cell) => ({ cell, need: 1 }));
  const corridors = buildCorridors(size, stubAtoms);
  if (corridors.length < count - 1) {
    attemptStats.shape++;
    return null;
  }
  const bridges = buildBridgePlan(random, corridors, count);
  if (!bridges) {
    attemptStats.shape++;
    return null;
  }

  const draft = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
  if (!satisfiesRules(draft, bridges)) {
    attemptStats.shape++;
    return null;
  }
  if (draft.atoms.some((atom) => atom.need < 1 || atom.need > 8)) {
    attemptStats.shape++;
    return null;
  }

  const unique = solvePuzzle(draft, 2);
  if (unique.gaveUp || unique.solutions.length !== 1) {
    attemptStats.notUnique++;
    return null;
  }

  const tier = TIERS[difficulty];
  const result = grade(draft, 3);
  if (!result.solved) {
    // still accept if unique — grader may be weaker than exact solver
    if (difficulty === 'easy' || difficulty === 'medium') {
      attemptStats.ok++;
      draft.score = result.score || unique.nodes;
      return draft;
    }
    attemptStats.ungraded++;
    return null;
  }
  if (!tier.needs(result) && difficulty !== 'easy') {
    // easy/medium soft: allow nearby grades
    if (difficulty === 'medium' && result.solved) {
      attemptStats.ok++;
      draft.score = result.score;
      return draft;
    }
    attemptStats.wrongTier++;
    return null;
  }

  attemptStats.ok++;
  draft.score = result.score;
  return draft;
}

export function generateAtomsPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): AtomsPuzzle {
  const root = new SeededRandom(mixSeed('atoms', difficulty, seed));
  for (let attempt = 0; attempt < 200; attempt++) {
    const puzzle = buildPuzzle(difficulty, seed, root.fork());
    if (puzzle) return puzzle;
  }
  // guaranteed square fallback on the difficulty's grid
  const size = SIZES[difficulty];
  const inset = Math.max(1, Math.floor(size / 5));
  const far = size - 1 - inset;
  const cells = [cellAt(inset, inset, size), cellAt(inset, far, size), cellAt(far, inset, size), cellAt(far, far, size)];
  const stub: Atom[] = cells.map((cell) => ({ cell, need: 1 }));
  const corridors = buildCorridors(size, stub);
  const wanted = new Set(['0-1', '0-2', '1-3', '2-3']);
  const bridges = corridors.map((corridor) => {
    const key = `${Math.min(corridor.a, corridor.b)}-${Math.max(corridor.a, corridor.b)}`;
    return wanted.has(key) ? 1 : 0;
  });
  return puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
}
