/**
 * Mambo deductions. Domains are bit sets: bit 1 = colour A, bit 2 = colour B.
 *
 * Stage 0: three-in-a-row prevention, balance, = / ≠ edge clues.
 * Stage 1: uniqueness of completed / nearly completed lines.
 */
import { boardGeometry, type Geometry } from './geometry';
import { COLOUR_A, COLOUR_B, type MamboEdge } from './types';

export const ANY_COLOUR = 3;

export type RuleName = 'three' | 'balance' | 'unique' | 'link' | 'probe' | 'given';

export interface Failure {
  rule: RuleName;
  cells: number[];
}

export interface Change {
  cell: number;
  domain: number;
  rule: RuleName;
  reasonCells: number[];
  firstDetail?: number;
  secondDetail?: number;
}

export interface PuzzleShape {
  n: number;
  given: ArrayLike<number>;
  edges?: readonly MamboEdge[];
}

export class State {
  readonly geometry: Geometry;
  domains: Uint8Array;
  failure: Failure | null = null;

  constructor(
    readonly shape: PuzzleShape,
    domains: Uint8Array,
  ) {
    this.geometry = boardGeometry(shape.n);
    this.domains = domains;
  }

  clone(): State {
    return new State(this.shape, this.domains.slice());
  }

  get complete(): boolean {
    for (let i = 0; i < this.domains.length; i++) if (this.domains[i] === ANY_COLOUR) return false;
    return true;
  }

  undecidedCells(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.domains.length; i++) if (this.domains[i] === ANY_COLOUR) out.push(i);
    return out;
  }
}

export function initialState(puzzle: PuzzleShape): State {
  const domains = new Uint8Array(puzzle.n * puzzle.n);
  for (let i = 0; i < domains.length; i++) domains[i] = (puzzle.given[i] as number) !== 0 ? (puzzle.given[i] as number) : ANY_COLOUR;
  return new State(puzzle, domains);
}

export function stateFromColours(puzzle: PuzzleShape, cells: ArrayLike<number>): State {
  const domains = new Uint8Array(puzzle.n * puzzle.n);
  for (let i = 0; i < domains.length; i++) {
    const given = puzzle.given[i] as number;
    const value = cells[i] as number;
    domains[i] = given !== 0 ? given : value === COLOUR_A || value === COLOUR_B ? value : ANY_COLOUR;
  }
  return new State(puzzle, domains);
}

function narrow(state: State, cell: number, allowed: number, rule: RuleName, reasonCells: number[], emit: ((change: Change) => void) | null, firstDetail?: number, secondDetail?: number): boolean {
  const oldDomain = state.domains[cell] as number;
  const newDomain = oldDomain & allowed;
  if (newDomain === oldDomain) return false;
  if (newDomain === 0) {
    state.failure = { rule, cells: [cell, ...reasonCells] };
    return true;
  }
  state.domains[cell] = newDomain;
  emit?.({ cell, domain: newDomain, rule, reasonCells, firstDetail, secondDetail });
  return true;
}

export type Rule = (state: State, emit: ((change: Change) => void) | null) => boolean;

/** No three identical colours in a row (or force the only option that avoids it). */
export function ruleThree(state: State, emit: ((change: Change) => void) | null): boolean {
  let changed = false;
  const { size, rows, cols } = state.geometry;

  const scan = (indices: number[]): void => {
    for (let i = 0; i < size - 2; i++) {
      const a = indices[i]!;
      const b = indices[i + 1]!;
      const c = indices[i + 2]!;
      const da = state.domains[a] as number;
      const db = state.domains[b] as number;
      const dc = state.domains[c] as number;

      // XX. → third must be other
      if (da === db && (da === COLOUR_A || da === COLOUR_B) && dc === ANY_COLOUR) {
        if (narrow(state, c, otherBit(da), 'three', [a, b], emit)) changed = true;
      }
      // .XX
      if (db === dc && (db === COLOUR_A || db === COLOUR_B) && da === ANY_COLOUR) {
        if (narrow(state, a, otherBit(db), 'three', [b, c], emit)) changed = true;
      }
      // X.X same → middle other
      if (da === dc && (da === COLOUR_A || da === COLOUR_B) && db === ANY_COLOUR) {
        if (narrow(state, b, otherBit(da), 'three', [a, c], emit)) changed = true;
      }

      // already three identical decided → failure
      if (da === db && db === dc && (da === COLOUR_A || da === COLOUR_B)) {
        state.failure = { rule: 'three', cells: [a, b, c] };
        changed = true;
      }
    }
  };

  for (const line of rows) scan(line);
  if (state.failure) return changed;
  for (const line of cols) scan(line);
  return changed;
}

const otherBit = (colour: number): number => (colour === COLOUR_A ? COLOUR_B : COLOUR_A);

/** A line that already has half of one colour forces the rest to the other. */
export function ruleBalance(state: State, emit: ((change: Change) => void) | null): boolean {
  let changed = false;
  const half = state.geometry.half;

  const scan = (indices: number[]): void => {
    let countA = 0;
    let countB = 0;
    const open: number[] = [];
    for (const cell of indices) {
      const domain = state.domains[cell] as number;
      if (domain === COLOUR_A) countA++;
      else if (domain === COLOUR_B) countB++;
      else open.push(cell);
    }
    if (countA > half || countB > half) {
      state.failure = { rule: 'balance', cells: [...indices] };
      changed = true;
      return;
    }
    if (countA === half && open.length > 0) {
      for (const cell of open) if (narrow(state, cell, COLOUR_B, 'balance', indices, emit, COLOUR_A, half)) changed = true;
    }
    if (countB === half && open.length > 0) {
      for (const cell of open) if (narrow(state, cell, COLOUR_A, 'balance', indices, emit, COLOUR_B, half)) changed = true;
    }
  };

  for (const line of state.geometry.rows) {
    scan(line);
    if (state.failure) return changed;
  }
  for (const line of state.geometry.cols) {
    scan(line);
    if (state.failure) return changed;
  }
  return changed;
}

/** Completed lines must be unique; a near-complete line cannot match another completed line. */
export function ruleUnique(state: State, emit: ((change: Change) => void) | null): boolean {
  let changed = false;

  const scanGroup = (lines: number[][]): void => {
    const completed: { key: string; indices: number[] }[] = [];
    for (const indices of lines) {
      let key = '';
      let complete = true;
      for (const cell of indices) {
        const domain = state.domains[cell] as number;
        if (domain !== COLOUR_A && domain !== COLOUR_B) {
          complete = false;
          break;
        }
        key += domain;
      }
      if (complete) {
        if (completed.some((entry) => entry.key === key)) {
          state.failure = { rule: 'unique', cells: [...indices, ...completed.find((entry) => entry.key === key)!.indices] };
          changed = true;
          return;
        }
        completed.push({ key, indices });
      }
    }

    for (const indices of lines) {
      const open: number[] = [];
      const pattern: number[] = [];
      for (const cell of indices) {
        const domain = state.domains[cell] as number;
        if (domain === COLOUR_A || domain === COLOUR_B) pattern.push(domain);
        else {
          pattern.push(0);
          open.push(cell);
        }
      }
      if (open.length !== 1) continue;
      const openAt = pattern.indexOf(0);
      const openCell = indices[openAt]!;
      for (const colour of [COLOUR_A, COLOUR_B]) {
        if (((state.domains[openCell] as number) & colour) === 0) continue;
        const trial = pattern.slice();
        trial[openAt] = colour;
        const key = trial.join('');
        if (completed.some((entry) => entry.key === key)) {
          if (narrow(state, openCell, otherBit(colour), 'unique', [...indices, ...completed.find((entry) => entry.key === key)!.indices], emit)) changed = true;
        }
      }
    }
  };

  scanGroup(state.geometry.rows);
  if (state.failure) return changed;
  scanGroup(state.geometry.cols);
  return changed;
}

/** = forces matching colours; ≠ forces opposite colours. */
export function ruleLink(state: State, emit: ((change: Change) => void) | null): boolean {
  let changed = false;
  const edges = state.shape.edges ?? [];
  for (const edge of edges) {
    const da = state.domains[edge.a] as number;
    const db = state.domains[edge.b] as number;
    if (edge.kind === 'eq') {
      if (da === COLOUR_A || da === COLOUR_B) {
        if (narrow(state, edge.b, da, 'link', [edge.a], emit)) changed = true;
      } else if (db === COLOUR_A || db === COLOUR_B) {
        if (narrow(state, edge.a, db, 'link', [edge.b], emit)) changed = true;
      } else {
        // both open: intersect domains so they share the same options
        const shared = da & db;
        if (shared !== da && narrow(state, edge.a, shared, 'link', [edge.b], emit)) changed = true;
        if (state.failure) return changed;
        const sharedB = (state.domains[edge.a] as number) & (state.domains[edge.b] as number);
        if (sharedB !== (state.domains[edge.b] as number) && narrow(state, edge.b, sharedB, 'link', [edge.a], emit)) changed = true;
      }
    } else {
      if (da === COLOUR_A || da === COLOUR_B) {
        if (narrow(state, edge.b, otherBit(da), 'link', [edge.a], emit)) changed = true;
      } else if (db === COLOUR_A || db === COLOUR_B) {
        if (narrow(state, edge.a, otherBit(db), 'link', [edge.b], emit)) changed = true;
      }
      // both decided same colour through other rules → failure once domains collapse
      const na = state.domains[edge.a] as number;
      const nb = state.domains[edge.b] as number;
      if ((na === COLOUR_A || na === COLOUR_B) && na === nb) {
        state.failure = { rule: 'link', cells: [edge.a, edge.b] };
        changed = true;
      }
    }
    if (state.failure) return changed;
  }
  return changed;
}

export const STAGE_0_RULES: readonly Rule[] = [ruleThree, ruleBalance, ruleLink];
export const STAGE_1_RULES: readonly Rule[] = [ruleThree, ruleBalance, ruleLink, ruleUnique];

/** Collect changes a rule would report (mutates state the same way as playing the rule). */
export function applyRule(state: State, rule: Rule): Change[] {
  const changes: Change[] = [];
  rule(state, (change) => changes.push(change));
  return changes;
}

/** Run rules to a fixed point. Returns false on contradiction. */
export function propagate(state: State, rules: readonly Rule[] = STAGE_1_RULES): boolean {
  for (let guard = 0; guard < 500; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (rule(state, null)) changed = true;
      if (state.failure) return false;
    }
    if (!changed) return true;
  }
  return !state.failure;
}
