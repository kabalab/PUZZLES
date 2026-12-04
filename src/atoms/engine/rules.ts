/**
 * Atoms (Hashi) domains: for each corridor a bitmask of allowed multiplicities 0/1/2
 * (bit 0 → 0 bridges, bit 1 → 1, bit 2 → 2). ANY = 7.
 */
import { crossingTable, incidentTable } from './geometry';
import type { AtomsPuzzle } from './types';

export const ANY_BRIDGES = 7;

export type RuleName = 'degree' | 'cross' | 'force' | 'probe' | 'connect';

export interface Failure {
  rule: RuleName;
  cells: number[];
}

export interface Change {
  corridor: number;
  domain: number;
  rule: RuleName;
  reasonAtoms: number[];
  detail?: number;
}

export class State {
  domains: Uint8Array;
  failure: Failure | null = null;
  readonly crossings: number[][];
  readonly incidents: number[][];

  constructor(
    readonly puzzle: AtomsPuzzle,
    domains: Uint8Array,
  ) {
    this.domains = domains;
    this.crossings = crossingTable(puzzle.corridors);
    this.incidents = incidentTable(puzzle.atoms.length, puzzle.corridors);
  }

  clone(): State {
    return new State(this.puzzle, this.domains.slice());
  }

  get complete(): boolean {
    for (let i = 0; i < this.domains.length; i++) {
      const domain = this.domains[i] as number;
      if (domain !== 1 && domain !== 2 && domain !== 4) return false;
    }
    return true;
  }

  valueOf(corridor: number): number | null {
    const domain = this.domains[corridor] as number;
    if (domain === 1) return 0;
    if (domain === 2) return 1;
    if (domain === 4) return 2;
    return null;
  }

  undecided(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.domains.length; i++) if (this.valueOf(i) === null) out.push(i);
    return out;
  }
}

export function initialState(puzzle: AtomsPuzzle): State {
  return new State(puzzle, new Uint8Array(puzzle.corridors.length).fill(ANY_BRIDGES));
}

export function stateFromBoard(puzzle: AtomsPuzzle, bridges: ArrayLike<number>): State {
  const domains = new Uint8Array(puzzle.corridors.length);
  // Positive bridges are fixed; zeros stay open so rules can still force them.
  for (let i = 0; i < domains.length; i++) {
    const value = bridges[i] as number;
    domains[i] = value > 0 ? 1 << value : ANY_BRIDGES;
  }
  return new State(puzzle, domains);
}

function domainMin(domain: number): number {
  if (domain & 1) return 0;
  if (domain & 2) return 1;
  if (domain & 4) return 2;
  return 3;
}

function domainMax(domain: number): number {
  if (domain & 4) return 2;
  if (domain & 2) return 1;
  if (domain & 1) return 0;
  return -1;
}

function narrow(state: State, corridor: number, allowed: number, rule: RuleName, reasonAtoms: number[], emit: ((change: Change) => void) | null, detail?: number): boolean {
  const oldDomain = state.domains[corridor] as number;
  const newDomain = oldDomain & allowed;
  if (newDomain === oldDomain) return false;
  if (newDomain === 0) {
    state.failure = { rule, cells: [corridor, ...reasonAtoms] };
    return true;
  }
  state.domains[corridor] = newDomain;
  emit?.({ corridor, domain: newDomain, rule, reasonAtoms, detail });
  return true;
}

export type Rule = (state: State, emit: ((change: Change) => void) | null) => boolean;

/** Crossing: a corridor that must carry a bridge forces every crossing corridor to 0. */
export function ruleCross(state: State, emit: ((change: Change) => void) | null): boolean {
  let changed = false;
  for (let c = 0; c < state.domains.length; c++) {
    const domain = state.domains[c] as number;
    const mustBridge = (domain & 1) === 0 && domain !== 0;
    if (!mustBridge) continue;
    for (const other of state.crossings[c]!) {
      if (narrow(state, other, 1, 'cross', [state.puzzle.corridors[c]!.a, state.puzzle.corridors[c]!.b], emit, c)) changed = true;
      if (state.failure) return changed;
    }
  }
  return changed;
}

/** Degree bounds: each atom's bridges stay within [need] using min/max of incident domains. */
export function ruleDegree(state: State, emit: ((change: Change) => void) | null): boolean {
  let changed = false;
  const { puzzle } = state;
  for (let atom = 0; atom < puzzle.atoms.length; atom++) {
    const need = puzzle.atoms[atom]!.need;
    const incidents = state.incidents[atom]!;
    let minSum = 0;
    let maxSum = 0;
    for (const c of incidents) {
      minSum += domainMin(state.domains[c] as number);
      maxSum += domainMax(state.domains[c] as number);
    }
    if (minSum > need || maxSum < need) {
      state.failure = { rule: 'degree', cells: [atom] };
      return true;
    }
    for (const c of incidents) {
      const domain = state.domains[c] as number;
      const othersMin = minSum - domainMin(domain);
      const othersMax = maxSum - domainMax(domain);
      let allowed = 0;
      for (const value of [0, 1, 2]) {
        if (((domain >> value) & 1) === 0) continue;
        const totalMin = othersMin + value;
        const totalMax = othersMax + value;
        if (totalMin <= need && totalMax >= need) allowed |= 1 << value;
      }
      if (narrow(state, c, allowed, 'degree', [atom], emit, need)) changed = true;
      if (state.failure) return changed;
    }
  }
  return changed;
}

/** If max remaining equals need leftover, force every corridor to its max; similarly mins. */
export function ruleForce(state: State, emit: ((change: Change) => void) | null): boolean {
  let changed = false;
  const { puzzle } = state;
  for (let atom = 0; atom < puzzle.atoms.length; atom++) {
    const need = puzzle.atoms[atom]!.need;
    const incidents = state.incidents[atom]!;
    let minSum = 0;
    let maxSum = 0;
    for (const c of incidents) {
      minSum += domainMin(state.domains[c] as number);
      maxSum += domainMax(state.domains[c] as number);
    }
    if (maxSum === need) {
      for (const c of incidents) {
        const max = domainMax(state.domains[c] as number);
        if (narrow(state, c, 1 << max, 'force', [atom], emit, need)) changed = true;
        if (state.failure) return changed;
      }
    }
    if (minSum === need) {
      for (const c of incidents) {
        const min = domainMin(state.domains[c] as number);
        if (narrow(state, c, 1 << min, 'force', [atom], emit, need)) changed = true;
        if (state.failure) return changed;
      }
    }
  }
  return changed;
}

/**
 * Connectivity: the graph of corridors that can still carry a bridge must join every atom.
 * If a corridor is the only possible link between two sides, it cannot stay at 0.
 */
export function ruleConnect(state: State, emit: ((change: Change) => void) | null): boolean {
  const atomCount = state.puzzle.atoms.length;
  const parent = Array.from({ length: atomCount }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const unite = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const canBridge: number[] = [];
  for (let c = 0; c < state.domains.length; c++) {
    const domain = state.domains[c] as number;
    if ((domain & 6) === 0) continue; // only 0 left (or empty)
    canBridge.push(c);
    const corridor = state.puzzle.corridors[c]!;
    unite(corridor.a, corridor.b);
  }
  const root0 = find(0);
  for (let atom = 1; atom < atomCount; atom++) {
    if (find(atom) !== root0) {
      state.failure = { rule: 'connect', cells: [atom] };
      return true;
    }
  }

  let changed = false;
  for (const c of canBridge) {
    const domain = state.domains[c] as number;
    if ((domain & 1) === 0) continue; // already cannot be 0
    if (state.valueOf(c) !== null) continue;
    // Rebuild components without this corridor
    for (let i = 0; i < atomCount; i++) parent[i] = i;
    for (const other of canBridge) {
      if (other === c) continue;
      const corridor = state.puzzle.corridors[other]!;
      unite(corridor.a, corridor.b);
    }
    const corridor = state.puzzle.corridors[c]!;
    if (find(corridor.a) === find(corridor.b)) continue;
    // Only link between the two sides — must carry at least one bridge
    if (narrow(state, c, domain & 6, 'connect', [corridor.a, corridor.b], emit)) changed = true;
    if (state.failure) return changed;
  }
  return changed;
}

export const STAGE_0_RULES: readonly Rule[] = [ruleCross, ruleDegree, ruleForce];
export const STAGE_1_RULES: readonly Rule[] = [ruleCross, ruleDegree, ruleForce, ruleConnect];

export function propagate(state: State, rules: readonly Rule[] = STAGE_1_RULES): boolean {
  for (let guard = 0; guard < 400; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (rule(state, null)) changed = true;
      if (state.failure) return false;
    }
    if (!changed) return true;
  }
  return !state.failure;
}

export function applyRule(state: State, rule: Rule): Change[] {
  const changes: Change[] = [];
  rule(state, (change) => changes.push(change));
  return changes;
}
