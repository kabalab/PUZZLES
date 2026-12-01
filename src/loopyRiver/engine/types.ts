import type { Difficulty, PuzzleBase } from '../../common/gameKit/gameDefinition';

/** Values of an edge on the player's board. */
export const BLANK = 0;
export const LINE = 1;
export const CROSS = 2;

/** Board size for each difficulty. */
export const SIZES: Record<Difficulty, number> = { easy: 5, medium: 6, hard: 8, expert: 10 };

/** The number of edges between neighbouring cells of a size x size board. */
export const edgeCount = (size: number): number => 2 * size * (size - 1);

export interface LoopyPuzzle extends PuzzleBase {
  v: 1;
  /** The board is n by n. */
  n: number;
  /** Per cell: 1 when the cell is blocked (the loop never enters it). */
  blocked: number[];
  /**
   * Per edge: 1 when a wall stands between two neighbouring cells. Horizontal edges first (row by
   * row, between a cell and the one to its right), then vertical edges (between a cell and the one
   * below it). Walls next to blocked cells are never stored.
   */
  walls: number[];
  /** Per edge: 1 when the loop uses it. */
  solution: number[];
  /** How hard it is to solve (the grader's score). */
  score: number;
}

export interface LoopyBoard {
  /** Per edge: BLANK, LINE or CROSS. Edges the loop can never use stay BLANK. */
  edges: number[];
}
