/**
 * Board geometry and rule checking. Cells are row-major indices: cell = row * n + col.
 * Pure functions, no DOM, shared by the app, the worker and the tests.
 */

export const cellOf = (size: number, row: number, col: number): number => row * size + col;
export const rowOf = (size: number, cell: number): number => (cell / size) | 0;
export const colOf = (size: number, cell: number): number => cell % size;

/** True when two different cells touch, diagonals included. */
export function touching(size: number, cellA: number, cellB: number): boolean {
  if (cellA === cellB) return false;
  const rowDistance = Math.abs(rowOf(size, cellA) - rowOf(size, cellB));
  const colDistance = Math.abs(colOf(size, cellA) - colOf(size, cellB));
  return rowDistance <= 1 && colDistance <= 1;
}

const orthCache = new Map<number, number[][]>();

/** Orthogonal neighbours of every cell, cached per board size. */
export function orthNeighborTable(size: number): number[][] {
  let table = orthCache.get(size);
  if (!table) {
    table = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const list: number[] = [];
        if (row > 0) list.push(cellOf(size, row - 1, col));
        if (col < size - 1) list.push(cellOf(size, row, col + 1));
        if (row < size - 1) list.push(cellOf(size, row + 1, col));
        if (col > 0) list.push(cellOf(size, row, col - 1));
        table.push(list);
      }
    }
    orthCache.set(size, table);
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
export function findConflicts(size: number, regions: ArrayLike<number>, kings: readonly number[]): Conflict[] {
  const rows = new Map<number, number[]>();
  const cols = new Map<number, number[]>();
  const regs = new Map<number, number[]>();
  const push = (groups: Map<number, number[]>, key: number, cell: number): void => {
    const list = groups.get(key);
    if (list) list.push(cell);
    else groups.set(key, [cell]);
  };
  for (const king of kings) {
    push(rows, rowOf(size, king), king);
    push(cols, colOf(size, king), king);
    push(regs, regions[king] as number, king);
  }
  const out: Conflict[] = [];
  for (const [index, cells] of rows) if (cells.length > 1) out.push({ kind: 'row', index, cells });
  for (const [index, cells] of cols) if (cells.length > 1) out.push({ kind: 'col', index, cells });
  for (const [index, cells] of regs) if (cells.length > 1) out.push({ kind: 'region', index, cells });
  for (let i = 0; i < kings.length; i++) {
    for (let j = i + 1; j < kings.length; j++) {
      const kingA = kings[i] as number;
      const kingB = kings[j] as number;
      if (touching(size, kingA, kingB)) out.push({ kind: 'touch', index: -1, cells: [kingA, kingB] });
    }
  }
  return out;
}

export function conflictingKings(conflicts: readonly Conflict[]): Set<number> {
  const set = new Set<number>();
  for (const conflict of conflicts) for (const cell of conflict.cells) set.add(cell);
  return set;
}

/** All n kings placed and no rule broken. Because puzzles are unique this equals the solution. */
export function isSolved(size: number, regions: ArrayLike<number>, kings: readonly number[]): boolean {
  return kings.length === size && findConflicts(size, regions, kings).length === 0;
}

export function solutionCells(size: number, solution: readonly number[]): number[] {
  return solution.map((col, row) => cellOf(size, row, col));
}

export function regionSizes(size: number, regions: ArrayLike<number>): number[] {
  const sizes = new Array<number>(size).fill(0);
  for (let i = 0; i < size * size; i++) sizes[regions[i] as number]!++;
  return sizes;
}

/** True when every region id 0..n-1 exists and each region is one orthogonally connected blob. */
export function regionsConnected(size: number, regions: ArrayLike<number>): boolean {
  const table = orthNeighborTable(size);
  const seen = new Uint8Array(size * size);
  const found = new Uint8Array(size);
  for (let start = 0; start < size * size; start++) {
    if (seen[start]) continue;
    const id = regions[start] as number;
    if (id < 0 || id >= size || found[id]) return false; // second blob with the same id
    found[id] = 1;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const current = stack.pop() as number;
      for (const neighbour of table[current] as number[]) {
        if (!seen[neighbour] && regions[neighbour] === id) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
  }
  for (let region = 0; region < size; region++) if (!found[region]) return false;
  return true;
}

/** adjacency[a][b] is true when regions a and b share an orthogonal edge. */
export function regionAdjacency(size: number, regions: ArrayLike<number>): boolean[][] {
  const adjacency = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const region = regions[row * size + col] as number;
      if (col + 1 < size) {
        const rightRegion = regions[row * size + col + 1] as number;
        if (region !== rightRegion) {
          adjacency[region]![rightRegion] = true;
          adjacency[rightRegion]![region] = true;
        }
      }
      if (row + 1 < size) {
        const belowRegion = regions[(row + 1) * size + col] as number;
        if (region !== belowRegion) {
          adjacency[region]![belowRegion] = true;
          adjacency[belowRegion]![region] = true;
        }
      }
    }
  }
  return adjacency;
}

/**
 * A layout key that is identical for a board and any rotation/reflection of it, and
 * independent of how the regions happen to be numbered. Used to avoid repeating puzzles.
 */
export function canonicalLayoutKey(size: number, regions: ArrayLike<number>): string {
  let best = '';
  for (let transform = 0; transform < 8; transform++) {
    const transformed = new Array<number>(size * size);
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        let targetRow = row;
        let targetCol = col;
        if (transform & 4) [targetRow, targetCol] = [targetCol, targetRow]; // transpose
        if (transform & 1) targetCol = size - 1 - targetCol; // mirror columns
        if (transform & 2) targetRow = size - 1 - targetRow; // mirror rows
        transformed[targetRow * size + targetCol] = regions[row * size + col] as number;
      }
    }
    const firstSeenId = new Map<number, number>();
    let key = '';
    for (let i = 0; i < size * size; i++) {
      const original = transformed[i] as number;
      let id = firstSeenId.get(original);
      if (id === undefined) {
        id = firstSeenId.size;
        firstSeenId.set(original, id);
      }
      key += String.fromCharCode(97 + id);
    }
    if (best === '' || key < best) best = key;
  }
  return `${size}:${best}`;
}

/** Short stable hash of a canonical layout key (for compact on-device history). */
export function hashKey(key: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}
