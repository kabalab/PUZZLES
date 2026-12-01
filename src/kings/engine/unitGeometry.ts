/**
 * Everything the logic solver needs that depends only on the region layout.
 *
 * Every row, column and region is a "unit". Unit ids are numbered rows first, then columns,
 * then regions: rows 0..size-1, columns size..2*size-1, regions 2*size..3*size-1.
 */

export type UnitKind = 'row' | 'col' | 'region';

export interface UnitRef {
  kind: UnitKind;
  index: number;
}

/** Each cell belongs to exactly three units: its row, its column and its region. */
const UNITS_PER_CELL = 3;
const BITS_PER_WORD = 32;

export class Geometry {
  readonly size: number;
  readonly cellCount: number;
  /** Number of 32-bit words needed to hold one bit per cell. */
  readonly wordsPerCell: number;
  readonly regionOf: Uint8Array;
  /** The cells of every unit, indexed by unit id. */
  readonly unitCells: number[][];
  /** Cells attacked by a king on each cell (row, column, region and 8 neighbours, excluding itself). */
  readonly peerCells: number[][];
  /** peerCells as a bit set: wordsPerCell words per cell. */
  readonly peerMask: Uint32Array;
  /** For each cell: [rowUnit, colUnit, regionUnit]. */
  readonly cellUnits: Uint8Array;

  constructor(size: number, regions: ArrayLike<number>) {
    this.size = size;
    this.cellCount = size * size;
    this.wordsPerCell = (this.cellCount + BITS_PER_WORD - 1) >>> 5;
    this.regionOf = Uint8Array.from(regions as ArrayLike<number>);
    this.unitCells = Array.from({ length: UNITS_PER_CELL * size }, () => []);
    this.cellUnits = new Uint8Array(this.cellCount * UNITS_PER_CELL);
    this.indexUnits();
    this.peerCells = [];
    this.peerMask = new Uint32Array(this.cellCount * this.wordsPerCell);
    this.indexPeers();
  }

  private indexUnits(): void {
    const size = this.size;
    for (let cell = 0; cell < this.cellCount; cell++) {
      const row = (cell / size) | 0;
      const col = cell % size;
      const unitIds = [row, size + col, 2 * size + (this.regionOf[cell] as number)];
      for (let slot = 0; slot < UNITS_PER_CELL; slot++) {
        (this.unitCells[unitIds[slot] as number] as number[]).push(cell);
        this.cellUnits[cell * UNITS_PER_CELL + slot] = unitIds[slot] as number;
      }
    }
  }

  private indexPeers(): void {
    const size = this.size;
    for (let cell = 0; cell < this.cellCount; cell++) {
      const attacked = new Set<number>();
      for (let slot = 0; slot < UNITS_PER_CELL; slot++) {
        for (const other of this.unitCells[this.cellUnits[cell * UNITS_PER_CELL + slot] as number] as number[]) attacked.add(other);
      }
      const row = (cell / size) | 0;
      const col = cell % size;
      for (let rowStep = -1; rowStep <= 1; rowStep++) {
        for (let colStep = -1; colStep <= 1; colStep++) {
          const neighbourRow = row + rowStep;
          const neighbourCol = col + colStep;
          if (neighbourRow >= 0 && neighbourRow < size && neighbourCol >= 0 && neighbourCol < size) {
            attacked.add(neighbourRow * size + neighbourCol);
          }
        }
      }
      attacked.delete(cell);
      const peers = Array.from(attacked).sort((a, b) => a - b);
      this.peerCells.push(peers);
      for (const peer of peers) {
        const wordIndex = cell * this.wordsPerCell + (peer >>> 5);
        this.peerMask[wordIndex] = (this.peerMask[wordIndex] as number) | (1 << (peer & 31));
      }
    }
  }

  unitRef(unit: number): UnitRef {
    const size = this.size;
    if (unit < size) return { kind: 'row', index: unit };
    if (unit < 2 * size) return { kind: 'col', index: unit - size };
    return { kind: 'region', index: unit - 2 * size };
  }

  unitId(ref: UnitRef): number {
    return ref.kind === 'row' ? ref.index : ref.kind === 'col' ? this.size + ref.index : 2 * this.size + ref.index;
  }

  /** Is `target` attacked by a king on `kingCell`? */
  isPeer(kingCell: number, target: number): boolean {
    return ((this.peerMask[kingCell * this.wordsPerCell + (target >>> 5)] as number) >>> (target & 31) & 1) === 1;
  }

  inUnit(cell: number, unit: number): boolean {
    const base = cell * UNITS_PER_CELL;
    return this.cellUnits[base] === unit || this.cellUnits[base + 1] === unit || this.cellUnits[base + 2] === unit;
  }
}
