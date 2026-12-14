var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { r as randomSeed, S as SeededRandom, a as Stopwatch, h as hapticTap, f as formatDuration, c as createStreakBanner, b as createDailyList, d as createPickerRow, e as buildSettingsScreen, g as createToggleRow, i as createTutorialScreen, w as webStorage } from "./tutorialScreen-b5SJaFna.js";
import { e as emptyStreak, i as isPlainObject, p as parseStreak, a as isIntegerInRange, b as isDateKey, s as shiftDate, d as dailyKey, c as dateKey, l as liveStreak, r as recordFullDay, f as dailySeed, g as registerThemeExtension, h as createElement, j as createSegmentedControl, I as ICONS, k as capitalize, m as formatDate, n as guardTapThrough, o as confirmSheet, q as openSheet, t as applyTheme, u as siteTheme } from "./index-h90EpGsI.js";
const cellOf = (size, row, col) => row * size + col;
const rowOf = (size, cell) => cell / size | 0;
const colOf = (size, cell) => cell % size;
function touching(size, cellA, cellB) {
  if (cellA === cellB) return false;
  const rowDistance = Math.abs(rowOf(size, cellA) - rowOf(size, cellB));
  const colDistance = Math.abs(colOf(size, cellA) - colOf(size, cellB));
  return rowDistance <= 1 && colDistance <= 1;
}
const orthCache = /* @__PURE__ */ new Map();
function orthNeighborTable(size) {
  let table = orthCache.get(size);
  if (!table) {
    table = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const list = [];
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
function findConflicts(size, regions, kings) {
  const rows = /* @__PURE__ */ new Map();
  const cols = /* @__PURE__ */ new Map();
  const regs = /* @__PURE__ */ new Map();
  const push = (groups, key, cell) => {
    const list = groups.get(key);
    if (list) list.push(cell);
    else groups.set(key, [cell]);
  };
  for (const king of kings) {
    push(rows, rowOf(size, king), king);
    push(cols, colOf(size, king), king);
    push(regs, regions[king], king);
  }
  const out = [];
  for (const [index, cells] of rows) if (cells.length > 1) out.push({ kind: "row", index, cells });
  for (const [index, cells] of cols) if (cells.length > 1) out.push({ kind: "col", index, cells });
  for (const [index, cells] of regs) if (cells.length > 1) out.push({ kind: "region", index, cells });
  for (let i = 0; i < kings.length; i++) {
    for (let j = i + 1; j < kings.length; j++) {
      const kingA = kings[i];
      const kingB = kings[j];
      if (touching(size, kingA, kingB)) out.push({ kind: "touch", index: -1, cells: [kingA, kingB] });
    }
  }
  return out;
}
function conflictingKings(conflicts) {
  const set = /* @__PURE__ */ new Set();
  for (const conflict of conflicts) for (const cell of conflict.cells) set.add(cell);
  return set;
}
function isSolved(size, regions, kings) {
  return kings.length === size && findConflicts(size, regions, kings).length === 0;
}
function solutionCells(size, solution) {
  return solution.map((col, row) => cellOf(size, row, col));
}
function regionSizes(size, regions) {
  const sizes = new Array(size).fill(0);
  for (let i = 0; i < size * size; i++) sizes[regions[i]]++;
  return sizes;
}
function regionsConnected(size, regions) {
  const table = orthNeighborTable(size);
  const seen = new Uint8Array(size * size);
  const found = new Uint8Array(size);
  for (let start = 0; start < size * size; start++) {
    if (seen[start]) continue;
    const id = regions[start];
    if (id < 0 || id >= size || found[id]) return false;
    found[id] = 1;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const current = stack.pop();
      for (const neighbour of table[current]) {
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
function regionAdjacency(size, regions) {
  const adjacency = Array.from({ length: size }, () => new Array(size).fill(false));
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const region = regions[row * size + col];
      if (col + 1 < size) {
        const rightRegion = regions[row * size + col + 1];
        if (region !== rightRegion) {
          adjacency[region][rightRegion] = true;
          adjacency[rightRegion][region] = true;
        }
      }
      if (row + 1 < size) {
        const belowRegion = regions[(row + 1) * size + col];
        if (region !== belowRegion) {
          adjacency[region][belowRegion] = true;
          adjacency[belowRegion][region] = true;
        }
      }
    }
  }
  return adjacency;
}
function canonicalLayoutKey(size, regions) {
  let best = "";
  for (let transform = 0; transform < 8; transform++) {
    const transformed = new Array(size * size);
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        let targetRow = row;
        let targetCol = col;
        if (transform & 4) [targetRow, targetCol] = [targetCol, targetRow];
        if (transform & 1) targetCol = size - 1 - targetCol;
        if (transform & 2) targetRow = size - 1 - targetRow;
        transformed[targetRow * size + targetCol] = regions[row * size + col];
      }
    }
    const firstSeenId = /* @__PURE__ */ new Map();
    let key = "";
    for (let i = 0; i < size * size; i++) {
      const original = transformed[i];
      let id = firstSeenId.get(original);
      if (id === void 0) {
        id = firstSeenId.size;
        firstSeenId.set(original, id);
      }
      key += String.fromCharCode(97 + id);
    }
    if (best === "" || key < best) best = key;
  }
  return `${size}:${best}`;
}
function hashKey(key) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
function listText(items) {
  const parts = items.map(String);
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
function unitName(unit, naming) {
  if (unit.kind === "row") return `row ${unit.index + 1}`;
  if (unit.kind === "col") return `column ${unit.index + 1}`;
  return `the ${naming.regionNames[unit.index]} region`;
}
function unitsName(units, naming) {
  const first = units[0];
  if (first.kind === "region") {
    const names = units.map((unit) => naming.regionNames[unit.index]);
    return `the ${listText(names)} region${units.length > 1 ? "s" : ""}`;
  }
  const word = first.kind === "row" ? "row" : "column";
  return `${word}${units.length > 1 ? "s" : ""} ${listText(units.map((unit) => unit.index + 1))}`;
}
function cellName(size, cell) {
  return `row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
}
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five"];
function cantHold(targetCount) {
  return targetCount === 1 ? "This cell can't hold a king." : "None of the highlighted cells can hold a king.";
}
function chainStep(deduction, naming) {
  switch (deduction.technique) {
    case "single":
      return `${unitName(deduction.unit, naming)} would be down to a single cell`;
    case "regionInLine":
      return `${unitName(deduction.unit, naming)} would be squeezed into ${unitName(deduction.host, naming)}`;
    case "lineInRegion":
      return `${unitName(deduction.unit, naming)} would have to use ${unitName(deduction.host, naming)}`;
    case "regionSet":
      return `${unitsName(deduction.units, naming)} would be squeezed into ${unitsName(deduction.hostUnits, naming)}`;
    case "lineSet":
      return `${unitsName(deduction.units, naming)} would have to use ${unitsName(deduction.hostUnits, naming)}`;
    case "blockAll":
      return `some cells would be ruled out because a king there would leave ${unitName(deduction.unit, naming)} with no spot`;
    default:
      return "more cells would be ruled out";
  }
}
function explainElimination(deduction, targetCount, naming, contradiction) {
  const verdict = cantHold(targetCount);
  switch (deduction.technique) {
    case "regionInLine": {
      const region = unitName(deduction.unit, naming);
      const line = unitName(deduction.host, naming);
      return `${cap(region)} can only put its king in ${line}, since every cell it can still use is there. No other region can have a king in ${line}. ${verdict}`;
    }
    case "lineInRegion": {
      const line = unitName(deduction.unit, naming);
      const region = unitName(deduction.host, naming);
      return `Every cell still open in ${line} is in ${region}, so ${line}'s king will be ${region}'s king too. ${cap(region)} can't have a king anywhere else. ${verdict}`;
    }
    case "blockAll": {
      const unit = unitName(deduction.unit, naming);
      const subject = targetCount === 1 ? "A king here" : "A king in any highlighted cell";
      return `${subject} would leave ${unit} with no spot: every cell it could still use shares a row, column or region with that king, or touches it. So ${targetCount === 1 ? "this cell" : "those cells"} can't hold a king.`;
    }
    case "regionSet": {
      const regions = unitsName(deduction.units, naming);
      const lines = unitsName(deduction.hostUnits, naming);
      const unitCount = deduction.unitCount;
      const all = unitCount === 2 ? "both" : `all ${NUMBER_WORDS[unitCount] ?? unitCount}`;
      return `${cap(regions)} can only place their kings in ${lines}. Between them they need ${all} of those ${deduction.hostUnits[0]?.kind === "row" ? "rows" : "columns"}, so no other region can have a king there. ${verdict}`;
    }
    case "lineSet": {
      const lines = unitsName(deduction.units, naming);
      const regions = unitsName(deduction.hostUnits, naming);
      const unitCount = deduction.unitCount;
      const all = unitCount === 2 ? "both" : `all ${NUMBER_WORDS[unitCount] ?? unitCount}`;
      return `${cap(lines)} can only place their kings in ${regions}. They use up ${all} of those regions' kings, so those regions have no king left for any other cell. ${verdict}`;
    }
    case "contradiction": {
      const emptied = contradiction?.emptied ?? deduction.emptied;
      const chain = contradiction?.chain ?? [];
      const what = targetCount === 1 ? "a king were placed here" : "a king were placed in one of the highlighted cells";
      const emptiedName = unitName(emptied, naming);
      if (chain.length === 0) {
        return `Suppose ${what}. ${cap(emptiedName)} would have no spot left for its king, which is impossible. ${verdict}`;
      }
      const shown = chain.slice(0, 2).map((step) => chainStep(step, naming));
      const more = chain.length > 2 ? ", and more steps like these would follow" : "";
      return `Suppose ${what}. ${cap(shown.join(", then "))}${more}. In the end, ${emptiedName} would have no spot left for its king, which is impossible. ${verdict}`;
    }
    default:
      return verdict;
  }
}
function explainPointer(unit, naming, cells = 2) {
  if (unit.kind === "region" && cells === 1) {
    return `${cap(unitName(unit, naming))} is a single cell, so a king has to go in it. Take another look at it.`;
  }
  return `${cap(unitName(unit, naming))} has only one cell left where a king can still go. Take another look at it.`;
}
function explainDeadEnd(unit, naming) {
  return `With the kings you've placed, ${unitName(unit, naming)} has no cell left where a king could go. At least one of your kings must be in the wrong place.`;
}
function explainTouch(size, kingA, kingB) {
  return `The kings at ${cellName(size, kingA)} and ${cellName(size, kingB)} touch each other. Kings can't touch, not even diagonally.`;
}
function explainTooMany(unit, count, naming) {
  return `${cap(unitName(unit, naming))} has ${count} kings, but it needs exactly one.`;
}
const LEVEL = { single: 1, basic: 2, set2: 3, set3: 4, contra1: 5, set4: 6, contra2: 7 };
const MAX_LEVEL = 7;
const LEVEL_WEIGHT = [0, 0, 0.15, 1, 2.5, 3.5, 4, 6];
function setLevel(unitCount) {
  return unitCount === 2 ? LEVEL.set2 : unitCount === 3 ? LEVEL.set3 : LEVEL.set4;
}
function applyDeduction(state, deduction) {
  if (deduction.kingCell >= 0) state.place(deduction.kingCell);
  else for (const cell of deduction.eliminated) state.closeCell(cell);
}
const countSetBits = (bits) => {
  let count = 0;
  while (bits) {
    bits &= bits - 1;
    count++;
  }
  return count;
};
function eachCombination(items, size, visit) {
  if (size > items.length) return false;
  const combination = new Array(size);
  const extend = (start, depth) => {
    if (depth === size) return visit(combination);
    for (let i = start; i <= items.length - (size - depth); i++) {
      combination[depth] = items[i];
      if (extend(i + 1, depth + 1)) return true;
    }
    return false;
  };
  return extend(0, 0);
}
function findSingles(state, firstOnly = false) {
  const geometry = state.geometry;
  const found = [];
  const seen = /* @__PURE__ */ new Set();
  for (let unit = 0; unit < 3 * geometry.size; unit++) {
    if (!state.needy(unit) || state.openCountOf[unit] !== 1) continue;
    const cell = state.openCellsOf(unit)[0];
    if (seen.has(cell)) continue;
    seen.add(cell);
    found.push({ technique: "single", level: LEVEL.single, kingCell: cell, eliminated: [], unit: geometry.unitRef(unit) });
    if (firstOnly) return found;
  }
  return found;
}
function hostUnitOf(state, unit, openCells) {
  const geometry = state.geometry;
  const cellUnits = geometry.cellUnits;
  const first = openCells[0];
  if (unit >= 2 * geometry.size) {
    const firstRow = cellUnits[first * 3];
    const firstCol = cellUnits[first * 3 + 1];
    if (openCells.every((cell) => cellUnits[cell * 3] === firstRow)) return firstRow;
    if (openCells.every((cell) => cellUnits[cell * 3 + 1] === firstCol)) return firstCol;
    return -1;
  }
  const firstRegion = cellUnits[first * 3 + 2];
  return openCells.every((cell) => cellUnits[cell * 3 + 2] === firstRegion) ? firstRegion : -1;
}
function cellsThatBlockAll(state, unit, openCells, skip) {
  const geometry = state.geometry;
  const blocking = [];
  for (const candidate of geometry.peerCells[openCells[0]]) {
    if (!state.open[candidate] || skip.has(candidate) || geometry.inUnit(candidate, unit)) continue;
    let attacksAll = true;
    for (let i = 1; i < openCells.length; i++) {
      if (!geometry.isPeer(candidate, openCells[i])) {
        attacksAll = false;
        break;
      }
    }
    if (attacksAll) blocking.push(candidate);
  }
  return blocking;
}
function findBasic(state, firstOnly = false) {
  const geometry = state.geometry;
  const size = geometry.size;
  const found = [];
  for (let unit = 0; unit < 3 * size; unit++) {
    if (!state.needy(unit)) continue;
    const openCells = state.openCellsOf(unit);
    if (openCells.length < 2) continue;
    const host = hostUnitOf(state, unit, openCells);
    const covered = /* @__PURE__ */ new Set();
    if (host >= 0) {
      const eliminated = [];
      for (const cell of geometry.unitCells[host]) {
        if (state.open[cell] && !geometry.inUnit(cell, unit)) {
          eliminated.push(cell);
          covered.add(cell);
        }
      }
      if (eliminated.length) {
        found.push({
          technique: unit >= 2 * size ? "regionInLine" : "lineInRegion",
          level: LEVEL.basic,
          kingCell: -1,
          eliminated,
          unit: geometry.unitRef(unit),
          host: geometry.unitRef(host)
        });
        if (firstOnly) return found;
      }
    }
    const blocking = cellsThatBlockAll(state, unit, openCells, covered);
    if (blocking.length) {
      found.push({ technique: "blockAll", level: LEVEL.basic, kingCell: -1, eliminated: blocking, unit: geometry.unitRef(unit) });
      if (firstOnly) return found;
    }
  }
  return found;
}
function openCellMasks(state) {
  const geometry = state.geometry;
  const size = geometry.size;
  const masks = {
    rowsOfRegion: new Int32Array(size),
    colsOfRegion: new Int32Array(size),
    regionsOfRow: new Int32Array(size),
    regionsOfCol: new Int32Array(size),
    needyRegions: [],
    needyRows: [],
    needyCols: []
  };
  for (let cell = 0; cell < geometry.cellCount; cell++) {
    if (!state.open[cell]) continue;
    const row = cell / size | 0;
    const col = cell % size;
    const region = geometry.regionOf[cell];
    masks.rowsOfRegion[region] = masks.rowsOfRegion[region] | 1 << row;
    masks.colsOfRegion[region] = masks.colsOfRegion[region] | 1 << col;
    masks.regionsOfRow[row] = masks.regionsOfRow[row] | 1 << region;
    masks.regionsOfCol[col] = masks.regionsOfCol[col] | 1 << region;
  }
  for (let index = 0; index < size; index++) {
    if (state.needy(2 * size + index)) masks.needyRegions.push(index);
    if (state.needy(index)) masks.needyRows.push(index);
    if (state.needy(size + index)) masks.needyCols.push(index);
  }
  return masks;
}
function setBitIndices(mask, size) {
  const indices = [];
  for (let index = 0; index < size; index++) if (mask & 1 << index) indices.push(index);
  return indices;
}
const lineRef = (horizontal, index) => ({ kind: horizontal ? "row" : "col", index });
const regionRef = (index) => ({ kind: "region", index });
function findRegionSets(state, unitCount, masks, firstOnly, found) {
  const geometry = state.geometry;
  const size = geometry.size;
  const level = setLevel(unitCount);
  for (const horizontal of [true, false]) {
    const linesOfRegion = horizontal ? masks.rowsOfRegion : masks.colsOfRegion;
    const stopped = eachCombination(masks.needyRegions, unitCount, (regions) => {
      let lines = 0;
      let chosenRegions = 0;
      for (const region of regions) {
        lines |= linesOfRegion[region];
        chosenRegions |= 1 << region;
      }
      if (countSetBits(lines) !== unitCount) return false;
      const eliminated = [];
      for (const line of setBitIndices(lines, size)) {
        for (const cell of geometry.unitCells[horizontal ? line : size + line]) {
          if (state.open[cell] && !(chosenRegions & 1 << geometry.regionOf[cell])) eliminated.push(cell);
        }
      }
      if (!eliminated.length) return false;
      found.push({
        technique: "regionSet",
        level,
        kingCell: -1,
        eliminated,
        unitCount,
        units: regions.map(regionRef),
        hostUnits: setBitIndices(lines, size).map((line) => lineRef(horizontal, line))
      });
      return firstOnly;
    });
    if (stopped) return true;
  }
  return false;
}
function findLineSets(state, unitCount, masks, firstOnly, found) {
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
        regions |= regionsOfLine[line];
        chosenLines |= 1 << line;
      }
      if (countSetBits(regions) !== unitCount) return false;
      const eliminated = [];
      for (const region of setBitIndices(regions, size)) {
        for (const cell of geometry.unitCells[2 * size + region]) {
          const line = horizontal ? cell / size | 0 : cell % size;
          if (state.open[cell] && !(chosenLines & 1 << line)) eliminated.push(cell);
        }
      }
      if (!eliminated.length) return false;
      found.push({
        technique: "lineSet",
        level,
        kingCell: -1,
        eliminated,
        unitCount,
        units: lines.map((line) => lineRef(horizontal, line)),
        hostUnits: setBitIndices(regions, size).map(regionRef)
      });
      return firstOnly;
    });
    if (stopped) return true;
  }
  return false;
}
function findSets(state, unitCount, firstOnly = false) {
  const masks = openCellMasks(state);
  const found = [];
  if (findRegionSets(state, unitCount, masks, firstOnly, found)) return found;
  findLineSets(state, unitCount, masks, firstOnly, found);
  return found;
}
function firstInnerDeduction(state, innerMax) {
  const single = findSingles(state, true);
  if (single.length) return single[0];
  const basic = findBasic(state, true);
  if (basic.length) return basic[0];
  if (innerMax >= LEVEL.set2) {
    const set = findSets(state, 2, true);
    if (set.length) return set[0];
  }
  return null;
}
function propagateAssumption(state, innerMax) {
  let steps = 0;
  for (; ; ) {
    const dead = state.deadUnit();
    if (dead >= 0) return { unit: dead, steps };
    if (state.isSolved()) return { unit: -1, steps };
    const deduction = firstInnerDeduction(state, innerMax);
    if (!deduction) return { unit: -1, steps };
    applyDeduction(state, deduction);
    steps++;
  }
}
function assumptionCandidates(state) {
  const geometry = state.geometry;
  const candidates = [];
  for (let cell = 0; cell < geometry.cellCount; cell++) {
    if (!state.open[cell]) continue;
    const base = cell * 3;
    const tightness = Math.min(
      state.openCountOf[geometry.cellUnits[base]],
      state.openCountOf[geometry.cellUnits[base + 1]],
      state.openCountOf[geometry.cellUnits[base + 2]]
    );
    candidates.push({ cell, tightness });
  }
  candidates.sort((a, b) => a.tightness - b.tightness || a.cell - b.cell);
  return candidates.map((candidate) => candidate.cell);
}
function findContradictions(state, innerMax, firstOnly = false) {
  const geometry = state.geometry;
  const found = [];
  const level = innerMax >= LEVEL.set2 ? LEVEL.contra2 : LEVEL.contra1;
  for (const cell of assumptionCandidates(state)) {
    const assumed = state.clone();
    assumed.place(cell);
    const outcome = propagateAssumption(assumed, innerMax);
    if (outcome.unit >= 0) {
      found.push({
        technique: "contradiction",
        level,
        kingCell: -1,
        eliminated: [cell],
        emptied: geometry.unitRef(outcome.unit),
        depth: innerMax >= LEVEL.set2 ? 2 : 1,
        steps: outcome.steps
      });
      if (firstOnly) return found;
    }
  }
  return found;
}
function traceAssumption(state, cell, innerMax) {
  const assumed = state.clone();
  if (!assumed.place(cell)) return null;
  const chain = [];
  for (; ; ) {
    const dead = assumed.deadUnit();
    if (dead >= 0) return { chain, emptied: assumed.geometry.unitRef(dead) };
    if (assumed.isSolved()) return null;
    const deduction = firstInnerDeduction(assumed, innerMax);
    if (!deduction) return null;
    chain.push(deduction);
    applyDeduction(assumed, deduction);
  }
}
const LADDER = [
  { level: LEVEL.single, find: (state, firstOnly) => findSingles(state, firstOnly) },
  { level: LEVEL.basic, find: (state, firstOnly) => findBasic(state, firstOnly) },
  { level: LEVEL.set2, find: (state, firstOnly) => findSets(state, 2, firstOnly) },
  { level: LEVEL.set3, find: (state, firstOnly) => findSets(state, 3, firstOnly) },
  { level: LEVEL.contra1, find: (state, firstOnly) => findContradictions(state, LEVEL.basic, firstOnly) },
  { level: LEVEL.set4, find: (state, firstOnly) => findSets(state, 4, firstOnly) },
  { level: LEVEL.contra2, find: (state, firstOnly) => findContradictions(state, LEVEL.set2, firstOnly) }
];
function nextDeduction(state, maxLevel = MAX_LEVEL) {
  for (const rung of LADDER) {
    if (rung.level > maxLevel) break;
    const found = rung.find(state, true);
    if (found.length) return found[0];
  }
  return null;
}
const TECHNIQUE_ORDER = {
  regionInLine: 0,
  lineInRegion: 1,
  blockAll: 2,
  regionSet: 0,
  lineSet: 1,
  contradiction: 0,
  single: 0
};
const ORDER_BAND = 1e3;
function unitLoad(position, ref) {
  const id = position.geometry.unitId(ref);
  const total = position.geometry.unitCells[id].length;
  const open = position.openCountOf[id];
  return open + 0.5 * (total - open);
}
function deductionEffort(position, deduction) {
  let load;
  if (deduction.technique === "regionSet" || deduction.technique === "lineSet") {
    load = deduction.units.reduce((sum, unit) => sum + unitLoad(position, unit), 0);
  } else if (deduction.technique === "contradiction") {
    load = deduction.steps ?? 0;
  } else {
    load = deduction.unit ? unitLoad(position, deduction.unit) : 0;
  }
  return (TECHNIQUE_ORDER[deduction.technique] ?? 0) * ORDER_BAND + load;
}
function candidatesOf(position, found, marked) {
  const candidates = [];
  for (const deduction of found) {
    const targets = deduction.eliminated.filter((cell) => !marked.has(cell));
    if (targets.length === 0) continue;
    const after = position.clone();
    applyDeduction(after, deduction);
    candidates.push({ deduction, targets, effort: deductionEffort(position, deduction), unlocks: findSingles(after, true).length > 0 });
  }
  return candidates;
}
const byObviousness = (a, b) => a.effort - b.effort || Number(b.unlocks) - Number(a.unlocks) || b.targets.length - a.targets.length || a.targets[0] - b.targets[0];
function applyMarkedDeductions(position, found, marked, known) {
  let folded = false;
  for (const deduction of found) {
    if (deduction.eliminated.every((cell) => marked.has(cell))) {
      applyDeduction(position, deduction);
      known.push(...deduction.eliminated);
      folded = true;
    }
  }
  return folded;
}
function foldMarked(position, rungs, marked, known) {
  for (const rung of rungs) {
    if (applyMarkedDeductions(position, rung.find(position, false), marked, known)) return true;
  }
  return false;
}
function forcedKing(position) {
  const geometry = position.geometry;
  const size = geometry.size;
  let best = null;
  for (let unit = 0; unit < 3 * size; unit++) {
    if (!position.needy(unit) || position.openCountOf[unit] !== 1) continue;
    const unitSize = geometry.unitCells[unit].length;
    const rank = unit >= 2 * size ? 0 : unit < size ? 1 : 2;
    if (best && (unitSize > best.unitSize || unitSize === best.unitSize && rank >= best.rank)) continue;
    const cell = position.openCellsOf(unit)[0];
    best = {
      deduction: { technique: "single", level: LEVEL.single, kingCell: cell, eliminated: [], unit: geometry.unitRef(unit) },
      unitSize,
      rank
    };
  }
  return best ? best.deduction : null;
}
const MAX_FOLD_ROUNDS = 5e3;
function chooseStep(position, marked, wrong, known) {
  const rungs = LADDER.filter((rung) => rung.level !== LEVEL.single);
  const easyRungs = rungs.filter((rung) => rung.level <= LEVEL.set2);
  const hardRungs = rungs.filter((rung) => rung.level > LEVEL.set2);
  const hitsWrong = (candidate) => candidate.targets.some((cell) => wrong.has(cell));
  for (let round = 0; round < MAX_FOLD_ROUNDS; round++) {
    if (foldMarked(position, easyRungs, marked, known)) continue;
    const easyNews = easyRungs.map((rung) => candidatesOf(position, rung.find(position, false), marked));
    for (const candidates of easyNews) {
      const showsMistake = candidates.filter(hitsWrong).sort(byObviousness);
      if (showsMistake.length > 0) return { kind: "elimination", candidate: showsMistake[0] };
    }
    const forced = forcedKing(position);
    if (forced) return { kind: "pointer", deduction: forced };
    for (const candidates of easyNews) {
      if (candidates.length > 0) return { kind: "elimination", candidate: candidates.sort(byObviousness)[0] };
    }
    let folded = false;
    for (const rung of hardRungs) {
      const found = rung.find(position, false);
      if (found.length === 0) continue;
      folded = applyMarkedDeductions(position, found, marked, known);
      if (folded) break;
      const candidates = candidatesOf(position, found, marked);
      const showsMistake = candidates.filter(hitsWrong);
      return { kind: "elimination", candidate: (showsMistake.length > 0 ? showsMistake : candidates).sort(byObviousness)[0] };
    }
    if (!folded) return null;
  }
  return null;
}
class LogicState {
  constructor(geometry, open, kings, kingOfUnit, openCountOf) {
    __publicField(this, "geometry");
    /** 1 while a king could still go in the cell. */
    __publicField(this, "open");
    __publicField(this, "kings");
    /** Per unit: the king cell that satisfies it, or -1 while it still needs one. */
    __publicField(this, "kingOfUnit");
    /** Per unit: number of open cells. */
    __publicField(this, "openCountOf");
    this.geometry = geometry;
    this.open = open;
    this.kings = kings;
    this.kingOfUnit = kingOfUnit;
    this.openCountOf = openCountOf;
  }
  static empty(geometry) {
    const unitCount = 3 * geometry.size;
    const open = new Uint8Array(geometry.cellCount).fill(1);
    const kingOfUnit = new Int16Array(unitCount).fill(-1);
    const openCountOf = new Int16Array(unitCount).fill(geometry.size);
    for (let unit = 0; unit < unitCount; unit++) openCountOf[unit] = geometry.unitCells[unit].length;
    return new LogicState(geometry, open, [], kingOfUnit, openCountOf);
  }
  /**
   * Build the state a player has reached by placing `kings` (in order). Returns null when a
   * king sits on a cell an earlier king already closed, i.e. the placement is not rule-legal.
   */
  static fromKings(geometry, kings) {
    const state = LogicState.empty(geometry);
    for (const king of kings) if (!state.place(king)) return null;
    return state;
  }
  clone() {
    return new LogicState(this.geometry, this.open.slice(), this.kings.slice(), this.kingOfUnit.slice(), this.openCountOf.slice());
  }
  closeCell(cell) {
    if (!this.open[cell]) return;
    this.open[cell] = 0;
    const base = cell * 3;
    const cellUnits = this.geometry.cellUnits;
    this.openCountOf[cellUnits[base]]--;
    this.openCountOf[cellUnits[base + 1]]--;
    this.openCountOf[cellUnits[base + 2]]--;
  }
  /** Place a king and apply free propagation. Returns false if the cell is not open. */
  place(cell) {
    if (!this.open[cell]) return false;
    const base = cell * 3;
    const cellUnits = this.geometry.cellUnits;
    this.kings.push(cell);
    this.kingOfUnit[cellUnits[base]] = cell;
    this.kingOfUnit[cellUnits[base + 1]] = cell;
    this.kingOfUnit[cellUnits[base + 2]] = cell;
    this.closeCell(cell);
    for (const peer of this.geometry.peerCells[cell]) this.closeCell(peer);
    return true;
  }
  /** True while the unit still needs a king. */
  needy(unit) {
    return this.kingOfUnit[unit] < 0;
  }
  /** A unit that still needs a king but has no open cell, or -1. */
  deadUnit() {
    for (let unit = 0; unit < 3 * this.geometry.size; unit++) {
      if (this.kingOfUnit[unit] < 0 && this.openCountOf[unit] === 0) return unit;
    }
    return -1;
  }
  isSolved() {
    return this.kings.length === this.geometry.size;
  }
  openCellsOf(unit) {
    const openCells = [];
    for (const cell of this.geometry.unitCells[unit]) if (this.open[cell]) openCells.push(cell);
    return openCells;
  }
}
const UNITS_PER_CELL = 3;
const BITS_PER_WORD = 32;
class Geometry {
  constructor(size, regions) {
    __publicField(this, "size");
    __publicField(this, "cellCount");
    /** Number of 32-bit words needed to hold one bit per cell. */
    __publicField(this, "wordsPerCell");
    __publicField(this, "regionOf");
    /** The cells of every unit, indexed by unit id. */
    __publicField(this, "unitCells");
    /** Cells attacked by a king on each cell (row, column, region and 8 neighbours, excluding itself). */
    __publicField(this, "peerCells");
    /** peerCells as a bit set: wordsPerCell words per cell. */
    __publicField(this, "peerMask");
    /** For each cell: [rowUnit, colUnit, regionUnit]. */
    __publicField(this, "cellUnits");
    this.size = size;
    this.cellCount = size * size;
    this.wordsPerCell = this.cellCount + BITS_PER_WORD - 1 >>> 5;
    this.regionOf = Uint8Array.from(regions);
    this.unitCells = Array.from({ length: UNITS_PER_CELL * size }, () => []);
    this.cellUnits = new Uint8Array(this.cellCount * UNITS_PER_CELL);
    this.indexUnits();
    this.peerCells = [];
    this.peerMask = new Uint32Array(this.cellCount * this.wordsPerCell);
    this.indexPeers();
  }
  indexUnits() {
    const size = this.size;
    for (let cell = 0; cell < this.cellCount; cell++) {
      const row = cell / size | 0;
      const col = cell % size;
      const unitIds = [row, size + col, 2 * size + this.regionOf[cell]];
      for (let slot = 0; slot < UNITS_PER_CELL; slot++) {
        this.unitCells[unitIds[slot]].push(cell);
        this.cellUnits[cell * UNITS_PER_CELL + slot] = unitIds[slot];
      }
    }
  }
  indexPeers() {
    const size = this.size;
    for (let cell = 0; cell < this.cellCount; cell++) {
      const attacked = /* @__PURE__ */ new Set();
      for (let slot = 0; slot < UNITS_PER_CELL; slot++) {
        for (const other of this.unitCells[this.cellUnits[cell * UNITS_PER_CELL + slot]]) attacked.add(other);
      }
      const row = cell / size | 0;
      const col = cell % size;
      for (let rowStep = -1; rowStep <= 1; rowStep++) {
        for (let colStep = -1; colStep <= 1; colStep++) {
          const neighbourRow = row + rowStep;
          const neighbourCol = col + colStep;
          if (neighbourRow >= 0 && neighbourRow < size && neighbourCol >= 0 && neighbourCol < size) {
            attacked.add(neighbourRow * size + neighbourCol);
          }
        }
      }
      attacked.delete(cell);
      const peers = Array.from(attacked).sort((a, b) => a - b);
      this.peerCells.push(peers);
      for (const peer of peers) {
        const wordIndex = cell * this.wordsPerCell + (peer >>> 5);
        this.peerMask[wordIndex] = this.peerMask[wordIndex] | 1 << (peer & 31);
      }
    }
  }
  unitRef(unit) {
    const size = this.size;
    if (unit < size) return { kind: "row", index: unit };
    if (unit < 2 * size) return { kind: "col", index: unit - size };
    return { kind: "region", index: unit - 2 * size };
  }
  unitId(ref) {
    return ref.kind === "row" ? ref.index : ref.kind === "col" ? this.size + ref.index : 2 * this.size + ref.index;
  }
  /** Is `target` attacked by a king on `kingCell`? */
  isPeer(kingCell, target) {
    return (this.peerMask[kingCell * this.wordsPerCell + (target >>> 5)] >>> (target & 31) & 1) === 1;
  }
  inUnit(cell, unit) {
    const base = cell * UNITS_PER_CELL;
    return this.cellUnits[base] === unit || this.cellUnits[base + 1] === unit || this.cellUnits[base + 2] === unit;
  }
}
function cellsOf(geometry, refs) {
  const cells = /* @__PURE__ */ new Set();
  for (const ref of refs) for (const cell of geometry.unitCells[geometry.unitId(ref)]) cells.add(cell);
  return Array.from(cells).sort((a, b) => a - b);
}
function relatedUnits(deduction) {
  switch (deduction.technique) {
    case "regionInLine":
    case "lineInRegion":
      return [deduction.unit, deduction.host];
    case "regionSet":
    case "lineSet":
      return [...deduction.units, ...deduction.hostUnits];
    case "contradiction":
      return [deduction.emptied];
    default:
      return deduction.unit ? [deduction.unit] : [];
  }
}
const CONFLICT_ORDER = { touch: 0, region: 1, row: 2, col: 3 };
function conflictHint(input, conflicts, geometry, naming) {
  const first = conflicts.slice().sort((a, b) => CONFLICT_ORDER[a.kind] - CONFLICT_ORDER[b.kind])[0];
  if (first.kind === "touch") {
    const [kingA, kingB] = first.cells;
    return { kind: "conflict", text: explainTouch(input.n, kingA, kingB), targets: [kingA, kingB], related: [], offTrack: true };
  }
  const ref = { kind: first.kind, index: first.index };
  return {
    kind: "conflict",
    text: explainTooMany(ref, first.cells.length, naming),
    targets: first.cells.slice(),
    related: cellsOf(geometry, [ref]),
    offTrack: true
  };
}
function deadEndHint(input, deadUnit, geometry, naming) {
  const unit = geometry.unitRef(deadUnit);
  const cells = geometry.unitCells[deadUnit];
  const culprits = input.kings.filter((king) => cells.some((cell) => cell === king || geometry.isPeer(king, cell)));
  return {
    kind: "deadEnd",
    text: explainDeadEnd(unit, naming),
    targets: culprits,
    related: cellsOf(geometry, [unit]),
    offTrack: true
  };
}
const OFF_TRACK_NOTE = " Also, at least one king you've placed is not part of the solution.";
function eliminationHint(context, candidate) {
  const { deduction, targets } = candidate;
  let trace;
  if (deduction.technique === "contradiction") {
    const innerMax = deduction.depth >= 2 ? LEVEL.set2 : LEVEL.basic;
    trace = traceAssumption(context.trusted, targets[0], innerMax) ?? void 0;
  }
  const hitsWrong = targets.filter((cell) => context.wrong.has(cell));
  let text = explainElimination(deduction, targets.length, context.names, trace);
  if (hitsWrong.length > 0) {
    text = `One of the kings you placed (${cellName(context.input.n, hitsWrong[0])}) can't be right. ${text}`;
  } else if (context.offTrack) {
    text += OFF_TRACK_NOTE;
  }
  return {
    kind: "elimination",
    text,
    targets,
    related: cellsOf(context.geometry, relatedUnits(deduction)),
    offTrack: context.offTrack,
    deduction: context.debug ? deduction : void 0,
    trace: context.debug ? trace : void 0,
    known: context.debug ? context.known : void 0
  };
}
function pointerHint(context, deduction) {
  const unit = deduction.unit;
  const unitSize = context.geometry.unitCells[context.geometry.unitId(unit)].length;
  return {
    kind: "pointer",
    text: explainPointer(unit, context.names, unitSize) + (context.offTrack ? OFF_TRACK_NOTE : ""),
    targets: [],
    related: cellsOf(context.geometry, [unit]),
    offTrack: context.offTrack,
    deduction: context.debug ? deduction : void 0,
    known: context.debug ? context.known : void 0
  };
}
function logicalHint(input, regionNames, debug = false) {
  const { n: size, regions, solution } = input;
  const naming = { size, regionNames };
  const geometry = new Geometry(size, regions);
  const conflicts = findConflicts(size, regions, input.kings);
  if (conflicts.length > 0) return conflictHint(input, conflicts, geometry, naming);
  if (input.kings.length === size) {
    return { kind: "complete", text: "Every king is placed and nothing conflicts. The puzzle is solved.", targets: [], related: [], offTrack: false };
  }
  const deadUnit = LogicState.fromKings(geometry, input.kings).deadUnit();
  if (deadUnit >= 0) return deadEndHint(input, deadUnit, geometry, naming);
  const isRight = (king) => solution[rowOf(size, king)] === colOf(size, king);
  const wrongKings = input.kings.filter((king) => !isRight(king));
  const context = {
    input,
    geometry,
    names: naming,
    trusted: LogicState.fromKings(geometry, input.kings.filter(isRight)),
    wrong: new Set(wrongKings),
    offTrack: wrongKings.length > 0,
    known: [],
    debug
  };
  const step = chooseStep(context.trusted, new Set(input.marks), context.wrong, context.known);
  if (step && step.kind === "elimination") return eliminationHint(context, step.candidate);
  if (step && step.kind === "pointer") return pointerHint(context, step.deduction);
  return {
    kind: "stuck",
    text: "I can't find a simple deduction from this position." + (context.offTrack ? OFF_TRACK_NOTE : ""),
    targets: [],
    related: [],
    offTrack: context.offTrack
  };
}
function easyClosure(state) {
  for (; ; ) {
    if (state.isSolved() || state.deadUnit() >= 0) return;
    const deduction = nextDeduction(state, LEVEL.basic);
    if (!deduction) return;
    applyDeduction(state, deduction);
  }
}
const countOpenCells = (state) => {
  let count = 0;
  for (let i = 0; i < state.open.length; i++) count += state.open[i];
  return count;
};
function chooseReveal(input, random) {
  const { n: size, regions, solution, kings } = input;
  const onBoard = new Set(kings);
  const candidates = solutionCells(size, solution).filter((cell) => !onBoard.has(cell));
  if (candidates.length === 0) return null;
  const geometry = new Geometry(size, regions);
  const isRight = (king) => solution[rowOf(size, king)] === colOf(size, king);
  const wrongKings = kings.filter((king) => !isRight(king));
  const base = LogicState.fromKings(geometry, kings.filter(isRight));
  const baseClosure = base.clone();
  easyClosure(baseClosure);
  const baseKings = baseClosure.kings.length;
  const baseOpen = countOpenCells(base);
  const scored = candidates.map((cell) => {
    const remove = wrongKings.filter(
      (wrongKing) => rowOf(size, wrongKing) === rowOf(size, cell) || colOf(size, wrongKing) === colOf(size, cell) || regions[wrongKing] === regions[cell] || touching(size, wrongKing, cell)
    );
    const placed = base.clone();
    placed.place(cell);
    const closed = baseOpen - countOpenCells(placed);
    easyClosure(placed);
    return { cell, remove, gain: placed.kings.length - baseKings, closed, tie: cell };
  });
  scored.sort(
    (a, b) => a.remove.length - b.remove.length || b.gain - a.gain || b.closed - a.closed || a.tie - b.tie
  );
  const best = scored[0];
  return { cell: best.cell, remove: best.remove, gain: best.gain };
}
const DIFFICULTIES = ["easy", "medium", "hard", "expert"];
const MIN_SIZE = 5;
const MAX_SIZE = 15;
function runLadder(geometry, options = {}) {
  const state = LogicState.empty(geometry);
  const counts = new Array(MAX_LEVEL + 1).fill(0);
  const trace = options.keepTrace ? [] : void 0;
  const limit = options.maxLevel ?? MAX_LEVEL;
  let maxLevel = 0;
  let score = 0;
  let steps = 0;
  while (!state.isSolved() && state.deadUnit() < 0) {
    const deduction = nextDeduction(state, limit);
    if (!deduction) break;
    counts[deduction.level] = counts[deduction.level] + 1;
    if (deduction.level > maxLevel) maxLevel = deduction.level;
    score += LEVEL_WEIGHT[deduction.level];
    if (deduction.technique === "contradiction") score += CHAIN_STEP_WEIGHT * (deduction.steps ?? 0);
    if (deduction.level >= LEVEL.basic) steps++;
    trace?.push(deduction);
    applyDeduction(state, deduction);
  }
  return { solved: state.isSolved(), kings: state.kings.slice(), counts, maxLevel, score, steps, trace };
}
const CHAIN_STEP_WEIGHT = 0.25;
const TIER_RULES = {
  /** Medium puzzles need 2-unit sets only, and few of them (score below this). */
  mediumMaxScore: 3.5,
  /** Hard puzzles that need 3-unit sets or assumption chains stay below this score. */
  hardMaxScore: 8
};
function tierOf(result) {
  if (!result.solved) return null;
  const hardest = result.maxLevel;
  if (hardest <= LEVEL.basic) return "easy";
  if (hardest === LEVEL.set2) return result.score < TIER_RULES.mediumMaxScore ? "medium" : "hard";
  return result.score < TIER_RULES.hardMaxScore ? "hard" : "expert";
}
function summarize(result) {
  return { maxLevel: result.maxLevel, score: Math.round(result.score * 100) / 100, steps: result.steps };
}
function randomKingPlacement(size, random) {
  const columns = Array.from({ length: size }, (_, i) => i);
  for (; ; ) {
    random.shuffle(columns);
    let noneTouch = true;
    for (let row = 0; row + 1 < size; row++) {
      if (Math.abs(columns[row] - columns[row + 1]) < 2) {
        noneTouch = false;
        break;
      }
    }
    if (noneTouch) return columns.slice();
  }
}
const DEFAULT_STYLE = { snake: [0, 0.8], spread: [0.3, 0.9] };
function styleFor(size) {
  const strength = Math.max(0, Math.min(1, (size - 12) / 3));
  return { snake: DEFAULT_STYLE.snake, spread: [0.3 + 0.7 * strength, 0.9 + 0.8 * strength] };
}
function regionQuotas(size, random, minSize, style) {
  const total = size * size;
  const spread = random.nextFloatBetween(style.spread[0], style.spread[1]);
  const weights = Array.from({ length: size }, () => Math.exp(random.nextFloatBetween(-spread, spread) * 2));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const spare = total - size * minSize;
  const quotas = weights.map((weight) => minSize + Math.floor(spare * weight / weightSum));
  for (let deficit = total - quotas.reduce((a, b) => a + b, 0); deficit > 0; deficit--) {
    const region = random.nextInt(size);
    quotas[region] = quotas[region] + 1;
  }
  return quotas;
}
function pickGrowingRegion(growWeight, totalWeight, random) {
  const size = growWeight.length;
  if (totalWeight > 0) {
    let region = -1;
    let roll = random.nextFloat() * totalWeight;
    for (let candidate = 0; candidate < size; candidate++) {
      const weight = growWeight[candidate];
      if (weight <= 0) continue;
      roll -= weight;
      if (roll <= 0 || region === -1) region = candidate;
      if (roll <= 0) break;
    }
    return region;
  }
  const growable = [];
  for (let candidate = 0; candidate < size; candidate++) if (growWeight[candidate] >= 0) growable.push(candidate);
  return random.pickOne(growable);
}
function growRegions(size, kingColumns, random, minSize, style = DEFAULT_STYLE) {
  const total = size * size;
  const neighbours = orthNeighborTable(size);
  const regions = new Array(total).fill(-1);
  const regionSizes2 = new Array(size).fill(0);
  const frontier = Array.from({ length: size }, () => /* @__PURE__ */ new Set());
  const newestCell = new Array(size).fill(-1);
  const snakiness = Array.from({ length: size }, () => random.nextFloatBetween(style.snake[0], style.snake[1]));
  const quotas = regionQuotas(size, random, minSize, style);
  const assign = (cell, region) => {
    regions[cell] = region;
    regionSizes2[region] = regionSizes2[region] + 1;
    newestCell[region] = cell;
    for (const edge of frontier) edge.delete(cell);
    for (const neighbour of neighbours[cell]) if (regions[neighbour] === -1) frontier[region].add(neighbour);
  };
  for (let region = 0; region < size; region++) assign(region * size + kingColumns[region], region);
  let remaining = total - size;
  const growWeight = new Array(size);
  while (remaining > 0) {
    let totalWeight = 0;
    let growableCount = 0;
    for (let region2 = 0; region2 < size; region2++) {
      if (frontier[region2].size === 0) {
        growWeight[region2] = -1;
        continue;
      }
      growableCount++;
      const weight = Math.max(0, quotas[region2] - regionSizes2[region2]);
      growWeight[region2] = weight;
      totalWeight += weight;
    }
    if (growableCount === 0) break;
    const region = pickGrowingRegion(growWeight, totalWeight, random);
    let cell = -1;
    const newest = newestCell[region];
    if (newest >= 0 && random.chance(snakiness[region])) {
      const freeNeighbours = neighbours[newest].filter((neighbour) => regions[neighbour] === -1);
      if (freeNeighbours.length) cell = random.pickOne(freeNeighbours);
    }
    if (cell < 0) cell = random.pickOne(Array.from(frontier[region]));
    assign(cell, region);
    remaining--;
  }
  return regions;
}
function findSolutions(size, regions, limit = 2) {
  return size > ROW_SEARCH_MAX ? findSolutionsMrv(size, regions, limit) : findSolutionsByRows(size, regions, limit);
}
function findSolutionsByRows(size, regions, limit = 2) {
  const solutions = [];
  if (limit <= 0) return solutions;
  const allColumns = (1 << size) - 1;
  const regionOf = new Uint8Array(size * size);
  const lastRow = new Int8Array(size).fill(-1);
  for (let i = 0; i < size * size; i++) {
    const region = regions[i];
    if (region < 0 || region >= size) return solutions;
    regionOf[i] = region;
    const row = i / size | 0;
    if (row > lastRow[region]) lastRow[region] = row;
  }
  const endMask = new Int32Array(size);
  for (let region = 0; region < size; region++) {
    const regionLastRow = lastRow[region];
    if (regionLastRow < 0) return solutions;
    endMask[regionLastRow] = endMask[regionLastRow] | 1 << region;
  }
  const partial = new Array(size).fill(-1);
  const placeRow = (row, columnsUsed, regionsUsed, prevCol) => {
    if (row === size) {
      solutions.push(partial.slice());
      return solutions.length >= limit;
    }
    let available = allColumns & ~columnsUsed;
    if (prevCol >= 0) available &= ~(7 << prevCol >> 1);
    const base = row * size;
    const end = endMask[row];
    while (available) {
      const bit = available & -available;
      available ^= bit;
      const col = 31 - Math.clz32(bit);
      const regionBit = 1 << regionOf[base + col];
      if (regionsUsed & regionBit) continue;
      const usedRegions = regionsUsed | regionBit;
      if (end & ~usedRegions) continue;
      partial[row] = col;
      if (placeRow(row + 1, columnsUsed | bit, usedRegions, col)) return true;
    }
    return false;
  };
  placeRow(0, 0, 0, -1);
  return solutions;
}
const ROW_SEARCH_MAX = 10;
function findSolutionsMrv(size, regions, limit = 2) {
  return searchMrv(size, regions, limit, null).solutions;
}
function searchSolutions(size, regions, limit, budget) {
  if (size <= ROW_SEARCH_MAX || !budget) return { solutions: findSolutions(size, regions, limit), complete: true };
  return searchMrv(size, regions, limit, budget);
}
function searchMrv(size, regions, limit, budget) {
  const solutions = [];
  if (limit <= 0) return { solutions, complete: true };
  let aborted = false;
  const cellCount = size * size;
  const unitCount = 3 * size;
  const regionOf = new Uint8Array(cellCount);
  const regionCells = Array.from({ length: size }, () => []);
  for (let i = 0; i < cellCount; i++) {
    const region = regions[i];
    if (!(region >= 0 && region < size)) return { solutions, complete: true };
    regionOf[i] = region;
    regionCells[region].push(i);
  }
  for (let region = 0; region < size; region++) {
    if (regionCells[region].length === 0) return { solutions, complete: true };
  }
  const openAt = Array.from({ length: size + 1 }, () => new Uint8Array(cellCount));
  const countAt = Array.from({ length: size + 1 }, () => new Int16Array(unitCount));
  const doneAt = Array.from({ length: size + 1 }, () => new Uint8Array(unitCount));
  openAt[0].fill(1);
  const initialCount = countAt[0];
  for (let index = 0; index < size; index++) {
    initialCount[index] = size;
    initialCount[size + index] = size;
    initialCount[2 * size + index] = regionCells[index].length;
  }
  const placed = new Int32Array(size);
  const close = (open, count, cell) => {
    if (!open[cell]) return;
    open[cell] = 0;
    count[cell / size | 0]--;
    count[size + cell % size]--;
    count[2 * size + regionOf[cell]]--;
  };
  const branch = (depth) => {
    if (budget && --budget.left < 0) {
      aborted = true;
      return true;
    }
    const open = openAt[depth];
    const count = countAt[depth];
    const done = doneAt[depth];
    if (depth === size) {
      const solution = new Array(size);
      for (let index = 0; index < size; index++) {
        const cell = placed[index];
        solution[cell / size | 0] = cell % size;
      }
      solutions.push(solution);
      return solutions.length >= limit;
    }
    let best = -1;
    let bestCount = 1 << 20;
    for (let unit = 0; unit < unitCount; unit++) {
      if (done[unit]) continue;
      const openCount = count[unit];
      if (openCount === 0) return false;
      if (openCount < bestCount) {
        bestCount = openCount;
        best = unit;
        if (openCount === 1) break;
      }
    }
    const nextOpen = openAt[depth + 1];
    const nextCount = countAt[depth + 1];
    const nextDone = doneAt[depth + 1];
    const isRow = best < size;
    const isCol = best >= size && best < 2 * size;
    const list = !isRow && !isCol ? regionCells[best - 2 * size] : null;
    for (let index = 0; index < (list ? list.length : size); index++) {
      const cell = list ? list[index] : isRow ? best * size + index : index * size + (best - size);
      if (!open[cell]) continue;
      nextOpen.set(open);
      nextCount.set(count);
      nextDone.set(done);
      const row = cell / size | 0;
      const col = cell % size;
      const region = regionOf[cell];
      nextDone[row] = 1;
      nextDone[size + col] = 1;
      nextDone[2 * size + region] = 1;
      for (let j = 0; j < size; j++) {
        close(nextOpen, nextCount, row * size + j);
        close(nextOpen, nextCount, j * size + col);
      }
      for (const regionCell of regionCells[region]) close(nextOpen, nextCount, regionCell);
      for (let rowStep = -1; rowStep <= 1; rowStep++) {
        const neighbourRow = row + rowStep;
        if (neighbourRow < 0 || neighbourRow >= size) continue;
        for (let colStep = -1; colStep <= 1; colStep++) {
          const neighbourCol = col + colStep;
          if (neighbourCol >= 0 && neighbourCol < size) close(nextOpen, nextCount, neighbourRow * size + neighbourCol);
        }
      }
      placed[depth] = cell;
      if (branch(depth + 1)) return true;
    }
    return false;
  };
  branch(0);
  return { solutions, complete: !aborted };
}
function removalKeepsConnected(size, regions, cell, minSizeAfter) {
  const region = regions[cell];
  const neighbours = orthNeighborTable(size);
  let regionSize = 0;
  let start = -1;
  for (let i = 0; i < size * size; i++) {
    if (regions[i] === region) {
      regionSize++;
      if (i !== cell && start < 0) start = i;
    }
  }
  if (regionSize - 1 < minSizeAfter || start < 0) return false;
  const seen = new Uint8Array(size * size);
  seen[start] = 1;
  seen[cell] = 1;
  const stack = [start];
  let reached = 1;
  while (stack.length) {
    const current = stack.pop();
    for (const neighbour of neighbours[current]) {
      if (!seen[neighbour] && regions[neighbour] === region) {
        seen[neighbour] = 1;
        reached++;
        stack.push(neighbour);
      }
    }
  }
  return reached === regionSize - 1;
}
function repairOnce(size, regions, kingColumns, otherSolution, random, minSize) {
  const neighbours = orthNeighborTable(size);
  const isKing = new Uint8Array(size * size);
  for (let row = 0; row < size; row++) isKing[row * size + kingColumns[row]] = 1;
  const tryCells = (cells) => {
    random.shuffle(cells);
    for (const cell of cells) {
      if (isKing[cell]) continue;
      const region = regions[cell];
      const otherRegions = /* @__PURE__ */ new Set();
      for (const neighbour of neighbours[cell]) if (regions[neighbour] !== region) otherRegions.add(regions[neighbour]);
      if (otherRegions.size === 0) continue;
      if (!removalKeepsConnected(size, regions, cell, minSize)) continue;
      regions[cell] = random.pickOne(Array.from(otherRegions));
      return true;
    }
    return false;
  };
  const otherKings = [];
  for (let row = 0; row < size; row++) {
    if (otherSolution[row] !== kingColumns[row]) otherKings.push(row * size + otherSolution[row]);
  }
  if (tryCells(otherKings)) return true;
  return tryCells(Array.from({ length: size * size }, (_, i) => i));
}
const DIFFICULTY_CONFIG = {
  easy: { sizes: [{ size: 5, weight: 1 }, { size: 6, weight: 3 }, { size: 7, weight: 2 }] },
  medium: { sizes: [{ size: 6, weight: 1 }, { size: 7, weight: 3 }, { size: 8, weight: 3 }, { size: 9, weight: 1 }] },
  hard: { sizes: [{ size: 7, weight: 1 }, { size: 8, weight: 3 }, { size: 9, weight: 3 }, { size: 10, weight: 1 }] },
  expert: { sizes: [{ size: 8, weight: 2 }, { size: 9, weight: 3 }, { size: 10, weight: 3 }] }
};
function newStats() {
  return { attempts: 0, accepted: 0, notUnique: 0, shape: 0, unsolved: 0, tooEasy: 0, tooHard: 0, duplicate: 0 };
}
const MAX_REPAIRS = 200;
const ATTEMPTS_PER_SIZE = 600;
const MAX_REGION_SHARE = 0.4;
const SEARCH_NODES_PER_ATTEMPT = { value: 4e4 };
function shapeAcceptable(size, regions, difficulty) {
  const maxAllowed = Math.floor(size * size * MAX_REGION_SHARE);
  let singletons = 0;
  for (const regionSize of regionSizes(size, regions)) {
    if (regionSize > maxAllowed) return false;
    if (regionSize === 1) singletons++;
  }
  return singletons <= (difficulty === "easy" ? 1 : 0);
}
const tierIndex = (difficulty) => DIFFICULTIES.indexOf(difficulty);
function sameSolution(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function relabel(regions, size, random) {
  const newIdOf = random.shuffle(Array.from({ length: size }, (_, i) => i));
  return regions.map((region) => newIdOf[region]);
}
function makeUnique(size, regions, kingColumns, random, minSize) {
  const budget = size > ROW_SEARCH_MAX ? { left: SEARCH_NODES_PER_ATTEMPT.value } : void 0;
  for (let repair = 0; repair <= MAX_REPAIRS; repair++) {
    const found = searchSolutions(size, regions, 2, budget);
    if (!found.complete) return false;
    const solutions = found.solutions;
    if (solutions.length === 0) throw new Error("internal error: the seeded placement is no longer a solution");
    if (solutions.length === 1) {
      if (!sameSolution(solutions[0], kingColumns)) throw new Error("internal error: unique solution differs from the seed");
      return true;
    }
    const otherSolution = solutions.find((solution) => !sameSolution(solution, kingColumns));
    if (!otherSolution || !repairOnce(size, regions, kingColumns, otherSolution, random, minSize)) return false;
  }
  return false;
}
function attempt(size, target, random, stats, avoid, style = styleFor(size)) {
  stats.attempts++;
  const shapeRules = target === "any" ? "medium" : target;
  const minSize = shapeRules === "easy" ? 1 : 2;
  const kingColumns = randomKingPlacement(size, random);
  const regions = growRegions(size, kingColumns, random, minSize, style);
  if (!makeUnique(size, regions, kingColumns, random, minSize)) {
    stats.notUnique++;
    return null;
  }
  const labelled = relabel(regions, size, random);
  if (!shapeAcceptable(size, labelled, shapeRules)) {
    stats.shape++;
    return null;
  }
  const result = runLadder(new Geometry(size, labelled));
  if (!result.solved) {
    stats.unsolved++;
    return null;
  }
  const tier = tierOf(result);
  if (target !== "any" && tier !== target) {
    if (tierIndex(tier) < tierIndex(target)) stats.tooEasy++;
    else stats.tooHard++;
    return null;
  }
  if (avoid && avoid.has(hashKey(canonicalLayoutKey(size, labelled)))) {
    stats.duplicate++;
    return null;
  }
  stats.accepted++;
  return {
    tier,
    puzzle: { n: size, regions: labelled, solution: kingColumns, difficulty: tier, seed: 0, grade: summarize(result) }
  };
}
function pickSize(config, random) {
  const total = config.sizes.reduce((sum, option) => sum + option.weight, 0);
  let roll = random.nextFloat() * total;
  for (const option of config.sizes) {
    roll -= option.weight;
    if (roll <= 0) return option.size;
  }
  return config.sizes[config.sizes.length - 1].size;
}
function* generationSteps(options) {
  const seed = options.seed ?? randomSeed();
  const random = new SeededRandom(seed);
  const config = DIFFICULTY_CONFIG[options.difficulty];
  const stats = options.stats ?? newStats();
  const limit = options.maxAttempts ?? Number.POSITIVE_INFINITY;
  let attempts = 0;
  for (; ; ) {
    const size = options.size ?? pickSize(config, random);
    for (let i = 0; i < ATTEMPTS_PER_SIZE; i++) {
      if (attempts++ >= limit) {
        throw new Error(`no ${options.difficulty} puzzle found in ${limit} attempts`);
      }
      const found = attempt(size, options.difficulty, random.fork(), stats, options.avoid);
      if (found) {
        found.puzzle.seed = seed;
        return found.puzzle;
      }
      yield;
    }
  }
}
async function generatePuzzleAsync(options, control = { cancelled: false }, sliceMs = 12) {
  await Promise.resolve();
  const steps = generationSteps(options);
  let sliceStart = Date.now();
  for (; ; ) {
    if (control.cancelled) return null;
    const step = steps.next();
    if (step.done) return step.value;
    if (Date.now() - sliceStart >= sliceMs) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      sliceStart = Date.now();
    }
  }
}
class CancelledError extends Error {
  constructor() {
    super("cancelled");
    this.name = "CancelledError";
  }
}
class PuzzleSource {
  /**
   * @param workerTimeoutMs a worker job that has not answered by then is assumed lost and the
   *   puzzle is generated on the main thread instead (a safety net for a worker that fails
   *   silently inside the iOS web view).
   * @param mainFallbackDelayMs while workers are unproven, also start main-thread generation
   *   after this delay so dailies do not sit idle waiting for a dead worker.
   */
  constructor(spawn, recentHashes, workerTimeoutMs = 8e3, mainFallbackDelayMs = 350) {
    __publicField(this, "spawn");
    __publicField(this, "recentHashes");
    __publicField(this, "workerTimeoutMs");
    __publicField(this, "mainFallbackDelayMs");
    __publicField(this, "worker", null);
    __publicField(this, "workerBroken", false);
    __publicField(this, "nextId", 1);
    __publicField(this, "job", null);
    __publicField(this, "pending", /* @__PURE__ */ new Map());
    this.spawn = spawn;
    this.recentHashes = recentHashes;
    this.workerTimeoutMs = workerTimeoutMs;
    this.mainFallbackDelayMs = mainFallbackDelayMs;
  }
  /** Start preparing a puzzle in the background (no-op if one is already on the way or ready). */
  prefetch(difficulty, size) {
    const job = this.jobFor(difficulty, size);
    job.promise.catch(() => void 0);
  }
  /**
   * Get a puzzle now: reuse the prepared one when it matches, otherwise generate one.
   * Each puzzle is handed out exactly once.
   */
  async request(difficulty, size) {
    let job = this.jobFor(difficulty, size);
    for (let tries = 0; ; tries++) {
      try {
        const puzzle = await job.promise;
        if (this.job === job) this.job = null;
        return puzzle;
      } catch (error) {
        if (this.job === job) this.job = null;
        if (error instanceof CancelledError || tries >= 1) throw error;
        this.workerBroken = true;
        job = this.jobFor(difficulty, size);
      }
    }
  }
  /**
   * The one puzzle that `seed` gives at `difficulty` (daily puzzles): no recent-layout avoidance, so
   * every device gets the same board. Runs beside the prefetch job and never disturbs it.
   */
  requestSeeded(difficulty, seed) {
    const onMainThread = async () => {
      const puzzle = await generatePuzzleAsync({ difficulty, seed });
      if (!puzzle) throw new CancelledError();
      return puzzle;
    };
    const worker = this.ensureWorker();
    if (!worker) return onMainThread();
    const id = this.nextId++;
    const workerJob = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          worker.postMessage({ type: "cancel", id });
          reject(new Error("worker timed out"));
        }
      }, this.workerTimeoutMs);
      this.pending.set(id, {
        resolve: (puzzle) => {
          clearTimeout(timer);
          resolve(puzzle);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        }
      });
      worker.postMessage({ type: "generate", id, difficulty, seed, avoid: [] });
    });
    return new Promise((resolve, reject) => {
      let settled = false;
      const win = (puzzle) => {
        if (settled) return;
        settled = true;
        resolve(puzzle);
      };
      workerJob.then(win, () => {
        this.workerBroken = true;
      });
      setTimeout(() => {
        if (settled) return;
        onMainThread().then(win, (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
      }, this.mainFallbackDelayMs);
    });
  }
  /** Drop any prepared or running job (for example when the difficulty changes). */
  cancel() {
    this.job?.cancel();
    this.job = null;
  }
  dispose() {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
  }
  /** The current job if it matches, otherwise cancel it and start a fresh one. */
  jobFor(difficulty, size) {
    if (this.job && this.job.difficulty === difficulty && this.job.size === size) return this.job;
    this.job?.cancel();
    this.job = this.start(difficulty, size);
    return this.job;
  }
  start(difficulty, size) {
    const id = this.nextId++;
    const avoid = this.recentHashes();
    const worker = this.ensureWorker();
    if (worker) {
      const promise2 = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (this.pending.delete(id)) {
            worker.postMessage({ type: "cancel", id });
            reject(new Error("worker timed out"));
          }
        }, this.workerTimeoutMs);
        this.pending.set(id, {
          resolve: (puzzle) => {
            clearTimeout(timer);
            resolve(puzzle);
          },
          reject: (error) => {
            clearTimeout(timer);
            reject(error);
          }
        });
      });
      worker.postMessage({ type: "generate", id, difficulty, size, avoid });
      return {
        difficulty,
        size,
        promise: promise2,
        cancel: () => {
          const entry = this.pending.get(id);
          if (!entry) return;
          this.pending.delete(id);
          worker.postMessage({ type: "cancel", id });
          entry.reject(new CancelledError());
        }
      };
    }
    const control = { cancelled: false };
    const promise = generatePuzzleAsync({ difficulty, size, avoid: new Set(avoid) }, control).then((puzzle) => {
      if (!puzzle) throw new CancelledError();
      return puzzle;
    });
    return {
      difficulty,
      size,
      promise,
      cancel: () => {
        control.cancelled = true;
      }
    };
  }
  ensureWorker() {
    if (this.workerBroken || !this.spawn) return null;
    if (this.worker) return this.worker;
    try {
      const worker = this.spawn();
      if (!worker) {
        this.workerBroken = true;
        return null;
      }
      worker.onmessage = (event) => {
        const reply = event.data;
        const entry = this.pending.get(reply.id);
        if (!entry) return;
        this.pending.delete(reply.id);
        if (reply.type === "done") entry.resolve(reply.puzzle);
        else if (reply.type === "cancelled") entry.reject(new CancelledError());
        else entry.reject(new Error(reply.message));
      };
      worker.onerror = () => {
        this.workerBroken = true;
        for (const [, entry] of this.pending) entry.reject(new Error("worker failed"));
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
        this.job = null;
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerBroken = true;
      return null;
    }
  }
}
const EMPTY = 0;
const MARK = 1;
const KING = 2;
const AUTO_MARK = 3;
function createGame(puzzle, level, palette, mode = "standard", date = null) {
  return {
    mode,
    puzzle,
    cells: new Uint8Array(puzzle.n * puzzle.n),
    revealed: /* @__PURE__ */ new Set(),
    usedLogicHint: false,
    usedReveal: false,
    usedVerify: false,
    level: mode === "standard" ? level : 0,
    palette,
    solved: false,
    elapsedMs: 0,
    date: mode === "daily" ? date : null
  };
}
function kingsOf(game) {
  const out = [];
  for (let i = 0; i < game.cells.length; i++) if (game.cells[i] === KING) out.push(i);
  return out;
}
function isMarkValue(value) {
  return value === MARK || value === AUTO_MARK;
}
function marksOf(game) {
  const out = [];
  for (let i = 0; i < game.cells.length; i++) if (isMarkValue(game.cells[i])) out.push(i);
  return out;
}
function conflictsOf(game) {
  return findConflicts(game.puzzle.n, game.puzzle.regions, kingsOf(game));
}
function isComplete(game) {
  return isSolved(game.puzzle.n, game.puzzle.regions, kingsOf(game));
}
function isSolutionCell(game, cell) {
  const size = game.puzzle.n;
  return game.puzzle.solution[rowOf(size, cell)] === colOf(size, cell);
}
function autoMarkAround(game, cell) {
  const size = game.puzzle.n;
  const regions = game.puzzle.regions;
  const row = rowOf(size, cell);
  const col = colOf(size, cell);
  const region = regions[cell];
  for (let i = 0; i < game.cells.length; i++) {
    if (i === cell || game.cells[i] !== EMPTY) continue;
    const otherRow = rowOf(size, i);
    const otherCol = colOf(size, i);
    if (otherRow === row || otherCol === col || regions[i] === region || Math.abs(otherRow - row) <= 1 && Math.abs(otherCol - col) <= 1) {
      game.cells[i] = AUTO_MARK;
    }
  }
}
function refreshAutoMarks(game, enabled) {
  for (let i = 0; i < game.cells.length; i++) {
    if (game.cells[i] === AUTO_MARK) game.cells[i] = EMPTY;
  }
  if (!enabled) return;
  for (const king of kingsOf(game)) autoMarkAround(game, king);
}
function usedAnyHelp(game) {
  return game.usedLogicHint || game.usedReveal || game.usedVerify;
}
function tapCell(game, cell) {
  if (game.solved || cell < 0 || cell >= game.cells.length) return "ignored";
  if (game.revealed.has(cell)) return "locked";
  const current = game.cells[cell];
  if (current === EMPTY) game.cells[cell] = MARK;
  else if (current === MARK || current === AUTO_MARK) game.cells[cell] = KING;
  else game.cells[cell] = EMPTY;
  return "changed";
}
function placeRevealed(game, cell, remove) {
  for (const king of remove) {
    if (!game.revealed.has(king)) game.cells[king] = EMPTY;
  }
  game.cells[cell] = KING;
  game.revealed.add(cell);
  game.usedReveal = true;
}
function restartGame(game) {
  game.cells.fill(EMPTY);
  game.revealed.clear();
  game.solved = false;
}
function serializeGame(game) {
  return {
    mode: game.mode,
    puzzle: game.puzzle,
    cells: Array.from(game.cells).join(""),
    revealed: Array.from(game.revealed).sort((a, b) => a - b),
    usedLogicHint: game.usedLogicHint,
    usedReveal: game.usedReveal,
    usedVerify: game.usedVerify,
    level: game.level,
    palette: game.palette.slice(),
    elapsedMs: Math.max(0, Math.floor(game.elapsedMs)),
    date: game.mode === "daily" ? game.date : null,
    // only a finished daily is ever kept; any other solved game is simply dropped
    solved: game.mode === "daily" && game.solved
  };
}
function deserializeGame(save) {
  const cells = new Uint8Array(save.cells.length);
  for (let i = 0; i < save.cells.length; i++) cells[i] = save.cells.charCodeAt(i) - 48;
  return {
    mode: save.mode,
    puzzle: save.puzzle,
    cells,
    revealed: new Set(save.revealed),
    usedLogicHint: save.usedLogicHint,
    usedReveal: save.usedReveal,
    usedVerify: save.usedVerify,
    level: save.level,
    palette: save.palette.slice(),
    solved: save.solved,
    elapsedMs: save.elapsedMs,
    date: save.date
  };
}
function hasProgress(game) {
  for (let i = 0; i < game.cells.length; i++) if (game.cells[i] !== EMPTY) return true;
  return false;
}
const freshView = () => ({
  selected: null,
  hint: null,
  notice: null,
  completion: null,
  revealedFlash: null,
  lockedFlash: null,
  tick: 0
});
const DOUBLE_TAP_MS = 350;
class BoardGesture {
  constructor(ops, doubleTapMs = DOUBLE_TAP_MS) {
    __publicField(this, "ops");
    __publicField(this, "doubleTapMs");
    __publicField(this, "active", false);
    __publicField(this, "start", -1);
    __publicField(this, "startTime", 0);
    __publicField(this, "cursor", -1);
    __publicField(this, "mode", null);
    __publicField(this, "moved", false);
    /** A press on a king takes it away only on release, so a drag that starts on one is harmless. */
    __publicField(this, "removeOnRelease", false);
    __publicField(this, "changed", false);
    __publicField(this, "doubled", false);
    __publicField(this, "refusedStart", false);
    __publicField(this, "lastTap", null);
    this.ops = ops;
    this.doubleTapMs = doubleTapMs;
  }
  get busy() {
    return this.active;
  }
  /** Forget a half-finished tap (a new puzzle, a restart). */
  reset() {
    this.active = false;
    this.lastTap = null;
  }
  /** A finger went down on `cell` at time `now` (milliseconds). */
  begin(cell, now) {
    if (this.active) return;
    this.active = true;
    this.start = cell;
    this.startTime = now;
    this.cursor = cell;
    this.mode = null;
    this.moved = false;
    this.removeOnRelease = false;
    this.changed = false;
    this.doubled = false;
    this.refusedStart = false;
    const state = this.ops.stateOf(cell);
    if (state === "locked") {
      this.lastTap = null;
      this.refusedStart = true;
      this.ops.refused(cell);
      return;
    }
    const quick = this.lastTap !== null && this.lastTap.cell === cell && now - this.lastTap.time <= this.doubleTapMs;
    this.lastTap = null;
    if (quick) {
      this.doubled = true;
      if (state !== "king") {
        this.ops.put(cell, "king");
        this.changed = true;
      }
      return;
    }
    if (state === "empty") {
      this.ops.put(cell, "mark");
      this.mode = "mark";
      this.changed = true;
    } else if (state === "mark") {
      this.ops.put(cell, "empty");
      this.mode = "clear";
      this.changed = true;
    } else {
      this.removeOnRelease = true;
    }
  }
  /** The finger is now over `cell` (call once for each cell it crosses, in order). */
  drag(cell) {
    if (!this.active || cell === this.cursor) return;
    this.cursor = cell;
    this.moved = true;
    this.removeOnRelease = false;
    if (this.mode === null) return;
    const state = this.ops.stateOf(cell);
    if (this.mode === "mark" && state === "empty") {
      this.ops.put(cell, "mark");
      this.changed = true;
    } else if (this.mode === "clear" && state === "mark") {
      this.ops.put(cell, "empty");
      this.changed = true;
    }
  }
  /** The finger lifted. */
  end() {
    if (!this.active) return;
    this.active = false;
    if (this.moved) {
      this.lastTap = null;
    } else {
      if (this.removeOnRelease) {
        this.ops.put(this.start, "empty");
        this.changed = true;
      }
      if (!this.doubled && !this.refusedStart) this.lastTap = { cell: this.start, time: this.startTime };
    }
    this.ops.finish(this.changed);
  }
  /** The gesture was interrupted (a call, a system gesture): keep what was done, undo nothing. */
  cancel() {
    if (!this.active) return;
    this.active = false;
    this.lastTap = null;
    this.ops.finish(this.changed);
  }
}
const KING_GLYPHS = [
  "king",
  "star",
  "heart",
  "circle",
  "cat",
  "dog",
  "bunny",
  "bird",
  "fox",
  "frog"
];
const SCHEMA_VERSION = 4;
const PALETTE_SIZE = 15;
function emptyStats() {
  return Object.fromEntries(DIFFICULTIES.map((difficulty) => [difficulty, { completed: 0, noHints: 0, bestMs: null }]));
}
function totalStats(stats) {
  let completed = 0;
  let noHints = 0;
  for (const difficulty of DIFFICULTIES) {
    completed += stats[difficulty].completed;
    noHints += stats[difficulty].noHints;
  }
  return { completed, noHints, bestMs: null };
}
function defaultSettings() {
  return {
    theme: "dark",
    hintEnabled: true,
    revealEnabled: true,
    verifyKings: false,
    autoMark: false,
    glyph: "king",
    dancingCat: false
  };
}
function defaultData() {
  return {
    v: SCHEMA_VERSION,
    settings: defaultSettings(),
    stats: emptyStats(),
    difficulty: "easy",
    custom: { difficulty: "medium", size: 8 },
    game: null,
    dailies: {},
    recent: [],
    streak: emptyStreak(),
    tutorialSeen: false
  };
}
const STORAGE_KEY = "kings.save.v1";
const isDifficulty = (value) => typeof value === "string" && DIFFICULTIES.includes(value);
function parsePuzzle(raw) {
  if (!isPlainObject(raw)) return null;
  const { n: size, regions, solution, difficulty, seed, grade } = raw;
  if (!isIntegerInRange(size, MIN_SIZE, MAX_SIZE)) return null;
  if (!Array.isArray(regions) || regions.length !== size * size || !regions.every((region) => isIntegerInRange(region, 0, size - 1))) return null;
  if (!Array.isArray(solution) || solution.length !== size || !solution.every((col) => isIntegerInRange(col, 0, size - 1))) return null;
  if (!isDifficulty(difficulty)) return null;
  if (typeof seed !== "number" || !Number.isFinite(seed)) return null;
  if (!isPlainObject(grade) || typeof grade.maxLevel !== "number" || typeof grade.score !== "number" || typeof grade.steps !== "number") return null;
  const reg = regions;
  const expected = solution;
  if (!regionsConnected(size, reg)) return null;
  if (!isSolved(size, reg, solutionCells(size, expected))) return null;
  const found = findSolutions(size, reg, 2);
  if (found.length !== 1 || found[0]?.some((col, row) => col !== expected[row])) return null;
  return {
    n: size,
    regions: reg,
    solution: expected,
    difficulty,
    seed,
    grade: { maxLevel: grade.maxLevel, score: grade.score, steps: grade.steps }
  };
}
function parseGameSave(raw, legacy = false) {
  if (!isPlainObject(raw)) return null;
  const puzzle = parsePuzzle(raw.puzzle);
  if (!puzzle) return null;
  const total = puzzle.n * puzzle.n;
  const { cells, revealed, usedLogicHint, usedReveal, level, palette } = raw;
  const mode = raw.mode === "standard" || raw.mode === "custom" || raw.mode === "daily" ? raw.mode : legacy && raw.mode === void 0 ? "standard" : null;
  if (!mode) return null;
  if (typeof cells !== "string" || cells.length !== total || !/^[0123]+$/.test(cells)) return null;
  if (typeof usedLogicHint !== "boolean" || typeof usedReveal !== "boolean") return null;
  const usedVerify = typeof raw.usedVerify === "boolean" ? raw.usedVerify : false;
  if (mode === "standard" ? !isIntegerInRange(level, 1, 1e9) : level !== 0) return null;
  const elapsedMs = raw.elapsedMs === void 0 ? 0 : isIntegerInRange(raw.elapsedMs, 0, 31536e6) ? raw.elapsedMs : -1;
  if (elapsedMs < 0) return null;
  const date = mode === "daily" ? raw.date : null;
  if (mode === "daily" && !isDateKey(date)) return null;
  const solved = raw.solved === true;
  if (solved && (mode !== "daily" || !isSolved(puzzle.n, puzzle.regions, kingCells(cells)))) return null;
  if (!Array.isArray(palette) || palette.length !== puzzle.n || !palette.every((paletteIndex) => isIntegerInRange(paletteIndex, 0, PALETTE_SIZE - 1))) return null;
  if (new Set(palette).size !== puzzle.n) return null;
  if (!Array.isArray(revealed)) return null;
  const solutionSet = new Set(solutionCells(puzzle.n, puzzle.solution));
  for (const cell of revealed) {
    if (!isIntegerInRange(cell, 0, total - 1) || cells[cell] !== "2" || !solutionSet.has(cell)) return null;
  }
  if (new Set(revealed).size !== revealed.length) return null;
  if (revealed.length > 0 && !usedReveal) return null;
  return {
    mode,
    puzzle,
    cells,
    revealed,
    usedLogicHint,
    usedReveal,
    usedVerify,
    level,
    palette,
    elapsedMs,
    date: date ?? null,
    solved
  };
}
function kingCells(cells) {
  const out = [];
  for (let i = 0; i < cells.length; i++) if (cells[i] === "2") out.push(i);
  return out;
}
const isGlyph = (value) => typeof value === "string" && KING_GLYPHS.includes(value);
function parseSettings(raw, fallback) {
  if (!isPlainObject(raw)) return fallback;
  return {
    theme: raw.theme === "light" || raw.theme === "dark" ? raw.theme : fallback.theme,
    hintEnabled: typeof raw.hintEnabled === "boolean" ? raw.hintEnabled : fallback.hintEnabled,
    revealEnabled: typeof raw.revealEnabled === "boolean" ? raw.revealEnabled : fallback.revealEnabled,
    verifyKings: typeof raw.verifyKings === "boolean" ? raw.verifyKings : fallback.verifyKings,
    autoMark: typeof raw.autoMark === "boolean" ? raw.autoMark : fallback.autoMark,
    glyph: isGlyph(raw.glyph) ? raw.glyph : fallback.glyph,
    dancingCat: typeof raw.dancingCat === "boolean" ? raw.dancingCat : fallback.dancingCat
  };
}
function parseStats(raw) {
  const out = emptyStats();
  if (!isPlainObject(raw)) return out;
  for (const difficulty of DIFFICULTIES) {
    const entry = raw[difficulty];
    if (isPlainObject(entry) && isIntegerInRange(entry.completed, 0, 1e9) && isIntegerInRange(entry.noHints, 0, 1e9) && entry.noHints <= entry.completed) {
      const bestMs = typeof entry.bestMs === "number" && Number.isFinite(entry.bestMs) && entry.bestMs >= 0 ? Math.round(entry.bestMs) : null;
      out[difficulty] = { completed: entry.completed, noHints: entry.noHints, bestMs };
    }
  }
  return out;
}
function parseCustom(raw, fallback) {
  if (!isPlainObject(raw)) return fallback;
  return {
    difficulty: isDifficulty(raw.difficulty) ? raw.difficulty : fallback.difficulty,
    size: isIntegerInRange(raw.size, MIN_SIZE, MAX_SIZE) ? raw.size : fallback.size
  };
}
function parseDailies(raw, today = dateKey()) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  const keepSaves = shiftDate(today, -3);
  const keepRecords = shiftDate(today, -400);
  for (const value of Object.values(raw)) {
    if (!isPlainObject(value)) continue;
    const { date, difficulty, status, elapsedMs, noHints } = value;
    if (!isDateKey(date) || !isDifficulty(difficulty)) continue;
    if (status !== "playing" && status !== "done") continue;
    if (!isIntegerInRange(elapsedMs, 0, 31536e6) || typeof noHints !== "boolean") continue;
    if (date < keepRecords) continue;
    let save = parseGameSave(value.save);
    if (save && (save.mode !== "daily" || save.date !== date || save.puzzle.difficulty !== difficulty)) save = null;
    if (status === "playing" && (date < keepSaves || !save)) continue;
    if (status === "done" && date < keepSaves) save = null;
    if (status === "done" && save && !save.solved) save = null;
    out[dailyKey(date, difficulty)] = { date, difficulty, variant: "", status, elapsedMs, noHints, save };
  }
  return out;
}
function parseAppData(raw) {
  const base = defaultData();
  if (!raw) return base;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!isPlainObject(parsed) || typeof parsed.v !== "number" || parsed.v < 1 || parsed.v > SCHEMA_VERSION) return base;
  const legacy = parsed.v === 1;
  const recent = Array.isArray(parsed.recent) ? parsed.recent.filter((hash) => typeof hash === "string" && hash.length > 0 && hash.length < 20).slice(-200) : [];
  let game = parseGameSave(parsed.game, legacy);
  if (game && game.mode === "daily") game = null;
  if (legacy && game) game = { ...game, level: 1 };
  return {
    v: SCHEMA_VERSION,
    settings: parseSettings(parsed.settings, defaultSettings()),
    stats: legacy ? emptyStats() : parseStats(parsed.stats),
    difficulty: isDifficulty(parsed.difficulty) ? parsed.difficulty : base.difficulty,
    custom: parseCustom(parsed.custom, base.custom),
    game,
    dailies: parsed.v >= 4 ? parseDailies(parsed.dailies) : {},
    recent,
    streak: parseStreak(parsed.streak),
    tutorialSeen: parsed.tutorialSeen === true
  };
}
async function loadData(storage) {
  try {
    return parseAppData(await storage.get(STORAGE_KEY));
  } catch {
    return defaultData();
  }
}
const HISTORY_LIMIT = 400;
class Store {
  constructor(deps, data) {
    __publicField(this, "deps");
    __publicField(this, "data");
    /** The level or custom game in hand (the "main" slot). */
    __publicField(this, "main", null);
    /** The daily puzzle in hand, if one has been opened. It never replaces the main game. */
    __publicField(this, "dailyGame", null);
    /** Which slot the player is looking at. */
    __publicField(this, "active", "main");
    /** Time on the game being looked at. Runs only while the game screen is open and visible. */
    __publicField(this, "clock", new Stopwatch());
    /** The game screen is showing, so a puzzle put in hand starts its stopwatch at once. */
    __publicField(this, "clockWanted", false);
    __publicField(this, "view", freshView());
    /** True while a puzzle is being generated for the player to start. */
    __publicField(this, "loading", false);
    __publicField(this, "listeners", /* @__PURE__ */ new Set());
    __publicField(this, "saving", Promise.resolve());
    __publicField(this, "loadingPromise", null);
    __publicField(this, "loadingMode", null);
    /** Bumped when everything is deleted, so a puzzle that was still being made is thrown away. */
    __publicField(this, "epoch", 0);
    /** How many times the board has been edited (lets a drag skip redraws that change nothing). */
    __publicField(this, "edits", 0);
    __publicField(this, "undoStack", []);
    __publicField(this, "redoStack", []);
    /** Board before the current finger stroke; pushed to undo when the stroke changes something. */
    __publicField(this, "strokeBase", null);
    /** Taps, double taps and drags on the board. The rules are in gesture.ts. */
    __publicField(this, "gesture", new BoardGesture({
      stateOf: (cell) => this.cellState(cell),
      put: (cell, to) => this.putOnCell(cell, to),
      refused: (cell) => {
        this.view.lockedFlash = cell;
      },
      finish: (changed) => this.finishGesture(changed)
    }));
    __publicField(this, "dailyLoads", /* @__PURE__ */ new Map());
    this.deps = deps;
    this.data = data;
  }
  /** The game on screen: the daily when one is open, otherwise the level or custom game. */
  get game() {
    return this.active === "daily" ? this.dailyGame : this.main;
  }
  static async create(deps) {
    const data = await loadData(deps.storage);
    const store = new Store(deps, data);
    if (data.game) {
      store.main = deserializeGame(data.game);
      store.clock.reset(store.main.elapsedMs);
      if (data.game.mode === "standard") data.difficulty = data.game.puzzle.difficulty;
    }
    return store;
  }
  /**
   * Quietly prepare the next puzzle in the background so the first Play is instant. Separate
   * from create() so the puzzle source can be wired to the loaded history of recent layouts.
   */
  warmUp() {
    this.deps.source.prefetch(this.data.difficulty);
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit() {
    for (const listener of Array.from(this.listeners)) listener();
  }
  /** Wait until everything queued for storage has been written. */
  flush() {
    return this.saving;
  }
  persist() {
    const shown = this.game;
    if (shown) shown.elapsedMs = this.clock.elapsedMs();
    this.data.game = this.main && !this.main.solved ? serializeGame(this.main) : null;
    const daily = this.dailyGame;
    if (daily?.date) {
      const record = this.data.dailies[dailyKey(daily.date, daily.puzzle.difficulty)];
      if (record) {
        record.save = serializeGame(daily);
        if (record.status === "playing") record.elapsedMs = daily.elapsedMs;
      }
    }
    const json = JSON.stringify(this.data);
    this.saving = this.saving.then(() => this.deps.storage.set(STORAGE_KEY, json)).catch(() => void 0);
  }
  /* ---------------------------------------------------------------- derived */
  get difficulty() {
    return this.data.difficulty;
  }
  /** The level number for a difficulty: how many are completed, plus one. */
  levelFor(difficulty) {
    return this.data.stats[difficulty].completed + 1;
  }
  /** The level the player is on (or about to start) at the selected difficulty. */
  get level() {
    return this.levelFor(this.data.difficulty);
  }
  /** Counters for the selected difficulty. */
  get currentStats() {
    return this.data.stats[this.data.difficulty];
  }
  /** Is there an unfinished puzzle (of this kind, if given)? */
  hasGameInProgress(mode) {
    const game = this.slotFor(mode);
    return !!game && !game.solved && (mode === void 0 || game.mode === mode);
  }
  /** ...with player input on it, so that replacing it would lose something? */
  hasUnsavedProgress(mode) {
    const game = this.slotFor(mode);
    return this.hasGameInProgress(mode) && hasProgress(game);
  }
  /** Which game a question about `mode` is about: the daily, the main game, or the one on screen. */
  slotFor(mode) {
    if (mode === void 0) return this.game;
    return mode === "daily" ? this.dailyGame : this.main;
  }
  /** Look at the level or custom game in hand (after a daily was on screen). */
  showMain() {
    if (this.active === "main") return;
    this.activate("main");
    this.emit();
  }
  /** Switch the screen to the other game slot, carrying the stopwatch over. */
  activate(slot) {
    const leaving = this.game;
    if (leaving) leaving.elapsedMs = this.clock.elapsedMs();
    this.clock.pause();
    this.gesture.reset();
    this.clearHistory();
    this.active = slot;
    this.view = freshView();
    this.clock.reset(this.game?.elapsedMs ?? 0);
    if (this.clockWanted) this.resumeClock();
  }
  /* ---------------------------------------------------------------- the clock and daily puzzles */
  /** Start counting (the game screen is showing an unfinished puzzle). */
  resumeClock() {
    this.clockWanted = true;
    const game = this.game;
    if (game && !game.solved) this.clock.start();
  }
  /** Stop counting and save the time (the game screen was left or hidden). */
  pauseClock() {
    this.clockWanted = false;
    if (!this.clock.running) return;
    this.clock.pause();
    if (this.game && !this.game.solved) this.persist();
  }
  /** Save the running time without stopping (called every few seconds while playing). */
  checkpoint() {
    if (this.clock.running && this.game && !this.game.solved) this.persist();
  }
  /** Milliseconds spent on the game on screen. */
  elapsedMs() {
    return this.game ? this.clock.elapsedMs() : 0;
  }
  /** The record of a daily puzzle, if it has been opened. Defaults to today. */
  dailyRecord(difficulty, date = dateKey()) {
    return this.data.dailies[dailyKey(date, difficulty)] ?? null;
  }
  /** Days in a row (up to today or yesterday) with all four dailies solved. */
  streak() {
    return liveStreak(this.data.streak);
  }
  /** Remember that the tutorial was opened, so it does not open by itself again. */
  markTutorialSeen() {
    if (this.data.tutorialSeen) return;
    this.data.tutorialSeen = true;
    this.persist();
  }
  /** How many of the four dailies of `date` are finished. */
  dailiesDone(date = dateKey()) {
    return DIFFICULTIES.filter((difficulty) => this.dailyRecord(difficulty, date)?.status === "done").length;
  }
  /**
   * Open the daily puzzle of a difficulty: resume it, look at it again if it is solved, or make it
   * from the day's seed. The same day, difficulty and generator always give the same puzzle.
   * The level or custom game in hand is left exactly as it was.
   */
  openDaily(difficulty, date = dateKey()) {
    const key = dailyKey(date, difficulty);
    const pending = this.dailyLoads.get(key);
    if (pending) return pending;
    const run = async () => {
      const existing = this.data.dailies[key];
      if (existing?.save) {
        this.dailyGame = deserializeGame(existing.save);
        this.activate("daily");
        this.emit();
        return;
      }
      const epoch = this.epoch;
      this.loading = true;
      this.emit();
      try {
        const puzzle = await this.deps.source.requestSeeded(difficulty, dailySeed("kings", difficulty, date));
        if (epoch !== this.epoch) return;
        const raced = this.data.dailies[key];
        if (raced?.save) {
          this.dailyGame = deserializeGame(raced.save);
        } else {
          const palette = this.deps.assignColors(puzzle.n, puzzle.regions);
          this.dailyGame = createGame(puzzle, 0, palette, "daily", date);
          this.data.dailies[key] = { date, difficulty, variant: "", status: "playing", elapsedMs: 0, noHints: true, save: null };
        }
        this.activate("daily");
        this.persist();
      } finally {
        this.loading = false;
        this.emit();
      }
    };
    const promise = run().finally(() => this.dailyLoads.delete(key));
    this.dailyLoads.set(key, promise);
    return promise;
  }
  regionNames(game) {
    return Array.from({ length: game.puzzle.n }, (_, region) => this.deps.regionName(game.palette[region]));
  }
  /* ---------------------------------------------------------------- settings */
  updateSetting(key, value) {
    if (this.data.settings[key] === value) return;
    this.data.settings[key] = value;
    this.persist();
    this.emit();
  }
  setTheme(theme) {
    this.updateSetting("theme", theme);
  }
  setHintEnabled(enabled) {
    this.updateSetting("hintEnabled", enabled);
  }
  setRevealEnabled(enabled) {
    this.updateSetting("revealEnabled", enabled);
  }
  setVerifyKings(enabled) {
    this.updateSetting("verifyKings", enabled);
  }
  setAutoMark(enabled) {
    this.updateSetting("autoMark", enabled);
  }
  setGlyph(glyph) {
    this.updateSetting("glyph", glyph);
  }
  setDancingCat(enabled) {
    this.updateSetting("dancingCat", enabled);
  }
  get canUndo() {
    return !!this.game && !this.game.solved && this.undoStack.length > 0;
  }
  get canRedo() {
    return !!this.game && !this.game.solved && this.redoStack.length > 0;
  }
  undo() {
    const game = this.game;
    const previous = this.undoStack.pop();
    if (!game || game.solved || previous === void 0) return;
    this.redoStack.push(this.snapshot(game));
    this.restore(game, previous);
    this.afterHistoryJump();
  }
  redo() {
    const game = this.game;
    const next = this.redoStack.pop();
    if (!game || game.solved || next === void 0) return;
    this.undoStack.push(this.snapshot(game));
    this.restore(game, next);
    this.afterHistoryJump();
  }
  /**
   * Change the standard difficulty at any time. A standard puzzle in hand belongs to the old
   * difficulty, so it is dropped (callers confirm first when hasUnsavedProgress('standard')).
   * A custom puzzle is not affected. Statistics are never touched.
   */
  setDifficulty(difficulty) {
    if (this.data.difficulty === difficulty) return;
    this.data.difficulty = difficulty;
    if (this.main && this.main.mode === "standard") {
      this.main = null;
      if (this.active === "main") {
        this.clearHistory();
        this.gesture.reset();
        this.view = freshView();
        this.clock.reset(0);
      }
    }
    this.deps.source.cancel();
    this.deps.source.prefetch(difficulty);
    this.persist();
    this.emit();
  }
  /** Remember the custom-game choices (the size is kept within the supported range). */
  setCustom(patch) {
    const next = { ...this.data.custom, ...patch };
    next.size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(next.size)));
    if (next.difficulty === this.data.custom.difficulty && next.size === this.data.custom.size) return;
    this.data.custom = next;
    this.persist();
    this.emit();
  }
  /* ---------------------------------------------------------------- starting games */
  /** Resume the standard puzzle in progress, or start a new level at the selected difficulty. */
  async play() {
    if (this.hasGameInProgress("standard")) {
      this.showMain();
      return;
    }
    await this.startLevel();
  }
  /** Begin a new numbered level at the selected difficulty (abandons any puzzle in hand). */
  startLevel() {
    return this.startGame("standard");
  }
  /** Begin a custom puzzle with the remembered difficulty and size (abandons any puzzle in hand). */
  startCustom() {
    return this.startGame("custom");
  }
  target(mode) {
    return mode === "standard" ? { difficulty: this.data.difficulty, size: void 0 } : { difficulty: this.data.custom.difficulty, size: this.data.custom.size };
  }
  startGame(mode) {
    if (this.loadingPromise) {
      if (this.loadingMode === mode) return this.loadingPromise;
      return this.loadingPromise.then(() => this.startGame(mode));
    }
    this.loading = true;
    this.loadingMode = mode;
    this.emit();
    const same = (a, b) => a.difficulty === b.difficulty && a.size === b.size;
    const epoch = this.epoch;
    const run = async () => {
      try {
        for (; ; ) {
          const wanted = this.target(mode);
          let puzzle;
          try {
            puzzle = await this.deps.source.request(wanted.difficulty, wanted.size);
          } catch (error) {
            if (error instanceof CancelledError) {
              if (epoch !== this.epoch) return;
              if (!same(wanted, this.target(mode))) continue;
              return;
            }
            throw error;
          }
          if (epoch !== this.epoch) return;
          if (!same(wanted, this.target(mode))) continue;
          this.begin(puzzle, mode);
          return;
        }
      } finally {
        this.loading = false;
        this.loadingPromise = null;
        this.loadingMode = null;
        this.emit();
      }
    };
    this.loadingPromise = run();
    return this.loadingPromise;
  }
  /** Start a specific puzzle (used by tests and developer tools). */
  beginWith(puzzle, mode = "standard") {
    this.begin(puzzle, mode);
    this.emit();
  }
  begin(puzzle, mode) {
    const key = hashKey(canonicalLayoutKey(puzzle.n, puzzle.regions));
    this.data.recent = [...this.data.recent.filter((hash) => hash !== key), key].slice(-200);
    const palette = this.deps.assignColors(puzzle.n, puzzle.regions);
    const level = mode === "standard" ? this.levelFor(puzzle.difficulty) : 0;
    this.main = createGame(puzzle, level, palette, mode);
    this.active = "main";
    this.view = freshView();
    this.gesture.reset();
    this.clearHistory();
    this.clock.reset(0);
    if (this.clockWanted) this.resumeClock();
    this.persist();
    if (mode === "standard") this.deps.source.prefetch(this.data.difficulty);
    else this.deps.source.prefetch(this.data.custom.difficulty, this.data.custom.size);
  }
  /* ---------------------------------------------------------------- playing */
  bump() {
    this.view.tick++;
  }
  cellState(cell) {
    const game = this.game;
    if (game.revealed.has(cell)) return "locked";
    const value = game.cells[cell];
    return value === KING ? "king" : isMarkValue(value) ? "mark" : "empty";
  }
  /**
   * After a king lands on `cell`: optionally warn if it is not in the unique solution, and
   * refresh Auto-X footprints. Reveal placements skip the warning (they are always correct).
   */
  afterKingPlaced(cell, options = { verify: true }) {
    const game = this.game;
    const settings = this.data.settings;
    if (options.verify && settings.verifyKings && !isSolutionCell(game, cell)) {
      game.usedVerify = true;
      this.view.notice = { text: "That isn't where the king goes.", tone: "warn" };
      this.view.lockedFlash = cell;
    }
    if (settings.autoMark) refreshAutoMarks(game, true);
  }
  snapshot(game) {
    return { cells: game.cells.slice(), revealed: Array.from(game.revealed) };
  }
  restore(game, snap) {
    game.cells.set(snap.cells);
    game.revealed = new Set(snap.revealed);
    refreshAutoMarks(game, this.data.settings.autoMark);
  }
  clearHistory() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.strokeBase = null;
  }
  pushUndo(base) {
    this.undoStack.push(base);
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack.length = 0;
  }
  afterHistoryJump() {
    this.strokeBase = null;
    this.gesture.reset();
    this.view.hint = null;
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = null;
    this.view.selected = null;
    this.edits++;
    this.bump();
    this.persist();
    this.emit();
  }
  putOnCell(cell, to) {
    const game = this.game;
    const previous = game.cells[cell];
    const wasKing = previous === KING;
    game.cells[cell] = to === "king" ? KING : to === "mark" ? MARK : EMPTY;
    this.edits++;
    if (to === "mark" || to === "empty" && isMarkValue(previous)) hapticTap();
    if (to === "king") this.afterKingPlaced(cell);
    else if (wasKing) refreshAutoMarks(game, this.data.settings.autoMark);
    if (isComplete(game)) this.complete(game);
  }
  finishGesture(changed) {
    if (changed && this.strokeBase) this.pushUndo(this.strokeBase);
    this.strokeBase = null;
    const game = this.game;
    if (changed && game && !game.solved) this.persist();
  }
  /**
   * A finger went down on a cell, at time `now` in milliseconds (the event's timestamp). What it
   * does depends on what follows: a tap, a second quick tap, or a drag. See BoardGesture.
   */
  touchDown(cell, now) {
    const game = this.game;
    if (!game || game.solved || this.gesture.busy || !Number.isInteger(cell) || cell < 0 || cell >= game.cells.length) return;
    this.strokeBase = this.snapshot(game);
    this.view.selected = cell;
    this.view.hint = null;
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = null;
    this.gesture.begin(cell, now);
    this.bump();
    this.emit();
  }
  /** The finger moved onto another cell (call for every cell it crosses). */
  touchDrag(cell) {
    const game = this.game;
    if (!game || game.solved || !this.gesture.busy || !Number.isInteger(cell) || cell < 0 || cell >= game.cells.length) return;
    const before = this.edits;
    this.gesture.drag(cell);
    if (this.edits !== before) this.emit();
  }
  /** The finger lifted. */
  touchUp() {
    if (!this.gesture.busy) return;
    this.gesture.end();
    this.emit();
  }
  /** The touch was interrupted by the system: keep what it did so far. */
  touchCancel() {
    if (!this.gesture.busy) return;
    this.gesture.cancel();
    this.emit();
  }
  /**
   * Advance a cell through empty, X, king and back: the keyboard and assistive technology way
   * (a fingertip uses touchDown, which needs no cycling).
   */
  tap(cell) {
    const game = this.game;
    if (!game || game.solved) return;
    const base = this.snapshot(game);
    const previous = game.cells[cell];
    const outcome = tapCell(game, cell);
    this.view.selected = cell;
    this.view.hint = null;
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = outcome === "locked" ? cell : null;
    this.bump();
    if (outcome === "changed") {
      this.pushUndo(base);
      const next = game.cells[cell];
      if (next === MARK || next === EMPTY && isMarkValue(previous)) hapticTap();
      if (next === KING) this.afterKingPlaced(cell);
      else if (previous === KING) refreshAutoMarks(game, this.data.settings.autoMark);
      if (isComplete(game)) this.complete(game);
      else this.persist();
    }
    this.emit();
  }
  /** Logical hint: explains a real deduction, never names a king. Counts as hint use. */
  useHint() {
    const game = this.game;
    if (!game || game.solved || !this.data.settings.hintEnabled) return;
    game.usedLogicHint = true;
    const hint = logicalHint(
      {
        n: game.puzzle.n,
        regions: game.puzzle.regions,
        solution: game.puzzle.solution,
        kings: kingsOf(game),
        marks: marksOf(game)
      },
      this.regionNames(game)
    );
    this.view.hint = { kind: hint.kind, text: hint.text, targets: hint.targets, related: hint.related };
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = null;
    this.bump();
    this.persist();
    this.emit();
  }
  /** Reveal one correct king and lock it. Counts as hint use. No-op when disabled in Settings. */
  useReveal() {
    const game = this.game;
    if (!game || game.solved || !this.data.settings.revealEnabled) return;
    const choice = chooseReveal({
      n: game.puzzle.n,
      regions: game.puzzle.regions,
      solution: game.puzzle.solution,
      kings: kingsOf(game)
    });
    if (!choice) return;
    const base = this.snapshot(game);
    placeRevealed(game, choice.cell, choice.remove);
    this.pushUndo(base);
    this.afterKingPlaced(choice.cell, { verify: false });
    this.view.selected = choice.cell;
    this.view.hint = null;
    this.view.revealedFlash = choice.cell;
    this.view.lockedFlash = null;
    this.view.notice = choice.remove.length > 0 ? {
      text: `Took off your king at ${cellName(game.puzzle.n, choice.remove[0])}${choice.remove.length > 1 ? " and another" : ""}: it was in the way.`,
      tone: "info"
    } : null;
    this.bump();
    if (isComplete(game)) this.complete(game);
    else this.persist();
    this.emit();
  }
  /** Clear the board. Hint-used flags are kept so a restart cannot erase them. */
  restart() {
    const game = this.game;
    if (!game) return;
    restartGame(game);
    this.gesture.reset();
    this.clearHistory();
    this.view = { ...freshView(), tick: this.view.tick + 1 };
    this.persist();
    this.emit();
  }
  dismissHint() {
    if (!this.view.hint && !this.view.notice) return;
    this.view.hint = null;
    this.view.notice = null;
    this.emit();
  }
  /**
   * Erase everything this app has saved on the device (statistics, levels, custom choices,
   * the puzzle in progress, settings) and go back to a fresh install. Resolves once the
   * stored copy is gone.
   */
  async deleteAllData() {
    this.epoch++;
    this.deps.source.cancel();
    this.gesture.reset();
    this.clearHistory();
    this.main = null;
    this.dailyGame = null;
    this.active = "main";
    this.clock.reset(0);
    this.view = freshView();
    this.data = defaultData();
    this.saving = this.saving.then(() => this.deps.storage.remove(STORAGE_KEY)).catch(() => void 0);
    this.emit();
    this.deps.source.prefetch(this.data.difficulty);
    await this.saving;
  }
  complete(game) {
    if (game.solved) return;
    game.solved = true;
    this.clock.pause();
    game.elapsedMs = this.clock.elapsedMs();
    const noHints = !usedAnyHelp(game);
    if (game.mode === "standard") {
      const stats = this.data.stats[game.puzzle.difficulty];
      stats.completed += 1;
      if (noHints) stats.noHints += 1;
      if (stats.bestMs === null || game.elapsedMs < stats.bestMs) stats.bestMs = game.elapsedMs;
    } else if (game.mode === "daily" && game.date) {
      const record = this.data.dailies[dailyKey(game.date, game.puzzle.difficulty)];
      if (record) {
        record.status = "done";
        record.elapsedMs = game.elapsedMs;
        record.noHints = noHints;
      }
      if (this.dailiesDone(game.date) === DIFFICULTIES.length) recordFullDay(this.data.streak, game.date, dateKey());
    }
    this.view.completion = { mode: game.mode, level: game.level, noHints, elapsedMs: game.elapsedMs };
    this.view.hint = null;
    this.view.notice = null;
    this.persist();
  }
}
const VISIONS = ["normal", "protan", "deutan", "tritan"];
function hexToRgb(hex) {
  const hexDigits = hex.replace("#", "");
  const fullHex = hexDigits.length === 3 ? hexDigits.split("").map((digit) => digit + digit).join("") : hexDigits;
  return [parseInt(fullHex.slice(0, 2), 16), parseInt(fullHex.slice(2, 4), 16), parseInt(fullHex.slice(4, 6), 16)];
}
const toLin = (channel) => {
  const scaled = channel / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
};
const fromLin = (linear) => {
  const x = Math.max(0, Math.min(1, linear));
  return 255 * (x <= 31308e-7 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
};
const toLinear = (rgb) => [toLin(rgb[0]), toLin(rgb[1]), toLin(rgb[2])];
const fromLinear = (lin) => [fromLin(lin[0]), fromLin(lin[1]), fromLin(lin[2])];
const CVD = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -3882e-6, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 4733e-6, 0.691367, 0.3039]
};
function simulate(rgb, vision) {
  if (vision === "normal") return [rgb[0], rgb[1], rgb[2]];
  const matrix = CVD[vision];
  const [r, g, b] = toLinear(rgb);
  return fromLinear([
    matrix[0] * r + matrix[1] * g + matrix[2] * b,
    matrix[3] * r + matrix[4] * g + matrix[5] * b,
    matrix[6] * r + matrix[7] * g + matrix[8] * b
  ]);
}
function lab(rgb) {
  const [r, g, b] = toLinear(rgb);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const labCurve = (t) => t > 8856e-6 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  return [116 * labCurve(y) - 16, 500 * (labCurve(x) - labCurve(y)), 200 * (labCurve(y) - labCurve(z))];
}
const rad = (degrees) => degrees * Math.PI / 180;
const deg = (radians) => radians * 180 / Math.PI;
function deltaE2000Lab(l1, l2) {
  const [L1, a1, b1] = l1;
  const [L2, a2, b2] = l2;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const chromaCompensation = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = (1 + chromaCompensation) * a1;
  const a2p = (1 + chromaCompensation) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h1p = C1p === 0 ? 0 : (deg(Math.atan2(b1, a1p)) + 360) % 360;
  const h2p = C2p === 0 ? 0 : (deg(Math.atan2(b2, a2p)) + 360) % 360;
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbarp += h1p + h2p < 360 ? 360 : -360;
    hbarp /= 2;
  }
  const hueFactor = 1 - 0.17 * Math.cos(rad(hbarp - 30)) + 0.24 * Math.cos(rad(2 * hbarp)) + 0.32 * Math.cos(rad(3 * hbarp + 6)) - 0.2 * Math.cos(rad(4 * hbarp - 63));
  const hueRotationAngle = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2));
  const chromaRotation = 2 * Math.sqrt(Cbarp ** 7 / (Cbarp ** 7 + 25 ** 7));
  const lightnessWeight = 1 + 0.015 * (Lbarp - 50) ** 2 / Math.sqrt(20 + (Lbarp - 50) ** 2);
  const chromaWeight = 1 + 0.045 * Cbarp;
  const hueWeight = 1 + 0.015 * Cbarp * hueFactor;
  const rotationTerm = -Math.sin(rad(2 * hueRotationAngle)) * chromaRotation;
  return Math.sqrt(
    (dLp / lightnessWeight) ** 2 + (dCp / chromaWeight) ** 2 + (dHp / hueWeight) ** 2 + rotationTerm * (dCp / chromaWeight) * (dHp / hueWeight)
  );
}
function deltaE2000(a, b) {
  return deltaE2000Lab(lab(a), lab(b));
}
const BASE_PALETTE_SIZE = 10;
const PALETTE_NAMES = [
  "Red",
  "Orange",
  "Yellow",
  "Lime",
  "Teal",
  "Blue",
  "Violet",
  "Pink",
  "Brown",
  "Gray",
  "Green",
  "Sky",
  "Magenta",
  "Olive",
  "Indigo"
];
const FILLS = {
  dark: [
    "#C44D56",
    "#E08800",
    "#F7E057",
    "#83C37C",
    "#0A919C",
    "#0160A5",
    "#9171FF",
    "#F09FD9",
    "#76501B",
    "#A9A39E",
    "#0DA985",
    "#33DCFF",
    "#A31898",
    "#897401",
    "#5348DF"
  ],
  light: [
    "#F46A6D",
    "#FEA34E",
    "#FDE748",
    "#ADF0A5",
    "#61BCBD",
    "#98B4FE",
    "#B270DD",
    "#F7BCE6",
    "#9B693C",
    "#CECAC3",
    "#5DAB7F",
    "#89E8FF",
    "#E086D5",
    "#AD8A23",
    "#7061E9"
  ]
};
function regionName(paletteIndex) {
  return PALETTE_NAMES[paletteIndex] ?? `Colour ${paletteIndex + 1}`;
}
let cachedDistances = null;
function paletteDistances() {
  if (cachedDistances) return cachedDistances;
  const distances = Array.from({ length: PALETTE_SIZE }, () => new Array(PALETTE_SIZE).fill(Infinity));
  for (const theme of ["dark", "light"]) {
    const rgbs = FILLS[theme].map(hexToRgb);
    for (const vision of VISIONS) {
      const seen = rgbs.map((colour) => simulate(colour, vision));
      for (let i = 0; i < PALETTE_SIZE; i++) {
        for (let j = i + 1; j < PALETTE_SIZE; j++) {
          const difference = deltaE2000(seen[i], seen[j]);
          distances[i][j] = Math.min(distances[i][j], difference);
          distances[j][i] = distances[i][j];
        }
      }
    }
  }
  cachedDistances = distances;
  return distances;
}
function assignmentQuality(size, regions, palette) {
  const adjacent = regionAdjacency(size, regions);
  const distances = paletteDistances();
  let minAdjacent = Infinity;
  let minAny = Infinity;
  let sum = 0;
  let edges = 0;
  for (let regionA = 0; regionA < size; regionA++) {
    for (let regionB = regionA + 1; regionB < size; regionB++) {
      const distance = distances[palette[regionA]][palette[regionB]];
      minAny = Math.min(minAny, distance);
      if (adjacent[regionA][regionB]) {
        minAdjacent = Math.min(minAdjacent, distance);
        sum += distance;
        edges++;
      }
    }
  }
  return { minAdjacent, minAny, meanAdjacent: edges ? sum / edges : 0 };
}
const scoreOf = (quality) => 100 * quality.minAdjacent + 10 * quality.minAny + quality.meanAdjacent;
function assignColors(size, regions, seed = 1) {
  const random = new SeededRandom(seed);
  const results = [];
  const restarts = 18;
  const pool = size <= BASE_PALETTE_SIZE ? BASE_PALETTE_SIZE : PALETTE_SIZE;
  for (let restart = 0; restart < restarts; restart++) {
    const order = random.shuffle(Array.from({ length: pool }, (_, i) => i));
    const palette = order.slice(0, size);
    const unused = order.slice(size);
    let score = scoreOf(assignmentQuality(size, regions, palette));
    for (let step = 0; step < 400; step++) {
      let improved = false;
      for (let regionA = 0; regionA < size && !improved; regionA++) {
        for (let regionB = regionA + 1; regionB < size; regionB++) {
          [palette[regionA], palette[regionB]] = [palette[regionB], palette[regionA]];
          const candidateScore = scoreOf(assignmentQuality(size, regions, palette));
          if (candidateScore > score + 1e-9) {
            score = candidateScore;
            improved = true;
            break;
          }
          [palette[regionA], palette[regionB]] = [palette[regionB], palette[regionA]];
        }
        for (let unusedIndex = 0; unusedIndex < unused.length && !improved; unusedIndex++) {
          const old = palette[regionA];
          palette[regionA] = unused[unusedIndex];
          const candidateScore = scoreOf(assignmentQuality(size, regions, palette));
          if (candidateScore > score + 1e-9) {
            unused[unusedIndex] = old;
            score = candidateScore;
            improved = true;
          } else palette[regionA] = old;
        }
      }
      if (!improved) break;
    }
    results.push({ palette: palette.slice(), score });
  }
  const best = Math.max(...results.map((result) => result.score));
  const near = results.filter((result) => result.score >= best * 0.82);
  return random.pickOne(near).palette;
}
const KING_COLORS = {
  dark: { fill: "#FFFFFF", outline: "#10131A" },
  light: { fill: "#14161C", outline: "#FFFFFF" }
};
function kingVariables(theme) {
  const vars = {
    "--king-fill": KING_COLORS[theme].fill,
    "--king-outline": KING_COLORS[theme].outline
  };
  FILLS[theme].forEach((hex, i) => vars[`--r${i}`] = hex);
  return vars;
}
registerThemeExtension(kingVariables);
const birdUrl = "" + new URL("bird-3NDHkxNW.png", import.meta.url).href;
const bunnyUrl = "" + new URL("bunny-ZskhE3aN.png", import.meta.url).href;
const catUrl = "" + new URL("cat-DKhBns9p.png", import.meta.url).href;
const dogUrl = "" + new URL("dog-CKxxyvaT.png", import.meta.url).href;
const foxUrl = "" + new URL("fox-DVOSBya6.png", import.meta.url).href;
const frogUrl = "" + new URL("frog-DzfufNFC.png", import.meta.url).href;
const birdDance1 = "" + new URL("bird-1-BfLYjrfK.gif", import.meta.url).href;
const birdDance2 = "" + new URL("bird-2-Dkcd1syI.gif", import.meta.url).href;
const birdDance3 = "" + new URL("bird-3-BJ2zTsLo.gif", import.meta.url).href;
const bunnyDance1 = "" + new URL("bunny-1-CGo6o4cB.gif", import.meta.url).href;
const bunnyDance2 = "" + new URL("bunny-2-hSBHW-r6.gif", import.meta.url).href;
const bunnyDance3 = "" + new URL("bunny-3-D7HHIAcN.gif", import.meta.url).href;
const catDance1 = "" + new URL("cat-1-B7T8KBaT.gif", import.meta.url).href;
const catDance2 = "" + new URL("cat-2-B1ZxegBP.gif", import.meta.url).href;
const catDance3 = "" + new URL("cat-3-D1AL1NqY.gif", import.meta.url).href;
const circleDance1 = "" + new URL("circle-1-Bf2yKYsl.gif", import.meta.url).href;
const circleDance2 = "" + new URL("circle-2-BEbcGmbO.gif", import.meta.url).href;
const circleDance3 = "" + new URL("circle-3-B6SR0t3N.gif", import.meta.url).href;
const dogDance1 = "" + new URL("dog-1-CPu-wje4.gif", import.meta.url).href;
const dogDance2 = "" + new URL("dog-2-CQ8OOnOC.gif", import.meta.url).href;
const dogDance3 = "" + new URL("dog-3-Dtvz0Rwn.gif", import.meta.url).href;
const foxDance1 = "" + new URL("fox-1-Dk9RwDSh.gif", import.meta.url).href;
const foxDance2 = "" + new URL("fox-2-CaR4gW_X.gif", import.meta.url).href;
const foxDance3 = "" + new URL("fox-3-CTYPfhZJ.gif", import.meta.url).href;
const frogDance1 = "" + new URL("frog-1-CbrwC1Pa.gif", import.meta.url).href;
const frogDance2 = "" + new URL("frog-2-BsswRi0u.gif", import.meta.url).href;
const frogDance3 = "" + new URL("frog-3-D4UwaUv3.gif", import.meta.url).href;
const heartDance1 = "" + new URL("heart-1-CXPQoK00.gif", import.meta.url).href;
const heartDance2 = "" + new URL("heart-2-BZlGzYWa.gif", import.meta.url).href;
const heartDance3 = "" + new URL("heart-3-B4XqF_ep.gif", import.meta.url).href;
const kingDance1 = "" + new URL("king-1-trRBYcx5.gif", import.meta.url).href;
const kingDance2 = "" + new URL("king-2-Dkl3Z-cX.gif", import.meta.url).href;
const kingDance3 = "" + new URL("king-3-DsnUGFcD.gif", import.meta.url).href;
const starDance1 = "" + new URL("star-1-Haignf3w.gif", import.meta.url).href;
const starDance2 = "" + new URL("star-2-BRl_f70z.gif", import.meta.url).href;
const starDance3 = "" + new URL("star-3-CWXOUTqO.gif", import.meta.url).href;
const piece = (body) => `<svg class="king" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g class="king-shape">${body}</g></svg>`;
const KING_SVG = piece(
  '<path d="M4.4 18.2 3 8.2l5.3 4.2L12 5.6l3.7 6.8L21 8.2l-1.4 10z"/><rect x="4.2" y="18.9" width="15.6" height="2.7" rx="1.1"/><circle cx="3" cy="7.3" r="1.35"/><circle cx="12" cy="4.5" r="1.55"/><circle cx="21" cy="7.3" r="1.35"/>'
);
const STAR_SVG = piece(
  '<path d="M12 3.2l2.4 6.2h6.5l-5.2 3.9 2 6.3L12 16.2 6.3 19.6l2-6.3-5.2-3.9h6.5z"/>'
);
const HEART_SVG = piece(
  '<path d="M12 20.2S3.8 14.6 3.8 9.4A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 8.2 2.3c0 5.2-8.2 10.8-8.2 10.8z"/>'
);
const CIRCLE_SVG = piece('<circle cx="12" cy="12" r="7.4"/>');
const GLYPH_URLS = {
  cat: catUrl,
  dog: dogUrl,
  bunny: bunnyUrl,
  bird: birdUrl,
  fox: foxUrl,
  frog: frogUrl
};
function glyphImageUrl(glyph) {
  return GLYPH_URLS[glyph];
}
const DANCE_URLS = {
  king: [kingDance1, kingDance2, kingDance3],
  star: [starDance1, starDance2, starDance3],
  heart: [heartDance1, heartDance2, heartDance3],
  circle: [circleDance1, circleDance2, circleDance3],
  cat: [catDance1, catDance2, catDance3],
  dog: [dogDance1, dogDance2, dogDance3],
  bunny: [bunnyDance1, bunnyDance2, bunnyDance3],
  bird: [birdDance1, birdDance2, birdDance3],
  fox: [foxDance1, foxDance2, foxDance3],
  frog: [frogDance1, frogDance2, frogDance3]
};
function dancingCelebrationUrl(glyph) {
  const pool = DANCE_URLS[glyph] ?? DANCE_URLS.king;
  return pool[Math.floor(Math.random() * pool.length)];
}
const pieceImg = (glyph) => `<img class="king king-img" src="${glyphImageUrl(glyph)}" alt="" draggable="false" aria-hidden="true"/>`;
const PIECE_MARKUP = {
  king: KING_SVG,
  star: STAR_SVG,
  heart: HEART_SVG,
  circle: CIRCLE_SVG,
  cat: pieceImg("cat"),
  dog: pieceImg("dog"),
  bunny: pieceImg("bunny"),
  bird: pieceImg("bird"),
  fox: pieceImg("fox"),
  frog: pieceImg("frog")
};
const GLYPH_LABELS = {
  king: "King",
  star: "Star",
  heart: "Heart",
  circle: "Circle",
  cat: "Cat",
  dog: "Dog",
  bunny: "Bunny",
  bird: "Bird",
  fox: "Fox",
  frog: "Frog"
};
function pieceMarkup(glyph) {
  return PIECE_MARKUP[glyph] ?? KING_SVG;
}
const MARK_SVG = '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="mark-halo" d="M8 8l8 8M16 8l-8 8"/><path class="mark-line" d="M8 8l8 8M16 8l-8 8"/></svg>';
const LOCK_SVG = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none"/><rect x="5.5" y="11" width="13" height="9.5" rx="2.2"/></svg>';
const DIFFICULTY_OPTIONS = DIFFICULTIES.map((difficulty) => ({ value: difficulty, label: capitalize(difficulty) }));
async function confirmDifficultyChange(context, to) {
  if (!context.store.hasUnsavedProgress("standard")) return true;
  return context.confirm({
    title: `Switch to ${capitalize(to)}?`,
    body: "Your unfinished puzzle will be replaced by a new one. Levels you have completed are not affected.",
    confirmLabel: `Switch to ${capitalize(to)}`,
    danger: true
  });
}
function createHomeScreen(context) {
  const { store } = context;
  const levelText = createElement("span");
  const progressChip = createElement("span", { class: "chip", hidden: true }, "In progress");
  const playButton = createElement("button", { type: "button", class: "btn-primary", "aria-label": "Play" }, "Play");
  const difficulty = createSegmentedControl("Difficulty", DIFFICULTY_OPTIONS, store.difficulty, async (to) => {
    if (to === store.difficulty) return;
    if (!await confirmDifficultyChange(context, to)) {
      difficulty.setValue(store.difficulty);
      return;
    }
    store.setDifficulty(to);
  });
  const completed = createElement("div", { class: "value", "data-stat": "completed" }, "0");
  const noHints = createElement("div", { class: "value", "data-stat": "no-hints" }, "0");
  const bestTime = createElement("div", { class: "value", "data-stat": "best-time" }, "–");
  const statCard = createElement(
    "button",
    { type: "button", class: "stat-card", "aria-label": "Statistics" },
    createElement("div", null, completed, createElement("div", { class: "label" }, "Completed")),
    createElement("div", null, noHints, createElement("div", { class: "label" }, "No hints")),
    createElement("div", null, bestTime, createElement("div", { class: "label" }, "Best time"))
  );
  statCard.style.setProperty("--cols", "3");
  const dailyChip = createElement("span", { class: "chip chip-accent", "data-stat": "daily-done" }, "0/4");
  const streakCount = createElement("span", { "data-stat": "streak" }, "0");
  const streakChip = createElement("span", { class: "chip chip-streak", title: "Daily streak: days in a row with every daily solved" }, createElement("span", { html: ICONS.flame }), streakCount);
  const dailyButton = createElement(
    "button",
    { type: "button", class: "entry entry-feature", "aria-label": "Daily puzzles" },
    createElement("span", { class: "ico", html: ICONS.calendar }),
    createElement("span", { class: "name" }, "Daily puzzles"),
    createElement("span", { class: "chips" }, streakChip, dailyChip),
    createElement("span", { class: "chev", html: ICONS.chevron })
  );
  dailyButton.addEventListener("click", () => context.navigate("daily"));
  const customChip = createElement("span", { class: "chip", hidden: true }, "In progress");
  const customButton = createElement(
    "button",
    { type: "button", class: "entry", "aria-label": "Custom game" },
    createElement("span", { class: "ico", html: ICONS.grid }),
    createElement("span", { class: "name" }, "Custom game"),
    customChip,
    createElement("span", { class: "chev", html: ICONS.chevron })
  );
  customButton.addEventListener("click", () => context.navigate("custom"));
  const rulesButton = createElement(
    "button",
    { type: "button", class: "entry", "aria-label": "How to play" },
    createElement("span", { class: "ico", html: ICONS.rules }),
    createElement("span", { class: "name" }, "How to play"),
    createElement("span", { class: "chev", html: ICONS.chevron })
  );
  rulesButton.addEventListener("click", () => context.navigate("rules"));
  const tutorialButton = createElement(
    "button",
    { type: "button", class: "entry", "aria-label": "Tutorial", onClick: () => context.navigate("tutorial") },
    createElement("span", { class: "ico", html: ICONS.tutorial }),
    createElement("span", { class: "name" }, "Tutorial"),
    createElement("span", { class: "chev", html: ICONS.chevron })
  );
  playButton.addEventListener("click", async () => {
    if (store.loading) return;
    if (store.hasUnsavedProgress("custom")) {
      const ok = await context.confirm({
        title: "Start a level?",
        body: "Your unfinished custom puzzle will be replaced.",
        confirmLabel: "Start a level",
        danger: true
      });
      if (!ok) return;
    }
    const spinner = setTimeout(() => playButton.classList.add("busy"), 160);
    try {
      await store.play();
    } finally {
      clearTimeout(spinner);
      playButton.classList.remove("busy");
    }
    if (store.game) context.navigate("game");
  });
  statCard.addEventListener("click", () => context.navigate("stats"));
  const element = createElement(
    "section",
    { class: "home", "aria-label": "Home" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "All puzzles", html: ICONS.back, onClick: () => context.exit() }),
      createElement(
        "div",
        { class: "topbar-end" },
        createElement("button", { type: "button", class: "icon-btn", "aria-label": "Statistics", html: ICONS.stats, onClick: () => context.navigate("stats") }),
        createElement("button", { type: "button", class: "icon-btn", "aria-label": "Settings", html: ICONS.settings, onClick: () => context.navigate("settings") })
      )
    ),
    createElement(
      "main",
      { class: "home-main" },
      createElement(
        "div",
        { class: "logo" },
        createElement("div", { class: "king-wrap", html: KING_SVG }),
        createElement("h1", null, "KINGS"),
        createElement("p", null, "One king in every row, column and color.")
      ),
      createElement("div", { class: "play-block" }, createElement("div", { class: "level-line" }, levelText, progressChip), playButton),
      difficulty.element,
      statCard,
      createElement("div", { class: "home-links" }, dailyButton, customButton, tutorialButton, rulesButton)
    )
  );
  return {
    element,
    update() {
      levelText.textContent = `Level ${store.level} · ${capitalize(store.difficulty)}`;
      progressChip.hidden = !store.hasGameInProgress("standard");
      customChip.hidden = !store.hasGameInProgress("custom");
      dailyChip.textContent = `${store.dailiesDone()}/${DIFFICULTIES.length}`;
      const streak = store.streak();
      streakCount.textContent = String(streak);
      streakChip.classList.toggle("lit", streak > 0);
      streakChip.setAttribute("aria-label", `${streak}-day daily streak`);
      difficulty.setValue(store.difficulty);
      const stats = store.currentStats;
      completed.textContent = String(stats.completed);
      noHints.textContent = String(stats.noHints);
      bestTime.textContent = stats.bestMs === null ? "–" : formatDuration(stats.bestMs);
    }
  };
}
const SIZES = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i);
const along = (size) => (size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);
const BLURB = {
  easy: "Only basic eliminations.",
  medium: "Needs two regions or lines reasoned about together.",
  hard: "Needs three at once, or a short what-if chain.",
  expert: "Needs long what-if chains."
};
function createCustomScreen(context) {
  const { store } = context;
  const blurb = createElement("p", { class: "blurb" });
  const difficulty = createSegmentedControl(
    "Difficulty",
    DIFFICULTY_OPTIONS,
    store.data.custom.difficulty,
    (chosen) => store.setCustom({ difficulty: chosen })
  );
  const slider = createElement("input", {
    type: "range",
    class: "slider",
    min: String(MIN_SIZE),
    max: String(MAX_SIZE),
    step: "1",
    value: String(store.data.custom.size),
    "aria-label": "Board size"
  });
  slider.addEventListener("input", () => store.setCustom({ size: Number(slider.value) }));
  const ticks = SIZES.map((size) => {
    const tick = createElement("span", { "data-tick": size }, String(size));
    tick.style.setProperty("--p", String(along(size)));
    return tick;
  });
  const sliderBox = createElement("div", { class: "slider-box" }, slider, createElement("div", { class: "ticks", "aria-hidden": "true" }, ...ticks));
  const preview = createElement("div", { class: "size-preview", "aria-hidden": "true" });
  const caption = createElement("div", { class: "size-caption", "data-caption": "size" });
  const start = createElement("button", { type: "button", class: "btn-primary", "aria-label": "Start custom game" }, "Start");
  const resume = createElement("button", { type: "button", class: "btn-quiet", "aria-label": "Resume custom game", hidden: true }, "Resume");
  start.addEventListener("click", async () => {
    if (store.loading) return;
    if (store.hasUnsavedProgress()) {
      const ok = await context.confirm({
        title: "Start a new puzzle?",
        body: "Your unfinished puzzle will be replaced. It will not count as completed.",
        confirmLabel: "Start",
        danger: true
      });
      if (!ok) return;
    }
    const spinner = setTimeout(() => start.classList.add("busy"), 160);
    try {
      await store.startCustom();
    } finally {
      clearTimeout(spinner);
      start.classList.remove("busy");
    }
    if (store.game) context.navigate("game");
  });
  resume.addEventListener("click", () => {
    store.showMain();
    context.navigate("game");
  });
  const element = createElement(
    "section",
    { class: "custom", "aria-label": "Custom game" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close custom game", html: ICONS.close, onClick: () => context.back() }),
      createElement("span")
    ),
    createElement(
      "div",
      { class: "page" },
      createElement("h1", null, "Custom game"),
      createElement("div", { class: "group-label" }, "Difficulty"),
      createElement("div", { class: "group" }, difficulty.element, blurb),
      createElement("div", { class: "group-label" }, "Board size"),
      createElement("div", { class: "group size-group" }, sliderBox, createElement("div", { class: "size-row" }, preview, caption)),
      createElement("div", { class: "stack" }, start, resume),
      createElement("p", { class: "fine" }, "Custom puzzles have no level number and are not counted in your statistics.")
    )
  );
  let previewFor = 0;
  return {
    element,
    update() {
      const { difficulty: chosenDifficulty, size } = store.data.custom;
      difficulty.setValue(chosenDifficulty);
      if (slider.value !== String(size)) slider.value = String(size);
      slider.style.setProperty("--p", String(along(size)));
      slider.setAttribute("aria-valuetext", `${size} by ${size}`);
      for (const tick of ticks) tick.classList.toggle("on", Number(tick.dataset.tick) === size);
      blurb.textContent = BLURB[chosenDifficulty];
      caption.textContent = `${size} × ${size}`;
      if (previewFor !== size) {
        previewFor = size;
        preview.style.setProperty("--n", String(size));
        preview.replaceChildren(...Array.from({ length: size * size }, () => createElement("span")));
      }
      const game = store.game;
      const open = store.hasGameInProgress("custom") && !!game;
      resume.hidden = !open;
      if (open && game) resume.textContent = `Resume ${capitalize(game.puzzle.difficulty)} · ${game.puzzle.n}×${game.puzzle.n}`;
    }
  };
}
function createDailyScreen(context) {
  const { store } = context;
  const dateLine = createElement("p", { class: "daily-date" });
  const streakBanner = createStreakBanner();
  let opening = null;
  const paint = () => {
    const today = dateKey();
    dateLine.textContent = `${formatDate(today)} · ${store.dailiesDone(today)} of ${DIFFICULTIES.length} solved`;
    streakBanner.update(store.streak(), store.data.streak.best, store.dailiesDone(today), DIFFICULTIES.length);
    list.update(
      DIFFICULTIES.map((difficulty) => {
        const rec = store.dailyRecord(difficulty, today);
        const live = rec?.status === "playing" && store.game?.mode === "daily" && store.game.date === today && store.game.puzzle.difficulty === difficulty;
        return {
          difficulty,
          label: capitalize(difficulty),
          status: rec ? rec.status : "none",
          elapsedMs: live ? store.elapsedMs() : rec?.elapsedMs ?? 0,
          noHints: rec?.noHints ?? false,
          opening: opening === difficulty
        };
      })
    );
  };
  const list = createDailyList(async (difficulty) => {
    if (store.loading || opening) return;
    opening = difficulty;
    paint();
    try {
      await store.openDaily(difficulty);
      if (store.game?.mode === "daily") context.navigate("game");
    } finally {
      opening = null;
      paint();
    }
  });
  const element = createElement(
    "section",
    { class: "daily", "aria-label": "Daily puzzles" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close daily puzzles", html: ICONS.close, onClick: () => context.navigate("home") }),
      createElement("span")
    ),
    createElement(
      "div",
      { class: "page" },
      createElement("h1", null, "Daily puzzles"),
      dateLine,
      streakBanner.element,
      list.element,
      createElement("p", { class: "fine" }, "Everyone gets the same four puzzles each day. Your time is kept while the puzzle is open, even if you close the browser, and each puzzle is saved on this device. A new set arrives at midnight.")
    )
  );
  return {
    element,
    update: paint
  };
}
class BoardView {
  constructor(input) {
    __publicField(this, "input");
    __publicField(this, "frame");
    __publicField(this, "board");
    __publicField(this, "cells", []);
    __publicField(this, "classSignature", []);
    __publicField(this, "contentSignature", []);
    __publicField(this, "layoutKey", "");
    __publicField(this, "lastTick", -1);
    __publicField(this, "flashed", []);
    __publicField(this, "boardSize", 0);
    /** The finger being followed (a second finger is ignored), and where it was last seen. */
    __publicField(this, "pointer", null);
    __publicField(this, "last", null);
    __publicField(this, "rect", null);
    /** The click the browser sends after a touch was already handled as a touch. */
    __publicField(this, "ignoreClicksUntil", 0);
    /** Where the last touch lifted, and until when the click that follows it is to be swallowed. */
    __publicField(this, "ghost", null);
    __publicField(this, "onViewportChange", () => {
      this.rect = null;
      this.abort();
    });
    this.input = input;
    this.board = createElement("div", { class: "board", role: "group", "aria-label": "Puzzle board" });
    this.frame = createElement("div", { class: "board-frame" }, this.board);
    document.addEventListener(
      "click",
      (event) => {
        const ghost = this.ghost;
        if (!ghost) return;
        if (performance.now() > ghost.until) {
          this.ghost = null;
          return;
        }
        if (Math.hypot(event.clientX - ghost.x, event.clientY - ghost.y) > 24) return;
        this.ghost = null;
        event.stopPropagation();
        event.preventDefault();
      },
      true
    );
    this.board.addEventListener("pointerdown", (event) => this.onDown(event));
    document.addEventListener("pointermove", (event) => this.onMove(event), true);
    document.addEventListener("pointerup", (event) => this.onEnd(event, false), true);
    document.addEventListener("pointercancel", (event) => this.onEnd(event, true), true);
    window.addEventListener("blur", () => this.abort());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") this.abort();
    });
    const viewport = window.visualViewport;
    if (viewport) {
      viewport.addEventListener("resize", this.onViewportChange);
      viewport.addEventListener("scroll", this.onViewportChange);
    }
    this.board.addEventListener("click", (event) => {
      if (performance.now() < this.ignoreClicksUntil) return;
      const cell = event.target.closest(".cell");
      if (cell) this.input.cycle(Number(cell.dataset.i));
    });
    this.board.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const cell = event.target.closest(".cell");
      if (!cell) return;
      event.preventDefault();
      this.input.cycle(Number(cell.dataset.i));
    });
  }
  /** Prefer the painted cell under the finger (avoids iOS PWA rect drift); fall back to grid math. */
  cellAt(x, y) {
    if (this.boardSize === 0) return -1;
    const stack = typeof document.elementsFromPoint === "function" ? document.elementsFromPoint(x, y) : [];
    for (const node of stack) {
      if (!(node instanceof Element)) continue;
      const cell = node.closest?.(".cell");
      if (cell && cell.dataset.i != null && this.board.contains(cell)) {
        const i = Number(cell.dataset.i);
        if (Number.isInteger(i) && i >= 0 && i < this.boardSize * this.boardSize) return i;
      }
    }
    const bounds = this.rect ?? this.board.getBoundingClientRect();
    this.rect = bounds;
    if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) return -1;
    const col = Math.min(this.boardSize - 1, Math.floor((x - bounds.left) / bounds.width * this.boardSize));
    const row = Math.min(this.boardSize - 1, Math.floor((y - bounds.top) / bounds.height * this.boardSize));
    return row * this.boardSize + col;
  }
  /** Stop following a finger that can no longer report its lift (the app lost focus, say). */
  abort() {
    if (this.pointer === null) return;
    this.pointer = null;
    this.last = null;
    this.input.cancel();
  }
  onDown(event) {
    if (this.pointer !== null) {
      if (event.pointerId !== this.pointer) return;
      this.abort();
    }
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.rect = this.board.getBoundingClientRect();
    const cell = this.cellAt(event.clientX, event.clientY);
    if (cell < 0) return;
    this.pointer = event.pointerId;
    this.last = { x: event.clientX, y: event.clientY };
    this.ghost = null;
    this.ignoreClicksUntil = Number.POSITIVE_INFINITY;
    try {
      this.board.setPointerCapture(event.pointerId);
    } catch {
    }
    event.preventDefault();
    this.input.down(cell, event.timeStamp);
  }
  onMove(event) {
    if (event.pointerId !== this.pointer) return;
    const samples = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
    for (const sample of samples.length > 0 ? samples : [event]) this.walkTo(sample.clientX, sample.clientY);
  }
  /** Report every cell on the straight line from where the finger was to where it is. */
  walkTo(x, y) {
    const from = this.last;
    if (!from) return;
    const bounds = this.rect ?? this.board.getBoundingClientRect();
    this.rect = bounds;
    const cellPx = Math.min(bounds.width, bounds.height) / Math.max(1, this.boardSize);
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (cellPx / 3)));
    for (let i = 1; i <= steps; i++) {
      const cell = this.cellAt(from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps);
      if (cell >= 0) this.input.drag(cell);
    }
    this.last = { x, y };
  }
  onEnd(event, cancelled) {
    if (event.pointerId !== this.pointer) return;
    this.pointer = null;
    this.last = null;
    this.ignoreClicksUntil = performance.now() + 500;
    if (!cancelled) this.ghost = { x: event.clientX, y: event.clientY, until: performance.now() + 500 };
    try {
      this.board.releasePointerCapture(event.pointerId);
    } catch {
    }
    if (cancelled) this.input.cancel();
    else this.input.up();
  }
  /** Square size in CSS pixels. */
  resize(size) {
    const pixels = Math.max(0, Math.floor(size));
    this.frame.style.width = `${pixels}px`;
    this.frame.style.height = `${pixels}px`;
    const cell = this.boardSize > 0 ? pixels / this.boardSize : 40;
    this.frame.style.setProperty("--thick", `${Math.max(2, Math.round(cell / 13))}px`);
  }
  /** (Re)build the cells when the puzzle or its colours change. */
  layout(game) {
    const { n: size, regions } = game.puzzle;
    const key = `${size}|${regions.join("")}|${game.palette.join(",")}`;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.boardSize = size;
    this.board.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    this.board.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    this.board.replaceChildren();
    this.cells = [];
    this.classSignature = [];
    this.contentSignature = [];
    this.flashed = [];
    const thick = "var(--thick) solid var(--region-border)";
    const half = "calc(var(--thick) / 2) solid var(--region-border)";
    const thin = "1px solid var(--cell-line)";
    const none = "0 solid transparent";
    for (let i = 0; i < size * size; i++) {
      const row = rowOf(size, i);
      const col = colOf(size, i);
      const region = regions[i];
      const top = row === 0 ? thick : regions[i - size] !== region ? half : thin;
      const left = col === 0 ? thick : regions[i - 1] !== region ? half : thin;
      const right = col === size - 1 ? thick : regions[i + 1] !== region ? half : none;
      const bottom = row === size - 1 ? thick : regions[i + size] !== region ? half : none;
      const cellElement = createElement("div", {
        class: "cell",
        role: "button",
        tabindex: "0",
        "data-i": i,
        style: {
          backgroundColor: `var(--r${game.palette[region]})`,
          borderTop: top,
          borderLeft: left,
          borderRight: right,
          borderBottom: bottom
        }
      });
      cellElement.style.setProperty("--row", String(row));
      this.cells.push(cellElement);
      this.board.append(cellElement);
    }
    this.resize(this.frame.clientWidth);
  }
  render(game, view, conflicts, glyph = "king") {
    this.layout(game);
    const { n: size, regions } = game.puzzle;
    const selected = view.selected;
    const selectedRow = selected === null ? -1 : rowOf(size, selected);
    const selectedCol = selected === null ? -1 : colOf(size, selected);
    const selectedRegion = selected === null ? -1 : regions[selected];
    const hint = view.hint;
    const targets = new Set(hint?.targets ?? []);
    const related = new Set(hint?.related ?? []);
    const targetClass = hint && hint.kind === "elimination" ? "target" : "conflict";
    this.board.classList.toggle("solved", game.solved);
    this.board.classList.toggle("has-hint", !!hint);
    for (let i = 0; i < size * size; i++) {
      const cellElement = this.cells[i];
      const state = game.cells[i];
      const locked = game.revealed.has(i);
      let classes = "cell";
      if (selected === i) classes += " selected";
      else if (selected !== null && !hint && (rowOf(size, i) === selectedRow || colOf(size, i) === selectedCol || regions[i] === selectedRegion)) classes += " peer";
      if (locked) classes += " locked";
      if (hint) {
        if (related.has(i) && !targets.has(i)) classes += " related";
        else if (!targets.has(i)) classes += " dim";
      }
      if (targets.has(i)) classes += ` ${targetClass}`;
      if (conflicts.has(i)) classes += " conflict";
      if (this.classSignature[i] !== classes) {
        cellElement.className = classes;
        this.classSignature[i] = classes;
      }
      const content = `${state}${locked ? "L" : ""}|${glyph}`;
      if (this.contentSignature[i] !== content) {
        this.contentSignature[i] = content;
        cellElement.innerHTML = state === KING ? pieceMarkup(glyph) + (locked ? `<span class="lock-badge">${LOCK_SVG}</span>` : "") : isMarkValue(state) ? MARK_SVG : "";
        const what = state === KING ? locked ? "king, revealed and locked" : "king" : isMarkValue(state) ? "marked" : "empty";
        cellElement.setAttribute(
          "aria-label",
          `Row ${rowOf(size, i) + 1}, column ${colOf(size, i) + 1}, ${regionName(game.palette[regions[i]])} region, ${what}`
        );
      }
    }
    if (view.tick !== this.lastTick) {
      this.lastTick = view.tick;
      for (const cellElement of this.flashed) cellElement.classList.remove("shake", "reveal-flash");
      this.flashed = [];
      const flash = (cell, klass) => {
        if (cell === null) return;
        const cellElement = this.cells[cell];
        if (!cellElement) return;
        void cellElement.offsetWidth;
        cellElement.classList.add(klass);
        this.flashed.push(cellElement);
      };
      flash(view.lockedFlash, "shake");
      flash(view.revealedFlash, "reveal-flash");
    }
  }
}
const TOAST_MS = 4500;
const COMPLETION_DELAY_MS = 1e3;
function actionButton(kind, label, icon, onClick) {
  return createElement(
    "button",
    { type: "button", class: `action ${kind}`, "aria-label": label, onClick },
    createElement("span", { html: icon }),
    createElement("span", null, label)
  );
}
function createGameScreen(context) {
  const { store } = context;
  const board = new BoardView({
    down: (cell, now) => store.touchDown(cell, now),
    drag: (cell) => store.touchDrag(cell),
    up: () => store.touchUp(),
    cancel: () => store.touchCancel(),
    cycle: (cell) => store.tap(cell)
  });
  const levelEl = createElement("div", { class: "level" }, "Level 1");
  const subEl = createElement("div", { class: "sub" }, "");
  const boardArea = createElement("div", { class: "board-area" }, board.frame);
  const hintCard = createElement("div", { class: "hint-card", role: "status", "aria-live": "polite", hidden: true });
  hintCard.addEventListener("click", () => store.dismissHint());
  const toast = createElement("div", { class: "toast", role: "status", "aria-live": "polite", hidden: true });
  const undoButton = actionButton("undo", "Undo", ICONS.undo, () => store.undo());
  const redoButton = actionButton("redo", "Redo", ICONS.redo, () => store.redo());
  const hintButton = actionButton("hint", "Hint", ICONS.hint, () => store.useHint());
  const revealButton = actionButton("reveal", "Reveal", ICONS.reveal, () => store.useReveal());
  const restartButton = actionButton("restart", "Restart", ICONS.restart, async () => {
    if (store.hasUnsavedProgress()) {
      const ok = await context.confirm({
        title: "Restart this puzzle?",
        body: "Your board will be cleared. If you have used a hint on it, that still counts.",
        confirmLabel: "Restart",
        danger: true
      });
      if (!ok) return;
    }
    store.restart();
  });
  const newPuzzle = async () => {
    if (store.hasUnsavedProgress()) {
      const ok = await context.confirm({
        title: "Start a new puzzle?",
        body: "Your unfinished puzzle will be replaced. It will not count as completed.",
        confirmLabel: "New puzzle",
        danger: true
      });
      if (!ok) return;
    }
    if (store.game?.mode === "custom") await store.startCustom();
    else await store.startLevel();
  };
  function openMenu() {
    if (store.game?.mode === "daily") {
      const sheet2 = context.sheet([
        createElement("h2", null, "Daily puzzle"),
        createElement(
          "div",
          { class: "stack" },
          createElement(
            "button",
            {
              type: "button",
              class: "btn-quiet",
              onClick: () => {
                sheet2.close();
                context.navigate("daily");
              }
            },
            "All daily puzzles"
          )
        )
      ]);
      return;
    }
    if (store.game?.mode === "custom") {
      const sheet2 = context.sheet([
        createElement("h2", null, "Custom puzzle"),
        createElement(
          "div",
          { class: "stack" },
          createElement(
            "button",
            {
              type: "button",
              class: "btn-quiet",
              onClick: async () => {
                sheet2.close();
                await newPuzzle();
              }
            },
            "New puzzle, same settings"
          ),
          createElement(
            "button",
            {
              type: "button",
              class: "btn-quiet",
              onClick: () => {
                sheet2.close();
                context.navigate("custom");
              }
            },
            "Change size or difficulty"
          )
        )
      ]);
      return;
    }
    let pendingDifficulty = store.difficulty;
    const difficultyControl = createSegmentedControl("Difficulty", DIFFICULTY_OPTIONS, pendingDifficulty, (to) => {
      pendingDifficulty = to;
    });
    const sheet = context.sheet([
      createElement("h2", null, "New puzzle"),
      createElement("div", { class: "field-label" }, "Difficulty"),
      difficultyControl.element,
      createElement(
        "div",
        { class: "stack" },
        createElement(
          "button",
          {
            type: "button",
            class: "btn-primary",
            "aria-label": "Start puzzle",
            onClick: async () => {
              sheet.close();
              if (store.hasUnsavedProgress()) {
                const ok = await context.confirm({
                  title: "Start a new puzzle?",
                  body: "Your unfinished puzzle will be replaced. It will not count as completed.",
                  confirmLabel: "New puzzle",
                  danger: true
                });
                if (!ok) return;
              }
              if (pendingDifficulty !== store.difficulty) store.setDifficulty(pendingDifficulty);
              await store.startLevel();
            }
          },
          "Start puzzle"
        )
      )
    ]);
  }
  const playArea = createElement(
    "div",
    { class: "play-area" },
    boardArea,
    createElement("nav", { class: "actions", "aria-label": "Actions" }, undoButton, redoButton, hintButton, revealButton, restartButton)
  );
  const element = createElement(
    "section",
    { class: "game", "aria-label": "Puzzle" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Back to home", html: ICONS.back, onClick: () => context.navigate("home") }),
      createElement("div", { class: "title" }, levelEl, subEl),
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Puzzle menu", html: ICONS.menu, onClick: openMenu })
    ),
    playArea,
    hintCard,
    toast
  );
  const fit = () => {
    const style = getComputedStyle(boardArea);
    const width = boardArea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const hgt = boardArea.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    board.resize(Math.min(width, hgt));
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(boardArea);
  window.addEventListener("resize", fit);
  const viewport = window.visualViewport;
  if (viewport) {
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
  }
  let hintSig = "";
  let hintHide;
  function renderHint() {
    const hint = store.view.hint;
    const sig = hint ? `${hint.kind}|${hint.text}|${store.view.tick}` : "";
    if (sig === hintSig) return;
    hintSig = sig;
    clearTimeout(hintHide);
    if (hint) {
      const warn = hint.kind === "conflict" || hint.kind === "deadEnd";
      hintCard.dataset.tone = warn ? "warn" : "info";
      hintCard.replaceChildren(
        createElement("span", { html: warn ? ICONS.warn : ICONS.hint }),
        createElement("p", null, hint.text),
        createElement("button", {
          type: "button",
          class: "hint-close",
          "aria-label": "Dismiss hint",
          html: ICONS.close,
          onClick: (event) => {
            event.stopPropagation();
            store.dismissHint();
          }
        })
      );
      hintCard.scrollTop = 0;
      hintCard.hidden = false;
      void hintCard.offsetWidth;
      hintCard.classList.add("show");
    } else {
      hintCard.classList.remove("show");
      hintHide = setTimeout(() => {
        hintCard.hidden = true;
        hintCard.replaceChildren();
      }, 340);
    }
  }
  let toastSig = "";
  let toastHide;
  let toastTimer;
  function renderToast() {
    const notice = store.view.notice;
    const sig = notice ? `${notice.tone}|${notice.text}|${store.view.tick}` : "";
    if (sig === toastSig) return;
    toastSig = sig;
    clearTimeout(toastHide);
    clearTimeout(toastTimer);
    if (notice) {
      toast.textContent = notice.text;
      toast.dataset.tone = notice.tone;
      toast.hidden = false;
      void toast.offsetWidth;
      toast.classList.add("show");
      toastTimer = setTimeout(() => store.dismissHint(), TOAST_MS);
    } else {
      toast.classList.remove("show");
      toastHide = setTimeout(() => {
        toast.hidden = true;
      }, 340);
    }
  }
  let completionEl = null;
  let completionTimer;
  function renderCompletion() {
    const done = store.view.completion;
    if (done && !completionEl && completionTimer === void 0) {
      completionTimer = setTimeout(() => {
        completionTimer = void 0;
        if (store.view.completion === done) showCompletion(done);
      }, COMPLETION_DELAY_MS);
    } else if (!done) {
      clearTimeout(completionTimer);
      completionTimer = void 0;
      if (completionEl) {
        completionEl.remove();
        completionEl = null;
      }
    }
  }
  function showCompletion(done) {
    const custom = done.mode === "custom";
    const daily = done.mode === "daily";
    const nextLabel = daily ? "Daily puzzles" : custom ? "New puzzle" : "Next level";
    const next = createElement("button", { type: "button", class: "btn-primary", "aria-label": nextLabel }, nextLabel);
    next.addEventListener("click", async () => {
      if (daily) {
        context.navigate("daily");
        return;
      }
      if (store.loading) return;
      const spinner = setTimeout(() => next.classList.add("busy"), 160);
      try {
        if (custom) await store.startCustom();
        else await store.startLevel();
      } finally {
        clearTimeout(spinner);
        next.classList.remove("busy");
      }
    });
    const title = daily ? "Daily complete" : custom ? "Puzzle complete" : `Level ${done.level} complete`;
    const subText = `${formatDuration(done.elapsedMs)}${done.noHints ? " · no hints used" : " · solved with a little help"}`;
    const streak = store.streak();
    const dance = store.data.settings.dancingCat ? createElement(
      "div",
      { class: "dance-cat-stage", "aria-hidden": "true" },
      createElement("img", {
        class: "dance-cat",
        src: dancingCelebrationUrl(store.data.settings.glyph),
        alt: ""
      })
    ) : null;
    completionEl = createElement(
      "div",
      { class: "modal docked", role: "dialog", "aria-modal": "true", "aria-label": title },
      dance,
      createElement(
        "div",
        { class: "card" },
        createElement("h2", null, title),
        createElement("p", { class: done.noHints ? "sub good" : "sub" }, subText),
        daily && streak > 0 ? createElement("p", { class: "streak-line" }, createElement("span", { html: ICONS.flame }), `${streak}-day streak`) : null,
        createElement(
          "div",
          { class: "stack" },
          next,
          createElement("button", { type: "button", class: "btn-quiet", onClick: () => context.navigate("home") }, "Home")
        )
      )
    );
    guardTapThrough(completionEl);
    element.append(completionEl);
  }
  function renderSub() {
    const game = store.game;
    if (!game) return;
    const size = `${capitalize(game.puzzle.difficulty)} · ${game.puzzle.n}×${game.puzzle.n}`;
    subEl.textContent = game.mode === "daily" && game.date ? `${formatDate(game.date)} · ${size} · ${formatDuration(store.elapsedMs())}` : `${size} · ${formatDuration(store.elapsedMs())}`;
  }
  let ticks = 0;
  const clockTimer = setInterval(() => {
    if (!element.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!store.clock.running) return;
    renderSub();
    if (++ticks % 10 === 0) store.checkpoint();
  }, 1e3);
  let fittedFor = "";
  return {
    element,
    onShow() {
      requestAnimationFrame(fit);
    },
    update() {
      const game = store.game;
      board.frame.hidden = !game;
      if (game) {
        const key = `${game.puzzle.seed}:${game.puzzle.n}`;
        if (key !== fittedFor) {
          fittedFor = key;
          requestAnimationFrame(fit);
        }
        levelEl.textContent = game.mode === "custom" ? "Custom" : game.mode === "daily" ? "Daily" : `Level ${game.level}`;
        renderSub();
        board.render(game, store.view, conflictingKings(conflictsOf(game)), store.data.settings.glyph);
        undoButton.disabled = !store.canUndo;
        redoButton.disabled = !store.canRedo;
        hintButton.disabled = game.solved;
        revealButton.disabled = game.solved;
        restartButton.disabled = game.solved;
      } else {
        levelEl.textContent = `Level ${store.level}`;
        subEl.textContent = capitalize(store.difficulty);
        undoButton.disabled = true;
        redoButton.disabled = true;
      }
      hintButton.hidden = !store.data.settings.hintEnabled;
      revealButton.hidden = !store.data.settings.revealEnabled;
      renderHint();
      renderToast();
      renderCompletion();
    }
  };
}
function rule(title, body) {
  return createElement("div", { class: "rule" }, createElement("h2", null, title), createElement("p", null, body));
}
function createRulesScreen(context) {
  const element = createElement(
    "section",
    { class: "rules", "aria-label": "How to play" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close how to play", html: ICONS.close, onClick: () => context.back() }),
      createElement("span")
    ),
    createElement(
      "div",
      { class: "page" },
      createElement("h1", null, "How to play"),
      createElement(
        "div",
        { class: "group rules-list" },
        rule(
          "Place the kings",
          "Put exactly one king in every row, every column and every coloured region."
        ),
        rule(
          "They may not touch",
          "Two kings may not sit next to each other, not even diagonally. Every surrounding cell of a king must stay empty of kings."
        ),
        rule(
          "Marks help you think",
          "Click or tap a cell once to put an X on it, or again to clear it. Press and drag (or click and drag) to mark or clear a run of empty cells. Two quick clicks or taps place a king; one click or tap on a king takes it off. Keyboard and assistive technology advance a focused cell through empty, X and king."
        ),
        rule(
          "Mistakes show up",
          "If two kings share a row, column or region, or if they touch, those cells are outlined at once. The puzzle finishes by itself when every king is placed and none break a rule."
        ),
        rule(
          "Hints and Reveal",
          "Hint explains a real deduction without naming a king. Reveal King places one correct king and locks it. You can turn either button off in Settings. A setting can also warn you when a king you place is not in the unique solution — that counts as a hint for your statistics."
        ),
        rule(
          "Daily puzzles",
          "Every day has four puzzles, one for each difficulty, the same for everyone. Each keeps its own board and its own time, which is saved while the puzzle is open (even if you close the browser) and stays on record once you have solved it. They never touch your level counters."
        ),
        rule(
          "Custom games",
          "Choose any difficulty and a board from 5×5 up to 15×15. Custom puzzles have no level number and are not counted in your statistics. The four standard difficulties keep their own board sizes."
        )
      )
    )
  );
  return {
    element,
    update() {
    }
  };
}
function createSettingsScreen(context) {
  const { store } = context;
  const settings = () => store.data.settings;
  const glyph = createPickerRow(
    "King icon",
    KING_GLYPHS.map((id) => ({ value: id, label: GLYPH_LABELS[id], markup: pieceMarkup(id) })),
    () => settings().glyph,
    (value) => store.setGlyph(value),
    "glyph-grid"
  );
  return buildSettingsScreen({
    gameName: "Kings",
    groups: [
      { label: "King icon", rows: [glyph], className: "glyph-group" },
      {
        label: "Hints",
        rows: [
          createToggleRow("Hint button", "Shows a button that explains a real deduction without naming a king.", () => settings().hintEnabled, (on) => store.setHintEnabled(on)),
          createToggleRow("Reveal King button", "Shows a button that places one correct king for you.", () => settings().revealEnabled, (on) => store.setRevealEnabled(on)),
          createToggleRow(
            "Warn wrong kings",
            "If you place a king that is not in the unique solution, the cell shakes and a note tells you. Counts as a hint for your statistics.",
            () => settings().verifyKings,
            (on) => store.setVerifyKings(on)
          )
        ]
      },
      {
        label: "Playing",
        rows: [
          createToggleRow(
            "Auto-X on place",
            "When you place a king, mark its row, column, coloured region and eight neighbours. Off by default.",
            () => settings().autoMark,
            (on) => store.setAutoMark(on)
          ),
          createToggleRow(
            "Dance on win",
            "When you finish a puzzle, show a dancing version of your king icon on the completion card (a random clip each time). Off by default.",
            () => settings().dancingCat,
            (on) => store.setDancingCat(on)
          )
        ]
      }
    ],
    onClose: () => context.navigate("home"),
    onOpenRules: () => context.navigate("rules"),
    confirm: (options) => context.confirm(options),
    deleteSummary: "every level you have completed, your statistics, your daily records, your custom game choices, the puzzle in progress and your settings",
    async onDelete() {
      await store.deleteAllData();
      context.navigate("home");
    }
  });
}
function createStatsScreen(context) {
  const { store } = context;
  const cell = (stat) => createElement("div", { class: "num", "data-stat": stat }, "0");
  const rows = DIFFICULTIES.map((difficulty) => ({
    d: difficulty,
    completed: cell(`${difficulty}-completed`),
    noHints: cell(`${difficulty}-no-hints`),
    best: cell(`${difficulty}-best`)
  }));
  const totalCompleted = cell("total-completed");
  const totalNoHints = cell("total-no-hints");
  const element = createElement(
    "section",
    { class: "stats", "aria-label": "Statistics" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close statistics", html: ICONS.close, onClick: () => context.navigate("home") }),
      createElement("span")
    ),
    createElement(
      "div",
      { class: "page" },
      createElement("h1", null, "Statistics"),
      createElement(
        "div",
        { class: "group stat-table wide", role: "table", "aria-label": "Levels completed per difficulty" },
        createElement(
          "div",
          { class: "head", role: "row" },
          createElement("span"),
          createElement("span", { role: "columnheader" }, "Completed"),
          createElement("span", { role: "columnheader" }, "No hints"),
          createElement("span", { role: "columnheader" }, "Best")
        ),
        ...rows.map(
          (row) => createElement("div", { class: "line", role: "row", "data-difficulty": row.d }, createElement("span", { class: "name", role: "rowheader" }, capitalize(row.d)), row.completed, row.noHints, row.best)
        ),
        createElement("div", { class: "line total", role: "row" }, createElement("span", { class: "name", role: "rowheader" }, "Total"), totalCompleted, totalNoHints, createElement("span"))
      ),
      createElement(
        "p",
        { class: "fine" },
        "Each difficulty counts its own levels. Best time is the fastest numbered level finish. A level counts as completed without hints only if you used neither the Hint nor Reveal King on it. Restart does not count as a hint. Custom games are not counted."
      )
    )
  );
  return {
    element,
    update() {
      for (const row of rows) {
        const stat = store.data.stats[row.d];
        row.completed.textContent = String(stat.completed);
        row.noHints.textContent = String(stat.noHints);
        row.best.textContent = stat.bestMs === null ? "–" : formatDuration(stat.bestMs);
      }
      const total = totalStats(store.data.stats);
      totalCompleted.textContent = String(total.completed);
      totalNoHints.textContent = String(total.noHints);
    }
  };
}
function sketch(rows, solution) {
  const letters = [];
  const regions = [...rows.join("")].map((letter) => {
    if (!letters.includes(letter)) letters.push(letter);
    return letters.indexOf(letter);
  });
  return { n: rows.length, regions, solution: solution.slice(), difficulty: "easy", seed: 0, grade: { maxLevel: 0, score: 0, steps: 0 } };
}
function kingsTutorial() {
  const puzzle = sketch(["AABBB", "ACCBB", "ACCCB", "DDCEE", "DDEEE"], [0, 2, 4, 1, 3]);
  return [
    {
      title: "Kings never touch — even at corners",
      stage: { puzzle, kings: [0, 6], goal: (game) => kingsOf(game).length === 1 }
    },
    {
      title: "One king per row, column, and colour",
      stage: { puzzle, kings: [0, 7], autoX: true }
    }
  ];
}
function createKingsPlayer(context, changed) {
  let stage = null;
  let game = null;
  const goalMet = () => {
    if (!stage || !game || stage.readOnly) return false;
    return stage.goal ? stage.goal(game) : isComplete(game);
  };
  const locked = () => !game || !!stage?.readOnly || goalMet();
  const render = () => {
    if (!stage || !game) return;
    const met = goalMet();
    game.solved = !!stage.readOnly || met;
    const view = { ...freshView(), hint: stage.highlight && !met ? { kind: "elimination", text: "", targets: stage.highlight, related: [] } : null };
    board.render(game, view, conflictingKings(conflictsOf(game)), context.store.data.settings.glyph);
  };
  const afterMove = () => {
    if (game && stage?.autoX) refreshAutoMarks(game, true);
    render();
    changed();
  };
  const ops = {
    stateOf(cell) {
      const value = game?.cells[cell] ?? EMPTY;
      return value === KING ? "king" : isMarkValue(value) ? "mark" : "empty";
    },
    put(cell, to) {
      if (!game) return;
      game.cells[cell] = to === "king" ? KING : to === "mark" ? MARK : EMPTY;
      afterMove();
    },
    refused() {
    },
    finish() {
    }
  };
  const gesture = new BoardGesture(ops);
  const input = {
    down(cell, now) {
      if (!locked()) gesture.begin(cell, now);
    },
    drag: (cell) => gesture.drag(cell),
    up: () => gesture.end(),
    cancel: () => gesture.cancel(),
    cycle(cell) {
      if (locked() || !game) return;
      tapCell(game, cell);
      afterMove();
    }
  };
  const board = new BoardView(input);
  return {
    element: board.frame,
    load(next) {
      stage = next;
      game = createGame(next.puzzle, 0, assignColors(next.puzzle.n, next.puzzle.regions, 1), "custom");
      for (const cell of next.kings ?? []) game.cells[cell] = KING;
      for (const cell of next.marks ?? []) game.cells[cell] = MARK;
      if (next.autoX) refreshAutoMarks(game, true);
      gesture.reset();
      render();
    },
    resize: (width, height) => board.resize(Math.min(width, height)),
    done: () => goalMet()
  };
}
function createTutorialScreenForKings(context) {
  return createTutorialScreen({
    gameName: "Kings",
    steps: kingsTutorial,
    createPlayer: (changed) => createKingsPlayer(context, changed),
    onOpen: () => context.store.markTutorialSeen(),
    close: () => context.navigate("home")
  });
}
const REST = {
  home: "under",
  game: "right",
  settings: "below",
  stats: "below",
  custom: "below",
  rules: "below",
  daily: "below",
  tutorial: "below"
};
class App {
  constructor(root, store, shell) {
    __publicField(this, "root");
    __publicField(this, "store");
    __publicField(this, "shell");
    __publicField(this, "screens");
    __publicField(this, "current", "home");
    /** The screen we navigated away from, so back() can return to it. */
    __publicField(this, "previous", "home");
    this.root = root;
    this.store = store;
    this.shell = shell;
    this.screens = {
      home: createHomeScreen(this),
      game: createGameScreen(this),
      settings: createSettingsScreen(this),
      stats: createStatsScreen(this),
      custom: createCustomScreen(this),
      rules: createRulesScreen(this),
      daily: createDailyScreen(this),
      tutorial: createTutorialScreenForKings(this)
    };
    for (const screen of Object.values(this.screens)) {
      screen.element.classList.add("screen");
      root.append(screen.element);
    }
    this.applyPositions();
    store.subscribe(() => this.update());
    for (const screen of Object.values(this.screens)) screen.update();
    if (!store.data.tutorialSeen) this.navigate("tutorial");
  }
  navigate(to) {
    if (to === this.current) return;
    const leaving = this.current;
    this.previous = leaving;
    this.current = to;
    this.applyPositions();
    if (leaving === "game") this.store.pauseClock();
    this.screens[leaving].onHide?.();
    this.screens[leaving].update();
    this.screens[to].update();
    if (to === "game") this.store.resumeClock();
    this.screens[to].onShow?.();
  }
  back() {
    this.navigate(this.previous === this.current ? "home" : this.previous);
  }
  exit() {
    this.shell.exit();
  }
  /** Remove every screen (the shell is leaving Kings). */
  dispose() {
    for (const screen of Object.values(this.screens)) screen.element.remove();
  }
  confirm(options) {
    return confirmSheet(this.root, options);
  }
  sheet(content, onClose) {
    return openSheet(this.root, content, onClose);
  }
  /** Re-render what the player can see. Hidden screens catch up when they are navigated to. */
  update() {
    this.screens[this.current].update();
  }
  applyPositions() {
    for (const name of Object.keys(this.screens)) {
      let position;
      if (name === this.current) position = "active";
      else if (name === "game" && this.current === "custom" && this.previous === "game") position = "under";
      else position = REST[name];
      const element = this.screens[name].element;
      element.dataset.pos = position;
      const visible = name === this.current;
      element.toggleAttribute("inert", !visible);
      element.setAttribute("aria-hidden", visible ? "false" : "true");
    }
  }
}
function WorkerWrapper(options) {
  return new Worker(
    "" + new URL("generator.worker-CNn-XoIh.js", import.meta.url).href,
    {
      name: options?.name
    }
  );
}
const spawnGeneratorWorker = () => {
  if (typeof Worker === "undefined") return null;
  return new WorkerWrapper();
};
async function mount(host, shell) {
  let storeRef = null;
  const source = new PuzzleSource(spawnGeneratorWorker, () => storeRef?.data.recent ?? []);
  const store = await Store.create({
    storage: webStorage,
    source,
    assignColors: (size, regions) => assignColors(size, regions, randomSeed()),
    regionName
  });
  storeRef = store;
  applyTheme(siteTheme.get());
  store.setTheme(siteTheme.get());
  const offTheme = siteTheme.subscribe((theme) => store.setTheme(theme));
  const offStore = store.subscribe(() => {
    if (store.data.settings.theme !== siteTheme.get()) siteTheme.set(store.data.settings.theme);
  });
  const app = new App(host, store, shell);
  store.warmUp();
  const flush = () => {
    store.pauseClock();
    void store.flush();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible" && app.current === "game") store.resumeClock();
  };
  document.addEventListener("puzzles:flush", flush);
  document.addEventListener("visibilitychange", onVisible);
  return {
    async destroy() {
      store.pauseClock();
      document.removeEventListener("puzzles:flush", flush);
      document.removeEventListener("visibilitychange", onVisible);
      offTheme();
      offStore();
      app.dispose();
      source.dispose();
      await store.flush();
    }
  };
}
const gameModule = { mount };
export {
  gameModule,
  mount
};
