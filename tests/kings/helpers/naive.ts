/**
 * An intentionally naive re-implementation of the position model, used to verify the claims
 * made by deductions and hints. It works from the literal rules (a king attacks its row,
 * column, region and the 8 touching cells) with plain Sets, and shares no code with
 * src/engine/logic.ts.
 */
import type { Deduction } from '../../../src/kings/engine/deduction';
import type { UnitRef } from '../../../src/kings/engine/unitGeometry';

export class NaiveState {
  readonly size: number;
  readonly regions: readonly number[];
  kings: number[] = [];
  open: Set<number>;

  constructor(n: number, regions: readonly number[], kings: readonly number[] = []) {
    this.size = n;
    this.regions = regions;
    this.open = new Set(Array.from({ length: n * n }, (_, i) => i));
    for (const king of kings) this.place(king);
  }

  row(cell: number): number {
    return Math.floor(cell / this.size);
  }
  col(cell: number): number {
    return cell % this.size;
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
    const cell = new NaiveState(this.size, this.regions);
    cell.kings = this.kings.slice();
    cell.open = new Set(this.open);
    return cell;
  }

  inUnit(ref: UnitRef, cell: number): boolean {
    return ref.kind === 'row' ? this.row(cell) === ref.index : ref.kind === 'col' ? this.col(cell) === ref.index : this.regions[cell] === ref.index;
  }

  cellsOf(ref: UnitRef): number[] {
    const out: number[] = [];
    for (let cell = 0; cell < this.size * this.size; cell++) if (this.inUnit(ref, cell)) out.push(cell);
    return out;
  }

  openOf(ref: UnitRef): number[] {
    return this.cellsOf(ref).filter((cell) => this.open.has(cell));
  }

  satisfied(ref: UnitRef): boolean {
    return this.kings.some((king) => this.inUnit(ref, king));
  }

  deadUnits(): UnitRef[] {
    const out: UnitRef[] = [];
    for (const kind of ['row', 'col', 'region'] as const) {
      for (let index = 0; index < this.size; index++) {
        const ref: UnitRef = { kind, index };
        if (!this.satisfied(ref) && this.openOf(ref).length === 0) out.push(ref);
      }
    }
    return out;
  }
}

const sameSet = (a: readonly number[], b: readonly number[]): boolean => {
  const setA = new Set(a);
  const setB = new Set(b);
  return setA.size === a.length && setA.size === setB.size && [...setA].every((x) => setB.has(x));
};

/**
 * Check every factual claim a deduction makes against a position. Returns problems found.
 * (Assumption chains are checked step by step with verifyChain.)
 */
export function verifyFacts(state: NaiveState, deduction: Deduction): string[] {
  const problems: string[] = [];
  const openIn = (ref: UnitRef): number[] => state.openOf(ref);
  switch (deduction.technique) {
    case 'single': {
      const unit = deduction.unit as UnitRef;
      const cells = openIn(unit);
      if (state.satisfied(unit)) problems.push('single: unit already has a king');
      if (cells.length !== 1 || cells[0] !== deduction.kingCell) problems.push(`single: unit has open cells [${cells}] not [${deduction.kingCell}]`);
      break;
    }
    case 'regionInLine':
    case 'lineInRegion': {
      const unit = deduction.unit as UnitRef;
      const host = deduction.host as UnitRef;
      if (deduction.technique === 'regionInLine' && (unit.kind !== 'region' || host.kind === 'region')) problems.push('regionInLine: wrong unit kinds');
      if (deduction.technique === 'lineInRegion' && (unit.kind === 'region' || host.kind !== 'region')) problems.push('lineInRegion: wrong unit kinds');
      if (state.satisfied(unit)) problems.push(`${deduction.technique}: confined unit already has a king`);
      if (!openIn(unit).every((cell) => state.inUnit(host, cell))) problems.push(`${deduction.technique}: open cells of the unit are not all inside the host`);
      const expected = openIn(host).filter((cell) => !state.inUnit(unit, cell));
      if (!sameSet(deduction.eliminated, expected)) problems.push(`${deduction.technique}: eliminations differ from the open host cells outside the unit`);
      break;
    }
    case 'blockAll': {
      const unit = deduction.unit as UnitRef;
      if (state.satisfied(unit)) problems.push('blockAll: unit already has a king');
      const openU = openIn(unit);
      for (const x of deduction.eliminated) {
        if (!state.open.has(x)) problems.push(`blockAll: ${x} is not open`);
        if (state.inUnit(unit, x)) problems.push(`blockAll: ${x} is inside the unit it supposedly empties`);
        for (const y of openU) if (!state.attacks(x, y)) problems.push(`blockAll: a king on ${x} would not take away ${y}`);
      }
      break;
    }
    case 'regionSet':
    case 'lineSet': {
      const units = deduction.units as UnitRef[];
      const others = deduction.hostUnits as UnitRef[];
      const king = deduction.unitCount as number;
      if (units.length !== king || others.length !== king) problems.push(`${deduction.technique}: set sizes do not match k=${king}`);
      if (new Set(units.map((x) => x.index)).size !== king || new Set(others.map((x) => x.index)).size !== king) problems.push(`${deduction.technique}: repeated units`);
      for (const unit of units) if (state.satisfied(unit)) problems.push(`${deduction.technique}: a confined unit already has a king`);
      const inOthers = (cell: number): boolean => others.some((hostUnit) => state.inUnit(hostUnit, cell));
      const inUnits = (cell: number): boolean => units.some((hostUnit) => state.inUnit(hostUnit, cell));
      for (const unit of units) {
        for (const cell of openIn(unit)) if (!inOthers(cell)) problems.push(`${deduction.technique}: open cell ${cell} of a confined unit lies outside the target set`);
      }
      const expected: number[] = [];
      for (const hostUnit of others) for (const cell of openIn(hostUnit)) if (!inUnits(cell) && !expected.includes(cell)) expected.push(cell);
      if (!sameSet(deduction.eliminated, expected)) problems.push(`${deduction.technique}: eliminations differ from the open target cells outside the confined units`);
      break;
    }
    case 'contradiction':
      if (deduction.eliminated.length !== 1) problems.push('contradiction: expected exactly one eliminated cell');
      break;
  }
  return problems;
}

export function applyNaive(state: NaiveState, deduction: Deduction): void {
  if (deduction.kingCell >= 0) state.place(deduction.kingCell);
  else for (const x of deduction.eliminated) state.eliminate(x);
}

/** Verify a recorded assumption chain step by step, and that it really empties the claimed unit. */
export function verifyChain(base: NaiveState, cell: number, chain: readonly Deduction[], emptied: UnitRef): string[] {
  const problems: string[] = [];
  if (!base.open.has(cell)) return [`assumed cell ${cell} is not open`];
  const host = base.clone();
  host.place(cell);
  for (const step of chain) {
    if (step.technique === 'contradiction') problems.push('chain contains a nested contradiction');
    problems.push(...verifyFacts(host, step));
    applyNaive(host, step);
  }
  if (host.satisfied(emptied)) problems.push('chain: the "emptied" unit actually has a king');
  if (host.openOf(emptied).length !== 0) problems.push('chain: the "emptied" unit still has open cells');
  return problems;
}
