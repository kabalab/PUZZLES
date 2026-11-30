/** Fields described to the kit: puzzle and board shapes, validation and the rules of play. */
import { isDifficulty, type GameDef } from '../../kit/def';
import { isInt, isObject } from '../../shared/storage';
import { generateFieldsPuzzle } from './engine/generator';
import { assistFill, fieldsHint, fieldsReveal } from './engine/hints';
import { BLANK, LIGHT, SHADOW, type FieldsBoard, type FieldsPuzzle } from './engine/types';
import { findConflicts, findWrong, isSolved, satisfiesRules } from './engine/validate';

const numberArray = (v: unknown, length: number, lo: number, hi: number): number[] | null => {
  if (!Array.isArray(v) || v.length !== length) return null;
  for (const x of v) if (!isInt(x, lo, hi)) return null;
  return v as number[];
};

export function parseFieldsPuzzle(raw: unknown): FieldsPuzzle | null {
  if (!isObject(raw) || raw.v !== 1) return null;
  const n = raw.n;
  if (!isInt(n, 3, 12)) return null;
  const size = n * n;
  if (!isInt(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== 'classic') return null;
  const clues = numberArray(raw.clues, size, -1, size);
  const given = numberArray(raw.given, size, 0, 2);
  const solution = numberArray(raw.solution, size, 1, 2);
  if (!clues || !given || !solution) return null;
  for (let i = 0; i < size; i++) if (clues[i]! >= 0 && given[i] === 0) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: FieldsPuzzle = { v: 1, n, seed: raw.seed, difficulty: raw.difficulty, variant: 'classic', clues, given, solution, score };
  // the stored solution has to obey the stored rules
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}

export function newFieldsBoard(p: FieldsPuzzle): FieldsBoard {
  return { cells: p.given.slice() };
}

export function parseFieldsBoard(p: FieldsPuzzle, raw: unknown): FieldsBoard | null {
  if (!isObject(raw)) return null;
  const cells = numberArray(raw.cells, p.n * p.n, 0, 2);
  if (!cells) return null;
  // given cells always hold their colour
  return { cells: cells.map((v, i) => ((p.given[i] as number) !== 0 ? (p.given[i] as number) : v)) };
}

export const boardsEqual = (a: FieldsBoard, b: FieldsBoard): boolean => a.cells.length === b.cells.length && a.cells.every((v, i) => v === b.cells[i]);

export const fieldsSolution = (p: FieldsPuzzle): FieldsBoard => ({ cells: p.solution.slice() });

export const fieldsDef: GameDef<FieldsPuzzle, FieldsBoard> = {
  id: 'fields',
  name: 'Fields',
  storageKey: 'fields.save.v1',
  variants: [{ id: 'classic', label: 'Classic' }],
  variantTitle: 'Style',
  generate: (difficulty, seed, variant) => generateFieldsPuzzle(difficulty, seed, variant),
  parsePuzzle: parseFieldsPuzzle,
  newBoard: newFieldsBoard,
  parseBoard: parseFieldsBoard,
  boardsEqual,
  solution: fieldsSolution,
  isSolved,
  hasProgress: (p, b) => b.cells.some((v, i) => p.given[i] === 0 && v !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrong,
  hint: fieldsHint,
  reveal: fieldsReveal,
  sizeLabel: (p) => `${p.n}\u00d7${p.n}`,
  cellCount: (p) => p.n * p.n,
};

/** What a tap does: blank, then light, then shadow, then blank again. */
export function nextValue(current: number): number {
  if (current === BLANK) return LIGHT;
  if (current === LIGHT) return SHADOW;
  return BLANK;
}

/** Apply the optional assist: colour the cells around every field that is already complete. */
export function withAssist(p: FieldsPuzzle, board: FieldsBoard): FieldsBoard {
  const fill = assistFill(p, board);
  if (fill.length === 0) return board;
  const cells = board.cells.slice();
  for (const { cell, colour } of fill) cells[cell] = colour;
  return { cells };
}
