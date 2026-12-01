/** Neighbours on an n x n grid, computed once per size. */

export interface Geometry {
  size: number;
  cellCount: number;
  /** Side neighbours (up to 4) of each cell. */
  neighbours: number[][];
}

const geometryCache = new Map<number, Geometry>();

export function boardGeometry(size: number): Geometry {
  const cached = geometryCache.get(size);
  if (cached) return cached;
  const neighbours: number[][] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const cellNeighbours: number[] = [];
      if (row > 0) cellNeighbours.push((row - 1) * size + col);
      if (col > 0) cellNeighbours.push(row * size + col - 1);
      if (col < size - 1) cellNeighbours.push(row * size + col + 1);
      if (row < size - 1) cellNeighbours.push((row + 1) * size + col);
      neighbours.push(cellNeighbours);
    }
  }
  const geometry: Geometry = { size, cellCount: size * size, neighbours };
  geometryCache.set(size, geometry);
  return geometry;
}

export const cellName = (cell: number, size: number): string => `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;
