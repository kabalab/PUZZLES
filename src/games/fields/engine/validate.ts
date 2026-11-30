/** Checking a board against the rules, from scratch (the single source of truth for "solved"). */
import { geometry } from './geometry';
import { BLANK, LIGHT, SHADOW, type FieldsPuzzle } from './types';

type Shape = Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>;

export interface Field {
  colour: number;
  cells: number[];
  clues: number[];
  /** True when no neighbouring cell is blank (so the field cannot grow any more). */
  closed: boolean;
}

/** The fields of a board: groups of same-coloured cells (blank cells belong to no field). */
export function fieldsOf(n: number, cells: ArrayLike<number>, clues: ArrayLike<number>): Field[] {
  const g = geometry(n);
  const seen = new Uint8Array(g.size);
  const out: Field[] = [];
  for (let start = 0; start < g.size; start++) {
    const colour = cells[start] as number;
    if (seen[start] || (colour !== LIGHT && colour !== SHADOW)) continue;
    const field: Field = { colour, cells: [], clues: [], closed: true };
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const x = stack.pop() as number;
      field.cells.push(x);
      if ((clues[x] as number) >= 0) field.clues.push(x);
      for (const w of g.side[x] as number[]) {
        const v = cells[w] as number;
        if (v === BLANK) field.closed = false;
        else if (v === colour && !seen[w]) {
          seen[w] = 1;
          stack.push(w);
        }
      }
    }
    out.push(field);
  }
  return out;
}

/** The board satisfies every rule (every cell coloured; every field has one number equal to its size). */
export function satisfiesRules(p: Shape, cells: ArrayLike<number>): boolean {
  const size = p.n * p.n;
  for (let i = 0; i < size; i++) {
    const v = cells[i] as number;
    if (v !== LIGHT && v !== SHADOW) return false;
    const g = p.given[i] as number;
    if (g !== 0 && g !== v) return false;
  }
  for (const f of fieldsOf(p.n, cells, p.clues)) {
    if (f.clues.length !== 1) return false;
    if (f.cells.length !== (p.clues[f.clues[0] as number] as number)) return false;
  }
  return true;
}

export const isSolved = (p: FieldsPuzzle, board: { cells: number[] }): boolean => satisfiesRules(p, board.cells);

/** Cells of a field that visibly breaks the rules right now (too big, two numbers, or shut in with no way to finish). */
export function findConflicts(p: FieldsPuzzle, board: { cells: number[] }): number[] {
  const bad = new Set<number>();
  for (const f of fieldsOf(p.n, board.cells, p.clues)) {
    if (f.clues.length > 1) {
      for (const k of f.clues) bad.add(k);
    } else if (f.clues.length === 1) {
      const need = p.clues[f.clues[0] as number] as number;
      if (f.cells.length > need || (f.closed && f.cells.length < need)) for (const c of f.cells) bad.add(c);
    } else if (f.closed) {
      for (const c of f.cells) bad.add(c);
    }
  }
  return Array.from(bad).sort((a, b) => a - b);
}

/** Coloured cells that differ from the solution. */
export function findWrong(p: FieldsPuzzle, board: { cells: number[] }): number[] {
  const out: number[] = [];
  for (let i = 0; i < board.cells.length; i++) {
    const v = board.cells[i] as number;
    if (v !== BLANK && v !== (p.solution[i] as number)) out.push(i);
  }
  return out;
}
