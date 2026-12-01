import type { Difficulty, PuzzleBase } from '../../common/gameKit/gameDefinition';

/** Cell values on the player's board (and in a solution: LIGHT or SHADOW). */
export const BLANK = 0;
export const LIGHT = 1;
export const SHADOW = 2;

export const otherColour = (colour: number): number => (colour === LIGHT ? SHADOW : LIGHT);

/** Board size for each difficulty. */
export const SIZES: Record<Difficulty, number> = { easy: 5, medium: 6, hard: 8, expert: 9 };

export interface FieldsPuzzle extends PuzzleBase {
  v: 1;
  /** The board is n by n. */
  n: number;
  /** Per cell: the size of the field the number belongs to, or -1 when the cell has no number. */
  clues: number[];
  /**
   * Per cell: 0 when the colour is not given, otherwise LIGHT or SHADOW. Every numbered cell is
   * coloured; a few plain cells may be coloured too, to make the solution unique.
   */
  given: number[];
  /** Per cell: LIGHT or SHADOW. */
  solution: number[];
  /** How hard it is to solve (the grader's score). */
  score: number;
}

export interface FieldsBoard {
  /** Per cell: BLANK, LIGHT or SHADOW. Given cells always hold their given colour. */
  cells: number[];
}

/** A cell the player may not change. */
export const isLocked = (puzzle: FieldsPuzzle, cell: number): boolean => puzzle.given[cell]! !== 0;
