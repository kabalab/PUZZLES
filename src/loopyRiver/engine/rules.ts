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
import { across, boardGeometry, type Geometry } from './geometry';
import type { LoopyPuzzle } from './types';

export const ON = 1;
export const OFF = -1;
export const UNKNOWN = 0;

export type RuleName = 'full' | 'forced' | 'loop' | 'degree' | 'connect' | 'cut' | 'probe';

export interface Failure {
  rule: RuleName;
  cells: number[];
}

/** One deduction, with the reason, as reported to hints. */
export interface Change {
  edge: number;
  to: typeof ON | typeof OFF;
  rule: RuleName;
  /** The cells the reason is about (the cell that is full, the two ends of a path...). */
  reasonCells: number[];
}

type PuzzleShape = Pick<LoopyPuzzle, 'n' | 'blocked' | 'walls'>;

export class State {
  readonly geometry: Geometry;
  edgeValues: Int8Array;
  failure: Failure | null = null;
  /** 1 for every open (not blocked) cell. */
  readonly openCells: Uint8Array;
  readonly openCellCount: number;

  constructor(geometry: Geometry, edgeValues: Int8Array, openCells: Uint8Array, openCellCount: number) {
    this.geometry = geometry;
    this.edgeValues = edgeValues;
    this.openCells = openCells;
    this.openCellCount = openCellCount;
  }

  clone(): State {
    return new State(this.geometry, this.edgeValues.slice(), this.openCells, this.openCellCount);
  }

  /** Every edge is decided. */
  get complete(): boolean {
    for (let edge = 0; edge < this.edgeValues.length; edge++) if (this.edgeValues[edge] === UNKNOWN) return false;
    return true;
  }

  /** Counts around a cell: how many edges are ON and how many are still open. */
  countAround(cell: number): { on: number; unknown: number } {
    let on = 0;
    let unknown = 0;
    for (const edge of this.geometry.edgesAround[cell] as number[]) {
      const value = this.edgeValues[edge] as number;
      if (value === ON) on++;
      else if (value === UNKNOWN) unknown++;
    }
    return { on, unknown };
  }
}

/** The state at the start of a puzzle: walls and blocked cells are decided, the rest is open. */
export function initialState(puzzle: PuzzleShape): State {
  const geometry = boardGeometry(puzzle.n);
  const openCells = new Uint8Array(geometry.cellCount);
  let openCellCount = 0;
  for (let i = 0; i < geometry.cellCount; i++) {
    if ((puzzle.blocked[i] as number) === 0) {
      openCells[i] = 1;
      openCellCount++;
    }
  }
  const edgeValues = new Int8Array(geometry.edgeCount);
  for (let edge = 0; edge < geometry.edgeCount; edge++) {
    const usable = openCells[geometry.firstCellOf[edge] as number] === 1 && openCells[geometry.secondCellOf[edge] as number] === 1 && (puzzle.walls[edge] as number) === 0;
    edgeValues[edge] = usable ? UNKNOWN : OFF;
  }
  return new State(geometry, edgeValues, openCells, openCellCount);
}

/** A state from the player's board: lines are ON, crosses OFF. */
export function stateFromBoard(puzzle: PuzzleShape, edges: ArrayLike<number>): State {
  const state = initialState(puzzle);
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (state.edgeValues[edge] !== UNKNOWN) continue;
    const value = edges[edge] as number;
    if (value === 1) state.edgeValues[edge] = ON;
    else if (value === 2) state.edgeValues[edge] = OFF;
  }
  return state;
}

export type Rule = (state: State, emit: (change: Change) => void) => void;

/* ------------------------------------------------------------------- rules */

/** A cell with its two lines drawn: every other edge around it is OFF. */
export const ruleFull: Rule = (state, emit) => {
  for (let cell = 0; cell < state.geometry.cellCount; cell++) {
    if (!state.openCells[cell]) continue;
    const { on, unknown } = state.countAround(cell);
    if (on > 2) {
      state.failure = { rule: 'degree', cells: [cell] };
      return;
    }
    if (on === 2 && unknown > 0) {
      for (const edge of state.geometry.edgesAround[cell] as number[]) if (state.edgeValues[edge] === UNKNOWN) emit({ edge, to: OFF, rule: 'full', reasonCells: [cell] });
    }
  }
};

/** A cell with exactly two ways left (or one more way than it needs) must use them. */
export const ruleForced: Rule = (state, emit) => {
  for (let cell = 0; cell < state.geometry.cellCount; cell++) {
    if (!state.openCells[cell]) continue;
    const { on, unknown } = state.countAround(cell);
    if (on + unknown < 2) {
      state.failure = { rule: 'degree', cells: [cell] };
      return;
    }
    if (on + unknown === 2 && unknown > 0) {
      for (const edge of state.geometry.edgesAround[cell] as number[]) if (state.edgeValues[edge] === UNKNOWN) emit({ edge, to: ON, rule: 'forced', reasonCells: [cell] });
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
export function pathsOf(state: State): Path[] {
  const seen = new Uint8Array(state.geometry.cellCount);
  const out: Path[] = [];
  const next = (cell: number, from: number): number => {
    for (const edge of state.geometry.edgesAround[cell] as number[]) {
      if (state.edgeValues[edge] !== ON) continue;
      const neighbour = across(state.geometry, edge, cell);
      if (neighbour !== from) return neighbour;
    }
    return -1;
  };
  const degree = (cell: number): number => state.countAround(cell).on;
  // open paths first, from an end
  for (let start = 0; start < state.geometry.cellCount; start++) {
    if (!state.openCells[start] || seen[start] || degree(start) !== 1) continue;
    const cells = [start];
    seen[start] = 1;
    let previous = -1;
    let current = start;
    for (;;) {
      const following = next(current, previous);
      if (following < 0) break;
      if (seen[following]) break;
      previous = current;
      current = following;
      seen[current] = 1;
      cells.push(current);
      if (degree(current) !== 2) break;
    }
    out.push({ cells, ends: [start, current], closed: false });
  }
  // what is left with lines is circuits
  for (let start = 0; start < state.geometry.cellCount; start++) {
    if (!state.openCells[start] || seen[start] || degree(start) !== 2) continue;
    const cells = [start];
    seen[start] = 1;
    let previous = start;
    let current = next(start, -1);
    while (current >= 0 && current !== start && !seen[current]) {
      seen[current] = 1;
      cells.push(current);
      const following = next(current, previous);
      previous = current;
      current = following;
    }
    out.push({ cells, ends: [], closed: true });
  }
  return out;
}

/** The two ends of a path may not be joined while there are cells outside it: that would be a loop that is too small. */
export const ruleLoop: Rule = (state, emit) => {
  for (const path of pathsOf(state)) {
    if (path.closed) {
      if (path.cells.length < state.openCellCount) {
        state.failure = { rule: 'loop', cells: path.cells.slice() };
        return;
      }
      continue;
    }
    if (path.cells.length >= state.openCellCount) continue;
    const [firstEnd, lastEnd] = path.ends as [number, number];
    for (const edge of state.geometry.edgesAround[firstEnd] as number[]) {
      if (state.edgeValues[edge] === UNKNOWN && across(state.geometry, edge, firstEnd) === lastEnd) emit({ edge, to: OFF, rule: 'loop', reasonCells: [firstEnd, lastEnd] });
    }
  }
};

export const STAGE_0_RULES: readonly Rule[] = [ruleFull, ruleForced, ruleLoop];

/* ------------------------------------------------------------- viability */

/**
 * Could the loop still be finished? The cells must stay connected through the edges that are not
 * OFF. With `deep`, no single cell may be what holds two parts together either: a loop that goes
 * through every cell cannot have such a cell.
 */
export function canStillFinish(state: State, deep: boolean): boolean {
  const geometry = state.geometry;
  let root = -1;
  for (let i = 0; i < geometry.cellCount; i++) {
    if (state.openCells[i]) {
      root = i;
      break;
    }
  }
  if (root < 0) return false;
  const usable = (edge: number): boolean => state.edgeValues[edge] !== OFF;
  // plain connectivity
  const seen = new Uint8Array(geometry.cellCount);
  const stack = [root];
  seen[root] = 1;
  let count = 1;
  while (stack.length > 0) {
    const cell = stack.pop() as number;
    for (const edge of geometry.edgesAround[cell] as number[]) {
      if (!usable(edge)) continue;
      const neighbour = across(geometry, edge, cell);
      if (!seen[neighbour]) {
        seen[neighbour] = 1;
        count++;
        stack.push(neighbour);
      }
    }
  }
  if (count !== state.openCellCount) {
    const cells: number[] = [];
    for (let i = 0; i < geometry.cellCount; i++) if (state.openCells[i] && !seen[i]) cells.push(i);
    state.failure = { rule: 'connect', cells: cells.slice(0, 6) };
    return false;
  }
  if (!deep || state.openCellCount < 3) return true;
  // articulation points
  const discoveryOrder = new Int16Array(geometry.cellCount).fill(-1);
  const lowestReachable = new Int16Array(geometry.cellCount);
  let visitCounter = 0;
  let cutCell = -1;
  const visit = (cell: number, parent: number): void => {
    discoveryOrder[cell] = lowestReachable[cell] = visitCounter++;
    let children = 0;
    for (const edge of geometry.edgesAround[cell] as number[]) {
      if (!usable(edge)) continue;
      const neighbour = across(geometry, edge, cell);
      if (discoveryOrder[neighbour] < 0) {
        children++;
        visit(neighbour, cell);
        lowestReachable[cell] = Math.min(lowestReachable[cell] as number, lowestReachable[neighbour] as number);
        if (parent >= 0 && (lowestReachable[neighbour] as number) >= (discoveryOrder[cell] as number) && cutCell < 0) cutCell = cell;
      } else if (neighbour !== parent) {
        lowestReachable[cell] = Math.min(lowestReachable[cell] as number, discoveryOrder[neighbour] as number);
      }
    }
    if (parent < 0 && children > 1 && cutCell < 0) cutCell = cell;
  };
  visit(root, -1);
  if (cutCell >= 0) {
    state.failure = { rule: 'cut', cells: [cutCell] };
    return false;
  }
  return true;
}

/* ----------------------------------------------------------- propagation */

/**
 * Run one rule against the state as it is now, then apply everything it found at once. Returns
 * true if anything changed (or the state failed).
 */
export function applyRule(state: State, rule: Rule): boolean {
  const changes: Change[] = [];
  rule(state, (change) => changes.push(change));
  if (state.failure) return true;
  let changed = false;
  for (const change of changes) {
    const oldValue = state.edgeValues[change.edge] as number;
    if (oldValue === change.to) continue;
    if (oldValue !== UNKNOWN) {
      state.failure = { rule: change.rule, cells: change.reasonCells.slice() };
      return true;
    }
    state.edgeValues[change.edge] = change.to;
    changed = true;
  }
  return changed;
}

/** Apply the rules until nothing changes. `deep` also looks for cells that hold the loop's cells together. Returns false if the state is contradictory. */
export function propagate(state: State, deep = false, rules: readonly Rule[] = STAGE_0_RULES): boolean {
  for (let guard = 0; guard < 400; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (applyRule(state, rule)) changed = true;
      if (state.failure) return false;
    }
    if (!canStillFinish(state, deep)) return false;
    if (!changed) return true;
  }
  return true;
}

/** True when every open cell has two lines and they make one circuit. */
export function isLoop(state: State): boolean {
  for (let cell = 0; cell < state.geometry.cellCount; cell++) {
    if (state.openCells[cell] && state.countAround(cell).on !== 2) return false;
  }
  const paths = pathsOf(state);
  return paths.length === 1 && !!paths[0]?.closed && (paths[0]?.cells.length ?? 0) === state.openCellCount;
}
