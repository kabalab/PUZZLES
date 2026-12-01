/** Cells, edges and who touches whom on an n x n board, computed once per size. */

export interface Geometry {
  size: number;
  cellCount: number;
  edgeCount: number;
  /** The two cells at the ends of each edge (the first is above or left of the second). */
  firstCellOf: number[];
  secondCellOf: number[];
  /** The edges around each cell (up to 4). */
  edgesAround: number[][];
}

const geometryCache = new Map<number, Geometry>();

export function boardGeometry(size: number): Geometry {
  const cached = geometryCache.get(size);
  if (cached) return cached;
  const firstCellOf: number[] = [];
  const secondCellOf: number[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size - 1; col++) {
      firstCellOf.push(row * size + col);
      secondCellOf.push(row * size + col + 1);
    }
  }
  for (let row = 0; row < size - 1; row++) {
    for (let col = 0; col < size; col++) {
      firstCellOf.push(row * size + col);
      secondCellOf.push((row + 1) * size + col);
    }
  }
  const edgesAround: number[][] = Array.from({ length: size * size }, () => []);
  firstCellOf.forEach((cell, edge) => {
    (edgesAround[cell] as number[]).push(edge);
    (edgesAround[secondCellOf[edge] as number] as number[]).push(edge);
  });
  const geometry: Geometry = { size, cellCount: size * size, edgeCount: firstCellOf.length, firstCellOf, secondCellOf, edgesAround };
  geometryCache.set(size, geometry);
  return geometry;
}

/** The cell across an edge. */
export const across = (geometry: Geometry, edge: number, cell: number): number => ((geometry.firstCellOf[edge] as number) === cell ? (geometry.secondCellOf[edge] as number) : (geometry.firstCellOf[edge] as number));

export const cellName = (cell: number, size: number): string => `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;

/** Which edge joins two neighbouring cells, or -1. */
export function edgeBetween(geometry: Geometry, fromCell: number, toCell: number): number {
  for (const edge of geometry.edgesAround[fromCell] as number[]) if (across(geometry, edge, fromCell) === toCell) return edge;
  return -1;
}
