/** Inkflow described to the kit: puzzle and board shapes, validation and the rules of play. */
import { isDifficulty, type GameDefinition } from '../common/gameKit/gameDefinition';
import { isIntegerInRange, isPlainObject } from '../common/utils/storage';
import { generateInkPuzzle } from './engine/generator';
import { assistDots, inkHint, inkReveal, withAutoMarks } from './engine/hints';
import { isClueCode } from './engine/geometry';
import { AUTO_MARK, FIXED_EMPTY, FREE, GIVEN_A, GIVEN_B, INK_A, INK_B, INK_VARIANTS, DOT, BLANK, PUZZLE_FORMAT, type InkBoard, type InkPuzzle } from './engine/types';
import { findConflicts, findWrongCells, isSolved, satisfiesRules } from './engine/validate';

/** The settings key of "Auto-X finished numbers". */
export const SETTING_AUTO_X = 'autoX';

const parseNumberArray = (value: unknown, length: number, min: number, max: number): number[] | null => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value as number[];
};

export function parseInkPuzzle(raw: unknown): InkPuzzle | null {
  if (!isPlainObject(raw) || raw.v !== PUZZLE_FORMAT) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 4, 10)) return null;
  const cellCount = size * size;
  if (!isIntegerInRange(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  const inks = raw.inks;
  if (inks !== 1 && inks !== 2) return null;
  if (raw.variant !== (inks === 2 ? 'two' : 'one')) return null;
  const clues = parseNumberArray(raw.clues, cellCount, -1, 8888);
  const cluesB = parseNumberArray(raw.cluesB, cellCount, -1, 8888);
  const fixed = parseNumberArray(raw.fixed, cellCount, 0, 3);
  const solution = parseNumberArray(raw.solution, cellCount, 0, inks);
  if (!clues || !cluesB || !fixed || !solution) return null;
  for (let i = 0; i < cellCount; i++) {
    const first = clues[i] as number;
    const second = cluesB[i] as number;
    if ((first < 0) !== (second < 0)) return null;
    if (first >= 0 && (!isClueCode(first) || !isClueCode(second) || (inks === 1 && second !== 0))) return null;
  }
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: InkPuzzle = { v: PUZZLE_FORMAT, n: size, inks, seed: raw.seed, difficulty: raw.difficulty, variant: raw.variant as string, clues, cluesB, fixed, solution, score };
  // the stored solution has to obey the stored rules
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}

export function newInkBoard(puzzle: InkPuzzle): InkBoard {
  const cells = puzzle.fixed.map((fixedValue, i) => {
    if (puzzle.clues[i]! >= 0) return DOT;
    if (fixedValue === GIVEN_A) return INK_A;
    if (fixedValue === GIVEN_B) return INK_B;
    if (fixedValue === FIXED_EMPTY) return DOT;
    return BLANK;
  });
  return { cells };
}

export function parseInkBoard(puzzle: InkPuzzle, raw: unknown): InkBoard | null {
  if (!isPlainObject(raw)) return null;
  const cells = parseNumberArray(raw.cells, puzzle.n * puzzle.n, 0, AUTO_MARK);
  if (!cells) return null;
  const defaults = newInkBoard(puzzle);
  const checked = cells.slice();
  for (let i = 0; i < checked.length; i++) {
    if (puzzle.clues[i]! >= 0 || puzzle.fixed[i] !== FREE) checked[i] = defaults.cells[i] as number;
    else if (checked[i] === INK_B && puzzle.inks === 1) return null;
  }
  return { cells: checked };
}

export const boardsEqual = (first: InkBoard, second: InkBoard): boolean => first.cells.length === second.cells.length && first.cells.every((value, i) => value === second.cells[i]);

export const inkSolution = (puzzle: InkPuzzle): InkBoard => ({
  cells: puzzle.solution.map((value) => {
    return value === 1 ? INK_A : value === 2 ? INK_B : DOT;
  }),
});

export const inkflowDefinition: GameDefinition<InkPuzzle, InkBoard> = {
  id: 'inkflow',
  name: 'Inkflow',
  storageKey: 'inkflow.save.v1',
  variants: INK_VARIANTS,
  variantTitle: 'Ink',
  generate: (difficulty, seed, variant) => generateInkPuzzle(difficulty, seed, variant),
  parsePuzzle: parseInkPuzzle,
  newBoard: newInkBoard,
  parseBoard: parseInkBoard,
  boardsEqual,
  solution: inkSolution,
  isSolved,
  hasProgress: (puzzle, board) => board.cells.some((value, i) => puzzle.clues[i]! < 0 && puzzle.fixed[i] === FREE && value !== BLANK && value !== AUTO_MARK),
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: inkHint,
  reveal: inkReveal,
  sizeLabel: (puzzle) => `${puzzle.n}\u00d7${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n,
  autoMarks: {
    setting: SETTING_AUTO_X,
    name: 'Auto-X finished numbers',
    description: 'When the ink around a number is complete, cross out the other cells around it. A 0 crosses out its neighbours from the start. Take the ink away and the crosses go too.',
    apply: withAutoMarks,
  },
};

/**
 * What a tap does. One ink: blank ↔ ink. Two inks: blank ↔ first ink; the second ink is placed by
 * double-click or hold, and a tap on it turns it into a dot, then blank.
 */
export function nextValue(puzzle: InkPuzzle, current: number): number {
  if (current === BLANK || current === AUTO_MARK) return INK_A;
  if (current === INK_A) return BLANK;
  if (current === INK_B) return puzzle.inks === 2 ? DOT : BLANK;
  return BLANK;
}

/** Apply the optional assist: mark as empty every cell that the inks on the board already rule out. */
export function withAssist(puzzle: InkPuzzle, board: InkBoard): InkBoard {
  const dots = assistDots(puzzle, board);
  if (dots.length === 0) return board;
  const cells = board.cells.slice();
  for (const cell of dots) cells[cell] = DOT;
  return { cells };
}
