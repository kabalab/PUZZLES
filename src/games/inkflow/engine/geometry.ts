/** Neighbourhoods on an n x n grid, computed once per size. */

export interface Geometry {
  n: number;
  size: number;
  /** Side neighbours (up to 4) of each cell. */
  side: number[][];
  /** The ring of eight cells around each cell in order N, NE, E, SE, S, SW, W, NW; -1 outside the grid. */
  ring: number[][];
  /** The 2 x 2 blocks, as four cell indices each. */
  blocks: number[][];
  /** For each cell, the blocks that contain it. */
  blocksOf: number[][];
}

const cache = new Map<number, Geometry>();

export function geometry(n: number): Geometry {
  const hit = cache.get(n);
  if (hit) return hit;
  const size = n * n;
  const side: number[][] = [];
  const ring: number[][] = [];
  const DR = [-1, -1, 0, 1, 1, 1, 0, -1];
  const DC = [0, 1, 1, 1, 0, -1, -1, -1];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const s: number[] = [];
      if (r > 0) s.push((r - 1) * n + c);
      if (c > 0) s.push(r * n + c - 1);
      if (c < n - 1) s.push(r * n + c + 1);
      if (r < n - 1) s.push((r + 1) * n + c);
      side.push(s);
      ring.push(
        DR.map((dr, k) => {
          const rr = r + dr;
          const cc = c + (DC[k] as number);
          return rr < 0 || cc < 0 || rr >= n || cc >= n ? -1 : rr * n + cc;
        }),
      );
    }
  }
  const blocks: number[][] = [];
  const blocksOf: number[][] = Array.from({ length: size }, () => []);
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const cells = [r * n + c, r * n + c + 1, (r + 1) * n + c, (r + 1) * n + c + 1];
      const id = blocks.length;
      blocks.push(cells);
      for (const cell of cells) (blocksOf[cell] as number[]).push(id);
    }
  }
  const g: Geometry = { n, size, side, ring, blocks, blocksOf };
  cache.set(n, g);
  return g;
}

/**
 * RUNS[mask]: how many separate groups the filled cells of a ring form. Bit k of the mask is
 * ring position k (N, NE, E, ...). Neighbouring ring positions touch along a side, so a group is
 * a run around the ring (the ring is a circle).
 */
export const RUNS: Uint8Array = (() => {
  const t = new Uint8Array(256);
  for (let mask = 0; mask < 256; mask++) {
    if (mask === 255) {
      t[mask] = 1;
      continue;
    }
    let runs = 0;
    for (let k = 0; k < 8; k++) {
      const here = (mask >> k) & 1;
      const before = (mask >> ((k + 7) % 8)) & 1;
      if (here === 1 && before === 0) runs++;
    }
    t[mask] = runs;
  }
  return t;
})();

/** How many groups of ink surround cell i, given which cells are inked. */
export function groupsAround(g: Geometry, i: number, filled: (cell: number) => boolean): number {
  const ring = g.ring[i] as number[];
  let mask = 0;
  for (let k = 0; k < 8; k++) {
    const cell = ring[k] as number;
    if (cell >= 0 && filled(cell)) mask |= 1 << k;
  }
  return RUNS[mask] as number;
}
