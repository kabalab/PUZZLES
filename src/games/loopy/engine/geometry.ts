/** Cells, edges and who touches whom on an n x n board, computed once per size. */

export interface Geometry {
  n: number;
  cells: number;
  edges: number;
  /** The two cells at the ends of each edge (a is above or left of b). */
  a: number[];
  b: number[];
  /** The edges around each cell (up to 4). */
  around: number[][];
}

const cache = new Map<number, Geometry>();

export function geometry(n: number): Geometry {
  const hit = cache.get(n);
  if (hit) return hit;
  const a: number[] = [];
  const b: number[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n - 1; c++) {
      a.push(r * n + c);
      b.push(r * n + c + 1);
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n; c++) {
      a.push(r * n + c);
      b.push((r + 1) * n + c);
    }
  }
  const around: number[][] = Array.from({ length: n * n }, () => []);
  a.forEach((cell, e) => {
    (around[cell] as number[]).push(e);
    (around[b[e] as number] as number[]).push(e);
  });
  const g = { n, cells: n * n, edges: a.length, a, b, around };
  cache.set(n, g);
  return g;
}

/** The cell across an edge. */
export const across = (g: Geometry, e: number, cell: number): number => ((g.a[e] as number) === cell ? (g.b[e] as number) : (g.a[e] as number));

export const cellName = (i: number, n: number): string => `row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;

/** Which edge joins two neighbouring cells, or -1. */
export function edgeBetween(g: Geometry, x: number, y: number): number {
  for (const e of g.around[x] as number[]) if (across(g, e, x) === y) return e;
  return -1;
}
