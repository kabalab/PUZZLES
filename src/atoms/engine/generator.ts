/**
 * Atoms generation:
 *   1. Place atoms on the grid.
 *   2. Build corridors; grow a non-crossing connected bridge plan (1–2 per used corridor).
 *   3. Set each atom's number to its degree.
 *   4. Accept unique puzzles with real 2D layouts (never a single line of atoms).
 */
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { buildCorridors, cellAt, cellCol, cellRow, corridorsCross } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { solvePuzzle } from './solver';
import { ATOM_COUNTS, SIZES, type Atom, type AtomsPuzzle, type Corridor } from './types';
import { satisfiesRules } from './validate';

export const GENERATOR_VERSION = 3;
export const attemptStats = { shape: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0 };

interface Tier {
  removeWith: Stage;
  needs: (result: Grade) => boolean;
  acceptSoft: (puzzle: AtomsPuzzle, result: Grade) => boolean;
}

const TIERS: Record<Difficulty, Tier> = {
  easy: {
    removeWith: 0,
    needs: (result) => result.stage <= 1 && result.probes === 0,
    acceptSoft: (puzzle) => puzzle.atoms.length >= 5 && isSpreadOut(puzzle),
  },
  medium: {
    removeWith: 2,
    needs: (result) => result.stage >= 1,
    acceptSoft: (puzzle) => puzzle.atoms.length >= 8 && isSpreadOut(puzzle),
  },
  hard: {
    removeWith: 2,
    needs: (result) => result.stage >= 1,
    acceptSoft: (puzzle) => puzzle.atoms.length >= 10 && isSpreadOut(puzzle),
  },
  expert: {
    removeWith: 3,
    needs: (result) => result.stage >= 1,
    acceptSoft: (puzzle) => puzzle.atoms.length >= 12 && isSpreadOut(puzzle),
  },
};

/** Reject single-row / single-column layouts (the bad hard/expert fallback feel). */
function isSpreadOut(puzzle: AtomsPuzzle): boolean {
  if (puzzle.atoms.length < 5) return false;
  const rows = new Set(puzzle.atoms.map((atom) => cellRow(atom.cell, puzzle.n)));
  const cols = new Set(puzzle.atoms.map((atom) => cellCol(atom.cell, puzzle.n)));
  return rows.size >= 3 && cols.size >= 3;
}

function placeAtoms(random: SeededRandom, size: number, count: number): number[] | null {
  const cells: number[] = [];
  const occupied = new Set<number>();
  const candidates = [...Array(size * size).keys()];
  random.shuffle(candidates);
  for (const cell of candidates) {
    if (cells.length >= count) break;
    const row = cellRow(cell, size);
    const col = cellCol(cell, size);
    let ok = true;
    for (const [dr, dc] of [
      [0, 0],
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const r = row + (dr as number);
      const c = col + (dc as number);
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
  if (cells.length < count) return null;
  const rows = new Set(cells.map((cell) => cellRow(cell, size)));
  const cols = new Set(cells.map((cell) => cellCol(cell, size)));
  if (rows.size < 3 || cols.size < 3) return null;
  return cells;
}

function buildBridgePlan(random: SeededRandom, corridors: Corridor[], atomCount: number, extras: number): number[] | null {
  if (corridors.length === 0) return null;
  const bridges = new Array<number>(corridors.length).fill(0);
  const order = [...Array(corridors.length).keys()];
  random.shuffle(order);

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

  const wouldCross = (index: number): boolean => {
    const corridor = corridors[index]!;
    for (let other = 0; other < corridors.length; other++) {
      if (bridges[other]! > 0 && corridorsCross(corridor, corridors[other]!)) return true;
    }
    return false;
  };

  let edges = 0;
  for (const index of order) {
    if (edges >= atomCount - 1) break;
    if (wouldCross(index)) continue;
    const corridor = corridors[index]!;
    if (unite(corridor.a, corridor.b)) {
      bridges[index] = 1;
      edges++;
    }
  }
  if (edges < atomCount - 1) return null;

  random.shuffle(order);
  let added = 0;
  for (const index of order) {
    if (bridges[index]! > 0) {
      if (random.chance(0.4)) bridges[index] = 2;
      continue;
    }
    if (added >= extras) continue;
    if (!random.chance(0.5)) continue;
    if (wouldCross(index)) continue;
    bridges[index] = random.chance(0.45) ? 2 : 1;
    added++;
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

function isUnique(puzzle: AtomsPuzzle): boolean {
  const unique = solvePuzzle(puzzle, 2);
  return !unique.gaveUp && unique.solutions.length === 1 && unique.solutions[0]!.every((value, i) => value === puzzle.solution[i]);
}

function tryBuild(difficulty: Difficulty, seed: number, random: SeededRandom): AtomsPuzzle | null {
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
  const extras = difficulty === 'easy' ? 2 : difficulty === 'medium' ? 4 : difficulty === 'hard' ? 6 : 9;
  const bridges = buildBridgePlan(random, corridors, count, extras);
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
  if (!isSpreadOut(draft)) {
    attemptStats.shape++;
    return null;
  }
  if (!isUnique(draft)) {
    attemptStats.notUnique++;
    return null;
  }

  const tier = TIERS[difficulty];
  const result = grade(draft, 3);
  draft.score = result.score || 1;
  if ((result.solved && tier.needs(result)) || tier.acceptSoft(draft, result)) {
    attemptStats.ok++;
    return draft;
  }
  attemptStats.wrongTier++;
  return null;
}

/** 2D lattice fallback — never a single line. */
function latticeFallback(difficulty: Difficulty, seed: number, random: SeededRandom): AtomsPuzzle {
  const size = SIZES[difficulty];
  const wantRows = difficulty === 'hard' ? 3 : 4;
  const wantCols = difficulty === 'hard' ? 4 : 4;
  const rowStep = Math.max(2, Math.floor((size - 1) / wantRows));
  const colStep = Math.max(2, Math.floor((size - 1) / wantCols));

  for (let attempt = 0; attempt < 60; attempt++) {
    const cells: number[] = [];
    const rowStart = 1 + random.nextInt(Math.max(1, rowStep - 1));
    const colStart = 1 + random.nextInt(Math.max(1, colStep - 1));
    for (let r = rowStart; r < size - 1; r += rowStep) {
      for (let c = colStart; c < size - 1; c += colStep) {
        if (random.chance(0.15)) continue;
        cells.push(cellAt(r, c, size));
      }
    }
    random.shuffle(cells);
    const minCount = ATOM_COUNTS[difficulty].min;
    if (cells.length < minCount) continue;
    const trimmed = cells.slice(0, Math.min(cells.length, ATOM_COUNTS[difficulty].max));
    const rows = new Set(trimmed.map((cell) => cellRow(cell, size)));
    const cols = new Set(trimmed.map((cell) => cellCol(cell, size)));
    if (rows.size < 3 || cols.size < 3) continue;

    const stub: Atom[] = trimmed.map((cell) => ({ cell, need: 1 }));
    const corridors = buildCorridors(size, stub);
    const extras = Math.max(2, Math.floor(trimmed.length / 3));
    const bridges = buildBridgePlan(random.fork(), corridors, trimmed.length, extras);
    if (!bridges) continue;
    const puzzle = puzzleFromPlan(size, trimmed, corridors, bridges, difficulty, seed, 0);
    if (!satisfiesRules(puzzle, bridges)) continue;
    if (puzzle.atoms.some((atom) => atom.need < 1 || atom.need > 8)) continue;
    if (!isSpreadOut(puzzle) || !isUnique(puzzle)) continue;
    puzzle.score = grade(puzzle, 3).score;
    return puzzle;
  }

  // Fixed 3×3 lattice with a unique spanning tree of singles + a couple doubles if unique.
  const cells: number[] = [];
  const span = Math.max(2, Math.floor((size - 3) / 2));
  for (const r of [1, 1 + span, 1 + 2 * span]) {
    for (const c of [1, 1 + span, 1 + 2 * span]) {
      if (r < size && c < size) cells.push(cellAt(r, c, size));
    }
  }
  const stub: Atom[] = cells.map((cell) => ({ cell, need: 1 }));
  const corridors = buildCorridors(size, stub);
  let bridges = buildBridgePlan(random, corridors, cells.length, 3);
  if (!bridges) bridges = buildBridgePlan(random, corridors, cells.length, 0);
  if (!bridges) {
    bridges = new Array<number>(corridors.length).fill(0);
    for (let i = 0; i < Math.min(corridors.length, cells.length - 1); i++) bridges[i] = 1;
  }
  // Prefer singles for uniqueness, then try adding doubles one at a time
  bridges = bridges.map((value) => (value > 0 ? 1 : 0));
  let puzzle = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
  if (!isUnique(puzzle) || !satisfiesRules(puzzle, bridges)) {
    const tree = buildBridgePlan(random.fork(), corridors, cells.length, 0);
    if (tree) {
      bridges = tree.map((value) => (value > 0 ? 1 : 0));
      puzzle = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
    }
  }
  const order = [...Array(bridges.length).keys()].filter((i) => bridges[i]! > 0);
  random.shuffle(order);
  for (const index of order) {
    bridges[index] = 2;
    const trial = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
    if (satisfiesRules(trial, bridges) && isUnique(trial)) puzzle = trial;
    else bridges[index] = 1;
  }
  puzzle = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, grade(puzzle, 3).score);
  return puzzle;
}

export function generateAtomsPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): AtomsPuzzle {
  const root = new SeededRandom(mixSeed('atoms', 'v3', difficulty, seed));
  let soft: AtomsPuzzle | null = null;
  for (let attempt = 0; attempt < 280; attempt++) {
    const puzzle = tryBuild(difficulty, seed, root.fork());
    if (!puzzle) continue;
    const result = grade(puzzle, 3);
    if (result.solved && TIERS[difficulty].needs(result)) return puzzle;
    soft = soft ?? puzzle;
    if (difficulty === 'easy' || difficulty === 'medium') return puzzle;
  }
  if (soft && isSpreadOut(soft) && isUnique(soft)) return soft;
  return latticeFallback(difficulty, seed, root.fork());
}
