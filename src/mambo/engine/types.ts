import type { Difficulty, PuzzleBase } from '../../common/gameKit/gameDefinition';

/** Cell values: blank, colour A, colour B (shown only as palette colours). */
export const BLANK = 0;
export const COLOUR_A = 1;
export const COLOUR_B = 2;

export const otherColour = (colour: number): number => (colour === COLOUR_A ? COLOUR_B : COLOUR_A);

/** Even board sizes per difficulty. */
export const SIZES: Record<Difficulty, number> = { easy: 6, medium: 8, hard: 10, expert: 12 };

export interface MamboPuzzle extends PuzzleBase {
  v: 1;
  n: number;
  /** Per cell: 0 open, otherwise COLOUR_A or COLOUR_B. */
  given: number[];
  /** Per cell: COLOUR_A or COLOUR_B. */
  solution: number[];
  score: number;
}

export interface MamboBoard {
  cells: number[];
}

export const isLocked = (puzzle: MamboPuzzle, cell: number): boolean => puzzle.given[cell]! !== 0;
