/** Inkflow described to the kit: puzzle and board shapes, validation and the rules of play. */
import { isDifficulty, type GameDef } from '../../kit/def';
import { isInt, isObject } from '../../shared/storage';
import { generateInkPuzzle } from './engine/generator';
import { assistDots, inkHint, inkReveal } from './engine/hints';
import { FIXED_EMPTY, FREE, GIVEN_A, GIVEN_B, INK_A, INK_B, INK_VARIANTS, DOT, BLANK, isInk, type InkBoard, type InkPuzzle } from './engine/types';
import { findConflicts, findWrong, isSolved, satisfiesRules } from './engine/validate';

const numberArray = (v: unknown, length: number, lo: number, hi: number): number[] | null => {
  if (!Array.isArray(v) || v.length !== length) return null;
  for (const x of v) if (!isInt(x, lo, hi)) return null;
  return v as number[];
};

export function parseInkPuzzle(raw: unknown): InkPuzzle | null {
  if (!isObject(raw) || raw.v !== 1) return null;
  const n = raw.n;
  if (!isInt(n, 4, 10)) return null;
  const size = n * n;
  if (!isInt(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  const inks = raw.inks;
  if (inks !== 1 && inks !== 2) return null;
  if (raw.variant !== (inks === 2 ? 'two' : 'one')) return null;
  const clues = numberArray(raw.clues, size, -1, 4);
  const fixed = numberArray(raw.fixed, size, 0, 3);
  const solution = numberArray(raw.solution, size, 0, inks);
  if (!clues || !fixed || !solution) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: InkPuzzle = { v: 1, n, inks, seed: raw.seed, difficulty: raw.difficulty, variant: raw.variant as string, clues, fixed, solution, score };
  // the stored solution has to obey the stored rules
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}

export function newInkBoard(p: InkPuzzle): InkBoard {
  const cells = p.fixed.map((f, i) => {
    if (p.clues[i]! >= 0) return DOT;
    if (f === GIVEN_A) return INK_A;
    if (f === GIVEN_B) return INK_B;
    if (f === FIXED_EMPTY) return DOT;
    return BLANK;
  });
  return { cells };
}

export function parseInkBoard(p: InkPuzzle, raw: unknown): InkBoard | null {
  if (!isObject(raw)) return null;
  const cells = numberArray(raw.cells, p.n * p.n, 0, 3);
  if (!cells) return null;
  const base = newInkBoard(p);
  const out = cells.slice();
  for (let i = 0; i < out.length; i++) {
    if (p.clues[i]! >= 0 || p.fixed[i] !== FREE) out[i] = base.cells[i] as number;
    else if (out[i] === INK_B && p.inks === 1) return null;
  }
  return { cells: out };
}

export const boardsEqual = (a: InkBoard, b: InkBoard): boolean => a.cells.length === b.cells.length && a.cells.every((v, i) => v === b.cells[i]);

export const inkSolution = (p: InkPuzzle): InkBoard => ({
  cells: p.solution.map((v) => {
    return v === 1 ? INK_A : v === 2 ? INK_B : DOT;
  }),
});

export const inkflowDef: GameDef<InkPuzzle, InkBoard> = {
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
  hasProgress: (p, b) => b.cells.some((v, i) => p.clues[i]! < 0 && p.fixed[i] === FREE && v !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrong,
  hint: inkHint,
  reveal: inkReveal,
  sizeLabel: (p) => `${p.n}\u00d7${p.n}`,
  cellCount: (p) => p.n * p.n,
};

/** What a tap does: blank, then ink (then the second ink), then marked empty, then blank again. */
export function nextValue(p: InkPuzzle, current: number): number {
  if (current === BLANK) return INK_A;
  if (current === INK_A) return p.inks === 2 ? INK_B : DOT;
  if (current === INK_B) return DOT;
  return BLANK;
}

/** Apply the optional assist: mark as empty every cell that the inks on the board already rule out. */
export function withAssist(p: InkPuzzle, board: InkBoard): InkBoard {
  const dots = assistDots(p, board);
  if (dots.length === 0) return board;
  const cells = board.cells.slice();
  for (const i of dots) cells[i] = DOT;
  return { cells };
}

export { isInk };
