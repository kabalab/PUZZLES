import type { Difficulty, PuzzleBase } from '../../common/gameKit/gameDefinition';

/** Board sizes (grid). */
export const SIZES: Record<Difficulty, number> = { easy: 6, medium: 8, hard: 10, expert: 12 };

/** Target atom counts per difficulty. */
export const ATOM_COUNTS: Record<Difficulty, { min: number; max: number }> = {
  easy: { min: 5, max: 7 },
  medium: { min: 8, max: 11 },
  hard: { min: 12, max: 16 },
  expert: { min: 16, max: 22 },
};

export interface Atom {
  /** Cell index on the n×n grid. */
  cell: number;
  /** Required bridge degree (1–8). */
  need: number;
}

export interface Corridor {
  a: number;
  b: number;
  /** 'h' horizontal, 'v' vertical. */
  dir: 'h' | 'v';
  /** Empty cells the bridge spans (for drawing / crossing). */
  path: number[];
}

export interface AtomsPuzzle extends PuzzleBase {
  v: 1;
  n: number;
  atoms: Atom[];
  corridors: Corridor[];
  /** Bridge multiplicity 0–2 per corridor. */
  solution: number[];
  score: number;
}

export interface AtomsBoard {
  /** Bridge multiplicity 0–2 per corridor. */
  bridges: number[];
}
