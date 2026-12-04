/**
 * Atoms generation:
 *   1. Place atoms on the grid.
 *   2. Build corridors; grow a non-crossing connected bridge plan (1–2 per used corridor).
 *   3. Set each atom's number to its degree.
 *   4. Accept unique puzzles with real 2D layouts and difficulty-appropriate grade.
 */
import type { Difficulty } from '../../common/gameKit/gameDefinition';
import { mixSeed } from '../../common/utils/hash';
import { SeededRandom } from '../../common/utils/random';
import { buildCorridors, cellAt, cellCol, cellRow, corridorsCross } from './geometry';
import { grade, type Grade, type Stage } from './grader';
import { solvePuzzle } from './solver';
import { ATOM_COUNTS, SIZES, type Atom, type AtomsPuzzle, type Corridor } from './types';
import { satisfiesRules } from './validate';

export const GENERATOR_VERSION = 4;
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
    acceptSoft: (puzzle, result) => puzzle.atoms.length >= 5 && isSpreadOut(puzzle) && result.solved && result.stage <= 1,
  },
  medium: {
    removeWith: 2,
    needs: (result) => result.stage >= 1,
    acceptSoft: (puzzle, result) => puzzle.atoms.length >= 8 && isSpreadOut(puzzle) && result.solved && result.stage >= 1,
  },
  hard: {
    removeWith: 2,
    needs: (result) => result.solved && result.stage >= 1,
    acceptSoft: (puzzle, result) =>
      puzzle.atoms.length >= ATOM_COUNTS.hard.min && isSpreadOut(puzzle) && result.solved && result.stage >= 1,
  },
  expert: {
    removeWith: 3,
    needs: (result) => result.solved && (result.stage >= 2 || result.probes >= 1 || result.deepProbes >= 1),
    acceptSoft: (puzzle, result) =>
      puzzle.atoms.length >= ATOM_COUNTS.expert.min &&
      isSpreadOut(puzzle) &&
      result.solved &&
      (result.stage >= 2 || result.probes >= 1 || result.deepProbes >= 1),
  },
};

/** Reject single-row / single-column / thin layouts. */
function isSpreadOut(puzzle: AtomsPuzzle): boolean {
  if (puzzle.atoms.length < 5) return false;
  const rows = new Set(puzzle.atoms.map((atom) => cellRow(atom.cell, puzzle.n)));
  const cols = new Set(puzzle.atoms.map((atom) => cellCol(atom.cell, puzzle.n)));
  const minSpan = puzzle.difficulty === 'expert' ? 4 : puzzle.difficulty === 'hard' ? 4 : 3;
  return rows.size >= minSpan && cols.size >= minSpan;
}

function meetsCount(puzzle: AtomsPuzzle): boolean {
  return puzzle.atoms.length >= ATOM_COUNTS[puzzle.difficulty].min;
}

function canOccupy(occupied: Set<number>, cell: number, size: number): boolean {
  const row = cellRow(cell, size);
  const col = cellCol(cell, size);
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
    if (occupied.has(cellAt(r, c, size))) return false;
  }
  return true;
}

/**
 * Place atoms with shared rows/cols so corridors exist. Pure scatter often cannot
 * form a spanning bridge graph on hard/expert sizes.
 */
function placeAtoms(random: SeededRandom, size: number, count: number, minSpan: number): number[] | null {
  const cells: number[] = [];
  const occupied = new Set<number>();

  const rowCount = Math.min(size, Math.max(minSpan, Math.ceil(Math.sqrt(count)) + random.nextInt(2)));
  const colCount = Math.min(size, Math.max(minSpan, Math.ceil(count / rowCount) + random.nextInt(2)));
  const rowPool = [...Array(size).keys()];
  const colPool = [...Array(size).keys()];
  random.shuffle(rowPool);
  random.shuffle(colPool);
  const rows = rowPool.slice(0, rowCount).sort((a, b) => a - b);
  const cols = colPool.slice(0, colCount).sort((a, b) => a - b);

  const slots: number[] = [];
  for (const r of rows) {
    for (const c of cols) slots.push(cellAt(r, c, size));
  }
  random.shuffle(slots);
  for (const cell of slots) {
    if (cells.length >= count) break;
    if (!canOccupy(occupied, cell, size)) continue;
    cells.push(cell);
    occupied.add(cell);
  }

  if (cells.length < count) {
    const rest = [...Array(size * size).keys()];
    random.shuffle(rest);
    for (const cell of rest) {
      if (cells.length >= count) break;
      if (!canOccupy(occupied, cell, size)) continue;
      cells.push(cell);
      occupied.add(cell);
    }
  }

  if (cells.length < count) return null;
  const usedRows = new Set(cells.map((cell) => cellRow(cell, size)));
  const usedCols = new Set(cells.map((cell) => cellCol(cell, size)));
  if (usedRows.size < minSpan || usedCols.size < minSpan) return null;
  return cells;
}

function buildBridgePlan(
  random: SeededRandom,
  corridors: Corridor[],
  atomCount: number,
  extras: number,
  doubleChance = 0.45,
): number[] | null {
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
      if (random.chance(doubleChance)) bridges[index] = 2;
      continue;
    }
    if (added >= extras) continue;
    if (!random.chance(0.6)) continue;
    if (wouldCross(index)) continue;
    bridges[index] = random.chance(Math.max(0.45, doubleChance)) ? 2 : 1;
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
  const minSpan = difficulty === 'easy' || difficulty === 'medium' ? 3 : 4;
  const cells = placeAtoms(random, size, count, minSpan);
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
  const extras = difficulty === 'easy' ? 2 : difficulty === 'medium' ? 4 : difficulty === 'hard' ? 7 : 10;
  const doubleChance = difficulty === 'expert' ? 0.7 : difficulty === 'hard' ? 0.6 : 0.4;
  const bridges = buildBridgePlan(random, corridors, count, extras, doubleChance);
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
  if (!isSpreadOut(draft) || !meetsCount(draft)) {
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

  // Unique but too easy — try adding extra bridges to push the grade up.
  if (difficulty === 'hard' || difficulty === 'expert') {
    const hardened = hardenPuzzle(draft, random.fork(), tier);
    if (hardened) {
      attemptStats.ok++;
      return hardened;
    }
  }
  attemptStats.wrongTier++;
  return null;
}

/** Add non-crossing bridges to a unique puzzle until it meets the tier grade. */
function hardenPuzzle(puzzle: AtomsPuzzle, random: SeededRandom, tier: Tier): AtomsPuzzle | null {
  const bridges = puzzle.solution.slice();
  const open = bridges.map((value, index) => (value === 0 ? index : -1)).filter((index) => index >= 0);
  random.shuffle(open);
  let current = puzzle;
  for (const index of open) {
    for (const value of [1, 2]) {
      const trialBridges = bridges.slice();
      trialBridges[index] = value;
      // Reject if this corridor would cross an existing bridge
      const corridor = puzzle.corridors[index]!;
      let crosses = false;
      for (let other = 0; other < puzzle.corridors.length; other++) {
        if (trialBridges[other]! > 0 && other !== index && corridorsCross(corridor, puzzle.corridors[other]!)) {
          crosses = true;
          break;
        }
      }
      if (crosses) continue;
      const trial = puzzleFromPlan(puzzle.n, puzzle.atoms.map((atom) => atom.cell), puzzle.corridors, trialBridges, puzzle.difficulty, puzzle.seed, 0);
      if (!satisfiesRules(trial, trialBridges)) continue;
      if (trial.atoms.some((atom) => atom.need < 1 || atom.need > 8)) continue;
      if (!isUnique(trial)) continue;
      const result = grade(trial, 3);
      trial.score = result.score;
      if (tier.needs(result) || tier.acceptSoft(trial, result)) return trial;
      if (result.score > current.score) {
        current = trial;
        bridges[index] = value;
      }
      break;
    }
  }
  const finalGrade = grade(current, 3);
  return tier.needs(finalGrade) || tier.acceptSoft(current, finalGrade) ? current : null;
}

function considerCandidate(
  difficulty: Difficulty,
  seed: number,
  cells: number[],
  random: SeededRandom,
  best: { puzzle: AtomsPuzzle | null },
): AtomsPuzzle | null {
  const tier = TIERS[difficulty];
  const size = SIZES[difficulty];
  if (cells.length < ATOM_COUNTS[difficulty].min) return null;
  const stub: Atom[] = cells.map((cell) => ({ cell, need: 1 }));
  const corridors = buildCorridors(size, stub);
  const extras = Math.max(5, Math.floor(cells.length / 2));
  const doubleChance = difficulty === 'expert' ? 0.75 : difficulty === 'hard' ? 0.65 : 0.45;
  const bridges = buildBridgePlan(random, corridors, cells.length, extras, doubleChance);
  if (!bridges) return null;
  const puzzle = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
  if (!satisfiesRules(puzzle, bridges)) return null;
  if (puzzle.atoms.some((atom) => atom.need < 1 || atom.need > 8)) return null;
  if (!isSpreadOut(puzzle) || !meetsCount(puzzle) || !isUnique(puzzle)) return null;
  const result = grade(puzzle, 3);
  puzzle.score = result.score;
  if (tier.needs(result) || tier.acceptSoft(puzzle, result)) return puzzle;
  if (!best.puzzle || puzzle.score > best.puzzle.score) best.puzzle = puzzle;
  return null;
}

/** Dense 2D lattice — always at least the tier's minimum atom count, never a 9-atom toy. */
function latticeFallback(difficulty: Difficulty, seed: number, random: SeededRandom): AtomsPuzzle {
  const size = SIZES[difficulty];
  const range = ATOM_COUNTS[difficulty];
  const wantRows = difficulty === 'hard' ? 4 : difficulty === 'expert' ? 5 : 3;
  const wantCols = difficulty === 'hard' ? 4 : difficulty === 'expert' ? 5 : 4;
  const best = { puzzle: null as AtomsPuzzle | null };

  for (let attempt = 0; attempt < 220; attempt++) {
    const cells: number[] = [];
    const rowStep = Math.max(2, Math.floor((size - 1) / Math.max(2, wantRows - 1)));
    const colStep = Math.max(2, Math.floor((size - 1) / Math.max(2, wantCols - 1)));
    const rowStart = random.nextInt(Math.max(1, Math.min(2, size - 1)));
    const colStart = random.nextInt(Math.max(1, Math.min(2, size - 1)));
    for (let r = rowStart; r < size; r += rowStep) {
      for (let c = colStart; c < size; c += colStep) {
        if (random.chance(0.08)) continue;
        cells.push(cellAt(r, c, size));
      }
    }
    random.shuffle(cells);
    if (cells.length < range.min) continue;
    const trimmed = cells.slice(0, Math.min(cells.length, range.max));
    const rows = new Set(trimmed.map((cell) => cellRow(cell, size)));
    const cols = new Set(trimmed.map((cell) => cellCol(cell, size)));
    if (rows.size < 3 || cols.size < 3) continue;
    const hit = considerCandidate(difficulty, seed, trimmed, random.fork(), best);
    if (hit) return hit;
  }

  // Rectangular lattice + many bridge plans until the grade is hard enough.
  const baseCells: number[] = [];
  const gridRows = difficulty === 'expert' ? 4 : difficulty === 'hard' ? 4 : 3;
  const gridCols = difficulty === 'expert' ? 5 : difficulty === 'hard' ? 4 : 3;
  const rowGap = Math.max(2, Math.floor((size - 1) / (gridRows - 1)));
  const colGap = Math.max(2, Math.floor((size - 1) / (gridCols - 1)));
  for (let r = 1; r < size && baseCells.length < range.max; r += rowGap) {
    for (let c = 1; c < size && baseCells.length < range.max; c += colGap) {
      baseCells.push(cellAt(r, c, size));
    }
  }
  const occupied = new Set(baseCells);
  const open = [...Array(size * size).keys()];
  random.shuffle(open);
  for (const cell of open) {
    if (baseCells.length >= range.min) break;
    if (occupied.has(cell)) continue;
    const row = cellRow(cell, size);
    const col = cellCol(cell, size);
    const blocked = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ].some(([dr, dc]) => occupied.has(cellAt(row + (dr as number), col + (dc as number), size)));
    if (blocked) continue;
    baseCells.push(cell);
    occupied.add(cell);
  }

  for (let attempt = 0; attempt < 160; attempt++) {
    const hit = considerCandidate(difficulty, seed, baseCells.slice(), random.fork(), best);
    if (hit) return hit;
  }

  // Random placements as a final hunt for a graded hard/expert board.
  const minSpan = difficulty === 'easy' || difficulty === 'medium' ? 3 : 4;
  for (let attempt = 0; attempt < 200; attempt++) {
    const count = range.min + random.nextInt(range.max - range.min + 1);
    const cells = placeAtoms(random.fork(), size, count, minSpan);
    if (!cells) continue;
    const hit = considerCandidate(difficulty, seed, cells, random.fork(), best);
    if (hit) return hit;
  }

  // Keep hunting until the tier grade is met — never ship a stage-0 hard/expert toy.
  for (let attempt = 0; attempt < 800; attempt++) {
    const count = range.min + random.nextInt(range.max - range.min + 1);
    const cells = placeAtoms(random.fork(), size, count, minSpan);
    if (!cells) continue;
    const draftHit = considerCandidate(difficulty, seed, cells, random.fork(), best);
    if (draftHit) return draftHit;
    if (best.puzzle) {
      const hardened = hardenPuzzle(best.puzzle, random.fork(), TIERS[difficulty]);
      if (hardened) return hardened;
    }
  }

  if (best.puzzle && isUnique(best.puzzle)) {
    const hardened = hardenPuzzle(best.puzzle, random.fork(), TIERS[difficulty]);
    if (hardened) return hardened;
    const result = grade(best.puzzle, 3);
    if (TIERS[difficulty].acceptSoft(best.puzzle, result) || TIERS[difficulty].needs(result)) return best.puzzle;
  }

  // Keep building fresh layouts until we have a unique, tier-graded puzzle.
  for (let attempt = 0; attempt < 2000; attempt++) {
    const count = range.min + random.nextInt(range.max - range.min + 1);
    const cells = placeAtoms(random.fork(), size, count, minSpan);
    if (!cells) continue;
    const hit = considerCandidate(difficulty, seed, cells, random.fork(), best);
    if (hit) return hit;
    if (best.puzzle && isUnique(best.puzzle)) {
      const hardened = hardenPuzzle(best.puzzle, random.fork(), TIERS[difficulty]);
      if (hardened) return hardened;
    }
  }

  if (best.puzzle && isUnique(best.puzzle) && meetsCount(best.puzzle) && isSpreadOut(best.puzzle)) {
    return best.puzzle;
  }

  // Deterministic dense lattice spanning tree (unique by construction when a tree).
  const cells = baseCells.slice(0, Math.max(range.min, Math.min(baseCells.length, range.max)));
  const stub: Atom[] = cells.map((cell) => ({ cell, need: 1 }));
  const corridors = buildCorridors(size, stub);
  let bridges = buildBridgePlan(random, corridors, cells.length, 0, 0);
  if (!bridges) {
    bridges = new Array<number>(corridors.length).fill(0);
    const parent = Array.from({ length: cells.length }, (_, i) => i);
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]!]!;
        x = parent[x]!;
      }
      return x;
    };
    for (let i = 0; i < corridors.length; i++) {
      const corridor = corridors[i]!;
      const ra = find(corridor.a);
      const rb = find(corridor.b);
      if (ra === rb) continue;
      parent[rb] = ra;
      bridges[i] = 1;
    }
  }
  bridges = bridges.map((value) => (value > 0 ? 1 : 0));
  let puzzle = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
  if (isUnique(puzzle) && satisfiesRules(puzzle, bridges)) {
    const hardened = hardenPuzzle(puzzle, random.fork(), TIERS[difficulty]);
    if (hardened) return hardened;
    puzzle.score = grade(puzzle, 3).score;
    return puzzle;
  }
  // Last unique candidate we saw during the hunt.
  if (best.puzzle && isUnique(best.puzzle)) return best.puzzle;
  puzzle.score = grade(puzzle, 3).score;
  return puzzle;
}

export function generateAtomsPuzzle(difficulty: Difficulty, seed: number, _variant = 'classic'): AtomsPuzzle {
  const root = new SeededRandom(mixSeed('atoms', 'v4', difficulty, seed));
  const tier = TIERS[difficulty];
  let soft: AtomsPuzzle | null = null;
  const attempts = difficulty === 'expert' ? 700 : difficulty === 'hard' ? 550 : 280;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const puzzle = tryBuild(difficulty, seed, root.fork());
    if (!puzzle) continue;
    const result = grade(puzzle, 3);
    if (result.solved && tier.needs(result)) return puzzle;
    if (tier.acceptSoft(puzzle, result)) soft = soft ?? puzzle;
    if (difficulty === 'easy' || difficulty === 'medium') return puzzle;
  }
  if (soft && meetsCount(soft) && isSpreadOut(soft) && isUnique(soft)) {
    const result = grade(soft, 3);
    if (tier.acceptSoft(soft, result) || tier.needs(result)) return soft;
  }
  return latticeFallback(difficulty, seed, root.fork());
}
