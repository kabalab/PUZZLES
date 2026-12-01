/** Checking a board against the rules, from scratch (the single source of truth for "solved"). */
import { boardGeometry } from './geometry';
import { BLANK, LIGHT, SHADOW, type FieldsPuzzle } from './types';

type PuzzleShape = Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>;

export interface Field {
  colour: number;
  cells: number[];
  clues: number[];
  /** True when no neighbouring cell is blank (so the field cannot grow any more). */
  closed: boolean;
}

/** The fields of a board: groups of same-coloured cells (blank cells belong to no field). */
export function fieldsOf(size: number, cells: ArrayLike<number>, clues: ArrayLike<number>): Field[] {
  const geometry = boardGeometry(size);
  const seen = new Uint8Array(geometry.cellCount);
  const fields: Field[] = [];
  for (let start = 0; start < geometry.cellCount; start++) {
    const colour = cells[start] as number;
    if (seen[start] || (colour !== LIGHT && colour !== SHADOW)) continue;
    const field: Field = { colour, cells: [], clues: [], closed: true };
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const cell = stack.pop() as number;
      field.cells.push(cell);
      if ((clues[cell] as number) >= 0) field.clues.push(cell);
      for (const neighbour of geometry.neighbours[cell] as number[]) {
        const value = cells[neighbour] as number;
        if (value === BLANK) field.closed = false;
        else if (value === colour && !seen[neighbour]) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
    fields.push(field);
  }
  return fields;
}

/** The board satisfies every rule (every cell coloured; every field has one number equal to its size). */
export function satisfiesRules(puzzle: PuzzleShape, cells: ArrayLike<number>): boolean {
  const size = puzzle.n * puzzle.n;
  for (let i = 0; i < size; i++) {
    const value = cells[i] as number;
    if (value !== LIGHT && value !== SHADOW) return false;
    const givenColour = puzzle.given[i] as number;
    if (givenColour !== 0 && givenColour !== value) return false;
  }
  for (const field of fieldsOf(puzzle.n, cells, puzzle.clues)) {
    if (field.clues.length !== 1) return false;
    if (field.cells.length !== (puzzle.clues[field.clues[0] as number] as number)) return false;
  }
  return true;
}

export const isSolved = (puzzle: FieldsPuzzle, board: { cells: number[] }): boolean => satisfiesRules(puzzle, board.cells);

/** Cells of a field that visibly breaks the rules right now (too big, two numbers, or shut in with no way to finish). */
export function findConflicts(puzzle: FieldsPuzzle, board: { cells: number[] }): number[] {
  const badCells = new Set<number>();
  for (const field of fieldsOf(puzzle.n, board.cells, puzzle.clues)) {
    if (field.clues.length > 1) {
      for (const clueCell of field.clues) badCells.add(clueCell);
    } else if (field.clues.length === 1) {
      const need = puzzle.clues[field.clues[0] as number] as number;
      if (field.cells.length > need || (field.closed && field.cells.length < need)) for (const cell of field.cells) badCells.add(cell);
    } else if (field.closed) {
      for (const cell of field.cells) badCells.add(cell);
    }
  }
  return Array.from(badCells).sort((a, b) => a - b);
}

/** Coloured cells that differ from the solution. */
export function findWrongCells(puzzle: FieldsPuzzle, board: { cells: number[] }): number[] {
  const wrong: number[] = [];
  for (let i = 0; i < board.cells.length; i++) {
    const value = board.cells[i] as number;
    if (value !== BLANK && value !== (puzzle.solution[i] as number)) wrong.push(i);
  }
  return wrong;
}
