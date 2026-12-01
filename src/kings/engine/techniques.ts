/**
 * Technique finders. Each returns deductions of exactly one level; `firstOnly` stops at the
 * first one found.
 */
import { applyDeduction, LEVEL, setLevel, type Deduction } from './deduction';
import type { LogicState } from './logicState';
import type { UnitRef } from './unitGeometry';

const countSetBits = (bits: number): number => {
  let count = 0;
  while (bits) {
    bits &= bits - 1;
    count++;
  }
  return count;
};

/** Call `visit` with every `size`-element combination of `items`; stops early when it returns true. */
function eachCombination(items: readonly number[], size: number, visit: (combination: number[]) => boolean): boolean {
  if (size > items.length) return false;
  const combination = new Array<number>(size);
  const extend = (start: number, depth: number): boolean => {
    if (depth === size) return visit(combination);
    for (let i = start; i <= items.length - (size - depth); i++) {
      combination[depth] = items[i] as number;
      if (extend(i + 1, depth + 1)) return true;
    }
    return false;
  };
  return extend(0, 0);
}

/** Level 1: a unit with exactly one open cell. */
export function findSingles(state: LogicState, firstOnly = false): Deduction[] {
  const geometry = state.geometry;
  const found: Deduction[] = [];
  const seen = new Set<number>();
  for (let unit = 0; unit < 3 * geometry.size; unit++) {
    if (!state.needy(unit) || state.openCountOf[unit] !== 1) continue;
    const cell = state.openCellsOf(unit)[0] as number;
    if (seen.has(cell)) continue;
    seen.add(cell);
    found.push({ technique: 'single', level: LEVEL.single, kingCell: cell, eliminated: [], unit: geometry.unitRef(unit) });
    if (firstOnly) return found;
  }
  return found;
}

/** The other unit every open cell of `unit` lies in (a region inside one line, or a line inside one region), or -1. */
function hostUnitOf(state: LogicState, unit: number, openCells: readonly number[]): number {
  const geometry = state.geometry;
  const cellUnits = geometry.cellUnits;
  const first = openCells[0] as number;
  if (unit >= 2 * geometry.size) {
    const firstRow = cellUnits[first * 3] as number;
    const firstCol = cellUnits[first * 3 + 1] as number;
    if (openCells.every((cell) => cellUnits[cell * 3] === firstRow)) return firstRow;
    if (openCells.every((cell) => cellUnits[cell * 3 + 1] === firstCol)) return firstCol;
    return -1;
  }
  const firstRegion = cellUnits[first * 3 + 2] as number;
  return openCells.every((cell) => cellUnits[cell * 3 + 2] === firstRegion) ? firstRegion : -1;
}

/** Open cells (outside `unit`) a king on which would close every open cell of `unit`. */
function cellsThatBlockAll(state: LogicState, unit: number, openCells: readonly number[], skip: ReadonlySet<number>): number[] {
  const geometry = state.geometry;
  const blocking: number[] = [];
  for (const candidate of geometry.peerCells[openCells[0] as number] as number[]) {
    if (!state.open[candidate] || skip.has(candidate) || geometry.inUnit(candidate, unit)) continue;
    let attacksAll = true;
    for (let i = 1; i < openCells.length; i++) {
      if (!geometry.isPeer(candidate, openCells[i] as number)) {
        attacksAll = false;
        break;
      }
    }
    if (attacksAll) blocking.push(candidate);
  }
  return blocking;
}

/** Level 2: confinement of one unit to another, and one-step "a king here empties a unit". */
export function findBasic(state: LogicState, firstOnly = false): Deduction[] {
  const geometry = state.geometry;
  const size = geometry.size;
  const found: Deduction[] = [];
  for (let unit = 0; unit < 3 * size; unit++) {
    if (!state.needy(unit)) continue;
    const openCells = state.openCellsOf(unit);
    if (openCells.length < 2) continue; // 0 = dead, 1 = single (handled at level 1)

    // (a) the unit is squeezed into a single other unit
    const host = hostUnitOf(state, unit, openCells);
    const covered = new Set<number>();
    if (host >= 0) {
      const eliminated: number[] = [];
      for (const cell of geometry.unitCells[host] as number[]) {
        if (state.open[cell] && !geometry.inUnit(cell, unit)) {
          eliminated.push(cell);
          covered.add(cell);
        }
      }
      if (eliminated.length) {
        found.push({
          technique: unit >= 2 * size ? 'regionInLine' : 'lineInRegion',
          level: LEVEL.basic,
          kingCell: -1,
          eliminated,
          unit: geometry.unitRef(unit),
          host: geometry.unitRef(host),
        });
        if (firstOnly) return found;
      }
    }

    // (b) cells whose king would take away every open cell of this unit
    const blocking = cellsThatBlockAll(state, unit, openCells, covered);
    if (blocking.length) {
      found.push({ technique: 'blockAll', level: LEVEL.basic, kingCell: -1, eliminated: blocking, unit: geometry.unitRef(unit) });
      if (firstOnly) return found;
    }
  }
  return found;
}

/** Bit masks of where the open cells are: per region its rows and columns, per line its regions. */
interface OpenCellMasks {
  rowsOfRegion: Int32Array;
  colsOfRegion: Int32Array;
  regionsOfRow: Int32Array;
  regionsOfCol: Int32Array;
  needyRegions: number[];
  needyRows: number[];
  needyCols: number[];
}

function openCellMasks(state: LogicState): OpenCellMasks {
  const geometry = state.geometry;
  const size = geometry.size;
  const masks: OpenCellMasks = {
    rowsOfRegion: new Int32Array(size),
    colsOfRegion: new Int32Array(size),
    regionsOfRow: new Int32Array(size),
    regionsOfCol: new Int32Array(size),
    needyRegions: [],
    needyRows: [],
    needyCols: [],
  };
  for (let cell = 0; cell < geometry.cellCount; cell++) {
    if (!state.open[cell]) continue;
    const row = (cell / size) | 0;
    const col = cell % size;
    const region = geometry.regionOf[cell] as number;
    masks.rowsOfRegion[region] = (masks.rowsOfRegion[region] as number) | (1 << row);
    masks.colsOfRegion[region] = (masks.colsOfRegion[region] as number) | (1 << col);
    masks.regionsOfRow[row] = (masks.regionsOfRow[row] as number) | (1 << region);
    masks.regionsOfCol[col] = (masks.regionsOfCol[col] as number) | (1 << region);
  }
  for (let index = 0; index < size; index++) {
    if (state.needy(2 * size + index)) masks.needyRegions.push(index);
    if (state.needy(index)) masks.needyRows.push(index);
    if (state.needy(size + index)) masks.needyCols.push(index);
  }
  return masks;
}

function setBitIndices(mask: number, size: number): number[] {
  const indices: number[] = [];
  for (let index = 0; index < size; index++) if (mask & (1 << index)) indices.push(index);
  return indices;
}

const lineRef = (horizontal: boolean, index: number): UnitRef => ({ kind: horizontal ? 'row' : 'col', index });
const regionRef = (index: number): UnitRef => ({ kind: 'region', index });

/** `unitCount` regions whose open cells all lie in `unitCount` rows (or columns). Returns true when it stopped early. */
function findRegionSets(state: LogicState, unitCount: number, masks: OpenCellMasks, firstOnly: boolean, found: Deduction[]): boolean {
  const geometry = state.geometry;
  const size = geometry.size;
  const level = setLevel(unitCount);
  for (const horizontal of [true, false]) {
    const linesOfRegion = horizontal ? masks.rowsOfRegion : masks.colsOfRegion;
    const stopped = eachCombination(masks.needyRegions, unitCount, (regions) => {
      let lines = 0;
      let chosenRegions = 0;
      for (const region of regions) {
        lines |= linesOfRegion[region] as number;
        chosenRegions |= 1 << region;
      }
      if (countSetBits(lines) !== unitCount) return false;
      const eliminated: number[] = [];
      for (const line of setBitIndices(lines, size)) {
        for (const cell of geometry.unitCells[horizontal ? line : size + line] as number[]) {
          if (state.open[cell] && !(chosenRegions & (1 << (geometry.regionOf[cell] as number)))) eliminated.push(cell);
        }
      }
      if (!eliminated.length) return false;
      found.push({
        technique: 'regionSet',
        level,
        kingCell: -1,
        eliminated,
        unitCount,
        units: regions.map(regionRef),
        hostUnits: setBitIndices(lines, size).map((line) => lineRef(horizontal, line)),
      });
      return firstOnly;
    });
    if (stopped) return true;
  }
  return false;
}

/** `unitCount` rows (or columns) whose open cells all lie in `unitCount` regions. Returns true when it stopped early. */
function findLineSets(state: LogicState, unitCount: number, masks: OpenCellMasks, firstOnly: boolean, found: Deduction[]): boolean {
  const geometry = state.geometry;
  const size = geometry.size;
  const level = setLevel(unitCount);
  for (const horizontal of [true, false]) {
    const regionsOfLine = horizontal ? masks.regionsOfRow : masks.regionsOfCol;
    const needyLines = horizontal ? masks.needyRows : masks.needyCols;
    const stopped = eachCombination(needyLines, unitCount, (lines) => {
      let regions = 0;
      let chosenLines = 0;
      for (const line of lines) {
        regions |= regionsOfLine[line] as number;
        chosenLines |= 1 << line;
      }
      if (countSetBits(regions) !== unitCount) return false;
      const eliminated: number[] = [];
      for (const region of setBitIndices(regions, size)) {
        for (const cell of geometry.unitCells[2 * size + region] as number[]) {
          const line = horizontal ? ((cell / size) | 0) : cell % size;
          if (state.open[cell] && !(chosenLines & (1 << line))) eliminated.push(cell);
        }
      }
      if (!eliminated.length) return false;
      found.push({
        technique: 'lineSet',
        level,
        kingCell: -1,
        eliminated,
        unitCount,
        units: lines.map((line) => lineRef(horizontal, line)),
        hostUnits: setBitIndices(regions, size).map(regionRef),
      });
      return firstOnly;
    });
    if (stopped) return true;
  }
  return false;
}

/** Levels 3, 4, 6: `unitCount` regions confined to as many lines, or lines confined to as many regions. */
export function findSets(state: LogicState, unitCount: number, firstOnly = false): Deduction[] {
  const masks = openCellMasks(state);
  const found: Deduction[] = [];
  if (findRegionSets(state, unitCount, masks, firstOnly, found)) return found;
  findLineSets(state, unitCount, masks, firstOnly, found);
  return found;
}

/** The lowest-level deduction among singles, basic eliminations and (optionally) 2-unit sets. */
function firstInnerDeduction(state: LogicState, innerMax: number): Deduction | null {
  const single = findSingles(state, true);
  if (single.length) return single[0] as Deduction;
  const basic = findBasic(state, true);
  if (basic.length) return basic[0] as Deduction;
  if (innerMax >= LEVEL.set2) {
    const set = findSets(state, 2, true);
    if (set.length) return set[0] as Deduction;
  }
  return null;
}

/** Run an assumption to a fixed point. `unit` is the unit that ended with no open cell, or -1. */
function propagateAssumption(state: LogicState, innerMax: number): { unit: number; steps: number } {
  let steps = 0;
  for (;;) {
    const dead = state.deadUnit();
    if (dead >= 0) return { unit: dead, steps };
    if (state.isSolved()) return { unit: -1, steps };
    const deduction = firstInnerDeduction(state, innerMax);
    if (!deduction) return { unit: -1, steps };
    applyDeduction(state, deduction);
    steps++;
  }
}

/** Open cells ordered by how tight their tightest unit is, so likely contradictions are tried first. */
function assumptionCandidates(state: LogicState): number[] {
  const geometry = state.geometry;
  const candidates: { cell: number; tightness: number }[] = [];
  for (let cell = 0; cell < geometry.cellCount; cell++) {
    if (!state.open[cell]) continue;
    const base = cell * 3;
    const tightness = Math.min(
      state.openCountOf[geometry.cellUnits[base] as number] as number,
      state.openCountOf[geometry.cellUnits[base + 1] as number] as number,
      state.openCountOf[geometry.cellUnits[base + 2] as number] as number,
    );
    candidates.push({ cell, tightness });
  }
  candidates.sort((a, b) => a.tightness - b.tightness || a.cell - b.cell);
  return candidates.map((candidate) => candidate.cell);
}

/** Levels 5 and 7: assume a king in a cell and look for a unit that runs out of room. */
export function findContradictions(state: LogicState, innerMax: number, firstOnly = false): Deduction[] {
  const geometry = state.geometry;
  const found: Deduction[] = [];
  const level = innerMax >= LEVEL.set2 ? LEVEL.contra2 : LEVEL.contra1;
  for (const cell of assumptionCandidates(state)) {
    const assumed = state.clone();
    assumed.place(cell);
    const outcome = propagateAssumption(assumed, innerMax);
    if (outcome.unit >= 0) {
      found.push({
        technique: 'contradiction',
        level,
        kingCell: -1,
        eliminated: [cell],
        emptied: geometry.unitRef(outcome.unit),
        depth: innerMax >= LEVEL.set2 ? 2 : 1,
        steps: outcome.steps,
      });
      if (firstOnly) return found;
    }
  }
  return found;
}

/**
 * Replay an assumption ("what if a king were in `cell`?") and record the consequences, so a
 * hint can explain the actual chain. Returns null if the assumption does not end in a unit
 * with no open cell under the allowed techniques.
 */
export function traceAssumption(
  state: LogicState,
  cell: number,
  innerMax: number,
): { chain: Deduction[]; emptied: UnitRef } | null {
  const assumed = state.clone();
  if (!assumed.place(cell)) return null;
  const chain: Deduction[] = [];
  for (;;) {
    const dead = assumed.deadUnit();
    if (dead >= 0) return { chain, emptied: assumed.geometry.unitRef(dead) };
    if (assumed.isSolved()) return null;
    const deduction = firstInnerDeduction(assumed, innerMax);
    if (!deduction) return null;
    chain.push(deduction);
    applyDeduction(assumed, deduction);
  }
}
