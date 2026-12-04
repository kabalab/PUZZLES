/** Checking a board against Takuzu rules (including = / ≠ edge clues). */
import { boardGeometry } from './geometry';
import { BLANK, COLOUR_A, COLOUR_B, type MamboBoard, type MamboEdge, type MamboPuzzle } from './types';

type PuzzleShape = Pick<MamboPuzzle, 'n' | 'given'> & { edges?: readonly MamboEdge[] };

function lineValues(cells: ArrayLike<number>, indices: number[]): number[] {
  return indices.map((i) => cells[i] as number);
}

function hasThreeInARow(values: number[]): boolean {
  for (let i = 0; i < values.length - 2; i++) {
    const a = values[i]!;
    if (a !== COLOUR_A && a !== COLOUR_B) continue;
    if (a === values[i + 1] && a === values[i + 2]) return true;
  }
  return false;
}

function countColour(values: number[], colour: number): number {
  let count = 0;
  for (const value of values) if (value === colour) count++;
  return count;
}

function lineKey(values: number[]): string | null {
  if (values.some((value) => value !== COLOUR_A && value !== COLOUR_B)) return null;
  return values.join('');
}

function edgesOk(cells: ArrayLike<number>, edges: readonly MamboEdge[] | undefined): boolean {
  if (!edges) return true;
  for (const edge of edges) {
    const a = cells[edge.a] as number;
    const b = cells[edge.b] as number;
    if (a !== COLOUR_A && a !== COLOUR_B) continue;
    if (b !== COLOUR_A && b !== COLOUR_B) continue;
    if (edge.kind === 'eq' && a !== b) return false;
    if (edge.kind === 'neq' && a === b) return false;
  }
  return true;
}

/** Full board obeys every Takuzu rule, edge clues, and matches givens. */
export function satisfiesRules(puzzle: PuzzleShape, cells: ArrayLike<number>): boolean {
  const geometry = boardGeometry(puzzle.n);
  const half = geometry.half;
  for (let i = 0; i < geometry.cellCount; i++) {
    const value = cells[i] as number;
    if (value !== COLOUR_A && value !== COLOUR_B) return false;
    const given = puzzle.given[i] as number;
    if (given !== 0 && given !== value) return false;
  }
  if (!edgesOk(cells, puzzle.edges)) return false;
  const rowKeys = new Set<string>();
  const colKeys = new Set<string>();
  for (let r = 0; r < geometry.size; r++) {
    const row = lineValues(cells, geometry.rows[r]!);
    if (hasThreeInARow(row) || countColour(row, COLOUR_A) !== half || countColour(row, COLOUR_B) !== half) return false;
    const key = lineKey(row);
    if (!key || rowKeys.has(key)) return false;
    rowKeys.add(key);
  }
  for (let c = 0; c < geometry.size; c++) {
    const col = lineValues(cells, geometry.cols[c]!);
    if (hasThreeInARow(col) || countColour(col, COLOUR_A) !== half || countColour(col, COLOUR_B) !== half) return false;
    const key = lineKey(col);
    if (!key || colKeys.has(key)) return false;
    colKeys.add(key);
  }
  return true;
}

export const isSolved = (puzzle: MamboPuzzle, board: MamboBoard): boolean => satisfiesRules(puzzle, board.cells);

/** Cells that visibly break a rule right now. */
export function findConflicts(puzzle: MamboPuzzle, board: MamboBoard): number[] {
  const geometry = boardGeometry(puzzle.n);
  const half = geometry.half;
  const bad = new Set<number>();

  const markThree = (indices: number[], values: number[]): void => {
    for (let i = 0; i < values.length - 2; i++) {
      const a = values[i]!;
      if ((a === COLOUR_A || a === COLOUR_B) && a === values[i + 1] && a === values[i + 2]) {
        bad.add(indices[i]!);
        bad.add(indices[i + 1]!);
        bad.add(indices[i + 2]!);
      }
    }
  };

  const markOverfull = (indices: number[], values: number[]): void => {
    if (countColour(values, COLOUR_A) > half || countColour(values, COLOUR_B) > half) {
      for (let i = 0; i < indices.length; i++) if (values[i] === COLOUR_A || values[i] === COLOUR_B) bad.add(indices[i]!);
    }
  };

  const completedRows = new Map<string, number>();
  for (let r = 0; r < geometry.size; r++) {
    const indices = geometry.rows[r]!;
    const values = lineValues(board.cells, indices);
    markThree(indices, values);
    markOverfull(indices, values);
    const key = lineKey(values);
    if (key) {
      const prior = completedRows.get(key);
      if (prior !== undefined) {
        for (const cell of indices) bad.add(cell);
        for (const cell of geometry.rows[prior]!) bad.add(cell);
      } else completedRows.set(key, r);
    }
  }

  const completedCols = new Map<string, number>();
  for (let c = 0; c < geometry.size; c++) {
    const indices = geometry.cols[c]!;
    const values = lineValues(board.cells, indices);
    markThree(indices, values);
    markOverfull(indices, values);
    const key = lineKey(values);
    if (key) {
      const prior = completedCols.get(key);
      if (prior !== undefined) {
        for (const cell of indices) bad.add(cell);
        for (const cell of geometry.cols[prior]!) bad.add(cell);
      } else completedCols.set(key, c);
    }
  }

  for (const edge of puzzle.edges) {
    const a = board.cells[edge.a] as number;
    const b = board.cells[edge.b] as number;
    if (a !== COLOUR_A && a !== COLOUR_B) continue;
    if (b !== COLOUR_A && b !== COLOUR_B) continue;
    const broken = edge.kind === 'eq' ? a !== b : a === b;
    if (broken) {
      bad.add(edge.a);
      bad.add(edge.b);
    }
  }

  return Array.from(bad).sort((a, b) => a - b);
}

export function findWrongCells(puzzle: MamboPuzzle, board: MamboBoard): number[] {
  const wrong: number[] = [];
  for (let i = 0; i < board.cells.length; i++) {
    const value = board.cells[i] as number;
    if (value !== BLANK && value !== (puzzle.solution[i] as number)) wrong.push(i);
  }
  return wrong;
}
