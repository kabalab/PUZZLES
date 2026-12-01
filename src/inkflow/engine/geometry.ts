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
 * A clue is the list of the lengths of the runs of ink around a cell. Bit k of a ring mask is
 * ring position k (N, NE, E, ...). Neighbouring ring positions touch along a side, so a run goes
 * round the ring like a circle, and all eight cells inked is one run of 8.
 *
 * A list is stored as one number, its lengths largest first written as digits: no ink is 0, a
 * single run of two is 2, a run of three and a single is 31, four singles are 1111.
 */
export function runLengths(mask: number): number[] {
  if (mask === 0) return [];
  if (mask === 255) return [8];
  // start right after an empty position, so no run is split by the start of the circle
  let start = 0;
  while ((mask >> start) & 1) start++;
  const lengths: number[] = [];
  let run = 0;
  for (let step = 1; step <= 8; step++) {
    const position = (start + step) % 8;
    if ((mask >> position) & 1) run++;
    else if (run > 0) {
      lengths.push(run);
      run = 0;
    }
  }
  if (run > 0) lengths.push(run);
  return lengths.sort((a, b) => b - a);
}

export const codeOf = (lengths: readonly number[]): number => lengths.reduce((code, length) => code * 10 + length, 0);

/** The run lengths of a stored clue ("31" -> [3, 1]; 0 -> []). */
export const clueRuns = (code: number): number[] => (code <= 0 ? [] : String(code).split('').map(Number));

/** RUN_CODE[mask]: the clue a ring with these inked positions shows. */
export const RUN_CODE: Uint16Array = (() => {
  const codes = new Uint16Array(256);
  for (let mask = 0; mask < 256; mask++) codes[mask] = codeOf(runLengths(mask));
  return codes;
})();

/** Every ring mask that shows a clue, by clue. */
export const MASKS_BY_CODE: ReadonlyMap<number, readonly number[]> = (() => {
  const byCode = new Map<number, number[]>();
  for (let mask = 0; mask < 256; mask++) {
    const code = RUN_CODE[mask] as number;
    let list = byCode.get(code);
    if (!list) byCode.set(code, (list = []));
    list.push(mask);
  }
  return byCode;
})();

/** Is this a clue some ring can show? */
export const isClueCode = (code: number): boolean => MASKS_BY_CODE.has(code);

/** The ring mask of the cells around `centre` for which `filled` is true. */
export function ringMask(geometry: Geometry, centre: number, filled: (cell: number) => boolean): number {
  const ring = geometry.ring[centre] as number[];
  let mask = 0;
  for (let position = 0; position < 8; position++) {
    const cell = ring[position] as number;
    if (cell >= 0 && filled(cell)) mask |= 1 << position;
  }
  return mask;
}

/** The clue of cell `centre`, given which cells are inked. */
export function runCodeAround(geometry: Geometry, centre: number, filled: (cell: number) => boolean): number {
  return RUN_CODE[ringMask(geometry, centre, filled)] as number;
}

/** Ring positions next to each other along a side: a mask with every position moved one step round. */
export const rotateRing = (mask: number): number => ((mask << 1) | (mask >> 7)) & 0xff;
