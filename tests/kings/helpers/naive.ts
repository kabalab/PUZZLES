/**
 * An intentionally naive re-implementation of the position model, used to verify the claims
 * made by deductions and hints. It works from the literal rules (a king attacks its row,
 * column, region and the 8 touching cells) with plain Sets, and shares no code with
 * src/engine/logic.ts.
 */
import type { Deduction, UnitRef } from '../../../src/games/kings/engine/logic';

export class NaiveState {
  readonly n: number;
  readonly regions: readonly number[];
  kings: number[] = [];
  open: Set<number>;

  constructor(n: number, regions: readonly number[], kings: readonly number[] = []) {
    this.n = n;
    this.regions = regions;
    this.open = new Set(Array.from({ length: n * n }, (_, i) => i));
    for (const k of kings) this.place(k);
  }

  row(c: number): number {
    return Math.floor(c / this.n);
  }
  col(c: number): number {
    return c % this.n;
  }

  /** Does a king on x attack y (literal rules)? */
  attacks(x: number, y: number): boolean {
    if (x === y) return false;
    return (
      this.row(x) === this.row(y) ||
      this.col(x) === this.col(y) ||
      this.regions[x] === this.regions[y] ||
      (Math.abs(this.row(x) - this.row(y)) <= 1 && Math.abs(this.col(x) - this.col(y)) <= 1)
    );
  }

  place(cell: number): void {
    if (!this.open.has(cell)) throw new Error(`cell ${cell} is not open`);
    this.kings.push(cell);
    for (const y of Array.from(this.open)) if (y === cell || this.attacks(cell, y)) this.open.delete(y);
  }

  eliminate(cell: number): void {
    this.open.delete(cell);
  }

  clone(): NaiveState {
    const c = new NaiveState(this.n, this.regions);
    c.kings = this.kings.slice();
    c.open = new Set(this.open);
    return c;
  }

  inUnit(ref: UnitRef, c: number): boolean {
    return ref.kind === 'row' ? this.row(c) === ref.index : ref.kind === 'col' ? this.col(c) === ref.index : this.regions[c] === ref.index;
  }

  cellsOf(ref: UnitRef): number[] {
    const out: number[] = [];
    for (let c = 0; c < this.n * this.n; c++) if (this.inUnit(ref, c)) out.push(c);
    return out;
  }

  openOf(ref: UnitRef): number[] {
    return this.cellsOf(ref).filter((c) => this.open.has(c));
  }

  satisfied(ref: UnitRef): boolean {
    return this.kings.some((k) => this.inUnit(ref, k));
  }

  deadUnits(): UnitRef[] {
    const out: UnitRef[] = [];
    for (const kind of ['row', 'col', 'region'] as const) {
      for (let index = 0; index < this.n; index++) {
        const ref: UnitRef = { kind, index };
        if (!this.satisfied(ref) && this.openOf(ref).length === 0) out.push(ref);
      }
    }
    return out;
  }
}

const sameSet = (a: readonly number[], b: readonly number[]): boolean => {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === a.length && sa.size === sb.size && [...sa].every((x) => sb.has(x));
};

/**
 * Check every factual claim a deduction makes against a position. Returns problems found.
 * (Assumption chains are checked step by step with verifyChain.)
 */
export function verifyFacts(st: NaiveState, d: Deduction): string[] {
  const problems: string[] = [];
  const openIn = (ref: UnitRef): number[] => st.openOf(ref);
  switch (d.tech) {
    case 'single': {
      const u = d.unit as UnitRef;
      const cells = openIn(u);
      if (st.satisfied(u)) problems.push('single: unit already has a king');
      if (cells.length !== 1 || cells[0] !== d.place) problems.push(`single: unit has open cells [${cells}] not [${d.place}]`);
      break;
    }
    case 'regionInLine':
    case 'lineInRegion': {
      const u = d.unit as UnitRef;
      const h = d.host as UnitRef;
      if (d.tech === 'regionInLine' && (u.kind !== 'region' || h.kind === 'region')) problems.push('regionInLine: wrong unit kinds');
      if (d.tech === 'lineInRegion' && (u.kind === 'region' || h.kind !== 'region')) problems.push('lineInRegion: wrong unit kinds');
      if (st.satisfied(u)) problems.push(`${d.tech}: confined unit already has a king`);
      if (!openIn(u).every((c) => st.inUnit(h, c))) problems.push(`${d.tech}: open cells of the unit are not all inside the host`);
      const expected = openIn(h).filter((c) => !st.inUnit(u, c));
      if (!sameSet(d.eliminate, expected)) problems.push(`${d.tech}: eliminations differ from the open host cells outside the unit`);
      break;
    }
    case 'blockAll': {
      const u = d.unit as UnitRef;
      if (st.satisfied(u)) problems.push('blockAll: unit already has a king');
      const openU = openIn(u);
      for (const x of d.eliminate) {
        if (!st.open.has(x)) problems.push(`blockAll: ${x} is not open`);
        if (st.inUnit(u, x)) problems.push(`blockAll: ${x} is inside the unit it supposedly empties`);
        for (const y of openU) if (!st.attacks(x, y)) problems.push(`blockAll: a king on ${x} would not take away ${y}`);
      }
      break;
    }
    case 'regionSet':
    case 'lineSet': {
      const units = d.units as UnitRef[];
      const others = d.others as UnitRef[];
      const k = d.k as number;
      if (units.length !== k || others.length !== k) problems.push(`${d.tech}: set sizes do not match k=${k}`);
      if (new Set(units.map((x) => x.index)).size !== k || new Set(others.map((x) => x.index)).size !== k) problems.push(`${d.tech}: repeated units`);
      for (const u of units) if (st.satisfied(u)) problems.push(`${d.tech}: a confined unit already has a king`);
      const inOthers = (c: number): boolean => others.some((o) => st.inUnit(o, c));
      const inUnits = (c: number): boolean => units.some((o) => st.inUnit(o, c));
      for (const u of units) {
        for (const c of openIn(u)) if (!inOthers(c)) problems.push(`${d.tech}: open cell ${c} of a confined unit lies outside the target set`);
      }
      const expected: number[] = [];
      for (const o of others) for (const c of openIn(o)) if (!inUnits(c) && !expected.includes(c)) expected.push(c);
      if (!sameSet(d.eliminate, expected)) problems.push(`${d.tech}: eliminations differ from the open target cells outside the confined units`);
      break;
    }
    case 'contradiction':
      if (d.eliminate.length !== 1) problems.push('contradiction: expected exactly one eliminated cell');
      break;
  }
  return problems;
}

export function applyNaive(st: NaiveState, d: Deduction): void {
  if (d.place >= 0) st.place(d.place);
  else for (const x of d.eliminate) st.eliminate(x);
}

/** Verify a recorded assumption chain step by step, and that it really empties the claimed unit. */
export function verifyChain(base: NaiveState, cell: number, chain: readonly Deduction[], emptied: UnitRef): string[] {
  const problems: string[] = [];
  if (!base.open.has(cell)) return [`assumed cell ${cell} is not open`];
  const h = base.clone();
  h.place(cell);
  for (const step of chain) {
    if (step.tech === 'contradiction') problems.push('chain contains a nested contradiction');
    problems.push(...verifyFacts(h, step));
    applyNaive(h, step);
  }
  if (h.satisfied(emptied)) problems.push('chain: the "emptied" unit actually has a king');
  if (h.openOf(emptied).length !== 0) problems.push('chain: the "emptied" unit still has open cells');
  return problems;
}
