/** Checking boards against the rules, for the finished test and for live feedback. */
import { boardGeometry, runCodeAround } from './geometry';
import { clueOptions, EMPTY_BIT, INK_A_BIT, INK_B_BIT } from './rules';
import { BLANK, DOT, FIXED_EMPTY, GIVEN_A, GIVEN_B, INK_A, INK_B, isInk, isMark, type InkBoard, type InkPuzzle } from './types';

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
export function satisfiesRules(puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'cluesB' | 'fixed'>, cells: ArrayLike<number>): boolean {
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
  for (let colour = 1; colour <= puzzle.inks; colour++) {
    let hasColour = false;
    for (let i = 0; i < geometry.cellCount; i++) if (cells[i] === colour) hasColour = true;
    if (!hasColour) return false;
    if (countComponents(puzzle.n, (i) => cells[i] === colour) !== 1) return false;
  }
  for (let i = 0; i < geometry.cellCount; i++) {
    const clueValue = puzzle.clues[i] as number;
    if (clueValue < 0) continue;
    if (puzzle.inks === 1) {
      if (runCodeAround(geometry, i, (cell) => (cells[cell] as number) !== 0) !== clueValue) return false;
    } else {
      if (runCodeAround(geometry, i, (cell) => cells[cell] === INK_A) !== clueValue) return false;
      if (runCodeAround(geometry, i, (cell) => cells[cell] === INK_B) !== (puzzle.cluesB[i] as number)) return false;
    }
  }
  return true;
}

/** What a board cell can still be, as solver bits: blank is open, marks are empty. */
export function boardDomain(puzzle: Pick<InkPuzzle, 'inks'>, value: number): number {
  if (value === INK_A) return INK_A_BIT;
  if (value === INK_B) return INK_B_BIT;
  if (isMark(value)) return EMPTY_BIT;
  return puzzle.inks === 2 ? EMPTY_BIT | INK_A_BIT | INK_B_BIT : EMPTY_BIT | INK_A_BIT;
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
  for (const clueCell of brokenClues(puzzle, board)) {
    badCells.add(clueCell);
    for (const cell of geometry.ring[clueCell] as number[]) if (cell >= 0 && isInk(cells[cell] as number)) badCells.add(cell);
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

/** Numbers that can no longer be right, whatever the blank cells around them become. */
export function brokenClues(puzzle: InkPuzzle, board: InkBoard): number[] {
  const geometry = boardGeometry(puzzle.n);
  const broken: number[] = [];
  const domainOf = (cell: number): number => boardDomain(puzzle, board.cells[cell] as number);
  for (let i = 0; i < geometry.cellCount; i++) {
    if ((puzzle.clues[i] as number) < 0) continue;
    if (clueOptions(puzzle, geometry, i, domainOf).length === 0) broken.push(i);
  }
  return broken;
}

/** Numbers whose ring already holds exactly their runs (every other cell around them must be empty). */
export function finishedClues(puzzle: InkPuzzle, board: InkBoard): number[] {
  const geometry = boardGeometry(puzzle.n);
  const finished: number[] = [];
  for (let i = 0; i < geometry.cellCount; i++) {
    if ((puzzle.clues[i] as number) < 0) continue;
    const inkA = runCodeAround(geometry, i, (cell) => (puzzle.inks === 1 ? isInk(board.cells[cell] as number) : board.cells[cell] === INK_A));
    const inkB = puzzle.inks === 2 ? runCodeAround(geometry, i, (cell) => board.cells[cell] === INK_B) : 0;
    if (inkA === puzzle.clues[i] && (puzzle.inks === 1 || inkB === puzzle.cluesB[i])) finished.push(i);
  }
  return finished;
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
