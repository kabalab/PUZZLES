import type { Difficulty, PuzzleBase } from '../../common/gameKit/gameDefinition';

/** Cell values: blank, colour A, colour B (shown only as palette colours). */
export const BLANK = 0;
export const COLOUR_A = 1;
export const COLOUR_B = 2;

export const otherColour = (colour: number): number => (colour === COLOUR_A ? COLOUR_B : COLOUR_A);

/** Even board sizes per difficulty. */
export const SIZES: Record<Difficulty, number> = { easy: 6, medium: 8, hard: 10, expert: 12 };

/** Clue on the shared edge between two orthogonally adjacent cells. */
export type EdgeKind = 'eq' | 'neq';

export interface MamboEdge {
  /** Lower cell index (always a < b). */
  a: number;
  b: number;
  kind: EdgeKind;
}

export interface MamboPuzzle extends PuzzleBase {
  /** Format 2 adds edge clues; older saves may still carry v:1 without edges. */
  v: 1 | 2;
  n: number;
  /** Per cell: 0 open, otherwise COLOUR_A or COLOUR_B. */
  given: number[];
  /** Per cell: COLOUR_A or COLOUR_B. */
  solution: number[];
  /** Same / different clues on shared borders (~15% of adjacencies). */
  edges: MamboEdge[];
  score: number;
}

export interface MamboBoard {
  cells: number[];
}

export const isLocked = (puzzle: MamboPuzzle, cell: number): boolean => puzzle.given[cell]! !== 0;

/** Every horizontal and vertical adjacency on an n×n board as (a < b) pairs. */
export function allAdjacencies(size: number): Array<{ a: number; b: number }> {
  const pairs: Array<{ a: number; b: number }> = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const cell = row * size + col;
      if (col + 1 < size) pairs.push({ a: cell, b: cell + 1 });
      if (row + 1 < size) pairs.push({ a: cell, b: cell + size });
    }
  }
  return pairs;
}

export function normalizeEdge(a: number, b: number, kind: EdgeKind): MamboEdge {
  return a < b ? { a, b, kind } : { a: b, b: a, kind };
}
