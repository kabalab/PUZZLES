import { isDifficulty, type GameDefinition } from '../common/gameKit/gameDefinition';
import { isIntegerInRange, isPlainObject } from '../common/utils/storage';
import { generateAtomsPuzzle } from './engine/generator';
import { atomsHint, atomsReveal } from './engine/hints';
import type { Atom, AtomsBoard, AtomsPuzzle, Corridor } from './engine/types';
import { findConflicts, findWrongCells, hasProgress, isSolved, satisfiesRules } from './engine/validate';

function parseAtoms(raw: unknown): Atom[] | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 40) return null;
  const atoms: Atom[] = [];
  for (const item of raw) {
    if (!isPlainObject(item) || !isIntegerInRange(item.cell, 0, 0xffff) || !isIntegerInRange(item.need, 1, 8)) return null;
    atoms.push({ cell: item.cell, need: item.need });
  }
  return atoms;
}

function parseCorridors(raw: unknown, atomCount: number): Corridor[] | null {
  if (!Array.isArray(raw) || raw.length > 200) return null;
  const corridors: Corridor[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    if (!isIntegerInRange(item.a, 0, atomCount - 1) || !isIntegerInRange(item.b, 0, atomCount - 1)) return null;
    if (item.dir !== 'h' && item.dir !== 'v') return null;
    if (!Array.isArray(item.path)) return null;
    for (const cell of item.path) if (!isIntegerInRange(cell, 0, 0xffff)) return null;
    corridors.push({ a: item.a, b: item.b, dir: item.dir, path: item.path as number[] });
  }
  return corridors;
}

export function parseAtomsPuzzle(raw: unknown): AtomsPuzzle | null {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  if (!isIntegerInRange(raw.n, 4, 16) || !isIntegerInRange(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== 'classic') return null;
  const atoms = parseAtoms(raw.atoms);
  const corridors = atoms ? parseCorridors(raw.corridors, atoms.length) : null;
  if (!atoms || !corridors) return null;
  if (!Array.isArray(raw.solution) || raw.solution.length !== corridors.length) return null;
  for (const value of raw.solution) if (!isIntegerInRange(value, 0, 2)) return null;
  const cells = new Set(atoms.map((atom) => atom.cell));
  if (cells.size !== atoms.length) return null;
  for (const atom of atoms) if (atom.cell >= raw.n * raw.n) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: AtomsPuzzle = {
    v: 1,
    n: raw.n,
    seed: raw.seed,
    difficulty: raw.difficulty,
    variant: 'classic',
    atoms,
    corridors,
    solution: raw.solution as number[],
    score,
  };
  return satisfiesRules(puzzle, puzzle.solution) ? puzzle : null;
}

export function newAtomsBoard(puzzle: AtomsPuzzle): AtomsBoard {
  return { bridges: new Array(puzzle.corridors.length).fill(0) };
}

export function parseAtomsBoard(puzzle: AtomsPuzzle, raw: unknown): AtomsBoard | null {
  if (!isPlainObject(raw) || !Array.isArray(raw.bridges) || raw.bridges.length !== puzzle.corridors.length) return null;
  for (const value of raw.bridges) if (!isIntegerInRange(value, 0, 2)) return null;
  return { bridges: raw.bridges as number[] };
}

export const boardsEqual = (first: AtomsBoard, second: AtomsBoard): boolean =>
  first.bridges.length === second.bridges.length && first.bridges.every((value, i) => value === second.bridges[i]);

export const atomsSolution = (puzzle: AtomsPuzzle): AtomsBoard => ({ bridges: puzzle.solution.slice() });

export const atomsDefinition: GameDefinition<AtomsPuzzle, AtomsBoard> = {
  id: 'atoms',
  name: 'Atoms',
  storageKey: 'atoms.save.v1',
  variants: [{ id: 'classic', label: 'Classic' }],
  variantTitle: 'Style',
  generate: (difficulty, seed, variant) => generateAtomsPuzzle(difficulty, seed, variant),
  parsePuzzle: parseAtomsPuzzle,
  newBoard: newAtomsBoard,
  parseBoard: parseAtomsBoard,
  boardsEqual,
  solution: atomsSolution,
  isSolved,
  hasProgress,
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: atomsHint,
  reveal: atomsReveal,
  sizeLabel: (puzzle) => `${puzzle.n}\u00d7${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n,
};

export function nextBridge(current: number): number {
  return (current + 1) % 3;
}
