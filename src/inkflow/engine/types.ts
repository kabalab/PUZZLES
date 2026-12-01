import type { Difficulty, PuzzleBase } from '../../common/gameKit/gameDefinition';

/** Cell values on the player's board. */
export const BLANK = 0;
export const INK_A = 1;
export const INK_B = 2;
/** A cell the player has marked empty (and the number cells, and cells the puzzle fixes as empty). */
export const DOT = 3;
/** A cell marked empty by "Auto-X": it goes away by itself when the number that made it no longer allows it. */
export const AUTO_MARK = 4;

export const isInk = (value: number): boolean => value === INK_A || value === INK_B;
/** A mark that says "no ink here", made by the player or by Auto-X. */
export const isMark = (value: number): boolean => value === DOT || value === AUTO_MARK;

/** The two variants. "one" has one ink and one shape; "two" has two inks and two shapes. */
export type InkVariant = 'one' | 'two';
export const INK_VARIANTS: readonly { id: InkVariant; label: string }[] = [
  { id: 'one', label: 'One ink' },
  { id: 'two', label: 'Two inks' },
];

export const inkCount = (variant: string): 1 | 2 => (variant === 'two' ? 2 : 1);

/** The size of a board for each difficulty (a ribbon board is always RIBBON_SIZE). */
export const SIZES: Record<Difficulty, number> = { easy: 5, medium: 6, hard: 7, expert: 8 };
export const RIBBON_SIZE = 6;

/** Which cells of the puzzle are fixed. 0 free, 1 and 2 given ink, 3 fixed empty (not a number). */
export const FREE = 0;
export const GIVEN_A = 1;
export const GIVEN_B = 2;
export const FIXED_EMPTY = 3;

export const PUZZLE_FORMAT = 2;

export interface InkPuzzle extends PuzzleBase {
  v: typeof PUZZLE_FORMAT;
  /** The board is n by n. */
  n: number;
  inks: 1 | 2;
  /**
   * Per cell: -1, or the number printed there for the first ink: the lengths of the runs of that
   * ink among the eight cells around it, largest first, as digits (31 is "3 1", 0 is none).
   * A numbered cell is always empty.
   */
  clues: number[];
  /** Per cell: the same for the second ink; -1 where there is no number, and always 0 on a number with one ink. */
  cluesB: number[];
  /** Per cell: FREE, GIVEN_A, GIVEN_B or FIXED_EMPTY. */
  fixed: number[];
  /** Per cell: 0 empty, 1 ink A, 2 ink B. */
  solution: number[];
  /** How hard it is to solve (the grader's score). */
  score: number;
}

export interface InkBoard {
  /** Per cell: BLANK, INK_A, INK_B, DOT or AUTO_MARK. Fixed cells always hold their fixed value. */
  cells: number[];
}

/** A cell the player may not change (a number or a cell the puzzle fixes). */
export const isLocked = (puzzle: Pick<InkPuzzle, 'clues' | 'fixed'>, cell: number): boolean => puzzle.clues[cell]! >= 0 || puzzle.fixed[cell]! !== FREE;
