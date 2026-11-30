/**
 * Board geometry and rule checking. Cells are row-major indices: cell = row * n + col.
 * Pure functions, no DOM, shared by the app, the worker and the tests.
 */

export const cellOf = (n: number, r: number, c: number): number => r * n + c;
export const rowOf = (n: number, cell: number): number => (cell / n) | 0;
export const colOf = (n: number, cell: number): number => cell % n;

/** True when two different cells touch, diagonals included. */
export function touching(n: number, a: number, b: number): boolean {
  if (a === b) return false;
  const dr = Math.abs(rowOf(n, a) - rowOf(n, b));
  const dc = Math.abs(colOf(n, a) - colOf(n, b));
  return dr <= 1 && dc <= 1;
}

const orthCache = new Map<number, number[][]>();

/** Orthogonal neighbours of every cell, cached per board size. */
export function orthNeighborTable(n: number): number[][] {
  let table = orthCache.get(n);
  if (!table) {
    table = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const list: number[] = [];
        if (r > 0) list.push(cellOf(n, r - 1, c));
        if (c < n - 1) list.push(cellOf(n, r, c + 1));
        if (r < n - 1) list.push(cellOf(n, r + 1, c));
        if (c > 0) list.push(cellOf(n, r, c - 1));
        table.push(list);
      }
    }
    orthCache.set(n, table);
  }
  return table;
}

export type ConflictKind = 'row' | 'col' | 'region' | 'touch';

export interface Conflict {
  kind: ConflictKind;
  /** Row, column or region index; -1 for a touch conflict. */
  index: number;
  /** The king cells that break the rule. */
  cells: number[];
}

/** Every rule violation among the placed kings. A conflict-free board of n kings is a solution. */
export function findConflicts(n: number, regions: ArrayLike<number>, kings: readonly number[]): Conflict[] {
  const rows = new Map<number, number[]>();
  const cols = new Map<number, number[]>();
  const regs = new Map<number, number[]>();
  const push = (m: Map<number, number[]>, key: number, cell: number): void => {
    const list = m.get(key);
    if (list) list.push(cell);
    else m.set(key, [cell]);
  };
  for (const k of kings) {
    push(rows, rowOf(n, k), k);
    push(cols, colOf(n, k), k);
    push(regs, regions[k] as number, k);
  }
  const out: Conflict[] = [];
  for (const [index, cells] of rows) if (cells.length > 1) out.push({ kind: 'row', index, cells });
  for (const [index, cells] of cols) if (cells.length > 1) out.push({ kind: 'col', index, cells });
  for (const [index, cells] of regs) if (cells.length > 1) out.push({ kind: 'region', index, cells });
  for (let i = 0; i < kings.length; i++) {
    for (let j = i + 1; j < kings.length; j++) {
      const a = kings[i] as number;
      const b = kings[j] as number;
      if (touching(n, a, b)) out.push({ kind: 'touch', index: -1, cells: [a, b] });
    }
  }
  return out;
}

export function conflictingKings(conflicts: readonly Conflict[]): Set<number> {
  const set = new Set<number>();
  for (const c of conflicts) for (const cell of c.cells) set.add(cell);
  return set;
}

/** All n kings placed and no rule broken. Because puzzles are unique this equals the solution. */
export function isSolved(n: number, regions: ArrayLike<number>, kings: readonly number[]): boolean {
  return kings.length === n && findConflicts(n, regions, kings).length === 0;
}

export function solutionCells(n: number, solution: readonly number[]): number[] {
  return solution.map((col, row) => cellOf(n, row, col));
}

export function regionSizes(n: number, regions: ArrayLike<number>): number[] {
  const sizes = new Array<number>(n).fill(0);
  for (let i = 0; i < n * n; i++) sizes[regions[i] as number]!++;
  return sizes;
}

/** True when every region id 0..n-1 exists and each region is one orthogonally connected blob. */
export function regionsConnected(n: number, regions: ArrayLike<number>): boolean {
  const table = orthNeighborTable(n);
  const seen = new Uint8Array(n * n);
  const found = new Uint8Array(n);
  for (let start = 0; start < n * n; start++) {
    if (seen[start]) continue;
    const id = regions[start] as number;
    if (id < 0 || id >= n || found[id]) return false; // second blob with the same id
    found[id] = 1;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const cur = stack.pop() as number;
      for (const nb of table[cur] as number[]) {
        if (!seen[nb] && regions[nb] === id) {
          seen[nb] = 1;
          stack.push(nb);
        }
      }
    }
  }
  for (let g = 0; g < n; g++) if (!found[g]) return false;
  return true;
}

/** adjacency[a][b] is true when regions a and b share an orthogonal edge. */
export function regionAdjacency(n: number, regions: ArrayLike<number>): boolean[][] {
  const adj = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const a = regions[r * n + c] as number;
      if (c + 1 < n) {
        const b = regions[r * n + c + 1] as number;
        if (a !== b) {
          adj[a]![b] = true;
          adj[b]![a] = true;
        }
      }
      if (r + 1 < n) {
        const b = regions[(r + 1) * n + c] as number;
        if (a !== b) {
          adj[a]![b] = true;
          adj[b]![a] = true;
        }
      }
    }
  }
  return adj;
}

/**
 * A layout key that is identical for a board and any rotation/reflection of it, and
 * independent of how the regions happen to be numbered. Used to avoid repeating puzzles.
 */
export function canonicalLayoutKey(n: number, regions: ArrayLike<number>): string {
  let best = '';
  for (let t = 0; t < 8; t++) {
    const out = new Array<number>(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        let rr = r;
        let cc = c;
        if (t & 4) [rr, cc] = [cc, rr]; // transpose
        if (t & 1) cc = n - 1 - cc; // mirror columns
        if (t & 2) rr = n - 1 - rr; // mirror rows
        out[rr * n + cc] = regions[r * n + c] as number;
      }
    }
    const relabel = new Map<number, number>();
    let key = '';
    for (let i = 0; i < n * n; i++) {
      const v = out[i] as number;
      let id = relabel.get(v);
      if (id === undefined) {
        id = relabel.size;
        relabel.set(v, id);
      }
      key += String.fromCharCode(97 + id);
    }
    if (best === '' || key < best) best = key;
  }
  return `${n}:${best}`;
}

/** Short stable hash of a canonical layout key (for compact on-device history). */
export function hashKey(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
