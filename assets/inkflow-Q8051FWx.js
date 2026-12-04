var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { i as isDifficulty, S as Session, D as DIFFICULTY_OPTIONS, e as entryButton, m as mountGame } from "./mountGame-ByytSXYx.js";
import { i as isPlainObject, a as isIntegerInRange, v as mixSeed, g as registerThemeExtension, u as siteTheme, h as createElement, j as createSegmentedControl, I as ICONS, k as capitalize, t as applyTheme } from "./index-DlRwLAiw.js";
import { S as SeededRandom, r as randomSeed, h as hapticTap, f as formatDuration, d as createPickerRow, g as createToggleRow } from "./tutorialScreen-Cd9ffoCQ.js";
const BLANK = 0;
const INK_A = 1;
const INK_B = 2;
const DOT = 3;
const AUTO_MARK = 4;
const isInk = (value) => value === INK_A || value === INK_B;
const isMark = (value) => value === DOT || value === AUTO_MARK;
const INK_VARIANTS = [
  { id: "one", label: "One ink" },
  { id: "two", label: "Two inks" }
];
const inkCount = (variant) => variant === "two" ? 2 : 1;
const SIZES = { easy: 5, medium: 6, hard: 7, expert: 8 };
const RIBBON_SIZE = 6;
const FREE = 0;
const GIVEN_A = 1;
const GIVEN_B = 2;
const FIXED_EMPTY = 3;
const PUZZLE_FORMAT = 2;
const isLocked = (puzzle, cell) => puzzle.clues[cell] >= 0 || puzzle.fixed[cell] !== FREE;
const GALLERY_LIMIT = 120;
const RIBBON_BOARD_CELL_COUNT = RIBBON_SIZE * RIBBON_SIZE;
const emptyRibbonStats = () => ({ boards: 0, noHints: 0, longest: 0 });
const defaultExtra = () => ({
  ribbons: {},
  ribbonStats: { one: emptyRibbonStats(), two: emptyRibbonStats() },
  gallery: [],
  nextDrawingId: 1
});
function parseRibbon(raw) {
  if (!isPlainObject(raw) || raw.v !== PUZZLE_FORMAT) return null;
  if (!isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty) || !isIntegerInRange(raw.current, 0, 1e6)) return null;
  const boards = {};
  if (isPlainObject(raw.boards)) {
    for (const [key, value] of Object.entries(raw.boards)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index > raw.current || !isPlainObject(value)) continue;
      const cells = value.cells;
      if (!Array.isArray(cells) || cells.length !== RIBBON_BOARD_CELL_COUNT || !cells.every((value2) => isIntegerInRange(value2, BLANK, AUTO_MARK))) continue;
      boards[key] = {
        cells,
        solved: value.solved === true,
        usedHelp: value.usedHelp === true,
        elapsedMs: typeof value.elapsedMs === "number" && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 ? Math.round(value.elapsedMs) : 0
      };
    }
  }
  for (let index = 0; index < raw.current; index++) if (!boards[String(index)]?.solved) return null;
  return {
    v: PUZZLE_FORMAT,
    seed: raw.seed,
    difficulty: raw.difficulty,
    current: raw.current,
    boards,
    startedAt: typeof raw.startedAt === "number" && Number.isFinite(raw.startedAt) ? raw.startedAt : 0
  };
}
function parseStats(raw) {
  const stats = isPlainObject(raw) ? raw : {};
  const boards = isIntegerInRange(stats.boards, 0, 1e9) ? stats.boards : 0;
  return {
    boards,
    noHints: isIntegerInRange(stats.noHints, 0, boards) ? stats.noHints : 0,
    longest: isIntegerInRange(stats.longest, 0, 1e9) ? stats.longest : 0
  };
}
function parseDrawing(raw) {
  if (!isPlainObject(raw)) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 4, 10) || !isIntegerInRange(raw.id, 0, 1e9)) return null;
  const inks = raw.inks === 2 ? 2 : raw.inks === 1 ? 1 : null;
  if (!inks || !isDifficulty(raw.difficulty)) return null;
  const cells = raw.cells;
  if (!Array.isArray(cells) || cells.length !== size * size || !cells.every((value) => isIntegerInRange(value, 0, inks))) return null;
  if (raw.kind !== "level" && raw.kind !== "daily" && raw.kind !== "ribbon") return null;
  return {
    id: raw.id,
    n: size,
    inks,
    cells,
    difficulty: raw.difficulty,
    kind: raw.kind,
    elapsedMs: typeof raw.elapsedMs === "number" && Number.isFinite(raw.elapsedMs) && raw.elapsedMs >= 0 ? Math.round(raw.elapsedMs) : 0,
    at: typeof raw.at === "number" && Number.isFinite(raw.at) ? raw.at : 0
  };
}
function parseInkExtra(raw) {
  const extra = defaultExtra();
  if (!isPlainObject(raw)) return extra;
  if (isPlainObject(raw.ribbons)) {
    const one = parseRibbon(raw.ribbons.one);
    const two = parseRibbon(raw.ribbons.two);
    if (one) extra.ribbons.one = one;
    if (two) extra.ribbons.two = two;
  }
  if (isPlainObject(raw.ribbonStats)) {
    extra.ribbonStats = { one: parseStats(raw.ribbonStats.one), two: parseStats(raw.ribbonStats.two) };
  }
  if (Array.isArray(raw.gallery)) {
    for (const item of raw.gallery) {
      const drawing = parseDrawing(item);
      if (drawing) extra.gallery.push(drawing);
      if (extra.gallery.length >= GALLERY_LIMIT) break;
    }
  }
  const maxId = extra.gallery.reduce((highest, drawing) => Math.max(highest, drawing.id), 0);
  extra.nextDrawingId = isIntegerInRange(raw.nextDrawingId, 1, 1e9) ? Math.max(raw.nextDrawingId, maxId + 1) : maxId + 1;
  return extra;
}
function addDrawing(extra, drawing) {
  extra.gallery.unshift({ ...drawing, id: extra.nextDrawingId++ });
  if (extra.gallery.length > GALLERY_LIMIT) extra.gallery.length = GALLERY_LIMIT;
}
const geometryCache = /* @__PURE__ */ new Map();
function boardGeometry(size) {
  const cached = geometryCache.get(size);
  if (cached) return cached;
  const cellCount = size * size;
  const neighbours = [];
  const ring = [];
  const ROW_STEPS = [-1, -1, 0, 1, 1, 1, 0, -1];
  const COL_STEPS = [0, 1, 1, 1, 0, -1, -1, -1];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const cellNeighbours = [];
      if (row > 0) cellNeighbours.push((row - 1) * size + col);
      if (col > 0) cellNeighbours.push(row * size + col - 1);
      if (col < size - 1) cellNeighbours.push(row * size + col + 1);
      if (row < size - 1) cellNeighbours.push((row + 1) * size + col);
      neighbours.push(cellNeighbours);
      ring.push(
        ROW_STEPS.map((rowStep, direction) => {
          const ringRow = row + rowStep;
          const ringCol = col + COL_STEPS[direction];
          return ringRow < 0 || ringCol < 0 || ringRow >= size || ringCol >= size ? -1 : ringRow * size + ringCol;
        })
      );
    }
  }
  const blocks = [];
  const blocksOf = Array.from({ length: cellCount }, () => []);
  for (let row = 0; row < size - 1; row++) {
    for (let col = 0; col < size - 1; col++) {
      const cells = [row * size + col, row * size + col + 1, (row + 1) * size + col, (row + 1) * size + col + 1];
      const blockId = blocks.length;
      blocks.push(cells);
      for (const cell of cells) blocksOf[cell].push(blockId);
    }
  }
  const geometry = { size, cellCount, neighbours, ring, blocks, blocksOf };
  geometryCache.set(size, geometry);
  return geometry;
}
function runLengths(mask) {
  if (mask === 0) return [];
  if (mask === 255) return [8];
  let start2 = 0;
  while (mask >> start2 & 1) start2++;
  const lengths = [];
  let run = 0;
  for (let step = 1; step <= 8; step++) {
    const position = (start2 + step) % 8;
    if (mask >> position & 1) run++;
    else if (run > 0) {
      lengths.push(run);
      run = 0;
    }
  }
  if (run > 0) lengths.push(run);
  return lengths.sort((a, b) => b - a);
}
const codeOf = (lengths) => lengths.reduce((code, length) => code * 10 + length, 0);
const clueRuns = (code) => code <= 0 ? [] : String(code).split("").map(Number);
const RUN_CODE = (() => {
  const codes = new Uint16Array(256);
  for (let mask = 0; mask < 256; mask++) codes[mask] = codeOf(runLengths(mask));
  return codes;
})();
const MASKS_BY_CODE = (() => {
  const byCode = /* @__PURE__ */ new Map();
  for (let mask = 0; mask < 256; mask++) {
    const code = RUN_CODE[mask];
    let list = byCode.get(code);
    if (!list) byCode.set(code, list = []);
    list.push(mask);
  }
  return byCode;
})();
const isClueCode = (code) => MASKS_BY_CODE.has(code);
function ringMask(geometry, centre, filled) {
  const ring = geometry.ring[centre];
  let mask = 0;
  for (let position = 0; position < 8; position++) {
    const cell = ring[position];
    if (cell >= 0 && filled(cell)) mask |= 1 << position;
  }
  return mask;
}
function runCodeAround(geometry, centre, filled) {
  return RUN_CODE[ringMask(geometry, centre, filled)];
}
const EMPTY_BIT = 1;
const INK_A_BIT = 2;
const INK_B_BIT = 4;
const ANY_INK_BITS = INK_A_BIT | INK_B_BIT;
class State {
  constructor(shape, domains) {
    __publicField(this, "shape");
    __publicField(this, "geometry");
    __publicField(this, "domains");
    __publicField(this, "failure", null);
    this.shape = shape;
    this.geometry = boardGeometry(shape.n);
    this.domains = domains;
  }
  clone() {
    return new State(this.shape, this.domains.slice());
  }
  /** Every cell has exactly one possibility. */
  get complete() {
    for (let i = 0; i < this.domains.length; i++) {
      const domain = this.domains[i];
      if (domain !== EMPTY_BIT && domain !== INK_A_BIT && domain !== INK_B_BIT) return false;
    }
    return true;
  }
  /** Cells that still have more than one possibility. */
  undecidedCells() {
    const out = [];
    for (let i = 0; i < this.domains.length; i++) {
      const domain = this.domains[i];
      if (domain !== EMPTY_BIT && domain !== INK_A_BIT && domain !== INK_B_BIT) out.push(i);
    }
    return out;
  }
}
function initialState(puzzle) {
  const cellCount = puzzle.n * puzzle.n;
  const domains = new Uint8Array(cellCount);
  const openDomain = puzzle.inks === 2 ? EMPTY_BIT | ANY_INK_BITS : EMPTY_BIT | INK_A_BIT;
  for (let i = 0; i < cellCount; i++) {
    if (puzzle.clues[i] >= 0) domains[i] = EMPTY_BIT;
    else if (puzzle.fixed[i] === GIVEN_A) domains[i] = INK_A_BIT;
    else if (puzzle.fixed[i] === GIVEN_B) domains[i] = INK_B_BIT;
    else if (puzzle.fixed[i] === FIXED_EMPTY) domains[i] = EMPTY_BIT;
    else domains[i] = openDomain;
  }
  return new State(puzzle, domains);
}
function narrow(state, cell, allowed, rule, reasonCells, emit, detail) {
  const oldDomain = state.domains[cell];
  const newDomain = oldDomain & allowed;
  if (newDomain === oldDomain) return false;
  if (newDomain === 0) {
    state.failure = { rule, cells: [cell, ...reasonCells] };
    return true;
  }
  if (emit) {
    emit({ cell, domain: newDomain, rule, reasonCells, detail });
  } else state.domains[cell] = newDomain;
  return true;
}
const isSureInk = (domain) => (domain & EMPTY_BIT) === 0;
const mayBeInk = (domain) => (domain & ANY_INK_BITS) !== 0;
const ruleBlock = (state, emit) => {
  let changed = false;
  for (const block of state.geometry.blocks) {
    let inkedCount = 0;
    let openCell = -1;
    for (const cell of block) {
      if (isSureInk(state.domains[cell])) inkedCount++;
      else openCell = cell;
    }
    if (inkedCount === 4) {
      state.failure = { rule: "block", cells: block.slice() };
      return true;
    }
    if (inkedCount === 3 && openCell >= 0 && mayBeInk(state.domains[openCell])) {
      const why = block.filter((cell) => cell !== openCell);
      if (narrow(state, openCell, EMPTY_BIT, "block", why, emit)) changed = true;
      if (state.failure) return true;
    }
  }
  return changed;
};
function clueOptions(shape, geometry, clueCell, domainOf) {
  const ring = geometry.ring[clueCell];
  let allowA = 0;
  let allowB = 0;
  let allowEmpty = 0;
  for (let position = 0; position < 8; position++) {
    const cell = ring[position];
    const bit = 1 << position;
    if (cell < 0) {
      allowEmpty |= bit;
      continue;
    }
    const domain = domainOf(cell);
    if (domain & INK_A_BIT) allowA |= bit;
    if (domain & INK_B_BIT) allowB |= bit;
    if (domain & EMPTY_BIT) allowEmpty |= bit;
  }
  const masksA = MASKS_BY_CODE.get(shape.clues[clueCell]) ?? [];
  const masksB = shape.inks === 2 ? MASKS_BY_CODE.get(shape.cluesB[clueCell]) ?? [] : [0];
  const options = [];
  for (const a of masksA) {
    if (a & ~allowA) continue;
    for (const b of masksB) {
      if (b & ~allowB || a & b) continue;
      if (~(a | b) & 255 & ~allowEmpty) continue;
      options.push({ a, b });
    }
  }
  return options;
}
const optionBit = (option, position) => option.a >> position & 1 ? INK_A_BIT : option.b >> position & 1 ? INK_B_BIT : EMPTY_BIT;
const ruleClue = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const domainOf = (cell) => state.domains[cell];
  for (let i = 0; i < state.domains.length; i++) {
    if (state.shape.clues[i] < 0) continue;
    const ring = geometry.ring[i];
    const options = clueOptions(state.shape, geometry, i, domainOf);
    if (options.length === 0) {
      state.failure = { rule: "clue", cells: [i] };
      return true;
    }
    for (let position = 0; position < 8; position++) {
      const cell = ring[position];
      if (cell < 0) continue;
      let allowed = 0;
      for (const option of options) allowed |= optionBit(option, position);
      if (narrow(state, cell, allowed, "clue", [i], emit)) changed = true;
      if (state.failure) return true;
    }
  }
  return changed;
};
const ruleLink = (state, emit) => {
  let changed = false;
  const colours = state.shape.inks === 2 ? [INK_A_BIT, INK_B_BIT] : [INK_A_BIT];
  const cellCount = state.domains.length;
  for (const colour of colours) {
    let root = -1;
    let mustCount = 0;
    for (let i = 0; i < cellCount; i++) {
      if (state.domains[i] === colour) {
        if (root < 0) root = i;
        mustCount++;
      }
    }
    if (root < 0) continue;
    const discoveryOrder = new Int32Array(cellCount).fill(-1);
    const lowestReachable = new Int32Array(cellCount);
    const mustCountBelow = new Int32Array(cellCount);
    const parent = new Int32Array(cellCount).fill(-1);
    let visitCounter = 0;
    const bridges = /* @__PURE__ */ new Map();
    const visit = (cell) => {
      discoveryOrder[cell] = lowestReachable[cell] = visitCounter++;
      mustCountBelow[cell] = state.domains[cell] === colour ? 1 : 0;
      for (const neighbour of state.geometry.neighbours[cell]) {
        if ((state.domains[neighbour] & colour) === 0) continue;
        if (discoveryOrder[neighbour] === -1) {
          parent[neighbour] = cell;
          visit(neighbour);
          lowestReachable[cell] = Math.min(lowestReachable[cell], lowestReachable[neighbour]);
          mustCountBelow[cell] = mustCountBelow[cell] + mustCountBelow[neighbour];
          if (cell !== root && lowestReachable[neighbour] >= discoveryOrder[cell] && mustCountBelow[neighbour] > 0 && state.domains[cell] !== colour) {
            if (!bridges.has(cell)) bridges.set(cell, neighbour);
          }
        } else if (neighbour !== parent[cell]) {
          lowestReachable[cell] = Math.min(lowestReachable[cell], discoveryOrder[neighbour]);
        }
      }
    };
    visit(root);
    let reached = 0;
    for (let i = 0; i < cellCount; i++) if (state.domains[i] === colour && discoveryOrder[i] >= 0) reached++;
    if (reached < mustCount) {
      const unreachable = [...Array(cellCount).keys()].find((i) => state.domains[i] === colour && discoveryOrder[i] === -1);
      state.failure = { rule: "link", cells: [unreachable, root] };
      return true;
    }
    for (let i = 0; i < cellCount; i++) {
      if (discoveryOrder[i] === -1 && (state.domains[i] & colour) !== 0) {
        if (narrow(state, i, ~colour & 7, "link", [root], emit, "cut-off")) changed = true;
        if (state.failure) return true;
      }
    }
    for (const [cell, neighbour] of bridges) {
      let farCell = -1;
      for (let i = 0; i < cellCount; i++) {
        if (state.domains[i] === colour && isDescendant(i, neighbour, parent)) {
          farCell = i;
          break;
        }
      }
      if (narrow(state, cell, colour, "link", farCell >= 0 ? [root, farCell] : [root], emit, "bridge")) changed = true;
      if (state.failure) return true;
    }
  }
  return changed;
};
function isDescendant(cell, ancestor, parent) {
  for (let current = cell; current >= 0; current = parent[current]) if (current === ancestor) return true;
  return false;
}
const PAIR_COMBINATION_LIMIT = 6e3;
const rulePair = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const size = geometry.size;
  const domainOf = (cell) => state.domains[cell];
  const clueCells = [];
  for (let i = 0; i < state.domains.length; i++) if (state.shape.clues[i] >= 0) clueCells.push(i);
  for (let firstIndex = 0; firstIndex < clueCells.length; firstIndex++) {
    const firstClue = clueCells[firstIndex];
    const firstRing = geometry.ring[firstClue];
    for (let secondIndex = firstIndex + 1; secondIndex < clueCells.length; secondIndex++) {
      const secondClue = clueCells[secondIndex];
      if (Math.abs((firstClue / size | 0) - (secondClue / size | 0)) > 2 || Math.abs(firstClue % size - secondClue % size) > 2) continue;
      const secondRing = geometry.ring[secondClue];
      const unionCells = [];
      const indexOf = (cell) => {
        let index = unionCells.indexOf(cell);
        if (index < 0) index = unionCells.push(cell) - 1;
        return index;
      };
      const firstAt = firstRing.map((cell) => cell < 0 ? -1 : indexOf(cell));
      const secondAt = secondRing.map((cell) => cell < 0 ? -1 : indexOf(cell));
      const sharedPositions = [];
      for (let position = 0; position < 8; position++) {
        const index = secondAt[position];
        if (index < 0) continue;
        const firstPosition = firstAt.indexOf(index);
        if (firstPosition >= 0) sharedPositions.push([firstPosition, position]);
      }
      if (sharedPositions.length === 0) continue;
      if (sharedPositions.every(([firstPosition]) => isSingle(domainOf(firstRing[firstPosition])))) continue;
      const firstOptions = clueOptions(state.shape, geometry, firstClue, domainOf);
      const secondOptions = clueOptions(state.shape, geometry, secondClue, domainOf);
      if (firstOptions.length === 0 || secondOptions.length === 0) {
        state.failure = { rule: "pair", cells: [firstClue, secondClue] };
        return true;
      }
      if (firstOptions.length < 2 && secondOptions.length < 2) continue;
      if (firstOptions.length * secondOptions.length > PAIR_COMBINATION_LIMIT * 8) continue;
      const sharedKey = (option, positionOf) => {
        let key = 0;
        for (const pair of sharedPositions) key = key * 8 + optionBit(option, positionOf(pair));
        return key;
      };
      const byKey = /* @__PURE__ */ new Map();
      for (const option of secondOptions) {
        const key = sharedKey(option, (pair) => pair[1]);
        let list = byKey.get(key);
        if (!list) byKey.set(key, list = []);
        list.push(option);
      }
      const unionCount = unionCells.length;
      const blocks = [];
      const seenBlocks = /* @__PURE__ */ new Set();
      for (const cell of unionCells) {
        for (const blockId of geometry.blocksOf[cell]) {
          if (seenBlocks.has(blockId)) continue;
          seenBlocks.add(blockId);
          const indices = [];
          let possible = true;
          for (const blockCell of geometry.blocks[blockId]) {
            const index = unionCells.indexOf(blockCell);
            if (index >= 0) indices.push(index);
            else if (!isSureInk(domainOf(blockCell))) possible = false;
          }
          if (possible) blocks.push(indices);
        }
      }
      const values = new Uint8Array(unionCount);
      const allowed = new Uint8Array(unionCount);
      let anyFits = false;
      let combinations = 0;
      for (const firstOption of firstOptions) {
        const matches = byKey.get(sharedKey(firstOption, (pair) => pair[0]));
        if (!matches) continue;
        for (const secondOption of matches) {
          if (++combinations > PAIR_COMBINATION_LIMIT) break;
          values.fill(0);
          for (let position = 0; position < 8; position++) {
            const firstIndexAt = firstAt[position];
            if (firstIndexAt >= 0) values[firstIndexAt] = optionBit(firstOption, position);
            const secondIndexAt = secondAt[position];
            if (secondIndexAt >= 0) values[secondIndexAt] = optionBit(secondOption, position);
          }
          let fits = true;
          for (const block of blocks) {
            if (block.every((index) => values[index] !== EMPTY_BIT)) {
              fits = false;
              break;
            }
          }
          if (!fits) continue;
          anyFits = true;
          for (let index = 0; index < unionCount; index++) allowed[index] = allowed[index] | values[index];
        }
        if (combinations > PAIR_COMBINATION_LIMIT) break;
      }
      if (combinations > PAIR_COMBINATION_LIMIT) continue;
      if (!anyFits) {
        state.failure = { rule: "pair", cells: [firstClue, secondClue] };
        return true;
      }
      for (let index = 0; index < unionCount; index++) {
        if (narrow(state, unionCells[index], allowed[index], "pair", [firstClue, secondClue], emit)) changed = true;
        if (state.failure) return true;
      }
    }
  }
  return changed;
};
const isSingle = (domain) => domain === EMPTY_BIT || domain === INK_A_BIT || domain === INK_B_BIT;
const BASIC_RULES = [ruleBlock, ruleClue, ruleLink];
function propagate(state, rules = BASIC_RULES) {
  for (let guard = 0; guard < 400; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (rule(state, null)) changed = true;
      if (state.failure) return false;
    }
    if (!changed) return true;
  }
  return true;
}
function countComponents(size, included) {
  const geometry = boardGeometry(size);
  const seen = new Uint8Array(geometry.cellCount);
  let groups = 0;
  for (let i = 0; i < geometry.cellCount; i++) {
    if (seen[i] || !included(i)) continue;
    groups++;
    const stack = [i];
    seen[i] = 1;
    while (stack.length > 0) {
      const cell = stack.pop();
      for (const neighbour of geometry.neighbours[cell]) {
        if (!seen[neighbour] && included(neighbour)) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
  }
  return groups;
}
function satisfiesRules(puzzle, cells) {
  const geometry = boardGeometry(puzzle.n);
  for (let i = 0; i < geometry.cellCount; i++) {
    const value = cells[i];
    if (value < 0 || value > puzzle.inks) return false;
    if (puzzle.clues[i] >= 0 && value !== 0) return false;
    const fixedValue = puzzle.fixed[i];
    if (fixedValue === GIVEN_A && value !== INK_A) return false;
    if (fixedValue === GIVEN_B && value !== INK_B) return false;
    if (fixedValue === FIXED_EMPTY && value !== 0) return false;
  }
  for (const block of geometry.blocks) if (block.every((cell) => cells[cell] !== 0)) return false;
  for (let colour = 1; colour <= puzzle.inks; colour++) {
    let hasColour = false;
    for (let i = 0; i < geometry.cellCount; i++) if (cells[i] === colour) hasColour = true;
    if (!hasColour) return false;
    if (countComponents(puzzle.n, (i) => cells[i] === colour) !== 1) return false;
  }
  for (let i = 0; i < geometry.cellCount; i++) {
    const clueValue = puzzle.clues[i];
    if (clueValue < 0) continue;
    if (puzzle.inks === 1) {
      if (runCodeAround(geometry, i, (cell) => cells[cell] !== 0) !== clueValue) return false;
    } else {
      if (runCodeAround(geometry, i, (cell) => cells[cell] === INK_A) !== clueValue) return false;
      if (runCodeAround(geometry, i, (cell) => cells[cell] === INK_B) !== puzzle.cluesB[i]) return false;
    }
  }
  return true;
}
function boardDomain(puzzle, value) {
  if (value === INK_A) return INK_A_BIT;
  if (value === INK_B) return INK_B_BIT;
  if (isMark(value)) return EMPTY_BIT;
  return puzzle.inks === 2 ? EMPTY_BIT | INK_A_BIT | INK_B_BIT : EMPTY_BIT | INK_A_BIT;
}
const inkOnly = (board) => board.cells.map((value) => isInk(value) ? value : 0);
function isSolved(puzzle, board) {
  return satisfiesRules(puzzle, inkOnly(board));
}
function findConflicts(puzzle, board) {
  const geometry = boardGeometry(puzzle.n);
  const badCells = /* @__PURE__ */ new Set();
  const cells = board.cells;
  for (const block of geometry.blocks) if (block.every((cell) => isInk(cells[cell]))) for (const cell of block) badCells.add(cell);
  for (const clueCell of brokenClues(puzzle, board)) {
    badCells.add(clueCell);
    for (const cell of geometry.ring[clueCell]) if (cell >= 0 && isInk(cells[cell])) badCells.add(cell);
  }
  for (let colour = INK_A; colour <= puzzle.inks; colour++) {
    const reachable = (cell) => cells[cell] === colour || cells[cell] === BLANK;
    const inkCells = [];
    for (let i = 0; i < geometry.cellCount; i++) if (cells[i] === colour) inkCells.push(i);
    if (inkCells.length < 2) continue;
    const seen = new Uint8Array(geometry.cellCount);
    const stack = [inkCells[0]];
    seen[inkCells[0]] = 1;
    while (stack.length > 0) {
      const cell = stack.pop();
      for (const neighbour of geometry.neighbours[cell]) {
        if (!seen[neighbour] && reachable(neighbour) && puzzle.clues[neighbour] < 0 && (puzzle.fixed[neighbour] === 0 || cells[neighbour] === colour)) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
    for (const cell of inkCells) if (!seen[cell]) badCells.add(cell);
  }
  return [...badCells].sort((a, block) => a - block);
}
function brokenClues(puzzle, board) {
  const geometry = boardGeometry(puzzle.n);
  const broken = [];
  const domainOf = (cell) => boardDomain(puzzle, board.cells[cell]);
  for (let i = 0; i < geometry.cellCount; i++) {
    if (puzzle.clues[i] < 0) continue;
    if (clueOptions(puzzle, geometry, i, domainOf).length === 0) broken.push(i);
  }
  return broken;
}
function findWrongCells(puzzle, board) {
  const wrong = [];
  for (let i = 0; i < puzzle.solution.length; i++) {
    const value = board.cells[i];
    if (puzzle.clues[i] >= 0 || puzzle.fixed[i] !== 0) continue;
    const correct = puzzle.solution[i];
    if (isInk(value) && value !== correct) wrong.push(i);
    else if (value === DOT && correct !== 0) wrong.push(i);
  }
  return wrong;
}
const SINGLE_VALUES = [EMPTY_BIT, INK_A_BIT, INK_B_BIT];
function probeSweep(state, check) {
  let found = 0;
  const openCells = state.undecidedCells();
  for (const cell of openCells) {
    const domain = state.domains[cell];
    if (SINGLE_VALUES.includes(domain)) continue;
    for (const option of SINGLE_VALUES) {
      if ((domain & option) === 0) continue;
      const trial = state.clone();
      trial.domains[cell] = option;
      if (!check(trial)) {
        state.domains[cell] = state.domains[cell] & ~option;
        if (state.domains[cell] === 0) {
          state.failure = { rule: "probe", cells: [cell] };
          return found;
        }
        found++;
      }
    }
  }
  return found;
}
const passesBasicRules = (trial) => propagate(trial, BASIC_RULES);
function passesWithProbes(trial) {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(trial, BASIC_RULES)) return false;
    if (trial.complete) return true;
    const found = probeSweep(trial, passesBasicRules);
    if (trial.failure) return false;
    if (found === 0) return true;
  }
  return true;
}
function grade(puzzle, maxStage = 3) {
  const state = initialState(puzzle);
  const result = { solved: false, stage: 0, pairs: 0, probes: 0, deepProbes: 0, score: 0 };
  for (let guard = 0; guard < 200; guard++) {
    if (!propagate(state, BASIC_RULES)) return finish(result, state, puzzle);
    if (state.complete) break;
    if (maxStage >= 1) {
      const before = state.domains.slice();
      rulePair(state, null);
      if (state.failure) return finish(result, state, puzzle);
      if (!sameDomains(before, state.domains)) {
        result.pairs++;
        result.stage = Math.max(result.stage, 1);
        continue;
      }
    }
    if (maxStage >= 2) {
      const found = probeSweep(state, passesBasicRules);
      if (state.failure) return finish(result, state, puzzle);
      if (found > 0) {
        result.probes += found;
        result.stage = Math.max(result.stage, 2);
        continue;
      }
    }
    if (maxStage >= 3) {
      const found = probeSweep(state, passesWithProbes);
      if (state.failure) return finish(result, state, puzzle);
      if (found > 0) {
        result.deepProbes += found;
        result.stage = 3;
        continue;
      }
    }
    break;
  }
  return finish(result, state, puzzle);
}
function sameDomains(before, after) {
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) return false;
  return true;
}
function finish(result, state, puzzle) {
  if (!state.failure && state.complete) {
    const cells = Array.from(state.domains, (domain) => domain === INK_A_BIT ? 1 : domain === INK_B_BIT ? 2 : 0);
    result.solved = satisfiesRules(puzzle, cells);
  }
  result.score = result.stage * 1e3 + result.pairs * 12 + result.probes * 40 + result.deepProbes * 160;
  return result;
}
function portRow(ribbonSeed, boardIndex, inks, size) {
  const random = new SeededRandom(mixSeed("ribbon-port", ribbonSeed, boardIndex, inks));
  const row = new Array(size).fill(0);
  if (inks === 1) {
    const runLength = random.chance(0.4) ? 2 : 1;
    const start2 = random.nextInt(size - runLength + 1);
    for (let col = start2; col < start2 + runLength; col++) row[col] = 1;
    return row;
  }
  const mirrored = new SeededRandom(mixSeed("ribbon-side", ribbonSeed)).chance(0.5);
  const left = random.nextInt(size - 2);
  const right = left + 2 + random.nextInt(size - 2 - left);
  const leftWide = left + 2 < right && random.chance(0.3);
  const rightWide = right + 1 < size && random.chance(0.3);
  const columnsOf = (first, wide) => wide ? [first, first + 1] : [first];
  const leftColumns = columnsOf(left, leftWide);
  const rightColumns = columnsOf(right, rightWide);
  for (const col of leftColumns) row[mirrored ? size - 1 - col : col] = 1;
  for (const col of rightColumns) row[mirrored ? size - 1 - col : col] = 2;
  return row;
}
const valueOf = (domain) => domain === INK_A_BIT ? 1 : domain === INK_B_BIT ? 2 : 0;
function solve(start2, puzzle, limit = 2, rules = BASIC_RULES, maxNodes = 2e5) {
  const solutions = [];
  let nodes = 0;
  const geometry = start2.geometry;
  const weight = new Int32Array(geometry.cellCount);
  for (let i = 0; i < geometry.cellCount; i++) {
    if (puzzle.clues[i] >= 0) {
      for (const cell of geometry.ring[i]) if (cell >= 0) weight[cell] = weight[cell] + 1;
    }
  }
  const search = (state) => {
    if (solutions.length >= limit || nodes > maxNodes) return;
    nodes++;
    if (!propagate(state, rules)) return;
    let branchCell = -1;
    let bestScore = -1;
    for (let i = 0; i < geometry.cellCount; i++) {
      const domain2 = state.domains[i];
      if (domain2 === EMPTY_BIT || domain2 === INK_A_BIT || domain2 === INK_B_BIT) continue;
      let score = weight[i] * 4;
      for (const neighbour of geometry.neighbours[i]) {
        const neighbourDomain = state.domains[neighbour];
        if (neighbourDomain === INK_A_BIT || neighbourDomain === INK_B_BIT) score += 2;
      }
      if (score > bestScore) {
        bestScore = score;
        branchCell = i;
      }
    }
    if (branchCell < 0) {
      const cells = Array.from(state.domains, valueOf);
      if (satisfiesRules(puzzle, cells)) solutions.push(cells);
      return;
    }
    const domain = state.domains[branchCell];
    for (const option of [EMPTY_BIT, INK_A_BIT, INK_B_BIT]) {
      if ((domain & option) === 0) continue;
      const child = state.clone();
      child.domains[branchCell] = option;
      search(child);
      if (solutions.length >= limit || nodes > maxNodes) return;
    }
  };
  search(start2.clone());
  return { solutions, nodes };
}
const GENERATOR_VERSION = 3;
const TIERS = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, inkFraction: 0.42 },
  medium: { removeWith: 1, needs: (result) => result.stage === 1, inkFraction: 0.42 },
  hard: { removeWith: 2, needs: (result) => result.stage === 2, inkFraction: 0.44 },
  expert: { removeWith: 2, needs: (result) => result.stage >= 2 && result.probes + result.deepProbes * 3 >= 12, inkFraction: 0.46 }
};
function growSolution(random, spec) {
  const { size, inks, fixed } = spec;
  const geometry = boardGeometry(size);
  const cellCount = geometry.cellCount;
  const solution = new Array(cellCount).fill(0);
  for (let i = 0; i < cellCount; i++) {
    if (fixed[i] === GIVEN_A) solution[i] = 1;
    if (fixed[i] === GIVEN_B) solution[i] = 2;
  }
  const bottomStart = cellCount - size;
  const settled = (i) => fixed[i] !== FREE || spec.bottomRow !== null && i >= bottomStart;
  if (spec.bottomRow) spec.bottomRow.forEach((value, col) => solution[bottomStart + col] = value);
  const isFreeOrGiven = (i) => fixed[i] === FREE || fixed[i] === GIVEN_A || fixed[i] === GIVEN_B;
  const canPlace = (i, _colour) => {
    if (solution[i] !== 0 || settled(i)) return false;
    for (const blockId of geometry.blocksOf[i]) {
      let inkedCells = 0;
      for (const cell of geometry.blocks[blockId]) if (cell !== i && solution[cell] !== 0) inkedCells++;
      if (inkedCells === 3) return false;
    }
    return true;
  };
  const usableCount = [...Array(cellCount).keys()].filter((i) => !settled(i)).length + size;
  const targetEach = Math.max(4, Math.round(usableCount * TIERS[spec.difficulty].inkFraction * (0.9 + random.nextFloat() * 0.25) / inks));
  for (let colour = 1; colour <= inks; colour++) {
    if (!solution.includes(colour)) {
      const starts = [...Array(cellCount).keys()].filter((i) => canPlace(i));
      if (starts.length === 0) return null;
      solution[random.pickOne(starts)] = colour;
    }
    for (let guard = 0; guard < 8; guard++) {
      const pieces = pieceList(geometry.size, solution, colour);
      if (pieces.length <= 1) break;
      const route = connect(random, spec, solution, pieces, colour, canPlace);
      if (!route) return null;
      for (const cell of route) {
        if (!canPlace(cell)) return null;
        solution[cell] = colour;
      }
    }
  }
  const grow = (colour) => {
    const options = [];
    for (let i = 0; i < cellCount; i++) {
      if (solution[i] !== colour) continue;
      for (const neighbour of geometry.neighbours[i]) {
        if (!canPlace(neighbour) || !isFreeOrGiven(neighbour)) continue;
        let touching = 0;
        let touchingOther = 0;
        for (const nextNeighbour of geometry.neighbours[neighbour]) {
          if (solution[nextNeighbour] === colour) touching++;
          else if (solution[nextNeighbour] !== 0) touchingOther++;
        }
        options.push({ cell: neighbour, weight: (touching === 1 ? 4 : 1) * (touchingOther > 0 ? 5 : 1) });
      }
    }
    if (options.length === 0) return false;
    const total = options.reduce((sum, option) => sum + option.weight, 0);
    let remaining = random.nextFloat() * total;
    let chosen = options[0];
    for (const option of options) {
      remaining -= option.weight;
      if (remaining <= 0) {
        chosen = option;
        break;
      }
    }
    solution[chosen.cell] = colour;
    return true;
  };
  const counts = new Array(inks + 1).fill(0);
  for (const value of solution) if (value > 0) counts[value] = counts[value] + 1;
  const stuck = new Array(inks + 1).fill(false);
  for (let guard = 0; guard < cellCount * 6 * inks; guard++) {
    let any = false;
    for (let colour = 1; colour <= inks; colour++) {
      if (stuck[colour] || counts[colour] >= targetEach) continue;
      if (grow(colour)) {
        counts[colour] = counts[colour] + 1;
        any = true;
      } else stuck[colour] = true;
    }
    if (!any) break;
  }
  for (let colour = 1; colour <= inks; colour++) if (counts[colour] < Math.min(targetEach, 4)) return null;
  return solution;
}
function pieceList(size, solution, colour) {
  const geometry = boardGeometry(size);
  const seen = new Uint8Array(geometry.cellCount);
  const pieces = [];
  for (let i = 0; i < geometry.cellCount; i++) {
    if (seen[i] || solution[i] !== colour) continue;
    const piece = [i];
    seen[i] = 1;
    for (let k = 0; k < piece.length; k++) {
      for (const neighbour of geometry.neighbours[piece[k]]) {
        if (!seen[neighbour] && solution[neighbour] === colour) {
          seen[neighbour] = 1;
          piece.push(neighbour);
        }
      }
    }
    pieces.push(piece);
  }
  return pieces;
}
function connect(random, spec, solution, pieces, colour, canPlace) {
  const geometry = boardGeometry(spec.size);
  const from = pieces[0];
  const owner = new Int32Array(geometry.cellCount).fill(-1);
  pieces.forEach((piece, pieceIndex) => piece.forEach((cell) => owner[cell] = pieceIndex));
  const previous = new Int32Array(geometry.cellCount).fill(-2);
  const noise = Array.from({ length: geometry.cellCount }, () => random.nextFloat());
  const distance = new Float64Array(geometry.cellCount).fill(Infinity);
  const queue = [];
  for (const cell of from) {
    distance[cell] = 0;
    previous[cell] = -1;
    queue.push(cell);
  }
  let goal = -1;
  while (queue.length > 0) {
    let bestIndex = 0;
    for (let i = 1; i < queue.length; i++) if (distance[queue[i]] < distance[queue[bestIndex]]) bestIndex = i;
    const current = queue.splice(bestIndex, 1)[0];
    if (owner[current] > 0) {
      goal = current;
      break;
    }
    for (const neighbour of geometry.neighbours[current]) {
      const isPiece = solution[neighbour] === colour;
      if (!isPiece && !canPlace(neighbour, colour)) continue;
      const newDistance = distance[current] + (isPiece ? 0 : 1 + noise[neighbour] * 0.9);
      if (newDistance < distance[neighbour]) {
        distance[neighbour] = newDistance;
        previous[neighbour] = current;
        queue.push(neighbour);
      }
    }
  }
  if (goal < 0) return null;
  const route = [];
  for (let cell = previous[goal]; cell >= 0 && solution[cell] !== colour; cell = previous[cell]) route.push(cell);
  return route.reverse();
}
const hasUniqueSolution = (puzzle, solution) => {
  const search = solve(initialState(puzzle), puzzle, 2);
  const onlySolution = search.solutions[0];
  return search.solutions.length === 1 && !!onlySolution && onlySolution.every((value, i) => value === solution[i]);
};
function buildPuzzle(spec, random) {
  const { size, inks } = spec;
  const geometry = boardGeometry(size);
  const cellCount = geometry.cellCount;
  const solution = growSolution(random, spec);
  if (!solution) {
    return null;
  }
  const clues = new Array(cellCount).fill(-1);
  const cluesB = new Array(cellCount).fill(-1);
  for (let i = 0; i < cellCount; i++) {
    if (solution[i] !== 0 || spec.fixed[i] !== FREE) continue;
    if (spec.bottomRow && i >= cellCount - size) continue;
    if (inks === 1) {
      clues[i] = runCodeAround(geometry, i, (cell) => solution[cell] !== 0);
      cluesB[i] = 0;
    } else {
      clues[i] = runCodeAround(geometry, i, (cell) => solution[cell] === 1);
      cluesB[i] = runCodeAround(geometry, i, (cell) => solution[cell] === 2);
    }
  }
  const fixed = spec.fixed.slice();
  const shape = { n: size, inks, clues, cluesB, fixed };
  for (let repair = 0; repair < 16; repair++) {
    const solutions = solve(initialState(shape), shape, 2).solutions;
    const alternative = solutions.find((candidate) => candidate.some((value, i) => value !== solution[i]));
    if (!alternative || !spec.allowGivens) break;
    const cell = alternative.findIndex((value, i) => value !== solution[i] && solution[i] !== 0 && fixed[i] === FREE);
    if (cell < 0) break;
    fixed[cell] = solution[cell] === 1 ? GIVEN_A : GIVEN_B;
  }
  if (!hasUniqueSolution(shape, solution)) {
    return null;
  }
  const tier = TIERS[spec.difficulty];
  const removable = [];
  for (let i = 0; i < cellCount; i++) {
    if (clues[i] >= 0) removable.push({ kind: "clue", cell: i });
    else if (fixed[i] !== FREE && spec.fixed[i] === FREE) removable.push({ kind: "given", cell: i });
  }
  random.shuffle(removable);
  const accepts = () => {
    if (tier.removeWith <= 1) return grade(shape, tier.removeWith).solved;
    return hasUniqueSolution(shape, solution) && grade(shape, tier.removeWith).solved;
  };
  for (const item of removable) {
    const keepClue = clues[item.cell];
    const keepClueB = cluesB[item.cell];
    const keepFixed = fixed[item.cell];
    if (item.kind === "clue") {
      clues[item.cell] = -1;
      cluesB[item.cell] = -1;
    } else fixed[item.cell] = FREE;
    if (!accepts()) {
      clues[item.cell] = keepClue;
      cluesB[item.cell] = keepClueB;
      fixed[item.cell] = keepFixed;
    }
  }
  const result = grade(shape, 3);
  if (!result.solved) {
    return null;
  }
  if (!spec.relaxed && !tier.needs(result)) {
    return null;
  }
  if (!hasUniqueSolution(shape, solution)) return null;
  return {
    v: PUZZLE_FORMAT,
    seed: spec.seed,
    difficulty: spec.difficulty,
    variant: inks === 2 ? "two" : "one",
    n: size,
    inks,
    clues,
    cluesB,
    fixed,
    solution,
    score: result.score
  };
}
function generateInkPuzzle(difficulty, seed, variant) {
  const [kind, index] = variant.split("#");
  const inks = inkCount(kind ?? "one");
  const ribbon = index !== void 0;
  const size = ribbon ? RIBBON_SIZE : SIZES[difficulty];
  const fixed = new Array(size * size).fill(FREE);
  let bottomRow = null;
  if (ribbon) {
    const boardIndex = Number(index);
    if (boardIndex > 0) {
      const ports = portRow(seed, boardIndex - 1, inks, size);
      for (let col = 0; col < size; col++) fixed[col] = ports[col] === 1 ? GIVEN_A : ports[col] === 2 ? GIVEN_B : FIXED_EMPTY;
    }
    bottomRow = portRow(seed, boardIndex, inks, size);
  }
  const spec = { difficulty, seed, inks, size, fixed, bottomRow, allowGivens: !ribbon };
  const version = inks === 2 ? GENERATOR_VERSION : 2;
  const seedRandom = new SeededRandom(mixSeed("inkflow", version, kind ?? "one", difficulty, seed, ribbon ? index : ""));
  let best = null;
  const relaxedAfter = ribbon ? 120 : 400;
  for (let attempt = 0; attempt < relaxedAfter + 200 && !best; attempt++) {
    best = buildPuzzle(attempt < relaxedAfter ? spec : { ...spec, relaxed: true }, seedRandom.fork());
  }
  if (!best) throw new Error(`Inkflow: could not make a ${difficulty} puzzle for seed ${seed}`);
  if (ribbon) best.variant = kind ?? "one";
  return best;
}
function stateFromBoard(puzzle, board) {
  const cellCount = puzzle.n * puzzle.n;
  const domains = new Uint8Array(cellCount);
  for (let i = 0; i < cellCount; i++) {
    if (puzzle.clues[i] >= 0 || puzzle.fixed[i] === FIXED_EMPTY) domains[i] = EMPTY_BIT;
    else if (puzzle.fixed[i] === GIVEN_A) domains[i] = INK_A_BIT;
    else if (puzzle.fixed[i] === GIVEN_B) domains[i] = INK_B_BIT;
    else domains[i] = boardDomain(puzzle, board.cells[i]);
  }
  return new State(puzzle, domains);
}
const cellName = (size, cell) => `row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
const inkName = (colour) => colour === 2 ? "second ink" : "first ink";
const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const countWord = (count) => NUMBER_WORDS[count] ?? String(count);
const clueText = (code) => code <= 0 ? "0" : clueRuns(code).join(" ");
function runsPhrase(code) {
  const runs = clueRuns(code);
  if (runs.length === 0) return "no ink at all";
  if (runs.length === 1 && runs[0] === 8) return "all eight cells inked";
  const part = (length) => length === 1 ? "a single cell" : `a run of ${countWord(length)}`;
  if (runs.length === 1) return `one unbroken ${part(runs[0]).replace(/^a /, "")}`;
  if (runs.every((length) => length === 1)) return `${countWord(runs.length)} single cells, none touching`;
  const parts = runs.map((length, index) => index === 0 ? part(length) : `a separate ${part(length).replace(/^a /, "")}`);
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
function clueLabel(puzzle, clueCell) {
  const where = cellName(puzzle.n, clueCell);
  if (puzzle.inks === 1) return `the ${clueText(puzzle.clues[clueCell])} at ${where}`;
  return `the numbers at ${where}`;
}
function clueDemand(puzzle, clueCell) {
  const first = puzzle.clues[clueCell];
  if (puzzle.inks === 1) return `needs ${runsPhrase(first)} among its eight neighbours`;
  const second = puzzle.cluesB[clueCell];
  return `ask for ${runsPhrase(first)} of the first ink and ${runsPhrase(second)} of the second ink among the eight cells around them`;
}
const inkTotal = (code) => clueRuns(code).reduce((sum, length) => sum + length, 0);
function failReason(puzzle, rule, cells) {
  switch (rule) {
    case "block":
      return "a 2×2 block of ink would be filled in, which is not allowed";
    case "link":
      return "some ink would be cut off from the rest of its shape";
    case "pair":
      return "two neighbouring numbers could not both be right";
    case "clue": {
      const clueCell = cells[0];
      return `${clueLabel(puzzle, clueCell)} ${clueDemand(puzzle, clueCell)}, and that could no longer fit`;
    }
    default:
      return "the rules could no longer be met";
  }
}
function deductionsBy(rule, state, board, puzzle) {
  const deductions = [];
  const emit = (change) => {
    if (board.cells[change.cell] !== BLANK) return;
    if (puzzle.clues[change.cell] >= 0 || puzzle.fixed[change.cell] !== 0) return;
    if (change.domain === EMPTY_BIT) deductions.push({ cell: change.cell, to: "empty", colour: 0, rule: change.rule, reasonCells: change.reasonCells, detail: change.detail });
    else if ((change.domain & EMPTY_BIT) === 0) deductions.push({ cell: change.cell, to: "ink", colour: change.domain === INK_A_BIT ? 1 : change.domain === INK_B_BIT ? 2 : 0, rule: change.rule, reasonCells: change.reasonCells, detail: change.detail });
  };
  const probe = state.clone();
  rule(probe, emit);
  return deductions;
}
function becomesWhat(puzzle, deduction) {
  if (deduction.to === "empty") return "empty";
  if (puzzle.inks === 1 || deduction.colour === 0) return "ink";
  return `the ${inkName(deduction.colour)}`;
}
function explainClue(puzzle, state, deduction) {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const clueCell = deduction.reasonCells[0];
  const where = cellName(size, deduction.cell);
  const label = clueLabel(puzzle, clueCell);
  const capital = label.charAt(0).toUpperCase() + label.slice(1);
  const first = puzzle.clues[clueCell];
  const second = puzzle.inks === 2 ? puzzle.cluesB[clueCell] : 0;
  const general = "A number lists the lengths of the unbroken runs of ink in the eight cells around it, and separate runs need an empty cell between them.";
  if (first === 0 && second === 0) return `A 0 means none of the eight cells around it hold ink. ${capital} is a 0, so ${where} stays empty.`;
  const ring = geometry.ring[clueCell].filter((cell) => cell >= 0);
  const domains = state.domains;
  const inked = ring.filter((cell) => domains[cell] & ~EMPTY_BIT && (domains[cell] & EMPTY_BIT) === 0).length;
  const open = ring.filter((cell) => domains[cell] & EMPTY_BIT && domains[cell] & ~EMPTY_BIT).length;
  const needed = inkTotal(first) + inkTotal(second);
  if (deduction.to === "empty" && inked === needed) {
    return `${general} ${capital} ${puzzle.inks === 1 ? "needs" : "need"} ${countWord(needed)} inked ${needed === 1 ? "cell" : "cells"} in all, and ${needed === 1 ? "it is" : "all of them are"} already there, so every other cell around ${puzzle.inks === 1 ? "it" : "them"}, including ${where}, stays empty.`;
  }
  if (deduction.to === "ink" && inked + open === needed) {
    return `${general} ${capital} ${puzzle.inks === 1 ? "needs" : "need"} ${countWord(needed)} inked ${needed === 1 ? "cell" : "cells"} in all, and only ${countWord(inked + open)} of the cells around ${puzzle.inks === 1 ? "it" : "them"} can still hold ink, so they all must: ${where} is ${becomesWhat(puzzle, deduction)}.`;
  }
  const options = clueOptions(state.shape, geometry, clueCell, (cell) => domains[cell]).length;
  const fits = options === 1 ? "only one arrangement of the cells around it still fits what is on the board" : `${countWord(options)} arrangements of the cells around it still fit what is on the board`;
  const every = options === 1 ? "it" : "every one of them";
  const verdict = deduction.to === "empty" ? `leaves ${where} empty` : `puts ${becomesWhat(puzzle, deduction) === "ink" ? "ink" : becomesWhat(puzzle, deduction)} on ${where}`;
  return `${general} ${capital} ${clueDemand(puzzle, clueCell)}. Of all the ways to place that, ${fits}, and ${every} ${verdict}.`;
}
function explain(puzzle, state, deduction) {
  const size = puzzle.n;
  const where = cellName(size, deduction.cell);
  switch (deduction.rule) {
    case "block":
      return `Ink may never fill a 2×2 square. Three cells of the square next to ${where} are already ink, so ${where} must stay empty.`;
    case "clue":
      return explainClue(puzzle, state, deduction);
    case "link":
      return deduction.detail === "bridge" ? `All the ink of a colour must be one connected shape. Every route between the ink at ${cellName(size, deduction.reasonCells[0])} and the ink at ${cellName(size, deduction.reasonCells[1] ?? deduction.reasonCells[0])} passes through ${where}, so it must be ${becomesWhat(puzzle, deduction)}.` : `All the ink of a colour must be one connected shape. Ink at ${where} would be walled in by empty cells and could never join the rest, so it stays empty.`;
    case "pair": {
      const firstClue = deduction.reasonCells[0];
      const secondClue = deduction.reasonCells[1];
      return `Two numbers close together share some of their neighbours, so each limits the other. ${clueLabel(puzzle, firstClue).replace(/^t/, "T")} and ${clueLabel(puzzle, secondClue)} can only both be shown in ways that make ${where} ${becomesWhat(puzzle, deduction)}.`;
    }
    default:
      return `${where} must be ${becomesWhat(puzzle, deduction)}.`;
  }
}
function probeHint(puzzle, board, state) {
  const cellCount = puzzle.n * puzzle.n;
  for (let cell = 0; cell < cellCount; cell++) {
    if (board.cells[cell] !== BLANK || puzzle.clues[cell] >= 0 || puzzle.fixed[cell] !== 0) continue;
    const domain = state.domains[cell];
    for (const option of [INK_A_BIT, INK_B_BIT, EMPTY_BIT]) {
      if ((domain & option) === 0) continue;
      const trial = state.clone();
      trial.domains[cell] = option;
      if (propagate(trial, BASIC_RULES)) continue;
      const failure = trial.failure;
      const tried = option === EMPTY_BIT ? "empty" : puzzle.inks === 2 ? option === INK_A_BIT ? "the first ink" : "the second ink" : "ink";
      const remaining = domain & ~option;
      const settles = remaining === EMPTY_BIT ? "empty" : (remaining & EMPTY_BIT) === 0 ? "ink" : null;
      return {
        text: `No single rule settles a cell now, so try one. Suppose ${cellName(puzzle.n, cell)} were ${tried} and follow what that forces: ${failReason(puzzle, failure.rule, failure.cells)}. So it cannot be ${tried}${settles ? `; it must be ${settles}` : ""}.`,
        tone: "info",
        targets: [cell],
        related: failure.cells.filter((failedCell) => failedCell !== cell).slice(0, 4),
        answer: settles ? { cell, value: settles } : void 0
      };
    }
  }
  return null;
}
function mistakeHint(puzzle, board) {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const cells = board.cells;
  for (const block of geometry.blocks) {
    if (block.every((cell) => isInk(cells[cell]))) {
      return { text: "Ink may never fill a 2×2 square, and these four cells are all ink. At least one of them has to be cleared.", tone: "warn", targets: block.slice(), related: [] };
    }
  }
  const broken = brokenClues(puzzle, board)[0];
  if (broken !== void 0) {
    const ring = geometry.ring[broken].filter((cell) => cell >= 0);
    const label = clueLabel(puzzle, broken);
    const firstNow = runCodeAround(geometry, broken, (cell) => puzzle.inks === 1 ? isInk(cells[cell]) : cells[cell] === INK_A);
    const now = puzzle.inks === 1 ? ` Right now the ink around it reads ${clueText(firstNow)}.` : "";
    return {
      text: `${label.charAt(0).toUpperCase() + label.slice(1)} ${clueDemand(puzzle, broken)}, and the marks around ${puzzle.inks === 1 ? "it" : "them"} can no longer give that.${now} Check the highlighted cells.`,
      tone: "warn",
      targets: [broken],
      related: ring.filter((cell) => isInk(cells[cell]) || isMark(cells[cell]))
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0];
    const value = cells[cell];
    const correct = puzzle.solution[cell];
    const text = value === DOT ? `The X at ${cellName(size, cell)} is wrong: that cell holds ${puzzle.inks === 2 ? `the ${inkName(correct)}` : "ink"} in the solution. Clear it before going on, or later deductions will go astray.` : correct === 0 ? `The ink at ${cellName(size, cell)} is wrong: that cell is empty in the solution. Clear it before going on, or later deductions will go astray.` : `The ink at ${cellName(size, cell)} is the wrong colour: it should be the ${inkName(correct)}.`;
    return { text, tone: "warn", targets: [cell], related: [] };
  }
  return null;
}
function inkHint(puzzle, board) {
  const size = puzzle.n;
  const mistake = mistakeHint(puzzle, board);
  if (mistake) return mistake;
  const state = stateFromBoard(puzzle, board);
  if (!propagateIsConsistent(state)) return null;
  const order = [ruleBlock, ruleClue, ruleLink, rulePair];
  for (const rule of order) {
    const candidates = deductionsBy(rule, state, board, puzzle);
    candidates.sort((first, second) => (first.colour !== 0 || first.to === "empty" ? 0 : 1) - (second.colour !== 0 || second.to === "empty" ? 0 : 1) || first.cell - second.cell);
    const deduction = candidates[0];
    if (deduction) {
      return {
        text: explain(puzzle, state, deduction),
        tone: "info",
        targets: [deduction.cell],
        related: deduction.reasonCells.filter((reasonCell) => reasonCell !== deduction.cell),
        answer: { cell: deduction.cell, value: deduction.to }
      };
    }
  }
  const trial = probeHint(puzzle, board, state);
  if (trial) return trial;
  const cellCount = puzzle.n * puzzle.n;
  for (let i = 0; i < cellCount; i++) {
    if (board.cells[i] !== BLANK || puzzle.clues[i] >= 0 || puzzle.fixed[i] !== 0) continue;
    const correct = puzzle.solution[i];
    return {
      text: `${cellName(size, i)} must be ${correct === 0 ? "empty" : "ink"}, but no short rule shows it. Try it the other way and follow the consequences several steps.`,
      tone: "info",
      targets: [i],
      related: [],
      answer: { cell: i, value: correct === 0 ? "empty" : "ink" }
    };
  }
  return null;
}
function propagateIsConsistent(state) {
  const trial = state.clone();
  return propagate(trial, BASIC_RULES);
}
function inkReveal(puzzle, board) {
  const cellCount = puzzle.n * puzzle.n;
  let cell = findWrongCells(puzzle, board)[0];
  if (cell === void 0) {
    const hint = inkHint(puzzle, board);
    if (hint && hint.tone === "info" && hint.targets.length === 1) cell = hint.targets[0];
  }
  const settled = (i) => isInk(board.cells[i]) || board.cells[i] === DOT;
  if (cell === void 0) {
    for (let i = 0; i < cellCount; i++) {
      if (!settled(i) && puzzle.clues[i] < 0 && puzzle.fixed[i] === 0 && puzzle.solution[i] !== 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === void 0) {
    for (let i = 0; i < cellCount; i++) {
      if (!settled(i) && puzzle.clues[i] < 0 && puzzle.fixed[i] === 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === void 0) return null;
  const cells = board.cells.slice();
  const correct = puzzle.solution[cell];
  cells[cell] = correct === 1 ? INK_A : correct === 2 ? INK_B : DOT;
  return { board: { cells }, cells: [cell] };
}
function assistDots(puzzle, board) {
  const state = stateFromBoard(puzzle, board);
  const dots = [];
  for (const rule of [ruleBlock, ruleClue]) {
    for (const deduction of deductionsBy(rule, state, board, puzzle)) if (deduction.to === "empty" && !dots.includes(deduction.cell)) dots.push(deduction.cell);
  }
  return dots;
}
function withAutoMarks(puzzle, board, enabled) {
  const geometry = boardGeometry(puzzle.n);
  const cells = board.cells.map((value) => value === AUTO_MARK ? BLANK : value);
  if (enabled) {
    for (let i = 0; i < geometry.cellCount; i++) {
      if (puzzle.clues[i] < 0) continue;
      const inkA = runCodeAround(geometry, i, (cell) => puzzle.inks === 1 ? isInk(cells[cell]) : cells[cell] === INK_A);
      const inkB = puzzle.inks === 2 ? runCodeAround(geometry, i, (cell) => cells[cell] === INK_B) : 0;
      if (inkA !== puzzle.clues[i] || puzzle.inks === 2 && inkB !== puzzle.cluesB[i]) continue;
      for (const cell of geometry.ring[i]) {
        if (cell >= 0 && cells[cell] === BLANK && puzzle.clues[cell] < 0 && puzzle.fixed[cell] === 0) cells[cell] = AUTO_MARK;
      }
    }
  }
  return cells.every((value, i) => value === board.cells[i]) ? board : { cells };
}
const SETTING_AUTO_X = "autoX";
const parseNumberArray = (value, length, min, max) => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value;
};
function parseInkPuzzle(raw) {
  if (!isPlainObject(raw) || raw.v !== PUZZLE_FORMAT) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 4, 10)) return null;
  const cellCount = size * size;
  if (!isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty)) return null;
  const inks = raw.inks;
  if (inks !== 1 && inks !== 2) return null;
  if (raw.variant !== (inks === 2 ? "two" : "one")) return null;
  const clues = parseNumberArray(raw.clues, cellCount, -1, 8888);
  const cluesB = parseNumberArray(raw.cluesB, cellCount, -1, 8888);
  const fixed = parseNumberArray(raw.fixed, cellCount, 0, 3);
  const solution = parseNumberArray(raw.solution, cellCount, 0, inks);
  if (!clues || !cluesB || !fixed || !solution) return null;
  for (let i = 0; i < cellCount; i++) {
    const first = clues[i];
    const second = cluesB[i];
    if (first < 0 !== second < 0) return null;
    if (first >= 0 && (!isClueCode(first) || !isClueCode(second) || inks === 1 && second !== 0)) return null;
  }
  const score = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle = { v: PUZZLE_FORMAT, n: size, inks, seed: raw.seed, difficulty: raw.difficulty, variant: raw.variant, clues, cluesB, fixed, solution, score };
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}
function newInkBoard(puzzle) {
  const cells = puzzle.fixed.map((fixedValue, i) => {
    if (puzzle.clues[i] >= 0) return DOT;
    if (fixedValue === GIVEN_A) return INK_A;
    if (fixedValue === GIVEN_B) return INK_B;
    if (fixedValue === FIXED_EMPTY) return DOT;
    return BLANK;
  });
  return { cells };
}
function parseInkBoard(puzzle, raw) {
  if (!isPlainObject(raw)) return null;
  const cells = parseNumberArray(raw.cells, puzzle.n * puzzle.n, 0, AUTO_MARK);
  if (!cells) return null;
  const defaults = newInkBoard(puzzle);
  const checked = cells.slice();
  for (let i = 0; i < checked.length; i++) {
    if (puzzle.clues[i] >= 0 || puzzle.fixed[i] !== FREE) checked[i] = defaults.cells[i];
    else if (checked[i] === INK_B && puzzle.inks === 1) return null;
  }
  return { cells: checked };
}
const boardsEqual = (first, second) => first.cells.length === second.cells.length && first.cells.every((value, i) => value === second.cells[i]);
const inkSolution = (puzzle) => ({
  cells: puzzle.solution.map((value) => {
    return value === 1 ? INK_A : value === 2 ? INK_B : DOT;
  })
});
const inkflowDefinition = {
  id: "inkflow",
  name: "Inkflow",
  storageKey: "inkflow.save.v1",
  variants: INK_VARIANTS,
  variantTitle: "Ink",
  generate: (difficulty, seed, variant) => generateInkPuzzle(difficulty, seed, variant),
  parsePuzzle: parseInkPuzzle,
  newBoard: newInkBoard,
  parseBoard: parseInkBoard,
  boardsEqual,
  solution: inkSolution,
  isSolved,
  hasProgress: (puzzle, board) => board.cells.some((value, i) => puzzle.clues[i] < 0 && puzzle.fixed[i] === FREE && value !== BLANK && value !== AUTO_MARK),
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: inkHint,
  reveal: inkReveal,
  sizeLabel: (puzzle) => `${puzzle.n}×${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n,
  autoMarks: {
    setting: SETTING_AUTO_X,
    name: "Auto-X finished numbers",
    description: "When the ink around a number is complete, cross out the other cells around it. A 0 crosses out its neighbours from the start. Take the ink away and the crosses go too.",
    apply: withAutoMarks
  }
};
function nextValue(puzzle, current) {
  if (current === BLANK || current === AUTO_MARK) return INK_A;
  if (current === INK_A) return puzzle.inks === 2 ? INK_B : DOT;
  if (current === INK_B) return DOT;
  return BLANK;
}
function withAssist(puzzle, board) {
  const dots = assistDots(puzzle, board);
  if (dots.length === 0) return board;
  const cells = board.cells.slice();
  for (const cell of dots) cells[cell] = DOT;
  return { cells };
}
class RibbonController {
  constructor(store, source) {
    __publicField(this, "store");
    __publicField(this, "source");
    __publicField(this, "puzzleCache", /* @__PURE__ */ new Map());
    __publicField(this, "session", null);
    __publicField(this, "sessionKey", "");
    /** True while the next board is being made. */
    __publicField(this, "loading", false);
    /** Set when the next board could not be made; cleared by the next try. */
    __publicField(this, "failed", false);
    /** Set to the index of a board just solved (the screen uses it for a short celebration). */
    __publicField(this, "justSolved", null);
    __publicField(this, "epoch", 0);
    this.store = store;
    this.source = source;
    store.onPause(() => this.pause());
  }
  get extra() {
    const saved = this.store.data.extra;
    if (!saved.ribbons) Object.assign(this.store.data.extra, defaultExtra());
    return this.store.data.extra;
  }
  save(kind) {
    return this.extra.ribbons[kind];
  }
  has(kind) {
    return !!this.save(kind);
  }
  /** Totals over every ribbon of this kind of ink. */
  stats(kind) {
    return this.extra.ribbonStats[kind];
  }
  /** The drawing of the ribbon board solved most recently with this kind of ink. */
  lastDrawing(kind) {
    const inks = kind === "two" ? 2 : 1;
    return this.extra.gallery.find((drawing) => drawing.kind === "ribbon" && drawing.inks === inks) ?? null;
  }
  /** Boards solved in the ribbon of this kind (the one being played). */
  solvedCount(kind) {
    return this.save(kind)?.current ?? 0;
  }
  /** Start a new ribbon (replacing the one of this kind). */
  start(kind, difficulty) {
    this.epoch++;
    this.pause();
    this.session = null;
    this.sessionKey = "";
    this.puzzleCache.clear();
    this.extra.ribbons[kind] = { v: PUZZLE_FORMAT, seed: randomSeed(), difficulty, current: 0, boards: {}, startedAt: Date.now() };
    this.store.save();
    this.store.notifyListeners();
  }
  /** Throw the ribbon away. */
  discard(kind) {
    this.epoch++;
    this.pause();
    delete this.extra.ribbons[kind];
    this.session = null;
    this.sessionKey = "";
    this.puzzleCache.clear();
    this.store.save();
    this.store.notifyListeners();
  }
  /** The puzzle of board `index`: made on demand from the seed. */
  puzzle(kind, index) {
    const ribbon = this.save(kind);
    if (!ribbon) return Promise.reject(new Error("no ribbon"));
    const key = `${kind}:${ribbon.seed}:${index}`;
    let job = this.puzzleCache.get(key);
    if (!job) {
      job = this.source.request(ribbon.difficulty, ribbon.seed, `${kind}#${index}`);
      this.puzzleCache.set(key, job);
      job.catch(() => this.puzzleCache.delete(key));
      if (this.puzzleCache.size > 24) {
        const oldest = this.puzzleCache.keys().next().value;
        if (oldest !== void 0 && oldest !== key) this.puzzleCache.delete(oldest);
      }
    }
    return job;
  }
  /** Make sure the board being played is loaded. */
  async open(kind) {
    const ribbon = this.save(kind);
    if (!ribbon) return;
    const key = `${kind}:${ribbon.seed}:${ribbon.current}`;
    if (this.session && this.sessionKey === key) return;
    const epoch = this.epoch;
    this.loading = true;
    this.failed = false;
    this.store.notifyListeners();
    try {
      const puzzle = await this.puzzle(kind, ribbon.current);
      if (epoch !== this.epoch || this.save(kind)?.current !== ribbon.current) return;
      const saved = ribbon.boards[String(ribbon.current)];
      const session = Session.create(inkflowDefinition, puzzle, { mode: "level", level: ribbon.current + 1, date: null });
      if (saved) {
        const board = parseInkBoard(puzzle, { cells: saved.cells });
        if (board) session.board = board;
        session.usedHelp = saved.usedHelp;
        session.clock.reset(saved.elapsedMs);
      }
      session.refreshAutoMarks(this.store.autoMarksOn());
      this.session = session;
      this.sessionKey = key;
    } catch {
      if (epoch === this.epoch) this.failed = true;
    } finally {
      this.loading = false;
      this.store.notifyListeners();
    }
  }
  /** The board being played, when it is loaded. */
  active(kind) {
    const ribbon = this.save(kind);
    if (!ribbon || !this.session) return null;
    return this.sessionKey === `${kind}:${ribbon.seed}:${ribbon.current}` ? this.session : null;
  }
  /** Write the clock of the board in play to the save. */
  checkpoint(kind) {
    const session = this.active(kind);
    const ribbon = this.save(kind);
    if (session && ribbon && !session.solved) {
      this.record(ribbon, session);
      this.store.save();
    }
  }
  resume() {
    if (this.session && !this.session.solved) this.session.clock.start();
  }
  pause() {
    const session = this.session;
    if (!session || !session.clock.running) return;
    session.clock.pause();
    const kind = this.sessionKey.startsWith("two") ? "two" : "one";
    const ribbon = this.save(kind);
    if (ribbon && !session.solved) {
      this.record(ribbon, session);
      this.store.save();
    }
  }
  /** Time on every board of this ribbon so far. */
  totalMs(kind) {
    const ribbon = this.save(kind);
    if (!ribbon) return 0;
    let total = 0;
    for (const [key, saved] of Object.entries(ribbon.boards)) {
      if (Number(key) === ribbon.current && this.active(kind)) continue;
      total += saved.elapsedMs;
    }
    return total + (this.active(kind)?.clock.elapsedMs() ?? 0);
  }
  /** What the board view may do to the board being played. */
  host(kind) {
    const session = () => this.active(kind);
    return {
      puzzle: () => session().puzzle,
      board: () => session().board,
      commit: (board) => {
        const played = session();
        if (played.commit(board)) this.changed(kind);
      },
      beginStroke: () => session().beginStroke(),
      setBoard: (board) => {
        if (session().setBoard(board)) this.store.notifyListeners();
      },
      endStroke: () => {
        if (session().endStroke()) this.changed(kind);
      },
      setting: (key, fallback) => key === "assist" ? this.store.settings.autoAssist : this.store.setting(key, fallback),
      notice: (text) => this.store.showNotice(text)
    };
  }
  /** Redraw Auto-X on the board in play (after the setting was switched). */
  refreshAutoMarks(kind) {
    const session = this.active(kind);
    if (session?.refreshAutoMarks(this.store.autoMarksOn())) this.changed(kind);
  }
  changed(kind) {
    const session = this.active(kind);
    const ribbon = this.save(kind);
    if (!session || !ribbon) return;
    session.refreshAutoMarks(this.store.autoMarksOn());
    if (this.store.settings.warnWrong && session.wrongCells().length > 0) session.usedHelp = true;
    if (session.checkSolved()) this.solved(kind, session, ribbon);
    else this.record(ribbon, session);
    this.store.save();
    this.store.notifyListeners();
  }
  record(ribbon, session) {
    ribbon.boards[String(ribbon.current)] = { cells: session.board.cells.slice(), solved: session.solved, usedHelp: session.usedHelp, elapsedMs: Math.round(session.clock.elapsedMs()) };
  }
  /* the buttons under the board */
  undo(kind) {
    if (this.active(kind)?.undo()) this.changed(kind);
  }
  redo(kind) {
    if (this.active(kind)?.redo()) this.changed(kind);
  }
  restart(kind) {
    const session = this.active(kind);
    if (!session || session.solved) return;
    session.restart();
    this.changed(kind);
  }
  hint(kind) {
    const session = this.active(kind);
    if (!session || session.solved) return;
    const hint = inkflowDefinition.hint(session.puzzle, session.board);
    this.store.viewState.actionCount++;
    if (!hint) {
      this.store.showNotice("There is nothing to suggest right now.");
      return;
    }
    session.usedHelp = true;
    session.hint = hint;
    this.store.viewState.notice = null;
    this.changed(kind);
  }
  reveal(kind) {
    const session = this.active(kind);
    if (!session || session.solved) return;
    const step = inkflowDefinition.reveal(session.puzzle, session.board);
    this.store.viewState.actionCount++;
    if (!step) {
      this.store.showNotice("Nothing left to reveal.");
      return;
    }
    session.usedHelp = true;
    session.commit(step.board);
    session.revealedCells = step.cells;
    this.store.viewState.notice = null;
    this.changed(kind);
  }
  dismissHint(kind) {
    const session = this.active(kind);
    if (session) session.hint = null;
    this.store.viewState.notice = null;
    this.store.viewState.actionCount++;
    this.store.notifyListeners();
  }
  solved(kind, session, ribbon) {
    this.record(ribbon, session);
    const index = ribbon.current;
    const stats = this.extra.ribbonStats[kind];
    stats.boards++;
    if (!session.usedHelp) stats.noHints++;
    stats.longest = Math.max(stats.longest, index + 1);
    addDrawing(this.extra, {
      n: session.puzzle.n,
      inks: session.puzzle.inks,
      cells: session.puzzle.solution.slice(),
      difficulty: ribbon.difficulty,
      kind: "ribbon",
      elapsedMs: Math.round(session.clock.elapsedMs()),
      at: Date.now()
    });
    ribbon.current = index + 1;
    this.justSolved = index;
    this.session = null;
    this.sessionKey = "";
    void this.open(kind);
  }
  /** The cells of a solved board, as the player left them (for drawing it again). */
  boardCells(kind, index) {
    return this.save(kind)?.boards[String(index)]?.cells ?? null;
  }
  isSolved(kind, index) {
    const ribbon = this.save(kind);
    return !!ribbon && index < ribbon.current;
  }
}
const PALETTES = [
  { id: "ocean", label: "Ocean", dark: { inkA: "#4FC3F7", inkB: "#FF8A65" }, light: { inkA: "#0A74B8", inkB: "#C7421A" } },
  { id: "violet", label: "Violet", dark: { inkA: "#B794FF", inkB: "#FFD166" }, light: { inkA: "#5B34B5", inkB: "#A8620A" } },
  { id: "forest", label: "Forest", dark: { inkA: "#5FE0A0", inkB: "#F59BC0" }, light: { inkA: "#17794A", inkB: "#B0245E" } },
  { id: "graphite", label: "Graphite", dark: { inkA: "#ECEFF1", inkB: "#8FA3AD" }, light: { inkA: "#1F2A30", inkB: "#6F8591" } }
];
const DEFAULT_PALETTE = "ocean";
const paletteById = (id) => PALETTES.find((palette) => palette.id === id) ?? PALETTES[0];
function inkColors(paletteId, theme = siteTheme.get()) {
  return paletteById(paletteId)[theme];
}
let activePaletteId = DEFAULT_PALETTE;
function setActivePalette(id) {
  const next = paletteById(id).id;
  if (next === activePaletteId) return false;
  activePaletteId = next;
  return true;
}
function inkVariables(theme) {
  const colours = inkColors(activePaletteId, theme);
  return { "--ink-a": colours.inkA, "--ink-b": colours.inkB };
}
registerThemeExtension(inkVariables);
function paletteSwatch(palette) {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="9" width="21" height="9" rx="4.5" fill="${colours.inkA}"/><rect x="12" y="19" width="21" height="9" rx="4.5" fill="${colours.inkB}"/></svg>`;
}
const SETTING_PALETTE = "palette";
const SETTING_FLOW = "flow";
const CROSS_SVG = '<svg viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M2 2l6 6M8 2l-6 6"/></svg>';
function clueMarkup(puzzle, cell) {
  const first = puzzle.clues[cell];
  if (first < 0) return "";
  const runs = (code, kind) => clueRuns(code).map((length) => `<span class="run ${kind}">${length}</span>`).join("");
  if (puzzle.inks === 1) return first === 0 ? '<span class="run">0</span>' : runs(first, "");
  const second = puzzle.cluesB[cell];
  if (first === 0 && second === 0) return '<span class="run">0</span>';
  return runs(first, "run-a") + runs(second, "run-b");
}
function clueDigits(puzzle, cell) {
  const first = puzzle.clues[cell];
  if (first < 0) return 0;
  const second = puzzle.inks === 2 ? puzzle.cluesB[cell] : 0;
  return Math.max(1, clueRuns(first).length + clueRuns(second).length);
}
function clueSpeech(puzzle, cell) {
  const first = puzzle.clues[cell];
  const text = (code) => code <= 0 ? "0" : clueRuns(code).join(" ");
  if (puzzle.inks === 1) return `number ${text(first)}`;
  return `first ink ${text(first)}, second ink ${text(puzzle.cluesB[cell])}`;
}
function inkPathData(size, cells, colour, valueAt) {
  const parts = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (cells[row * size + col] !== colour) continue;
      const x = col + 0.5;
      const y = row + 0.5;
      parts.push(`M${x} ${y}h0`);
      if (valueAt(row, col + 1) === colour) parts.push(`M${x} ${y}h1`);
      if (valueAt(row + 1, col) === colour) {
        const end = row + 1 >= size ? size : y + 1;
        parts.push(`M${x} ${y}V${end}`);
      }
    }
  }
  return parts.join("");
}
function createInkBoardView(host, options = {}) {
  const boardElement = createElement("div", { class: "board ink-board", role: "grid", "aria-label": "Inkflow board" });
  const inkLayer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  inkLayer.setAttribute("class", "ink-layer");
  inkLayer.setAttribute("aria-hidden", "true");
  inkLayer.setAttribute("focusable", "false");
  const inkPathA = document.createElementNS("http://www.w3.org/2000/svg", "path");
  inkPathA.setAttribute("class", "ink-stroke ink-stroke-a");
  const inkPathB = document.createElementNS("http://www.w3.org/2000/svg", "path");
  inkPathB.setAttribute("class", "ink-stroke ink-stroke-b");
  inkLayer.append(inkPathA, inkPathB);
  const frame = createElement("div", { class: "board-frame ink-frame" }, boardElement);
  let cellElements = [];
  let builtFor = "";
  let size = 0;
  let current = null;
  let side = 0;
  let focusCell = 0;
  const buildKey = (puzzle) => `${puzzle.seed}|${puzzle.variant}|${puzzle.n}|${puzzle.fixed.join("")}|${puzzle.clues.join(",")}|${puzzle.cluesB.join(",")}`;
  function build(puzzle) {
    size = puzzle.n;
    boardElement.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardElement.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    boardElement.replaceChildren();
    inkLayer.setAttribute("viewBox", `0 0 ${size} ${size}`);
    boardElement.append(inkLayer);
    cellElements = [];
    for (let cell = 0; cell < size * size; cell++) {
      const givenMark = createElement("span", { class: "given-mark" });
      const clueLabel2 = createElement("span", { class: "clue-num" });
      const dot = createElement("span", { class: "dot" });
      const cross = createElement("span", { class: "auto-x" });
      cross.innerHTML = CROSS_SVG;
      const element = createElement("div", { class: "cell ink-cell", role: "gridcell", "data-i": cell, tabindex: cell === 0 ? "0" : "-1" }, givenMark, clueLabel2, dot, cross);
      boardElement.append(element);
      cellElements.push({ element, givenMark, clueLabel: clueLabel2, dot, cross });
      const digits = clueDigits(puzzle, cell);
      clueLabel2.innerHTML = clueMarkup(puzzle, cell);
      clueLabel2.className = `clue-num digits-${digits}`;
    }
    builtFor = buildKey(puzzle);
  }
  const cellName2 = (cell) => `Row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
  function paint(render) {
    const { puzzle, board } = render;
    const palette = host.setting(SETTING_PALETTE, DEFAULT_PALETTE);
    const colours = inkColors(palette, siteTheme.get());
    boardElement.style.setProperty("--ink-a", colours.inkA);
    boardElement.style.setProperty("--ink-b", colours.inkB);
    const flow = host.setting(SETTING_FLOW, true);
    const hintOn = !!render.hint;
    const focus = /* @__PURE__ */ new Set([...render.hint?.targets ?? [], ...render.hint?.related ?? []]);
    const targets = new Set(render.hint?.targets ?? []);
    const badCells = /* @__PURE__ */ new Set([...render.conflicts, ...render.wrong]);
    const flashing = new Set(render.revealedCells);
    boardElement.classList.toggle("solved", render.solved);
    boardElement.classList.toggle("clues-hidden", options.hideClues?.() ?? false);
    const below = options.rowBelow?.() ?? null;
    const valueAt = (atRow, atCol) => {
      if (atCol < 0 || atCol >= size || atRow < 0) return 0;
      if (atRow >= size) return atRow === size && below ? below[atCol] ?? 0 : 0;
      return board.cells[atRow * size + atCol];
    };
    for (let cell = 0; cell < size * size; cell++) {
      const parts = cellElements[cell];
      const value = board.cells[cell];
      const clue = puzzle.clues[cell];
      const locked = isLocked(puzzle, cell);
      const classes = ["cell", "ink-cell"];
      if (clue >= 0) classes.push("has-clue");
      if (locked && clue < 0 && puzzle.fixed[cell] !== FIXED_EMPTY) classes.push("given");
      if (puzzle.fixed[cell] === FIXED_EMPTY) classes.push("wall");
      if (isInk(value)) classes.push(value === INK_B ? "ink-b" : "ink-a");
      if (value === DOT && !locked) classes.push("marked");
      if (value === AUTO_MARK && !locked) classes.push("auto-marked");
      if (badCells.has(cell)) classes.push("conflict");
      if (hintOn && !focus.has(cell)) classes.push("dim");
      if (targets.has(cell)) classes.push("target");
      else if (focus.has(cell)) classes.push("related");
      if (flashing.has(cell)) classes.push("reveal-flash");
      if (cell === focusCell && !render.solved) classes.push("focused");
      const className = classes.join(" ");
      if (parts.element.className !== className) parts.element.className = className;
      const label = clue >= 0 ? clueSpeech(puzzle, cell) : value === INK_A ? "ink" : value === INK_B ? "second ink" : isMark(value) ? "marked empty" : "empty";
      const text = `${cellName2(cell)}, ${label}${locked && clue < 0 && puzzle.fixed[cell] !== FREE ? ", fixed" : ""}`;
      if (parts.element.getAttribute("aria-label") !== text) parts.element.setAttribute("aria-label", text);
      parts.element.setAttribute("tabindex", cell === focusCell ? "0" : "-1");
    }
    const flowValueAt = (atRow, atCol) => flow ? valueAt(atRow, atCol) : 0;
    const pathA = inkPathData(size, board.cells, INK_A, flowValueAt);
    const pathB = inkPathData(size, board.cells, INK_B, flowValueAt);
    if (inkPathA.getAttribute("d") !== pathA) inkPathA.setAttribute("d", pathA);
    if (inkPathB.getAttribute("d") !== pathB) inkPathB.setAttribute("d", pathB);
    inkPathA.style.display = pathA ? "" : "none";
    inkPathB.style.display = pathB ? "" : "none";
  }
  let stroke = null;
  const cellAt = (x, y, rect) => {
    const col = Math.floor((x - rect.left) / rect.width * size);
    const row = Math.floor((y - rect.top) / rect.height * size);
    if (col < 0 || row < 0 || col >= size || row >= size) return -1;
    return row * size + col;
  };
  function setCellValue(cell, value) {
    const board = host.board();
    if (board.cells[cell] === value) return false;
    const cells = board.cells.slice();
    cells[cell] = value;
    host.setBoard({ cells });
    return true;
  }
  function paintCell(cell) {
    if (!stroke || cell < 0) return;
    const puzzle = host.puzzle();
    if (isLocked(puzzle, cell)) return;
    const board = host.board();
    const currentValue = board.cells[cell];
    if (cell === stroke.start) {
      if (setCellValue(cell, stroke.value)) hapticTap();
      return;
    }
    if (stroke.erase) {
      if (currentValue !== BLANK && setCellValue(cell, BLANK)) hapticTap();
    } else if ((currentValue === BLANK || currentValue === AUTO_MARK) && setCellValue(cell, stroke.value)) hapticTap();
  }
  function endStroke() {
    if (!stroke) return;
    stroke = null;
    if (host.setting("assist", false)) {
      const puzzle = host.puzzle();
      host.setBoard(withAssist(puzzle, host.board()));
    }
    host.endStroke();
  }
  boardElement.addEventListener("pointerdown", (event) => {
    if (!current || current.solved || event.button > 0) return;
    const rect = boardElement.getBoundingClientRect();
    const cell = cellAt(event.clientX, event.clientY, rect);
    if (cell < 0) return;
    event.preventDefault();
    focusCell = cell;
    const puzzle = host.puzzle();
    if (isLocked(puzzle, cell)) {
      if (puzzle.clues[cell] < 0) host.notice("That cell is part of the puzzle and cannot be changed.");
      return;
    }
    try {
      boardElement.setPointerCapture(event.pointerId);
    } catch {
    }
    host.beginStroke();
    const value = nextValue(puzzle, host.board().cells[cell]);
    stroke = { value, erase: value === BLANK, start: cell, last: cell, rect };
    paintCell(cell);
  });
  boardElement.addEventListener("pointermove", (event) => {
    if (!stroke) return;
    const cell = cellAt(event.clientX, event.clientY, stroke.rect);
    if (cell !== stroke.last && cell >= 0) {
      stroke.last = cell;
      paintCell(cell);
    }
  });
  const finish2 = () => endStroke();
  boardElement.addEventListener("pointerup", finish2);
  boardElement.addEventListener("pointercancel", finish2);
  boardElement.addEventListener("lostpointercapture", finish2);
  boardElement.addEventListener("keydown", (event) => {
    if (!current || current.solved) return;
    const moves = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 };
    const step = moves[event.key];
    if (step !== void 0) {
      event.preventDefault();
      const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
      const next = focusCell + step;
      const sameRow = Math.floor(next / size) === Math.floor(focusCell / size);
      if (next >= 0 && next < size * size && (!horizontal || sameRow)) {
        focusCell = next;
        paint(current);
        cellElements[next]?.element.focus();
      }
      return;
    }
    const puzzle = host.puzzle();
    if (isLocked(puzzle, focusCell)) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      host.commit(setCell(host.board(), focusCell, nextValue(puzzle, host.board().cells[focusCell])));
    } else if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      host.commit(setCell(host.board(), focusCell, BLANK));
    }
  });
  return {
    element: frame,
    aspect: () => 1,
    resize(width, height) {
      side = Math.floor(Math.min(width, height));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
      frame.style.setProperty("--cell-px", `${side / Math.max(1, size)}px`);
      frame.style.setProperty("--thick", "2px");
    },
    render(state) {
      current = state;
      if (buildKey(state.puzzle) !== builtFor) {
        build(state.puzzle);
        if (side > 0) frame.style.setProperty("--cell-px", `${side / size}px`);
      }
      paint(state);
    }
  };
}
function setCell(board, cell, value) {
  const cells = board.cells.slice();
  cells[cell] = value;
  return { cells };
}
function drawingSvg(drawing, className = "drawing") {
  const { n: size, cells } = drawing;
  const paths = { 1: [], 2: [] };
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const value = cells[row * size + col];
      if (value !== 1 && value !== 2) continue;
      const x = col + 0.5;
      const y = row + 0.5;
      const inkPaths = paths[value];
      inkPaths.push(`M${x} ${y}h0`);
      if (col + 1 < size && cells[row * size + col + 1] === value) inkPaths.push(`M${x} ${y}h1`);
      if (row + 1 < size && cells[(row + 1) * size + col] === value) inkPaths.push(`M${x} ${y}v1`);
    }
  }
  const pathFor = (value, colour) => paths[value].length > 0 ? `<path d="${paths[value].join("")}" fill="none" stroke="${colour}" stroke-width="0.74" stroke-linecap="round" stroke-linejoin="round"/>` : "";
  return `<svg class="${className}" viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${pathFor(1, "var(--ink-a)")}${pathFor(2, "var(--ink-b)")}</svg>`;
}
const MAX_BOARD_SIDE = 440;
const MIN_BOARD_SIDE = 200;
const PREVIEW_SHOWN = 0.45;
const RIBBON_ART = `<svg class="ribbon-art" viewBox="0 0 220 150" aria-hidden="true" focusable="false">
<g fill="none" stroke="currentColor" stroke-opacity=".16" stroke-width="1.2">
<rect x="20" y="8" width="60" height="60" rx="8"/><rect x="80" y="45" width="60" height="60" rx="8"/><rect x="140" y="82" width="60" height="60" rx="8"/>
<path d="M30 8v60M40 8v60M50 8v60M60 8v60M70 8v60M20 18h60M20 28h60M20 38h60M20 48h60M20 58h60"/>
<path d="M90 45v60M100 45v60M110 45v60M120 45v60M130 45v60M80 55h60M80 65h60M80 75h60M80 85h60M80 95h60"/>
<path d="M150 82v60M160 82v60M170 82v60M180 82v60M190 82v60M140 92h60M140 102h60M140 112h60M140 122h60M140 132h60"/>
</g>
<path d="M35 23h20v20h-10v20h40v20h20v10h30v30h20v15" fill="none" stroke="var(--ink-a)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M65 23v10M125 60h-10v10M185 97v10h-10" fill="none" stroke="var(--ink-b)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
const SAMPLE_ONE = { n: 5, cells: [0, 1, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1] };
const SAMPLE_TWO = { n: 5, cells: [1, 1, 0, 2, 2, 0, 1, 0, 0, 2, 1, 1, 0, 2, 2, 1, 0, 0, 0, 2, 1, 1, 0, 2, 2] };
function createRibbonScreen(context, controller) {
  const { store } = context;
  let playing = false;
  let side = 340;
  const slots = /* @__PURE__ */ new Map();
  let frameRequest = 0;
  let toastSignature = "";
  let toastDismissTimer;
  let toastHideTimer;
  let hintSignature = "";
  let hintHideTimer;
  const kind = () => store.variant === "two" ? "two" : "one";
  const stride = () => side - side / RIBBON_SIZE;
  let chosenDifficulty = store.difficulty;
  const inkCard = (value, title, text, sample) => createElement(
    "button",
    { type: "button", class: "ink-card", "data-kind": value, "aria-pressed": "false", onClick: () => store.setVariant(value) },
    createElement("span", { class: "ink-card-art", html: drawingSvg(sample, "drawing") }),
    createElement("span", { class: "ink-card-title" }, title),
    createElement("span", { class: "ink-card-text" }, text)
  );
  const inkCards = [inkCard("one", "One ink", "One shape that winds on forever.", SAMPLE_ONE), inkCard("two", "Two inks", "Two shapes that wind around each other.", SAMPLE_TWO)];
  const difficultyPicker = createSegmentedControl("Difficulty", DIFFICULTY_OPTIONS, chosenDifficulty, (to) => {
    chosenDifficulty = to;
  });
  const statValue = () => createElement("span", { class: "ribbon-stat-value" }, "0");
  const statBoards = statValue();
  const statLongest = statValue();
  const statClean = statValue();
  const stats = createElement(
    "div",
    { class: "ribbon-stats" },
    createElement("div", { class: "ribbon-stat" }, statBoards, createElement("span", { class: "ribbon-stat-label" }, "boards solved")),
    createElement("div", { class: "ribbon-stat" }, statLongest, createElement("span", { class: "ribbon-stat-label" }, "longest ribbon")),
    createElement("div", { class: "ribbon-stat" }, statClean, createElement("span", { class: "ribbon-stat-label" }, "without hints"))
  );
  const continueArt = createElement("span", { class: "continue-art" });
  const continueTitle = createElement("span", { class: "continue-title" }, "Continue");
  const continueText = createElement("span", { class: "continue-text" });
  const continueCard = createElement(
    "button",
    { type: "button", class: "continue-card", "aria-label": "Continue ribbon" },
    continueArt,
    createElement("span", { class: "continue-words" }, continueTitle, continueText),
    createElement("span", { class: "continue-go", html: ICONS.play })
  );
  const startButton = createElement("button", { type: "button", class: "btn-quiet", "aria-label": "Start a new ribbon" }, "New ribbon");
  continueCard.addEventListener("click", () => {
    playing = true;
    context.store.notifyListeners();
    requestAnimationFrame(() => scrollToActive());
  });
  startButton.addEventListener("click", async () => {
    if (controller.has(kind()) && controller.solvedCount(kind()) > 0) {
      const ok = await context.confirm({
        title: "Start a new ribbon?",
        body: "Your current ribbon of this ink will be replaced. The drawings you have collected stay in your gallery.",
        confirmLabel: "New ribbon",
        danger: true
      });
      if (!ok) return;
    }
    clearSlots();
    controller.start(kind(), chosenDifficulty);
    playing = true;
    store.notifyListeners();
    requestAnimationFrame(() => scrollToActive());
  });
  const setup = createElement(
    "div",
    { class: "ribbon-setup-scroll" },
    createElement(
      "main",
      { class: "ribbon-setup" },
      createElement(
        "div",
        { class: "ribbon-hero" },
        createElement("div", { html: RIBBON_ART }),
        createElement("h1", null, "Ribbon"),
        createElement("p", null, "An endless strip of boards. The ink you leave along the bottom of one board flows on into the next.")
      ),
      continueCard,
      createElement("div", { class: "ribbon-section" }, createElement("h2", null, "Ink"), createElement("div", { class: "ink-cards" }, ...inkCards)),
      createElement("div", { class: "ribbon-section" }, createElement("h2", null, "Difficulty"), difficultyPicker.element),
      stats,
      createElement("div", { class: "stack" }, startButton)
    )
  );
  function renderSetup() {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    for (const card of inkCards) {
      const chosen = card.dataset.kind === inkKind;
      card.classList.toggle("chosen", chosen);
      card.setAttribute("aria-pressed", String(chosen));
    }
    difficultyPicker.setValue(chosenDifficulty);
    const totals = controller.stats(inkKind);
    statBoards.textContent = String(totals.boards);
    statLongest.textContent = String(totals.longest);
    statClean.textContent = String(totals.noHints);
    continueCard.hidden = !ribbon;
    startButton.textContent = ribbon ? "New ribbon" : "Start ribbon";
    startButton.className = ribbon ? "btn-quiet" : "btn-primary";
    if (ribbon) {
      const done = ribbon.current;
      continueText.textContent = `Board ${done + 1} · ${capitalize(ribbon.difficulty)} · ${done} ${done === 1 ? "board" : "boards"} solved`;
      const drawing = done > 0 ? controller.lastDrawing(inkKind) : null;
      const art = drawing ? drawingSvg(drawing, "drawing") : ICONS.ribbon;
      if (continueArt.dataset.art !== art) {
        continueArt.dataset.art = art;
        continueArt.innerHTML = art;
      }
    }
  }
  const titleElement = createElement("div", { class: "level" }, "Ribbon");
  const subtitleElement = createElement("div", { class: "sub" }, "");
  const column = createElement("div", { class: "ribbon-column" });
  const scroll = createElement("div", { class: "ribbon-scroll", tabindex: "-1" }, column);
  const loadingElement = createElement("div", { class: "ribbon-loading", hidden: true }, createElement("span", { class: "spinner" }), createElement("span", null, "Making the next board…"));
  const failedElement = createElement("div", { class: "ribbon-failed", hidden: true }, createElement("p", null, "Could not make the next board."), createElement("button", { type: "button", class: "btn-quiet", onClick: () => void controller.open(kind()) }, "Try again"));
  const actionButton = (className, label, icon, onClick) => createElement("button", { type: "button", class: `action ${className}`, "aria-label": label, onClick }, createElement("span", { html: icon }), createElement("span", null, label));
  const undoButton = actionButton("undo", "Undo", ICONS.undo, () => controller.undo(kind()));
  const redoButton = actionButton("redo", "Redo", ICONS.redo, () => controller.redo(kind()));
  const hintButton = actionButton("hint", "Hint", ICONS.hint, () => controller.hint(kind()));
  const revealButton = actionButton("reveal", "Reveal", ICONS.reveal, () => controller.reveal(kind()));
  const restartButton = actionButton("restart", "Restart", ICONS.restart, async () => {
    const session = controller.active(kind());
    if (session?.hasProgress) {
      const ok = await context.confirm({
        title: "Restart this board?",
        body: "The board will be cleared. If you have used a hint on it, that still counts.",
        confirmLabel: "Restart",
        danger: true
      });
      if (!ok) return;
    }
    controller.restart(kind());
  });
  const hintCard = createElement("div", { class: "hint-card", role: "status", "aria-live": "polite", hidden: true });
  hintCard.addEventListener("click", () => controller.dismissHint(kind()));
  const toast = createElement("div", { class: "toast", role: "status", "aria-live": "polite", hidden: true });
  const play = createElement(
    "div",
    { class: "play-area ribbon-play" },
    scroll,
    loadingElement,
    failedElement,
    createElement("nav", { class: "actions", "aria-label": "Actions" }, undoButton, redoButton, hintButton, revealButton, restartButton)
  );
  const root = createElement(
    "section",
    { class: "game ribbon", "aria-label": "Ribbon" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Back to home", html: ICONS.back, onClick: () => context.navigate("home") }),
      createElement("div", { class: "title" }, titleElement, subtitleElement),
      createElement("button", {
        type: "button",
        class: "icon-btn",
        "aria-label": "Ribbon options",
        html: ICONS.menu,
        onClick: () => {
          controller.pause();
          playing = false;
          store.notifyListeners();
        }
      })
    ),
    setup,
    play,
    hintCard,
    toast
  );
  function clearSlots() {
    for (const slot of slots.values()) slot.element.remove();
    slots.clear();
  }
  const currentIndex = () => controller.save(kind())?.current ?? 0;
  function cellsOf(index, puzzle) {
    const inkKind = kind();
    const current = currentIndex();
    if (index === current) return controller.active(inkKind)?.board.cells ?? null;
    if (index < current) return controller.boardCells(inkKind, index);
    return newInkBoard(puzzle).cells;
  }
  function rowBelow(index) {
    const below = slots.get(index + 1);
    if (!below?.puzzle) return null;
    const cells = cellsOf(index + 1, below.puzzle);
    return cells ? cells.slice(RIBBON_SIZE, RIBBON_SIZE * 2) : null;
  }
  function slotHost(slot) {
    const currentKind = () => kind();
    const isLive = () => currentIndex() === slot.index && !!controller.active(currentKind());
    const liveHost = () => controller.host(currentKind());
    return {
      puzzle: () => slot.puzzle,
      board: () => isLive() ? liveHost().board() : { cells: (slot.puzzle && cellsOf(slot.index, slot.puzzle)) ?? [] },
      commit: (board) => isLive() && liveHost().commit(board),
      beginStroke: () => isLive() && liveHost().beginStroke(),
      setBoard: (board) => isLive() && liveHost().setBoard(board),
      endStroke: () => isLive() && liveHost().endStroke(),
      setting: (key, fallback) => liveHost().setting(key, fallback),
      notice: (text) => store.showNotice(text)
    };
  }
  function makeSlot(index) {
    const element = createElement("div", { class: "ribbon-slot", "data-index": index });
    const slot = { index, element, view: null, puzzle: null, loading: false, signature: "" };
    slot.view = createInkBoardView(slotHost(slot), {
      rowBelow: () => rowBelow(slot.index),
      hideClues: () => slot.index > currentIndex()
    });
    element.append(slot.view.element);
    column.append(element);
    return slot;
  }
  function layoutSlot(slot) {
    slot.element.style.top = `${slot.index * stride()}px`;
    slot.element.style.height = `${side}px`;
    slot.element.style.zIndex = String(1e5 - slot.index);
    slot.view.resize(side, side);
  }
  function renderSlot(slot) {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !slot.puzzle) return;
    const current = ribbon.current;
    const live = current === slot.index;
    const preview = slot.index > current;
    const session = live ? controller.active(inkKind) : null;
    slot.element.classList.toggle("live", live);
    slot.element.classList.toggle("preview", preview);
    slot.element.classList.toggle("first", slot.index === 0);
    if (live && !session) {
      slot.view.element.hidden = true;
      return;
    }
    slot.view.element.hidden = false;
    const cells = cellsOf(slot.index, slot.puzzle);
    if (!cells) return;
    if (!live) {
      const look = `${side}|${current}|${store.setting("palette", "")}|${store.setting("flow", true)}|${document.documentElement.dataset.theme ?? ""}|${rowBelow(slot.index)?.join("") ?? ""}`;
      if (look === slot.signature) return;
      slot.signature = look;
    }
    const played = session;
    slot.view.render({
      puzzle: slot.puzzle,
      board: { cells },
      hint: live ? played.hint : null,
      conflicts: live ? played.conflicts() : [],
      wrong: live && store.settings.warnWrong ? played.wrongCells() : [],
      solved: !live || played.solved,
      revealedCells: live ? played.revealedCells : []
    });
  }
  function syncSlots() {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !playing) return;
    const height = scroll.clientHeight || 600;
    const top = scroll.scrollTop;
    const perSlot = stride();
    const first = Math.max(0, Math.floor((top - height) / perSlot));
    const last = Math.min(ribbon.current + 1, Math.ceil((top + height * 2) / perSlot));
    for (const [index, slot] of slots) {
      if (index < first || index > last) {
        slot.element.remove();
        slots.delete(index);
      }
    }
    for (let i = first; i <= last; i++) {
      let slot = slots.get(i);
      if (!slot) {
        slot = makeSlot(i);
        slots.set(i, slot);
        layoutSlot(slot);
      }
      if (!slot.puzzle && !slot.loading) {
        slot.loading = true;
        const owner = slot;
        void controller.puzzle(inkKind, i).then(
          (puzzle) => {
            owner.loading = false;
            owner.puzzle = puzzle;
            if (slots.get(owner.index) !== owner) return;
            renderSlot(owner);
            const above = slots.get(owner.index - 1);
            if (above) renderSlot(above);
          },
          () => {
            owner.loading = false;
          }
        );
      } else if (slot.puzzle) {
        renderSlot(slot);
      }
    }
  }
  function scrollToActive(behavior = "auto") {
    const ribbon = controller.save(kind());
    if (!ribbon) return;
    const liveTop = ribbon.current * stride();
    const wanted = liveTop + side + side * PREVIEW_SHOWN - scroll.clientHeight;
    const target = Math.max(0, Math.min(liveTop - 12, wanted));
    if (behavior === "smooth") scroll.scrollTo({ top: target, behavior });
    else scroll.scrollTop = target;
    syncSlots();
  }
  const onScroll = () => {
    if (frameRequest) return;
    frameRequest = requestAnimationFrame(() => {
      frameRequest = 0;
      syncSlots();
    });
  };
  scroll.addEventListener("scroll", onScroll, { passive: true });
  function measure() {
    const width = scroll.clientWidth;
    if (width <= 0) return;
    const nextSide = Math.max(MIN_BOARD_SIDE, Math.min(MAX_BOARD_SIDE, width - 32));
    if (nextSide !== side) {
      side = nextSide;
      const stickToBottom = nearBottom();
      for (const slot of slots.values()) {
        slot.signature = "";
        layoutSlot(slot);
      }
      sizeColumn();
      if (stickToBottom) scrollToActive();
    }
  }
  const nearBottom = () => scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < side;
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => measure()).observe(scroll);
  window.addEventListener("resize", measure);
  function sizeColumn() {
    const lastIndex = currentIndex() + 1;
    column.style.height = `${lastIndex * stride() + side + 24}px`;
    column.style.setProperty("--side", `${side}px`);
  }
  function renderHint() {
    const session = controller.active(kind());
    const hint = session?.hint ?? null;
    const signature = hint ? `${hint.text}|${store.viewState.actionCount}` : "";
    if (signature === hintSignature) return;
    hintSignature = signature;
    clearTimeout(hintHideTimer);
    if (hint) {
      hintCard.dataset.tone = hint.tone === "warn" ? "warn" : "info";
      hintCard.replaceChildren(
        createElement("span", { html: hint.tone === "warn" ? ICONS.warn : ICONS.hint }),
        createElement("p", null, hint.text),
        createElement("button", {
          type: "button",
          class: "hint-close",
          "aria-label": "Dismiss hint",
          html: ICONS.close,
          onClick: (event) => {
            event.stopPropagation();
            controller.dismissHint(kind());
          }
        })
      );
      hintCard.hidden = false;
      void hintCard.offsetWidth;
      hintCard.classList.add("show");
    } else {
      hintCard.classList.remove("show");
      hintHideTimer = setTimeout(() => {
        hintCard.hidden = true;
        hintCard.replaceChildren();
      }, 340);
    }
  }
  function renderToast() {
    const notice = store.viewState.notice;
    const signature = notice ? `${notice.tone}|${notice.text}|${store.viewState.actionCount}` : "";
    if (signature === toastSignature) return;
    toastSignature = signature;
    clearTimeout(toastHideTimer);
    clearTimeout(toastDismissTimer);
    if (notice) {
      toast.textContent = notice.text;
      toast.dataset.tone = notice.tone;
      toast.hidden = false;
      void toast.offsetWidth;
      toast.classList.add("show");
      toastDismissTimer = setTimeout(() => controller.dismissHint(kind()), 4e3);
    } else {
      toast.classList.remove("show");
      toastHideTimer = setTimeout(() => {
        toast.hidden = true;
      }, 340);
    }
  }
  const checkpointTimer = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(checkpointTimer);
      return;
    }
    if (playing && context.current() === "ribbon" && controller.active(kind())?.clock.running) controller.checkpoint(kind());
  }, 1e4);
  function renderSub() {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon) return;
    const inks = inkKind === "two" ? "Two inks" : "One ink";
    subtitleElement.textContent = `${inks} · ${capitalize(ribbon.difficulty)} · ${ribbon.current} solved`;
  }
  let lastKey = "";
  return {
    element: root,
    onShow() {
      const inkKind = kind();
      playing = controller.has(inkKind);
      chosenDifficulty = controller.save(inkKind)?.difficulty ?? store.difficulty;
      controller.refreshAutoMarks(inkKind);
      store.notifyListeners();
      requestAnimationFrame(() => {
        measure();
        scrollToActive();
      });
    },
    onHide() {
      controller.pause();
    },
    update() {
      const inkKind = kind();
      const ribbon = controller.save(inkKind);
      if (!ribbon) playing = false;
      setup.hidden = playing;
      play.hidden = !playing;
      root.classList.toggle("is-setup", !playing);
      titleElement.textContent = "Ribbon";
      if (!playing) {
        subtitleElement.textContent = "";
        renderSetup();
        return;
      }
      if (!controller.active(inkKind) && !controller.loading && !controller.failed) void controller.open(inkKind);
      const key = `${inkKind}:${ribbon?.seed}`;
      if (key !== lastKey) {
        lastKey = key;
        clearSlots();
      }
      loadingElement.hidden = !controller.loading || !!controller.active(inkKind);
      failedElement.hidden = !controller.failed;
      sizeColumn();
      measure();
      syncSlots();
      renderSub();
      const session = controller.active(inkKind);
      undoButton.disabled = !session?.canUndo;
      redoButton.disabled = !session?.canRedo;
      hintButton.disabled = !session || session.solved;
      revealButton.disabled = !session || session.solved;
      restartButton.disabled = !session || session.solved;
      hintButton.hidden = !store.settings.hintEnabled;
      revealButton.hidden = !store.settings.revealEnabled;
      if (session && context.current() === "ribbon") controller.resume();
      if (controller.justSolved !== null) {
        const boardNumber = controller.justSolved + 1;
        controller.justSolved = null;
        store.showNotice(`Board ${boardNumber} solved`, "good");
        requestAnimationFrame(() => scrollToActive("smooth"));
      }
      renderHint();
      renderToast();
    }
  };
}
const KIND_LABEL = { level: "Puzzle", daily: "Daily", ribbon: "Ribbon" };
const galleryOf = (context) => context.store.data.extra.gallery ?? [];
const describeDrawing = (drawing) => `${KIND_LABEL[drawing.kind]} · ${capitalize(drawing.difficulty)} · ${drawing.n}×${drawing.n}`;
function createGalleryScreen(context) {
  const { store } = context;
  const count = createElement("p", { class: "daily-date" });
  const grid = createElement("div", { class: "drawing-grid" });
  const empty = createElement("p", { class: "fine", hidden: true }, "Solve a puzzle and its ink shape will be kept here.");
  let signature = "";
  function open(drawing) {
    const sheet = context.sheet([
      createElement("h2", null, describeDrawing(drawing)),
      createElement("div", { class: "drawing-large", html: drawingSvg({ n: drawing.n, cells: drawing.cells }, "drawing big") }),
      createElement("p", { class: "fine" }, `${drawing.inks === 2 ? "Two inks" : "One ink"} · solved in ${formatDuration(drawing.elapsedMs)}${drawing.at ? ` · ${new Date(drawing.at).toLocaleDateString()}` : ""}`),
      createElement(
        "div",
        { class: "stack" },
        createElement(
          "button",
          {
            type: "button",
            class: "btn-quiet danger",
            onClick: () => {
              const extra = store.data.extra;
              extra.gallery = (extra.gallery ?? []).filter((item) => item.id !== drawing.id);
              store.save();
              sheet.close();
              store.notifyListeners();
            }
          },
          "Remove drawing"
        )
      )
    ]);
  }
  const element = createElement(
    "section",
    { class: "gallery", "aria-label": "Drawings" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close drawings", html: ICONS.close, onClick: () => context.navigate("home") }),
      createElement("span")
    ),
    createElement("div", { class: "page" }, createElement("h1", null, "Drawings"), count, empty, grid, createElement("p", { class: "fine" }, `Each solved board leaves a drawing. The latest ${GALLERY_LIMIT} are kept on this device.`))
  );
  return {
    element,
    update() {
      const drawings = galleryOf(context);
      count.textContent = drawings.length === 0 ? "" : `${drawings.length} ${drawings.length === 1 ? "drawing" : "drawings"}`;
      empty.hidden = drawings.length > 0;
      const nextSignature = drawings.map((drawing) => drawing.id).join(",") + store.setting("palette", "");
      if (nextSignature === signature) return;
      signature = nextSignature;
      grid.replaceChildren(
        ...drawings.map(
          (drawing) => createElement(
            "button",
            { type: "button", class: "drawing-card", "aria-label": describeDrawing(drawing), onClick: () => open(drawing) },
            createElement("span", { class: "drawing-frame", html: drawingSvg({ n: drawing.n, cells: drawing.cells }) }),
            createElement("span", { class: "drawing-tag" }, describeDrawing(drawing))
          )
        )
      );
    }
  };
}
function sketch(rows) {
  const n = rows.length;
  const text = [...rows.join("")];
  const solution = text.map((char) => char === "a" ? INK_A : char === "b" ? INK_B : 0);
  const inks = solution.includes(INK_B) ? 2 : 1;
  const geometry = boardGeometry(n);
  const code = (centre, ink) => runCodeAround(geometry, centre, (cell) => inks === 1 ? solution[cell] !== 0 : solution[cell] === ink);
  return {
    v: PUZZLE_FORMAT,
    seed: 0,
    difficulty: "easy",
    variant: inks === 2 ? "two" : "one",
    n,
    inks,
    clues: text.map((char, i) => char === "o" ? code(i, INK_A) : -1),
    cluesB: text.map((char, i) => char !== "o" ? -1 : inks === 1 ? 0 : code(i, INK_B)),
    fixed: text.map(() => FREE),
    solution,
    score: 0
  };
}
function start(puzzle, rows) {
  const board = inkflowDefinition.newBoard(puzzle);
  const text = [...rows.join("")];
  return { cells: board.cells.map((value, i) => ({ a: INK_A, b: INK_B, x: DOT })[text[i]] ?? value) };
}
function ringOf(size, centre) {
  const row = Math.floor(centre / size);
  const col = centre % size;
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr;
      const c = col + dc;
      if ((dr !== 0 || dc !== 0) && r >= 0 && r < size && c >= 0 && c < size) out.push(r * size + c);
    }
  }
  return out;
}
const oneShape = (puzzle, board) => countComponents(puzzle.n, (i) => isInk(board.cells[i])) === 1;
const noBlocks = (puzzle, board) => findConflicts(puzzle, board).length === 0;
function inkflowTutorial() {
  const shape = sketch(["aa..", "....", "....", "..aa"]);
  const three = sketch(["aaa", ".o.", "..."]);
  const threeOne = sketch(["aaaa", ".o.a", ".a.a", ".aaa"]);
  const block = sketch(["aa.", "a.a", "..a"]);
  const twoInks = sketch(["aa..", ".o..", "..bb", "...."]);
  const autoX = sketch(["a..", ".o.", "..."]);
  return [
    {
      title: "One shape of ink",
      text: "Ink some of the cells so that all the ink makes one single shape. Cells join along their sides, so there are no loose pieces. Tap a cell to ink it, or drag to paint several.",
      task: "Join the two pieces of ink into one shape.",
      doneText: "That is one shape. Every puzzle ends as one shape like this.",
      stage: {
        puzzle: shape,
        board: start(shape, ["aa..", "....", "....", "..aa"]),
        goal: (board, puzzle) => [0, 1, 14, 15].every((cell) => isInk(board.cells[cell])) && oneShape(puzzle, board) && noBlocks(puzzle, board)
      }
    },
    {
      title: "Numbers count the ink",
      text: "A number counts the ink in the eight cells around it, corners included, read in a circle. A 3 means three inked cells in one unbroken run.",
      task: "Ink three cells in a row around the 3.",
      doneText: "Right: three cells in one run.",
      stage: { puzzle: three, highlight: ringOf(3, 4), related: [4] }
    },
    {
      title: "Several runs",
      text: 'A number can have several digits, one for each separate run. "3 1" means a run of three and, apart from it, a single cell, with empty cells between them.',
      task: "The run of three is there. Ink the single cell this 3 1 still needs.",
      doneText: "A run of three and a run of one: 3 1.",
      stage: { puzzle: threeOne, board: start(threeOne, ["aaaa", "...a", "...a", ".aaa"]), highlight: ringOf(4, 5), related: [5] }
    },
    {
      title: "No thick patches",
      text: "Ink may never fill a whole 2×2 square. Shapes are paths and branches, never blobs. A block that breaks a rule turns red.",
      task: "Break up the 2×2 block: tap one of its cells until it is no longer inked.",
      doneText: "No blocks left.",
      stage: { puzzle: block, board: start(block, ["aa.", "aaa", "..a"]), goal: (board, puzzle) => noBlocks(puzzle, board) }
    },
    {
      title: "Two inks",
      text: "With two inks you draw two shapes, one in each colour. The two shapes may touch each other. A number’s digits are coloured: each colour counts only its own ink. A colour that is not shown counts 0. Tap a cell twice for the second ink.",
      task: "Ink the cell the second colour’s 1 still needs.",
      doneText: "Each colour is one shape, and the number counts both.",
      stage: { puzzle: twoInks, board: start(twoInks, ["aa..", "....", "...b", "...."]), highlight: ringOf(4, 5), related: [5] }
    },
    {
      title: "Auto-X",
      text: "With Auto-X on (in Settings), a number that is finished crosses out the cells around it that must stay empty. A 0 crosses out all eight at once. Take the ink away and its crosses go too.",
      task: "Ink one cell next to the 1 and watch the others get crossed out.",
      doneText: "The 1 is finished, so the rest of its ring is crossed out.",
      stage: {
        puzzle: autoX,
        highlight: ringOf(3, 4),
        related: [4],
        settings: { [SETTING_AUTO_X]: true },
        goal: (board) => board.cells.filter((value) => value === AUTO_MARK).length >= 7
      }
    },
    {
      title: "Ribbon",
      text: "Ribbon, on the home screen, is an endless strip of 6×6 boards. The ink along the bottom of one board carries on into the top of the next, which waits below with its numbers hidden until you finish the one above. Have fun!"
    }
  ];
}
const controllers = /* @__PURE__ */ new WeakMap();
function ribbonOf(context) {
  let controller = controllers.get(context.store);
  if (!controller) {
    controller = new RibbonController(context.store, context.source);
    controllers.set(context.store, controller);
  }
  return controller;
}
const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M14 14h12v10h8v10" fill="none" stroke="var(--ink-a)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M14 34h6" fill="none" stroke="var(--ink-b)" stroke-width="7" stroke-linecap="round"/></svg>`;
function extraOf(store) {
  const saved = store.data.extra;
  if (!saved.ribbons) Object.assign(store.data.extra, defaultExtra());
  return store.data.extra;
}
const inkflowUi = {
  definition: inkflowDefinition,
  tagline: "Draw one flowing shape in ink.",
  logo: LOGO,
  rules: [
    { title: "The goal", body: "Fill some cells with ink so that all the ink forms one single shape. The cells touching along a side must be joined: there are no loose islands." },
    {
      title: "The numbers",
      body: 'A number sits in an empty cell and describes the ink in the eight cells around it (corners included), read in a circle. Each digit is the length of one unbroken run of inked cells, so "3" means three inked cells in a row around it, and "3 1" means a run of three and a separate single cell, with empty cells between them. A 0 means no ink around it at all.'
    },
    { title: "No blocks", body: "Ink may never fill a whole 2×2 square. A shape is a path or a branching ribbon, never a thick patch." },
    {
      title: "Two inks",
      body: "With two inks you draw two shapes, one in each colour. Each ink must form one single shape; the two inks are free to touch each other. The numbers are coloured: the digits in each ink’s colour describe the runs of that ink only. If a number shows only one colour, there is none of the other ink around it; a plain 0 means neither ink."
    },
    { title: "Marking", body: "Tap a cell to ink it, tap again to mark it as empty, and again to clear it. Drag across cells to paint. Numbered cells are fixed. With Auto-X on, the cells around a finished number are crossed out for you." },
    {
      title: "Ribbon",
      body: "The ribbon is an endless chain of 6×6 boards joined into one long strip. The ink you leave along the bottom of a board carries on into the top of the next, which you can see waiting below. Solve a board to reveal the next one’s numbers."
    },
    { title: "Hints", body: "A hint names the clearest next step and explains the rule behind it. Using a hint or Reveal means the puzzle no longer counts as solved without help." }
  ],
  tutorial: inkflowTutorial,
  assist: { name: "Mark empty cells", description: "After you ink a cell, mark as empty the cells that can no longer hold ink because of the numbers and the 2×2 rule." },
  hintDescription: "Show the Hint button. A hint names the next sure step and the rule behind it.",
  revealDescription: "Show the Reveal button, which fixes a wrong cell or fills in one correct cell.",
  deleteSummary: "your Inkflow progress, ribbons, drawings, statistics, daily records and settings",
  statsNote: "Daily puzzles and ribbon boards are not counted in these totals.",
  createBoardView: (host) => createInkBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: "Ink colours",
        className: "glyph-group",
        rows: [
          createPickerRow(
            "Ink colours",
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value)
          ),
          createToggleRow("Flowing ink", "Join neighbouring ink cells into one smooth shape. Turn it off to see every cell on its own.", () => store.setting(SETTING_FLOW, true), (on) => store.setSetting(SETTING_FLOW, on))
        ]
      }
    ];
  },
  completionBadge: (session) => `<div class="badge-drawing">${drawingSvg({ n: session.puzzle.n, cells: session.puzzle.solution }, "drawing big")}</div>`,
  dailyDetail: (difficulty) => {
    const size = SIZES[difficulty];
    return size ? `${size}×${size}` : "";
  },
  homeEntries(context) {
    const controller = ribbonOf(context);
    const chip = createElement("span", { class: "chip", hidden: true });
    const gallery = createElement("span", { class: "chip", hidden: true });
    const refresh = () => {
      const kind = context.store.variant === "two" ? "two" : "one";
      const done = controller.solvedCount(kind);
      chip.hidden = !controller.has(kind);
      chip.textContent = `${done} solved`;
      const drawingCount = galleryOf(context).length;
      gallery.hidden = drawingCount === 0;
      gallery.textContent = String(drawingCount);
    };
    context.store.subscribe(refresh);
    refresh();
    return [entryButton("Ribbon", ICONS.ribbon, () => context.navigate("ribbon"), chip, true), entryButton("Drawings", ICONS.grid, () => context.navigate("gallery"), gallery)];
  },
  screens(context) {
    return {
      ribbon: { screen: createRibbonScreen(context, ribbonOf(context)), rest: "right" },
      gallery: { screen: createGalleryScreen(context), rest: "below" }
    };
  },
  onMount(context) {
    const sync = () => {
      if (setActivePalette(context.store.setting(SETTING_PALETTE, DEFAULT_PALETTE))) applyTheme(siteTheme.get());
    };
    sync();
    context.store.subscribe(sync);
  }
};
function recordDrawing(session, store) {
  const extra = extraOf(store);
  addDrawing(extra, {
    n: session.puzzle.n,
    inks: session.puzzle.inks,
    cells: session.puzzle.solution.slice(),
    difficulty: session.puzzle.difficulty,
    kind: session.mode === "daily" ? "daily" : "level",
    elapsedMs: Math.round(session.clock.elapsedMs()),
    at: Date.now()
  });
  store.save();
}
function WorkerWrapper(options) {
  return new Worker(
    "" + new URL("generator.worker-BW0OyYGI.js", import.meta.url).href,
    {
      name: options?.name
    }
  );
}
const spawnInkWorker = () => {
  if (typeof Worker === "undefined") return null;
  return new WorkerWrapper();
};
async function mount(host, shell) {
  return mountGame(host, shell, {
    ui: inkflowUi,
    spawnWorker: spawnInkWorker,
    parseExtra: parseInkExtra,
    onSolved: (session, store) => recordDrawing(session, store)
  });
}
const gameModule = { mount };
export {
  gameModule,
  mount
};
