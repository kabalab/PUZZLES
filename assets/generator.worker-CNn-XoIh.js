var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
(function() {
  "use strict";
  const cellOf = (size, row, col) => row * size + col;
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
  function regionSizes(size, regions) {
    const sizes = new Array(size).fill(0);
    for (let i = 0; i < size * size; i++) sizes[regions[i]]++;
    return sizes;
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
  class SeededRandom {
    constructor(seed) {
      __publicField(this, "stateA");
      __publicField(this, "stateB");
      __publicField(this, "stateC");
      __publicField(this, "stateD");
      let splitmixState = seed | 0;
      const nextSplitmix = () => {
        splitmixState = splitmixState + 2654435769 | 0;
        let mixed = splitmixState;
        mixed = Math.imul(mixed ^ mixed >>> 16, 2246822507);
        mixed = Math.imul(mixed ^ mixed >>> 13, 3266489909);
        return mixed ^ mixed >>> 16 | 0;
      };
      this.stateA = nextSplitmix();
      this.stateB = nextSplitmix();
      this.stateC = nextSplitmix();
      this.stateD = nextSplitmix();
      for (let i = 0; i < 15; i++) this.nextUint32();
    }
    /** Next unsigned 32-bit integer. */
    nextUint32() {
      const output = (this.stateA + this.stateB | 0) + this.stateD | 0;
      this.stateD = this.stateD + 1 | 0;
      this.stateA = this.stateB ^ this.stateB >>> 9;
      this.stateB = this.stateC + (this.stateC << 3) | 0;
      this.stateC = this.stateC << 21 | this.stateC >>> 11;
      this.stateC = this.stateC + output | 0;
      return output >>> 0;
    }
    /** Float in [0, 1). */
    nextFloat() {
      return this.nextUint32() / 4294967296;
    }
    /** Integer in [0, n). */
    nextInt(limit) {
      return Math.floor(this.nextFloat() * limit);
    }
    /** Float in [lo, hi). */
    nextFloatBetween(min, max) {
      return min + (max - min) * this.nextFloat();
    }
    chance(probability) {
      return this.nextFloat() < probability;
    }
    pickOne(items) {
      return items[this.nextInt(items.length)];
    }
    /** In-place Fisher-Yates shuffle; returns the same array for chaining. */
    shuffle(items) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = this.nextInt(i + 1);
        const swapped = items[i];
        items[i] = items[j];
        items[j] = swapped;
      }
      return items;
    }
    /** Derive an independent child generator (used to give each attempt its own stream). */
    fork() {
      return new SeededRandom(this.nextUint32());
    }
  }
  function randomSeed() {
    const globalScope = globalThis;
    if (globalScope.crypto?.getRandomValues) {
      const randomValues = new Uint32Array(1);
      globalScope.crypto.getRandomValues(randomValues);
      return randomValues[0];
    }
    return Math.floor(Math.random() * 4294967296) >>> 0;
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
  const DIFFICULTIES = ["easy", "medium", "hard", "expert"];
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
  const scope = self;
  const jobs = /* @__PURE__ */ new Map();
  scope.onmessage = (event) => {
    const message = event.data;
    if (message.type === "cancel") {
      const control2 = jobs.get(message.id);
      if (control2) control2.cancelled = true;
      return;
    }
    const control = { cancelled: false };
    jobs.set(message.id, control);
    generatePuzzleAsync(
      { difficulty: message.difficulty, size: message.size, seed: message.seed, avoid: new Set(message.avoid) },
      control,
      6
    ).then((puzzle) => {
      jobs.delete(message.id);
      if (puzzle) scope.postMessage({ type: "done", id: message.id, puzzle });
      else scope.postMessage({ type: "cancelled", id: message.id });
    }).catch((error) => {
      jobs.delete(message.id);
      scope.postMessage({ type: "error", id: message.id, message: error instanceof Error ? error.message : String(error) });
    });
  };
})();
