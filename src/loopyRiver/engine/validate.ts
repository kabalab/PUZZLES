/** Checking a board against the rules, from scratch (the single source of truth for "solved"). */
import { boardGeometry } from './geometry';
import { isLoop, ON, OFF, pathsOf, stateFromBoard, initialState, UNKNOWN } from './rules';
import { CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from './types';

type PuzzleShape = Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>;

/** True when the puzzle's stored solution really is one loop through every open cell. */
export function solutionIsLoop(puzzle: PuzzleShape, solution: ArrayLike<number>): boolean {
  const state = initialState(puzzle);
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    const value = solution[edge] as number;
    if (state.edgeValues[edge] === OFF) {
      if (value !== 0) return false;
    } else {
      state.edgeValues[edge] = value === 1 ? ON : OFF;
    }
  }
  return isLoop(state);
}

/** The board is one loop through every open cell. */
export function isSolved(puzzle: LoopyPuzzle, board: LoopyBoard): boolean {
  const state = stateFromBoard(puzzle, board.edges);
  // a cross or a blank both mean "not part of the loop"
  for (let edge = 0; edge < state.edgeValues.length; edge++) if (state.edgeValues[edge] === UNKNOWN) state.edgeValues[edge] = OFF;
  return isLoop(state);
}

/**
 * Cells (ids below n*n) that already break a rule: three lines at one cell, a closed loop that
 * leaves cells outside it, or a cell that can no longer get two lines.
 */
export function findConflicts(puzzle: LoopyPuzzle, board: LoopyBoard): number[] {
  const geometry = boardGeometry(puzzle.n);
  const badCells = new Set<number>();
  const state = stateFromBoard(puzzle, board.edges);
  for (let cell = 0; cell < geometry.cellCount; cell++) {
    if (!state.openCells[cell]) continue;
    const { on, unknown } = state.countAround(cell);
    if (on > 2 || on + unknown < 2) badCells.add(cell);
  }
  if (badCells.size === 0) {
    for (const path of pathsOf(state)) if (path.closed && path.cells.length < state.openCellCount) for (const cell of path.cells) badCells.add(cell);
  }
  return Array.from(badCells).sort((a, b) => a - b);
}

/** Edges (ids from n*n up) that disagree with the solution: a line that should not be there, or a cross on the loop. */
export function findWrongMarks(puzzle: LoopyPuzzle, board: LoopyBoard): number[] {
  const wrongMarks: number[] = [];
  const edgeIdOffset = puzzle.n * puzzle.n;
  for (let edge = 0; edge < board.edges.length; edge++) {
    const value = board.edges[edge] as number;
    if ((value === LINE && puzzle.solution[edge] !== 1) || (value === CROSS && puzzle.solution[edge] === 1)) wrongMarks.push(edgeIdOffset + edge);
  }
  return wrongMarks;
}
