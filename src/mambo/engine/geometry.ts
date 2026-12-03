/** Neighbours and line helpers for an n×n Mambo board. */

export interface Geometry {
  size: number;
  cellCount: number;
  half: number;
  neighbours: number[][];
  /** Cell indices of each row. */
  rows: number[][];
  /** Cell indices of each column. */
  cols: number[][];
}

const geometryCache = new Map<number, Geometry>();

export function boardGeometry(size: number): Geometry {
  const cached = geometryCache.get(size);
  if (cached) return cached;
  const neighbours: number[][] = [];
  const rows: number[][] = [];
  const cols: number[][] = Array.from({ length: size }, () => []);
  for (let row = 0; row < size; row++) {
    const line: number[] = [];
    for (let col = 0; col < size; col++) {
      const cell = row * size + col;
      line.push(cell);
      cols[col]!.push(cell);
      const cellNeighbours: number[] = [];
      if (row > 0) cellNeighbours.push((row - 1) * size + col);
      if (col > 0) cellNeighbours.push(row * size + col - 1);
      if (col < size - 1) cellNeighbours.push(row * size + col + 1);
      if (row < size - 1) cellNeighbours.push((row + 1) * size + col);
      neighbours.push(cellNeighbours);
    }
    rows.push(line);
  }
  const geometry: Geometry = { size, cellCount: size * size, half: size / 2, neighbours, rows, cols };
  geometryCache.set(size, geometry);
  return geometry;
}

export const cellName = (cell: number, size: number): string => `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;

export const lineName = (kind: 'row' | 'col', index: number): string => `${kind === 'row' ? 'row' : 'column'} ${index + 1}`;
