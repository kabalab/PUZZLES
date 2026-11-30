/**
 * Everything Loopy River knows how to deduce. A state holds, for every edge between two cells,
 * whether the loop uses it (ON), does not (OFF) or is still open (UNKNOWN). Edges next to blocked
 * cells and edges with a wall on them are OFF from the start.
 *
 * The rules of the game:
 *   1. The loop passes through every open cell exactly once: every open cell has exactly two
 *      ON edges.
 *   2. The loop is one single closed circuit, never several.
 *
 * A rule looks at the state as it is, reports what it found and says why. Rules never apply their
 * own changes while scanning: `applyRule` applies everything at once afterwards.
 */
import { across, geometry, type Geometry } from './geometry';
import type { LoopyPuzzle } from './types';

export const ON = 1;
export const OFF = -1;
export const UNKNOWN = 0;

export type RuleName = 'full' | 'forced' | 'loop' | 'degree' | 'connect' | 'cut' | 'probe';

export interface Fail {
  rule: RuleName;
  cells: number[];
}

/** One deduction, with the reason, as reported to hints. */
export interface Change {
  edge: number;
  to: typeof ON | typeof OFF;
  rule: RuleName;
  /** The cells the reason is about (the cell that is full, the two ends of a path...). */
  why: number[];
}

type Shape = Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>;

export class State {
  readonly g: Geometry;
  val: Int8Array;
  fail: Fail | null = null;
  /** 1 for every open (not blocked) cell. */
  readonly open: Uint8Array;
  readonly total: number;

  constructor(g: Geometry, val: Int8Array, open: Uint8Array, total: number) {
    this.g = g;
    this.val = val;
    this.open = open;
    this.total = total;
  }

  clone(): State {
    return new State(this.g, this.val.slice(), this.open, this.total);
  }

  /** Every edge is decided. */
  get complete(): boolean {
    for (let e = 0; e < this.val.length; e++) if (this.val[e] === UNKNOWN) return false;
    return true;
  }

  /** Counts around a cell: how many edges are ON and how many are still open. */
  around(cell: number): { on: number; unknown: number } {
    let on = 0;
    let unknown = 0;
    for (const e of this.g.around[cell] as number[]) {
      const v = this.val[e] as number;
      if (v === ON) on++;
      else if (v === UNKNOWN) unknown++;
    }
    return { on, unknown };
  }
}

/** The state at the start of a puzzle: walls and blocked cells are decided, the rest is open. */
export function initialState(p: Shape): State {
  const g = geometry(p.n);
  const open = new Uint8Array(g.cells);
  let total = 0;
  for (let i = 0; i < g.cells; i++) {
    if ((p.blocked[i] as number) === 0) {
      open[i] = 1;
      total++;
    }
  }
  const val = new Int8Array(g.edges);
  for (let e = 0; e < g.edges; e++) {
    const usable = open[g.a[e] as number] === 1 && open[g.b[e] as number] === 1 && (p.walls[e] as number) === 0;
    val[e] = usable ? UNKNOWN : OFF;
  }
  return new State(g, val, open, total);
}

/** A state from the player's board: lines are ON, crosses OFF. */
export function stateFromBoard(p: Shape, edges: ArrayLike<number>): State {
  const s = initialState(p);
  for (let e = 0; e < s.val.length; e++) {
    if (s.val[e] !== UNKNOWN) continue;
    const v = edges[e] as number;
    if (v === 1) s.val[e] = ON;
    else if (v === 2) s.val[e] = OFF;
  }
  return s;
}

export type Rule = (s: State, emit: (c: Change) => void) => void;

/* ------------------------------------------------------------------- rules */

/** A cell with its two lines drawn: every other edge around it is OFF. */
export const ruleFull: Rule = (s, emit) => {
  for (let cell = 0; cell < s.g.cells; cell++) {
    if (!s.open[cell]) continue;
    const { on, unknown } = s.around(cell);
    if (on > 2) {
      s.fail = { rule: 'degree', cells: [cell] };
      return;
    }
    if (on === 2 && unknown > 0) {
      for (const e of s.g.around[cell] as number[]) if (s.val[e] === UNKNOWN) emit({ edge: e, to: OFF, rule: 'full', why: [cell] });
    }
  }
};

/** A cell with exactly two ways left (or one more way than it needs) must use them. */
export const ruleForced: Rule = (s, emit) => {
  for (let cell = 0; cell < s.g.cells; cell++) {
    if (!s.open[cell]) continue;
    const { on, unknown } = s.around(cell);
    if (on + unknown < 2) {
      s.fail = { rule: 'degree', cells: [cell] };
      return;
    }
    if (on + unknown === 2 && unknown > 0) {
      for (const e of s.g.around[cell] as number[]) if (s.val[e] === UNKNOWN) emit({ edge: e, to: ON, rule: 'forced', why: [cell] });
    }
  }
};

interface Path {
  cells: number[];
  /** The two cells at the ends of an open path (empty for a closed circuit). */
  ends: number[];
  closed: boolean;
}

/** The paths and circuits made by the lines drawn so far (cells with no line are not included). */
export function pathsOf(s: State): Path[] {
  const seen = new Uint8Array(s.g.cells);
  const out: Path[] = [];
  const next = (cell: number, from: number): number => {
    for (const e of s.g.around[cell] as number[]) {
      if (s.val[e] !== ON) continue;
      const to = across(s.g, e, cell);
      if (to !== from) return to;
    }
    return -1;
  };
  const degree = (cell: number): number => s.around(cell).on;
  // open paths first, from an end
  for (let start = 0; start < s.g.cells; start++) {
    if (!s.open[start] || seen[start] || degree(start) !== 1) continue;
    const cells = [start];
    seen[start] = 1;
    let prev = -1;
    let cur = start;
    for (;;) {
      const to = next(cur, prev);
      if (to < 0) break;
      if (seen[to]) break;
      prev = cur;
      cur = to;
      seen[cur] = 1;
      cells.push(cur);
      if (degree(cur) !== 2) break;
    }
    out.push({ cells, ends: [start, cur], closed: false });
  }
  // what is left with lines is circuits
  for (let start = 0; start < s.g.cells; start++) {
    if (!s.open[start] || seen[start] || degree(start) !== 2) continue;
    const cells = [start];
    seen[start] = 1;
    let prev = start;
    let cur = next(start, -1);
    while (cur >= 0 && cur !== start && !seen[cur]) {
      seen[cur] = 1;
      cells.push(cur);
      const to = next(cur, prev);
      prev = cur;
      cur = to;
    }
    out.push({ cells, ends: [], closed: true });
  }
  return out;
}

/** The two ends of a path may not be joined while there are cells outside it: that would be a loop that is too small. */
export const ruleLoop: Rule = (s, emit) => {
  for (const path of pathsOf(s)) {
    if (path.closed) {
      if (path.cells.length < s.total) {
        s.fail = { rule: 'loop', cells: path.cells.slice() };
        return;
      }
      continue;
    }
    if (path.cells.length >= s.total) continue;
    const [x, y] = path.ends as [number, number];
    for (const e of s.g.around[x] as number[]) {
      if (s.val[e] === UNKNOWN && across(s.g, e, x) === y) emit({ edge: e, to: OFF, rule: 'loop', why: [x, y] });
    }
  }
};

export const STAGE0: readonly Rule[] = [ruleFull, ruleForced, ruleLoop];

/* ------------------------------------------------------------- viability */

/**
 * Could the loop still be finished? The cells must stay connected through the edges that are not
 * OFF. With `deep`, no single cell may be what holds two parts together either: a loop that goes
 * through every cell cannot have such a cell.
 */
export function viable(s: State, deep: boolean): boolean {
  const g = s.g;
  let root = -1;
  for (let i = 0; i < g.cells; i++) {
    if (s.open[i]) {
      root = i;
      break;
    }
  }
  if (root < 0) return false;
  const usable = (e: number): boolean => s.val[e] !== OFF;
  // plain connectivity
  const seen = new Uint8Array(g.cells);
  const stack = [root];
  seen[root] = 1;
  let count = 1;
  while (stack.length > 0) {
    const x = stack.pop() as number;
    for (const e of g.around[x] as number[]) {
      if (!usable(e)) continue;
      const y = across(g, e, x);
      if (!seen[y]) {
        seen[y] = 1;
        count++;
        stack.push(y);
      }
    }
  }
  if (count !== s.total) {
    const cells: number[] = [];
    for (let i = 0; i < g.cells; i++) if (s.open[i] && !seen[i]) cells.push(i);
    s.fail = { rule: 'connect', cells: cells.slice(0, 6) };
    return false;
  }
  if (!deep || s.total < 3) return true;
  // articulation points
  const disc = new Int16Array(g.cells).fill(-1);
  const low = new Int16Array(g.cells);
  let timer = 0;
  let found = -1;
  const visit = (x: number, parent: number): void => {
    disc[x] = low[x] = timer++;
    let children = 0;
    for (const e of g.around[x] as number[]) {
      if (!usable(e)) continue;
      const y = across(g, e, x);
      if (disc[y] < 0) {
        children++;
        visit(y, x);
        low[x] = Math.min(low[x] as number, low[y] as number);
        if (parent >= 0 && (low[y] as number) >= (disc[x] as number) && found < 0) found = x;
      } else if (y !== parent) {
        low[x] = Math.min(low[x] as number, disc[y] as number);
      }
    }
    if (parent < 0 && children > 1 && found < 0) found = x;
  };
  visit(root, -1);
  if (found >= 0) {
    s.fail = { rule: 'cut', cells: [found] };
    return false;
  }
  return true;
}

/* ----------------------------------------------------------- propagation */

/**
 * Run one rule against the state as it is now, then apply everything it found at once. Returns
 * true if anything changed (or the state failed).
 */
export function applyRule(s: State, rule: Rule): boolean {
  const found: Change[] = [];
  rule(s, (c) => found.push(c));
  if (s.fail) return true;
  let changed = false;
  for (const c of found) {
    const old = s.val[c.edge] as number;
    if (old === c.to) continue;
    if (old !== UNKNOWN) {
      s.fail = { rule: c.rule, cells: c.why.slice() };
      return true;
    }
    s.val[c.edge] = c.to;
    changed = true;
  }
  return changed;
}

/** Apply the rules until nothing changes. `deep` also looks for cells that hold the loop's cells together. Returns false if the state is contradictory. */
export function propagate(s: State, deep = false, rules: readonly Rule[] = STAGE0): boolean {
  for (let guard = 0; guard < 400; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (applyRule(s, rule)) changed = true;
      if (s.fail) return false;
    }
    if (!viable(s, deep)) return false;
    if (!changed) return true;
  }
  return true;
}

/** True when every open cell has two lines and they make one circuit. */
export function isLoop(s: State): boolean {
  for (let cell = 0; cell < s.g.cells; cell++) {
    if (s.open[cell] && s.around(cell).on !== 2) return false;
  }
  const paths = pathsOf(s);
  return paths.length === 1 && !!paths[0]?.closed && (paths[0]?.cells.length ?? 0) === s.total;
}
