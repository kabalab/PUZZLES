/** Fields described to the kit: puzzle and board shapes, validation and the rules of play. */
import { isDifficulty, type GameDefinition } from '../common/gameKit/gameDefinition';
import { isIntegerInRange, isPlainObject } from '../common/utils/storage';
import { generateFieldsPuzzle } from './engine/generator';
import { assistFill, fieldsHint, fieldsReveal } from './engine/hints';
import { BLANK, LIGHT, SHADOW, type FieldsBoard, type FieldsPuzzle } from './engine/types';
import { findConflicts, findWrongCells, isSolved, satisfiesRules } from './engine/validate';

const parseNumberArray = (value: unknown, length: number, min: number, max: number): number[] | null => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value as number[];
};

export function parseFieldsPuzzle(raw: unknown): FieldsPuzzle | null {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 3, 12)) return null;
  const cellCount = size * size;
  if (!isIntegerInRange(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== 'classic') return null;
  const clues = parseNumberArray(raw.clues, cellCount, -1, cellCount);
  const given = parseNumberArray(raw.given, cellCount, 0, 2);
  const solution = parseNumberArray(raw.solution, cellCount, 1, 2);
  if (!clues || !given || !solution) return null;
  for (let i = 0; i < cellCount; i++) if (clues[i]! >= 0 && given[i] === 0) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: FieldsPuzzle = { v: 1, n: size, seed: raw.seed, difficulty: raw.difficulty, variant: 'classic', clues, given, solution, score };
  // the stored solution has to obey the stored rules
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}

export function newFieldsBoard(puzzle: FieldsPuzzle): FieldsBoard {
  return { cells: puzzle.given.slice() };
}

export function parseFieldsBoard(puzzle: FieldsPuzzle, raw: unknown): FieldsBoard | null {
  if (!isPlainObject(raw)) return null;
  const cells = parseNumberArray(raw.cells, puzzle.n * puzzle.n, 0, 2);
  if (!cells) return null;
  // given cells always hold their colour
  return { cells: cells.map((value, i) => ((puzzle.given[i] as number) !== 0 ? (puzzle.given[i] as number) : value)) };
}

export const boardsEqual = (first: FieldsBoard, second: FieldsBoard): boolean => first.cells.length === second.cells.length && first.cells.every((value, i) => value === second.cells[i]);

export const fieldsSolution = (puzzle: FieldsPuzzle): FieldsBoard => ({ cells: puzzle.solution.slice() });

export const fieldsDefinition: GameDefinition<FieldsPuzzle, FieldsBoard> = {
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
  hasProgress: (puzzle, board) => board.cells.some((value, i) => puzzle.given[i] === 0 && value !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: fieldsHint,
  reveal: fieldsReveal,
  sizeLabel: (puzzle) => `${puzzle.n}\u00d7${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n,
};

/** What a tap does: blank, then light, then shadow, then blank again. */
export function nextValue(current: number): number {
  if (current === BLANK) return LIGHT;
  if (current === LIGHT) return SHADOW;
  return BLANK;
}

/** Apply the optional assist: colour the cells around every field that is already complete. */
export function withAssist(puzzle: FieldsPuzzle, board: FieldsBoard): FieldsBoard {
  const fills = assistFill(puzzle, board);
  if (fills.length === 0) return board;
  const cells = board.cells.slice();
  for (const { cell, colour } of fills) cells[cell] = colour;
  return { cells };
}
