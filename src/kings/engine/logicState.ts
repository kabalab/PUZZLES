import type { Geometry } from './unitGeometry';

/**
 * A position as the logic solver sees it: which cells could still hold a king, which units
 * are already satisfied, and how many open cells each unit has left.
 */
export class LogicState {
  readonly geometry: Geometry;
  /** 1 while a king could still go in the cell. */
  open: Uint8Array;
  kings: number[];
  /** Per unit: the king cell that satisfies it, or -1 while it still needs one. */
  kingOfUnit: Int16Array;
  /** Per unit: number of open cells. */
  openCountOf: Int16Array;

  private constructor(geometry: Geometry, open: Uint8Array, kings: number[], kingOfUnit: Int16Array, openCountOf: Int16Array) {
    this.geometry = geometry;
    this.open = open;
    this.kings = kings;
    this.kingOfUnit = kingOfUnit;
    this.openCountOf = openCountOf;
  }

  static empty(geometry: Geometry): LogicState {
    const unitCount = 3 * geometry.size;
    const open = new Uint8Array(geometry.cellCount).fill(1);
    const kingOfUnit = new Int16Array(unitCount).fill(-1);
    const openCountOf = new Int16Array(unitCount).fill(geometry.size);
    for (let unit = 0; unit < unitCount; unit++) openCountOf[unit] = (geometry.unitCells[unit] as number[]).length;
    return new LogicState(geometry, open, [], kingOfUnit, openCountOf);
  }

  /**
   * Build the state a player has reached by placing `kings` (in order). Returns null when a
   * king sits on a cell an earlier king already closed, i.e. the placement is not rule-legal.
   */
  static fromKings(geometry: Geometry, kings: readonly number[]): LogicState | null {
    const state = LogicState.empty(geometry);
    for (const king of kings) if (!state.place(king)) return null;
    return state;
  }

  clone(): LogicState {
    return new LogicState(this.geometry, this.open.slice(), this.kings.slice(), this.kingOfUnit.slice(), this.openCountOf.slice());
  }

  closeCell(cell: number): void {
    if (!this.open[cell]) return;
    this.open[cell] = 0;
    const base = cell * 3;
    const cellUnits = this.geometry.cellUnits;
    this.openCountOf[cellUnits[base] as number]!--;
    this.openCountOf[cellUnits[base + 1] as number]!--;
    this.openCountOf[cellUnits[base + 2] as number]!--;
  }

  /** Place a king and apply free propagation. Returns false if the cell is not open. */
  place(cell: number): boolean {
    if (!this.open[cell]) return false;
    const base = cell * 3;
    const cellUnits = this.geometry.cellUnits;
    this.kings.push(cell);
    this.kingOfUnit[cellUnits[base] as number] = cell;
    this.kingOfUnit[cellUnits[base + 1] as number] = cell;
    this.kingOfUnit[cellUnits[base + 2] as number] = cell;
    this.closeCell(cell);
    for (const peer of this.geometry.peerCells[cell] as number[]) this.closeCell(peer);
    return true;
  }

  /** True while the unit still needs a king. */
  needy(unit: number): boolean {
    return (this.kingOfUnit[unit] as number) < 0;
  }

  /** A unit that still needs a king but has no open cell, or -1. */
  deadUnit(): number {
    for (let unit = 0; unit < 3 * this.geometry.size; unit++) {
      if ((this.kingOfUnit[unit] as number) < 0 && this.openCountOf[unit] === 0) return unit;
    }
    return -1;
  }

  isSolved(): boolean {
    return this.kings.length === this.geometry.size;
  }

  openCellsOf(unit: number): number[] {
    const openCells: number[] = [];
    for (const cell of this.geometry.unitCells[unit] as number[]) if (this.open[cell]) openCells.push(cell);
    return openCells;
  }
}
