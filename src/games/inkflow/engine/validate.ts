/** Checking boards against the rules, for the finished test and for live feedback. */
import { geometry, groupsAround, RUNS } from './geometry';
import { BLANK, DOT, FIXED_EMPTY, GIVEN_A, GIVEN_B, INK_A, INK_B, isInk, type InkBoard, type InkPuzzle } from './types';

/** Cells joined along their sides among those for which `has` is true: the number of such groups. */
export function countComponents(n: number, has: (i: number) => boolean): number {
  const g = geometry(n);
  const seen = new Uint8Array(g.size);
  let groups = 0;
  for (let i = 0; i < g.size; i++) {
    if (seen[i] || !has(i)) continue;
    groups++;
    const stack = [i];
    seen[i] = 1;
    while (stack.length > 0) {
      const v = stack.pop() as number;
      for (const w of g.side[v] as number[]) {
        if (!seen[w] && has(w)) {
          seen[w] = 1;
          stack.push(w);
        }
      }
    }
  }
  return groups;
}

/** Does this full assignment (0 empty, 1 ink A, 2 ink B per cell) obey every rule of the puzzle? */
export function satisfiesRules(p: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>, cells: ArrayLike<number>): boolean {
  const g = geometry(p.n);
  for (let i = 0; i < g.size; i++) {
    const v = cells[i] as number;
    if (v < 0 || v > p.inks) return false;
    if ((p.clues[i] as number) >= 0 && v !== 0) return false;
    const f = p.fixed[i] as number;
    if (f === GIVEN_A && v !== INK_A) return false;
    if (f === GIVEN_B && v !== INK_B) return false;
    if (f === FIXED_EMPTY && v !== 0) return false;
  }
  for (const b of g.blocks) if (b.every((c) => (cells[c] as number) !== 0)) return false;
  if (p.inks === 2) {
    for (let i = 0; i < g.size; i++) {
      const v = cells[i] as number;
      if (v === 0) continue;
      for (const w of g.side[i] as number[]) {
        const u = cells[w] as number;
        if (u !== 0 && u !== v) return false;
      }
    }
  }
  for (let colour = 1; colour <= p.inks; colour++) {
    let any = false;
    for (let i = 0; i < g.size; i++) if (cells[i] === colour) any = true;
    if (!any) return false;
    if (countComponents(p.n, (i) => cells[i] === colour) !== 1) return false;
  }
  for (let i = 0; i < g.size; i++) {
    const want = p.clues[i] as number;
    if (want >= 0 && groupsAround(g, i, (c) => (cells[c] as number) !== 0) !== want) return false;
  }
  return true;
}

/** The player's board as a full assignment (anything not inked counts as empty). */
export const inkOnly = (board: InkBoard): number[] => board.cells.map((v) => (isInk(v) ? v : 0));

export function isSolved(p: InkPuzzle, board: InkBoard): boolean {
  return satisfiesRules(p, inkOnly(board));
}

/** Cells that already break a rule, judged only from what is on the board (blank cells may still become anything). */
export function findConflicts(p: InkPuzzle, board: InkBoard): number[] {
  const g = geometry(p.n);
  const bad = new Set<number>();
  const cells = board.cells;
  for (const b of g.blocks) if (b.every((c) => isInk(cells[c] as number))) for (const c of b) bad.add(c);
  if (p.inks === 2) {
    for (let i = 0; i < g.size; i++) {
      const v = cells[i] as number;
      if (!isInk(v)) continue;
      for (const w of g.side[i] as number[]) {
        const u = cells[w] as number;
        if (isInk(u) && u !== v) {
          bad.add(i);
          bad.add(w);
        }
      }
    }
  }
  for (let i = 0; i < g.size; i++) {
    const want = p.clues[i] as number;
    if (want < 0) continue;
    const ring = g.ring[i] as number[];
    let forced = 0;
    const open: number[] = [];
    for (let k = 0; k < 8; k++) {
      const c = ring[k] as number;
      if (c < 0) continue;
      const v = cells[c] as number;
      if (isInk(v)) forced |= 1 << k;
      else if (v === BLANK) open.push(k);
    }
    let possible = false;
    for (let sub = 0; sub < 1 << open.length && !possible; sub++) {
      let mask = forced;
      for (let j = 0; j < open.length; j++) if ((sub >> j) & 1) mask |= 1 << (open[j] as number);
      if (RUNS[mask] === want) possible = true;
    }
    if (!possible) {
      bad.add(i);
      for (let k = 0; k < 8; k++) {
        const c = ring[k] as number;
        if (c >= 0 && isInk(cells[c] as number)) bad.add(c);
      }
    }
  }
  // ink that can no longer join the rest of its colour: every way out is closed by marks
  for (let colour = INK_A; colour <= p.inks; colour++) {
    const reachable = (c: number): boolean => cells[c] === colour || cells[c] === BLANK;
    const inkCells: number[] = [];
    for (let i = 0; i < g.size; i++) if (cells[i] === colour) inkCells.push(i);
    if (inkCells.length < 2) continue;
    const seen = new Uint8Array(g.size);
    const stack = [inkCells[0] as number];
    seen[inkCells[0] as number] = 1;
    while (stack.length > 0) {
      const v = stack.pop() as number;
      for (const w of g.side[v] as number[]) {
        if (!seen[w] && reachable(w) && (p.clues[w] as number) < 0 && (p.fixed[w] === 0 || cells[w] === colour)) {
          seen[w] = 1;
          stack.push(w);
        }
      }
    }
    for (const c of inkCells) if (!seen[c]) bad.add(c);
  }
  return [...bad].sort((a, b) => a - b);
}

/** Cells whose mark disagrees with the solution. */
export function findWrong(p: InkPuzzle, board: InkBoard): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.solution.length; i++) {
    const v = board.cells[i] as number;
    if (p.clues[i]! >= 0 || p.fixed[i] !== 0) continue;
    const want = p.solution[i] as number;
    if (isInk(v) && v !== want) out.push(i);
    else if (v === DOT && want !== 0) out.push(i);
  }
  return out;
}
