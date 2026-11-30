/** Neighbours on an n x n grid, computed once per size. */

export interface Geometry {
  n: number;
  size: number;
  /** Side neighbours (up to 4) of each cell. */
  side: number[][];
}

const cache = new Map<number, Geometry>();

export function geometry(n: number): Geometry {
  const hit = cache.get(n);
  if (hit) return hit;
  const side: number[][] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const s: number[] = [];
      if (r > 0) s.push((r - 1) * n + c);
      if (c > 0) s.push(r * n + c - 1);
      if (c < n - 1) s.push(r * n + c + 1);
      if (r < n - 1) s.push((r + 1) * n + c);
      side.push(s);
    }
  }
  const g = { n, size: n * n, side };
  cache.set(n, g);
  return g;
}

export const cellName = (i: number, n: number): string => `row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;
