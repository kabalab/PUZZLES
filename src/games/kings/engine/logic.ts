/**
 * The human-style logic solver ("technique ladder").
 *
 * This single module is used for three things:
 *   1. grading generated puzzles (hardest technique needed => difficulty tier),
 *   2. proving that a puzzle can be solved without guessing,
 *   3. producing the logical hints, so every hint is a real, checkable deduction.
 *
 * Model: every row, column and region is a "unit" that still needs exactly one king until a
 * king has been placed in it. A cell is "open" while a king could still go there. Placing a
 * king closes its row, column, region and the 8 touching cells (level 0, free propagation).
 *
 * Technique levels (a deduction is always found at the lowest level that makes progress):
 *   1  single        a unit has exactly one open cell left -> a king goes there
 *   2  basic         region confined to one line, line confined to one region, or
 *                    "a king here would leave some unit with no open cell"
 *   3  set (k = 2)   two regions confined to two lines / two lines confined to two regions
 *   4  set (k = 3)   same with three units
 *   5  contradiction assume a king here; singles and basic eliminations then empty a unit
 *   6  set (k = 4)   same with four units
 *   7  contradiction as 5, but the consequences may also use 2-unit sets
 */

export type UnitKind = 'row' | 'col' | 'region';

export interface UnitRef {
  kind: UnitKind;
  index: number;
}

export type TechId =
  | 'single'
  | 'regionInLine'
  | 'lineInRegion'
  | 'blockAll'
  | 'regionSet'
  | 'lineSet'
  | 'contradiction';

export interface Deduction {
  tech: TechId;
  level: number;
  /** The cell a king is forced into (single only), otherwise -1. */
  place: number;
  /** Open cells that cannot hold a king. Empty for a single. */
  eliminate: number[];
  /** single / blockAll / contradiction: the unit concerned. regionInLine / lineInRegion: the confined unit. */
  unit?: UnitRef;
  /** regionInLine / lineInRegion: the unit the confined unit is squeezed into. */
  host?: UnitRef;
  /** Sets: the k units that are confined (regions for regionSet, lines for lineSet). */
  units?: UnitRef[];
  /** Sets: the k units they are confined to (lines for regionSet, regions for lineSet). */
  others?: UnitRef[];
  k?: number;
  /** contradiction: the unit left with no open cell. */
  emptied?: UnitRef;
  depth?: number;
  steps?: number;
}

export const LEVEL = { single: 1, basic: 2, set2: 3, set3: 4, contra1: 5, set4: 6, contra2: 7 } as const;
export const MAX_LEVEL = 7;
/** Weight of one deduction at each level (index = level), used to rank puzzles inside a tier. */
export const LEVEL_WEIGHT: readonly number[] = [0, 0, 0.15, 1, 2.5, 3.5, 4, 6];

export function setLevel(k: number): number {
  return k === 2 ? LEVEL.set2 : k === 3 ? LEVEL.set3 : LEVEL.set4;
}

/* ------------------------------------------------------------------------------------------ */
/* Geometry: everything that depends only on the region layout                                  */
/* ------------------------------------------------------------------------------------------ */

export class Geometry {
  readonly n: number;
  readonly cells: number;
  readonly words: number;
  readonly region: Uint8Array;
  /** Unit ids: rows 0..n-1, columns n..2n-1, regions 2n..3n-1. */
  readonly unitCells: number[][];
  /** Cells attacked by a king on each cell (row, column, region and 8 neighbours, excluding itself). */
  readonly peerCells: number[][];
  readonly peerMask: Uint32Array;
  /** For each cell: [rowUnit, colUnit, regionUnit]. */
  readonly cellUnit: Uint8Array;

  constructor(n: number, regions: ArrayLike<number>) {
    this.n = n;
    this.cells = n * n;
    this.words = (this.cells + 31) >>> 5;
    this.region = Uint8Array.from(regions as ArrayLike<number>);
    this.unitCells = Array.from({ length: 3 * n }, () => []);
    this.cellUnit = new Uint8Array(this.cells * 3);
    for (let cell = 0; cell < this.cells; cell++) {
      const r = (cell / n) | 0;
      const c = cell % n;
      const ids = [r, n + c, 2 * n + (this.region[cell] as number)];
      for (let k = 0; k < 3; k++) {
        (this.unitCells[ids[k] as number] as number[]).push(cell);
        this.cellUnit[cell * 3 + k] = ids[k] as number;
      }
    }
    this.peerCells = [];
    this.peerMask = new Uint32Array(this.cells * this.words);
    for (let cell = 0; cell < this.cells; cell++) {
      const set = new Set<number>();
      for (let k = 0; k < 3; k++) {
        for (const other of this.unitCells[this.cellUnit[cell * 3 + k] as number] as number[]) set.add(other);
      }
      const r = (cell / n) | 0;
      const c = cell % n;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < n && cc >= 0 && cc < n) set.add(rr * n + cc);
        }
      }
      set.delete(cell);
      const list = Array.from(set).sort((a, b) => a - b);
      this.peerCells.push(list);
      for (const p of list) {
        const idx = cell * this.words + (p >>> 5);
        this.peerMask[idx] = (this.peerMask[idx] as number) | (1 << (p & 31));
      }
    }
  }

  unitRef(unit: number): UnitRef {
    const n = this.n;
    if (unit < n) return { kind: 'row', index: unit };
    if (unit < 2 * n) return { kind: 'col', index: unit - n };
    return { kind: 'region', index: unit - 2 * n };
  }

  unitId(ref: UnitRef): number {
    return ref.kind === 'row' ? ref.index : ref.kind === 'col' ? this.n + ref.index : 2 * this.n + ref.index;
  }

  /** Is `y` attacked by a king on `x`? */
  isPeer(x: number, y: number): boolean {
    return ((this.peerMask[x * this.words + (y >>> 5)] as number) >>> (y & 31) & 1) === 1;
  }

  inUnit(cell: number, unit: number): boolean {
    const b = cell * 3;
    return this.cellUnit[b] === unit || this.cellUnit[b + 1] === unit || this.cellUnit[b + 2] === unit;
  }
}

/* ------------------------------------------------------------------------------------------ */
/* State                                                                                        */
/* ------------------------------------------------------------------------------------------ */

export class LogicState {
  readonly g: Geometry;
  /** 1 while a king could still go in the cell. */
  open: Uint8Array;
  kings: number[];
  /** Per unit: the king cell that satisfies it, or -1 while it still needs one. */
  unitKing: Int16Array;
  /** Per unit: number of open cells. */
  openCount: Int16Array;

  private constructor(g: Geometry, open: Uint8Array, kings: number[], unitKing: Int16Array, openCount: Int16Array) {
    this.g = g;
    this.open = open;
    this.kings = kings;
    this.unitKing = unitKing;
    this.openCount = openCount;
  }

  static empty(g: Geometry): LogicState {
    const open = new Uint8Array(g.cells).fill(1);
    const unitKing = new Int16Array(3 * g.n).fill(-1);
    const openCount = new Int16Array(3 * g.n).fill(g.n);
    for (let u = 0; u < 3 * g.n; u++) openCount[u] = (g.unitCells[u] as number[]).length;
    return new LogicState(g, open, [], unitKing, openCount);
  }

  /**
   * Build the state a player has reached by placing `kings` (in order). Returns null when a
   * king sits on a cell an earlier king already closed, i.e. the placement is not rule-legal.
   */
  static fromKings(g: Geometry, kings: readonly number[]): LogicState | null {
    const s = LogicState.empty(g);
    for (const k of kings) if (!s.place(k)) return null;
    return s;
  }

  clone(): LogicState {
    return new LogicState(this.g, this.open.slice(), this.kings.slice(), this.unitKing.slice(), this.openCount.slice());
  }

  closeCell(cell: number): void {
    if (!this.open[cell]) return;
    this.open[cell] = 0;
    const b = cell * 3;
    const cu = this.g.cellUnit;
    this.openCount[cu[b] as number]!--;
    this.openCount[cu[b + 1] as number]!--;
    this.openCount[cu[b + 2] as number]!--;
  }

  /** Place a king and apply free propagation. Returns false if the cell is not open. */
  place(cell: number): boolean {
    if (!this.open[cell]) return false;
    const b = cell * 3;
    const cu = this.g.cellUnit;
    this.kings.push(cell);
    this.unitKing[cu[b] as number] = cell;
    this.unitKing[cu[b + 1] as number] = cell;
    this.unitKing[cu[b + 2] as number] = cell;
    this.closeCell(cell);
    for (const p of this.g.peerCells[cell] as number[]) this.closeCell(p);
    return true;
  }

  needy(unit: number): boolean {
    return (this.unitKing[unit] as number) < 0;
  }

  /** A unit that still needs a king but has no open cell, or -1. */
  deadUnit(): number {
    for (let u = 0; u < 3 * this.g.n; u++) {
      if ((this.unitKing[u] as number) < 0 && this.openCount[u] === 0) return u;
    }
    return -1;
  }

  isSolved(): boolean {
    return this.kings.length === this.g.n;
  }

  openCellsOf(unit: number): number[] {
    const out: number[] = [];
    for (const c of this.g.unitCells[unit] as number[]) if (this.open[c]) out.push(c);
    return out;
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Technique finders. Each returns deductions of exactly one level; firstOnly stops early.      */
/* ------------------------------------------------------------------------------------------ */

const popcount = (x: number): number => {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
};

function eachCombination(items: readonly number[], k: number, visit: (combo: number[]) => boolean): boolean {
  if (k > items.length) return false;
  const combo = new Array<number>(k);
  const rec = (start: number, depth: number): boolean => {
    if (depth === k) return visit(combo);
    for (let i = start; i <= items.length - (k - depth); i++) {
      combo[depth] = items[i] as number;
      if (rec(i + 1, depth + 1)) return true;
    }
    return false;
  };
  return rec(0, 0);
}

/** Level 1: a unit with exactly one open cell. */
export function findSingles(s: LogicState, firstOnly = false): Deduction[] {
  const g = s.g;
  const out: Deduction[] = [];
  const seen = new Set<number>();
  for (let u = 0; u < 3 * g.n; u++) {
    if (!s.needy(u) || s.openCount[u] !== 1) continue;
    const cell = s.openCellsOf(u)[0] as number;
    if (seen.has(cell)) continue;
    seen.add(cell);
    out.push({ tech: 'single', level: LEVEL.single, place: cell, eliminate: [], unit: g.unitRef(u) });
    if (firstOnly) return out;
  }
  return out;
}

/** Level 2: confinement of one unit to another, and one-step "a king here empties a unit". */
export function findBasic(s: LogicState, firstOnly = false): Deduction[] {
  const g = s.g;
  const n = g.n;
  const out: Deduction[] = [];
  for (let u = 0; u < 3 * n; u++) {
    if (!s.needy(u)) continue;
    const cellsU = s.openCellsOf(u);
    if (cellsU.length < 2) continue; // 0 = dead, 1 = single (handled at level 1)
    const first = cellsU[0] as number;

    // (a) the unit is squeezed into a single other unit
    let host = -1;
    if (u >= 2 * n) {
      const r0 = g.cellUnit[first * 3] as number;
      const c0 = g.cellUnit[first * 3 + 1] as number;
      if (cellsU.every((c) => g.cellUnit[c * 3] === r0)) host = r0;
      else if (cellsU.every((c) => g.cellUnit[c * 3 + 1] === c0)) host = c0;
    } else {
      const g0 = g.cellUnit[first * 3 + 2] as number;
      if (cellsU.every((c) => g.cellUnit[c * 3 + 2] === g0)) host = g0;
    }
    const covered = new Set<number>();
    if (host >= 0) {
      const elim: number[] = [];
      for (const x of g.unitCells[host] as number[]) {
        if (s.open[x] && !g.inUnit(x, u)) {
          elim.push(x);
          covered.add(x);
        }
      }
      if (elim.length) {
        out.push({
          tech: u >= 2 * n ? 'regionInLine' : 'lineInRegion',
          level: LEVEL.basic,
          place: -1,
          eliminate: elim,
          unit: g.unitRef(u),
          host: g.unitRef(host),
        });
        if (firstOnly) return out;
      }
    }

    // (b) cells whose king would take away every open cell of this unit
    const elimB: number[] = [];
    for (const x of g.peerCells[first] as number[]) {
      if (!s.open[x] || covered.has(x) || g.inUnit(x, u)) continue;
      let all = true;
      for (let i = 1; i < cellsU.length; i++) {
        if (!g.isPeer(x, cellsU[i] as number)) {
          all = false;
          break;
        }
      }
      if (all) elimB.push(x);
    }
    if (elimB.length) {
      out.push({ tech: 'blockAll', level: LEVEL.basic, place: -1, eliminate: elimB, unit: g.unitRef(u) });
      if (firstOnly) return out;
    }
  }
  return out;
}

/** Levels 3, 4, 6: k regions confined to k lines, or k lines confined to k regions. */
export function findSets(s: LogicState, k: number, firstOnly = false): Deduction[] {
  const g = s.g;
  const n = g.n;
  const level = setLevel(k);
  const regionRows = new Int32Array(n);
  const regionCols = new Int32Array(n);
  const rowRegions = new Int32Array(n);
  const colRegions = new Int32Array(n);
  for (let cell = 0; cell < g.cells; cell++) {
    if (!s.open[cell]) continue;
    const r = (cell / n) | 0;
    const c = cell % n;
    const gid = g.region[cell] as number;
    regionRows[gid] = (regionRows[gid] as number) | (1 << r);
    regionCols[gid] = (regionCols[gid] as number) | (1 << c);
    rowRegions[r] = (rowRegions[r] as number) | (1 << gid);
    colRegions[c] = (colRegions[c] as number) | (1 << gid);
  }
  const needyRegions: number[] = [];
  const needyRows: number[] = [];
  const needyCols: number[] = [];
  for (let i = 0; i < n; i++) {
    if (s.needy(2 * n + i)) needyRegions.push(i);
    if (s.needy(i)) needyRows.push(i);
    if (s.needy(n + i)) needyCols.push(i);
  }
  const bitList = (mask: number): number[] => {
    const list: number[] = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) list.push(i);
    return list;
  };
  const out: Deduction[] = [];

  // k regions whose open cells all lie in k rows (or k columns)
  for (const horizontal of [true, false]) {
    const confine = horizontal ? regionRows : regionCols;
    const stop = eachCombination(needyRegions, k, (combo) => {
      let union = 0;
      let chosen = 0;
      for (const gid of combo) {
        union |= confine[gid] as number;
        chosen |= 1 << gid;
      }
      if (popcount(union) !== k) return false;
      const elim: number[] = [];
      for (const line of bitList(union)) {
        for (const x of g.unitCells[horizontal ? line : n + line] as number[]) {
          if (s.open[x] && !(chosen & (1 << (g.region[x] as number)))) elim.push(x);
        }
      }
      if (!elim.length) return false;
      out.push({
        tech: 'regionSet',
        level,
        place: -1,
        eliminate: elim,
        k,
        units: combo.map((gid) => ({ kind: 'region' as const, index: gid })),
        others: bitList(union).map((i) => ({ kind: horizontal ? ('row' as const) : ('col' as const), index: i })),
      });
      return firstOnly;
    });
    if (stop) return out;
  }

  // k lines whose open cells all lie in k regions
  for (const horizontal of [true, false]) {
    const confine = horizontal ? rowRegions : colRegions;
    const lines = horizontal ? needyRows : needyCols;
    const stop = eachCombination(lines, k, (combo) => {
      let union = 0;
      let chosen = 0;
      for (const line of combo) {
        union |= confine[line] as number;
        chosen |= 1 << line;
      }
      if (popcount(union) !== k) return false;
      const elim: number[] = [];
      for (const gid of bitList(union)) {
        for (const x of g.unitCells[2 * n + gid] as number[]) {
          const line = horizontal ? ((x / n) | 0) : x % n;
          if (s.open[x] && !(chosen & (1 << line))) elim.push(x);
        }
      }
      if (!elim.length) return false;
      out.push({
        tech: 'lineSet',
        level,
        place: -1,
        eliminate: elim,
        k,
        units: combo.map((i) => ({ kind: horizontal ? ('row' as const) : ('col' as const), index: i })),
        others: bitList(union).map((gid) => ({ kind: 'region' as const, index: gid })),
      });
      return firstOnly;
    });
    if (stop) return out;
  }
  return out;
}

export function applyDeduction(s: LogicState, d: Deduction): void {
  if (d.place >= 0) s.place(d.place);
  else for (const cell of d.eliminate) s.closeCell(cell);
}

/** The lowest-level deduction among singles, basic eliminations and (optionally) 2-unit sets. */
function firstInnerDeduction(s: LogicState, innerMax: number): Deduction | null {
  const single = findSingles(s, true);
  if (single.length) return single[0] as Deduction;
  const basic = findBasic(s, true);
  if (basic.length) return basic[0] as Deduction;
  if (innerMax >= LEVEL.set2) {
    const set = findSets(s, 2, true);
    if (set.length) return set[0] as Deduction;
  }
  return null;
}

/** Run an assumption to a fixed point. `unit` is the unit that ended with no open cell, or -1. */
function propagateAssumption(s: LogicState, innerMax: number): { unit: number; steps: number } {
  let steps = 0;
  for (;;) {
    const dead = s.deadUnit();
    if (dead >= 0) return { unit: dead, steps };
    if (s.isSolved()) return { unit: -1, steps };
    const d = firstInnerDeduction(s, innerMax);
    if (!d) return { unit: -1, steps };
    applyDeduction(s, d);
    steps++;
  }
}

/** Levels 5 and 7: assume a king in a cell and look for a unit that runs out of room. */
export function findContradictions(s: LogicState, innerMax: number, firstOnly = false): Deduction[] {
  const g = s.g;
  const out: Deduction[] = [];
  const candidates: { cell: number; score: number }[] = [];
  for (let cell = 0; cell < g.cells; cell++) {
    if (!s.open[cell]) continue;
    const b = cell * 3;
    const score = Math.min(
      s.openCount[g.cellUnit[b] as number] as number,
      s.openCount[g.cellUnit[b + 1] as number] as number,
      s.openCount[g.cellUnit[b + 2] as number] as number,
    );
    candidates.push({ cell, score });
  }
  candidates.sort((a, b) => a.score - b.score || a.cell - b.cell);
  const level = innerMax >= LEVEL.set2 ? LEVEL.contra2 : LEVEL.contra1;
  for (const { cell } of candidates) {
    const t = s.clone();
    t.place(cell);
    const res = propagateAssumption(t, innerMax);
    if (res.unit >= 0) {
      out.push({
        tech: 'contradiction',
        level,
        place: -1,
        eliminate: [cell],
        emptied: g.unitRef(res.unit),
        depth: innerMax >= LEVEL.set2 ? 2 : 1,
        steps: res.steps,
      });
      if (firstOnly) return out;
    }
  }
  return out;
}

/**
 * Replay an assumption ("what if a king were in `cell`?") and record the consequences, so a
 * hint can explain the actual chain. Returns null if the assumption does not end in a unit
 * with no open cell under the allowed techniques.
 */
export function traceAssumption(
  s: LogicState,
  cell: number,
  innerMax: number,
): { chain: Deduction[]; emptied: UnitRef } | null {
  const t = s.clone();
  if (!t.place(cell)) return null;
  const chain: Deduction[] = [];
  for (;;) {
    const dead = t.deadUnit();
    if (dead >= 0) return { chain, emptied: t.g.unitRef(dead) };
    if (t.isSolved()) return null;
    const d = firstInnerDeduction(t, innerMax);
    if (!d) return null;
    chain.push(d);
    applyDeduction(t, d);
  }
}

export interface Rung {
  level: number;
  find: (s: LogicState, firstOnly: boolean) => Deduction[];
}

/** The ladder, easiest rung first. */
export const LADDER: readonly Rung[] = [
  { level: LEVEL.single, find: (s, f) => findSingles(s, f) },
  { level: LEVEL.basic, find: (s, f) => findBasic(s, f) },
  { level: LEVEL.set2, find: (s, f) => findSets(s, 2, f) },
  { level: LEVEL.set3, find: (s, f) => findSets(s, 3, f) },
  { level: LEVEL.contra1, find: (s, f) => findContradictions(s, LEVEL.basic, f) },
  { level: LEVEL.set4, find: (s, f) => findSets(s, 4, f) },
  { level: LEVEL.contra2, find: (s, f) => findContradictions(s, LEVEL.set2, f) },
];

/** First deduction at the lowest level that makes progress, or null when the ladder is stuck. */
export function nextDeduction(s: LogicState, maxLevel = MAX_LEVEL): Deduction | null {
  for (const rung of LADDER) {
    if (rung.level > maxLevel) break;
    const found = rung.find(s, true);
    if (found.length) return found[0] as Deduction;
  }
  return null;
}
