export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const MIN_SIZE = 5;
export const MAX_SIZE = 15;

/** What the grader learned about a puzzle by solving it the way a person would. */
export interface GradeSummary {
  /** Highest technique level the solve needed (see LEVEL in deduction.ts). */
  maxLevel: number;
  /** Weighted difficulty score, only used to rank puzzles inside one tier. */
  score: number;
  /** Number of non-trivial deductions (level >= 2) used. */
  steps: number;
}

/**
 * A finished, verified puzzle. Plain JSON-friendly data so it can cross the worker
 * boundary and be saved to storage unchanged.
 */
export interface Puzzle {
  n: number;
  /** Row-major region id (0..n-1) of every cell. */
  regions: number[];
  /** solution[row] = column of that row's king. Unique by construction and by verification. */
  solution: number[];
  difficulty: Difficulty;
  seed: number;
  grade: GradeSummary;
}
