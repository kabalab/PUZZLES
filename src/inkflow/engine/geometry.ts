/** Neighbourhoods on an n x n grid, computed once per size. */

export interface Geometry {
  size: number;
  cellCount: number;
  /** Side neighbours (up to 4) of each cell. */
  neighbours: number[][];
  /** The ring of eight cells around each cell in order N, NE, E, SE, S, SW, W, NW; -1 outside the grid. */
  ring: number[][];
  /** The 2 x 2 blocks, as four cell indices each. */
  blocks: number[][];
  /** For each cell, the blocks that contain it. */
  blocksOf: number[][];
}

const geometryCache = new Map<number, Geometry>();

export function boardGeometry(size: number): Geometry {
  const cached = geometryCache.get(size);
  if (cached) return cached;
  const cellCount = size * size;
  const neighbours: number[][] = [];
  const ring: number[][] = [];
  const ROW_STEPS = [-1, -1, 0, 1, 1, 1, 0, -1];
  const COL_STEPS = [0, 1, 1, 1, 0, -1, -1, -1];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const cellNeighbours: number[] = [];
      if (row > 0) cellNeighbours.push((row - 1) * size + col);
      if (col > 0) cellNeighbours.push(row * size + col - 1);
      if (col < size - 1) cellNeighbours.push(row * size + col + 1);
      if (row < size - 1) cellNeighbours.push((row + 1) * size + col);
      neighbours.push(cellNeighbours);
      ring.push(
        ROW_STEPS.map((rowStep, direction) => {
          const ringRow = row + rowStep;
          const ringCol = col + (COL_STEPS[direction] as number);
          return ringRow < 0 || ringCol < 0 || ringRow >= size || ringCol >= size ? -1 : ringRow * size + ringCol;
        }),
      );
    }
  }
  const blocks: number[][] = [];
  const blocksOf: number[][] = Array.from({ length: cellCount }, () => []);
  for (let row = 0; row < size - 1; row++) {
    for (let col = 0; col < size - 1; col++) {
      const cells = [row * size + col, row * size + col + 1, (row + 1) * size + col, (row + 1) * size + col + 1];
      const blockId = blocks.length;
      blocks.push(cells);
      for (const cell of cells) (blocksOf[cell] as number[]).push(blockId);
    }
  }
  const geometry: Geometry = { size, cellCount, neighbours, ring, blocks, blocksOf };
  geometryCache.set(size, geometry);
  return geometry;
}

/**
 * RUNS[mask]: how many separate groups the filled cells of a ring form. Bit k of the mask is
 * ring position k (N, NE, E, ...). Neighbouring ring positions touch along a side, so a group is
 * a run around the ring (the ring is a circle).
 */
export const RUNS: Uint8Array = (() => {
  const runCounts = new Uint8Array(256);
  for (let mask = 0; mask < 256; mask++) {
    if (mask === 255) {
      runCounts[mask] = 1;
      continue;
    }
    let runs = 0;
    for (let position = 0; position < 8; position++) {
      const here = (mask >> position) & 1;
      const before = (mask >> ((position + 7) % 8)) & 1;
      if (here === 1 && before === 0) runs++;
    }
    runCounts[mask] = runs;
  }
  return runCounts;
})();

/** How many groups of ink surround cell i, given which cells are inked. */
export function groupsAround(geometry: Geometry, centre: number, filled: (cell: number) => boolean): number {
  const ring = geometry.ring[centre] as number[];
  let mask = 0;
  for (let position = 0; position < 8; position++) {
    const cell = ring[position] as number;
    if (cell >= 0 && filled(cell)) mask |= 1 << position;
  }
  return RUNS[mask] as number;
}
