import type { Atom, Corridor } from './types';

export const cellRow = (cell: number, size: number): number => Math.floor(cell / size);
export const cellCol = (cell: number, size: number): number => cell % size;
export const cellAt = (row: number, col: number, size: number): number => row * size + col;

export const atomName = (atomIndex: number): string => `atom ${atomIndex + 1}`;
export const cellName = (cell: number, size: number): string => `row ${cellRow(cell, size) + 1}, column ${cellCol(cell, size) + 1}`;

/** Build every straight corridor between atoms (clear line of empty cells between them). */
export function buildCorridors(size: number, atoms: readonly Atom[]): Corridor[] {
  const atomAt = new Map<number, number>();
  atoms.forEach((atom, index) => atomAt.set(atom.cell, index));
  const corridors: Corridor[] = [];

  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      const a = atoms[i]!;
      const b = atoms[j]!;
      const ra = cellRow(a.cell, size);
      const ca = cellCol(a.cell, size);
      const rb = cellRow(b.cell, size);
      const cb = cellCol(b.cell, size);
      if (ra === rb) {
        const row = ra;
        const c0 = Math.min(ca, cb);
        const c1 = Math.max(ca, cb);
        if (c1 - c0 < 2) continue;
        let clear = true;
        const path: number[] = [];
        for (let c = c0 + 1; c < c1; c++) {
          const cell = cellAt(row, c, size);
          if (atomAt.has(cell)) {
            clear = false;
            break;
          }
          path.push(cell);
        }
        if (clear) corridors.push({ a: i, b: j, dir: 'h', path });
      } else if (ca === cb) {
        const col = ca;
        const r0 = Math.min(ra, rb);
        const r1 = Math.max(ra, rb);
        if (r1 - r0 < 2) continue;
        let clear = true;
        const path: number[] = [];
        for (let r = r0 + 1; r < r1; r++) {
          const cell = cellAt(r, col, size);
          if (atomAt.has(cell)) {
            clear = false;
            break;
          }
          path.push(cell);
        }
        if (clear) corridors.push({ a: i, b: j, dir: 'v', path });
      }
    }
  }
  return corridors;
}

/** Whether two corridors cross (one horizontal, one vertical, paths share a cell). */
export function corridorsCross(first: Corridor, second: Corridor): boolean {
  if (first.dir === second.dir) return false;
  const horizontal = first.dir === 'h' ? first : second;
  const vertical = first.dir === 'v' ? first : second;
  const pathSet = new Set(horizontal.path);
  return vertical.path.some((cell) => pathSet.has(cell));
}

/** For each corridor, indices of corridors that cross it. */
export function crossingTable(corridors: readonly Corridor[]): number[][] {
  const table: number[][] = corridors.map(() => []);
  for (let i = 0; i < corridors.length; i++) {
    for (let j = i + 1; j < corridors.length; j++) {
      if (corridorsCross(corridors[i]!, corridors[j]!)) {
        table[i]!.push(j);
        table[j]!.push(i);
      }
    }
  }
  return table;
}

/** Corridors incident to each atom. */
export function incidentTable(atomCount: number, corridors: readonly Corridor[]): number[][] {
  const table: number[][] = Array.from({ length: atomCount }, () => []);
  corridors.forEach((corridor, index) => {
    table[corridor.a]!.push(index);
    table[corridor.b]!.push(index);
  });
  return table;
}
