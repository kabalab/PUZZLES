/** Checking a board against the rules, from scratch (the single source of truth for "solved"). */
import { geometry } from './geometry';
import { isLoop, ON, OFF, pathsOf, stateFromBoard, initialState, UNKNOWN } from './rules';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from './types';

type Shape = Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>;

/** True when the puzzle's stored solution really is one loop through every open cell. */
export function solutionIsLoop(p: Shape, solution: ArrayLike<number>): boolean {
  const s = initialState(p);
  for (let e = 0; e < s.val.length; e++) {
    const v = solution[e] as number;
    if (s.val[e] === OFF) {
      if (v !== 0) return false;
    } else {
      s.val[e] = v === 1 ? ON : OFF;
    }
  }
  return isLoop(s);
}

/** The board is one loop through every open cell. */
export function isSolved(p: LoopyPuzzle, board: LoopyBoard): boolean {
  const s = stateFromBoard(p, board.edges);
  // a cross or a blank both mean "not part of the loop"
  for (let e = 0; e < s.val.length; e++) if (s.val[e] === UNKNOWN) s.val[e] = OFF;
  return isLoop(s);
}

/**
 * Cells (ids below n*n) that already break a rule: three lines at one cell, a closed loop that
 * leaves cells outside it, or a cell that can no longer get two lines.
 */
export function findConflicts(p: LoopyPuzzle, board: LoopyBoard): number[] {
  const g = geometry(p.n);
  const bad = new Set<number>();
  const s = stateFromBoard(p, board.edges);
  for (let cell = 0; cell < g.cells; cell++) {
    if (!s.open[cell]) continue;
    const { on, unknown } = s.around(cell);
    if (on > 2 || on + unknown < 2) bad.add(cell);
  }
  if (bad.size === 0) {
    for (const path of pathsOf(s)) if (path.closed && path.cells.length < s.total) for (const c of path.cells) bad.add(c);
  }
  return Array.from(bad).sort((a, b) => a - b);
}

/** Edges (ids from n*n up) that disagree with the solution: a line that should not be there, or a cross on the loop. */
export function findWrong(p: LoopyPuzzle, board: LoopyBoard): number[] {
  const out: number[] = [];
  const base = p.n * p.n;
  for (let e = 0; e < board.edges.length; e++) {
    const v = board.edges[e] as number;
    if ((v === LINE && p.solution[e] !== 1) || (v === CROSS && p.solution[e] === 1)) out.push(base + e);
  }
  return out;
}

export const hasMarks = (board: LoopyBoard): boolean => board.edges.some((v) => v !== BLANK);
