/** Checking boards against the rules, for the finished test and for live feedback. */
import { boardGeometry, groupsAround, RUNS } from './geometry';
import { BLANK, DOT, FIXED_EMPTY, GIVEN_A, GIVEN_B, INK_A, INK_B, isInk, type InkBoard, type InkPuzzle } from './types';

/** Cells joined along their sides among those for which `has` is true: the number of such groups. */
export function countComponents(size: number, included: (i: number) => boolean): number {
  const geometry = boardGeometry(size);
  const seen = new Uint8Array(geometry.cellCount);
  let groups = 0;
  for (let i = 0; i < geometry.cellCount; i++) {
    if (seen[i] || !included(i)) continue;
    groups++;
    const stack = [i];
    seen[i] = 1;
    while (stack.length > 0) {
      const cell = stack.pop() as number;
      for (const neighbour of geometry.neighbours[cell] as number[]) {
        if (!seen[neighbour] && included(neighbour)) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
  }
  return groups;
}

/** Does this full assignment (0 empty, 1 ink A, 2 ink B per cell) obey every rule of the puzzle? */
export function satisfiesRules(puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>, cells: ArrayLike<number>): boolean {
  const geometry = boardGeometry(puzzle.n);
  for (let i = 0; i < geometry.cellCount; i++) {
    const value = cells[i] as number;
    if (value < 0 || value > puzzle.inks) return false;
    if ((puzzle.clues[i] as number) >= 0 && value !== 0) return false;
    const fixedValue = puzzle.fixed[i] as number;
    if (fixedValue === GIVEN_A && value !== INK_A) return false;
    if (fixedValue === GIVEN_B && value !== INK_B) return false;
    if (fixedValue === FIXED_EMPTY && value !== 0) return false;
  }
  for (const block of geometry.blocks) if (block.every((cell) => (cells[cell] as number) !== 0)) return false;
  if (puzzle.inks === 2) {
    for (let i = 0; i < geometry.cellCount; i++) {
      const value = cells[i] as number;
      if (value === 0) continue;
      for (const neighbour of geometry.neighbours[i] as number[]) {
        const neighbourValue = cells[neighbour] as number;
        if (neighbourValue !== 0 && neighbourValue !== value) return false;
      }
    }
  }
  for (let colour = 1; colour <= puzzle.inks; colour++) {
    let hasColour = false;
    for (let i = 0; i < geometry.cellCount; i++) if (cells[i] === colour) hasColour = true;
    if (!hasColour) return false;
    if (countComponents(puzzle.n, (i) => cells[i] === colour) !== 1) return false;
  }
  for (let i = 0; i < geometry.cellCount; i++) {
    const clueValue = puzzle.clues[i] as number;
    if (clueValue >= 0 && groupsAround(geometry, i, (cell) => (cells[cell] as number) !== 0) !== clueValue) return false;
  }
  return true;
}

/** The player's board as a full assignment (anything not inked counts as empty). */
export const inkOnly = (board: InkBoard): number[] => board.cells.map((value) => (isInk(value) ? value : 0));

export function isSolved(puzzle: InkPuzzle, board: InkBoard): boolean {
  return satisfiesRules(puzzle, inkOnly(board));
}

/** Cells that already break a rule, judged only from what is on the board (blank cells may still become anything). */
export function findConflicts(puzzle: InkPuzzle, board: InkBoard): number[] {
  const geometry = boardGeometry(puzzle.n);
  const badCells = new Set<number>();
  const cells = board.cells;
  for (const block of geometry.blocks) if (block.every((cell) => isInk(cells[cell] as number))) for (const cell of block) badCells.add(cell);
  if (puzzle.inks === 2) {
    for (let i = 0; i < geometry.cellCount; i++) {
      const value = cells[i] as number;
      if (!isInk(value)) continue;
      for (const neighbour of geometry.neighbours[i] as number[]) {
        const neighbourValue = cells[neighbour] as number;
        if (isInk(neighbourValue) && neighbourValue !== value) {
          badCells.add(i);
          badCells.add(neighbour);
        }
      }
    }
  }
  for (let i = 0; i < geometry.cellCount; i++) {
    const clueValue = puzzle.clues[i] as number;
    if (clueValue < 0) continue;
    const ring = geometry.ring[i] as number[];
    let inkedMask = 0;
    const openPositions: number[] = [];
    for (let position = 0; position < 8; position++) {
      const cell = ring[position] as number;
      if (cell < 0) continue;
      const value = cells[cell] as number;
      if (isInk(value)) inkedMask |= 1 << position;
      else if (value === BLANK) openPositions.push(position);
    }
    let possible = false;
    for (let subset = 0; subset < 1 << openPositions.length && !possible; subset++) {
      let mask = inkedMask;
      for (let j = 0; j < openPositions.length; j++) if ((subset >> j) & 1) mask |= 1 << (openPositions[j] as number);
      if (RUNS[mask] === clueValue) possible = true;
    }
    if (!possible) {
      badCells.add(i);
      for (let position = 0; position < 8; position++) {
        const cell = ring[position] as number;
        if (cell >= 0 && isInk(cells[cell] as number)) badCells.add(cell);
      }
    }
  }
  // ink that can no longer join the rest of its colour: every way out is closed by marks
  for (let colour = INK_A; colour <= puzzle.inks; colour++) {
    const reachable = (cell: number): boolean => cells[cell] === colour || cells[cell] === BLANK;
    const inkCells: number[] = [];
    for (let i = 0; i < geometry.cellCount; i++) if (cells[i] === colour) inkCells.push(i);
    if (inkCells.length < 2) continue;
    const seen = new Uint8Array(geometry.cellCount);
    const stack = [inkCells[0] as number];
    seen[inkCells[0] as number] = 1;
    while (stack.length > 0) {
      const cell = stack.pop() as number;
      for (const neighbour of geometry.neighbours[cell] as number[]) {
        if (!seen[neighbour] && reachable(neighbour) && (puzzle.clues[neighbour] as number) < 0 && (puzzle.fixed[neighbour] === 0 || cells[neighbour] === colour)) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
    for (const cell of inkCells) if (!seen[cell]) badCells.add(cell);
  }
  return [...badCells].sort((a, block) => a - block);
}

/** Cells whose mark disagrees with the solution. */
export function findWrongCells(puzzle: InkPuzzle, board: InkBoard): number[] {
  const wrong: number[] = [];
  for (let i = 0; i < puzzle.solution.length; i++) {
    const value = board.cells[i] as number;
    if (puzzle.clues[i]! >= 0 || puzzle.fixed[i] !== 0) continue;
    const correct = puzzle.solution[i] as number;
    if (isInk(value) && value !== correct) wrong.push(i);
    else if (value === DOT && correct !== 0) wrong.push(i);
  }
  return wrong;
}
