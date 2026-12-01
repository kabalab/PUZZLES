var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { i as isDifficulty, S as Session, D as DIFFICULTY_OPTIONS, e as entryButton, m as mountGame } from "./mountGame-C75JU8VP.js";
import { i as isPlainObject, a as isIntegerInRange, S as SeededRandom, r as randomSeed, h as hapticTap, I as ICONS, f as formatDuration, d as createPickerRow, g as createToggleRow } from "./settingsLayout-CMLPZhXt.js";
import { m as mixSeed, r as registerThemeExtension, k as siteTheme, c as createElement, e as createSegmentedControl, f as capitalize, j as applyTheme } from "./index-B_6vTv4Q.js";
const BLANK = 0;
const INK_A = 1;
const INK_B = 2;
const DOT = 3;
const isInk = (value) => value === INK_A || value === INK_B;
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
  if (!isPlainObject(raw)) return null;
  if (!isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty) || !isIntegerInRange(raw.current, 0, 1e6)) return null;
  const boards = {};
  if (isPlainObject(raw.boards)) {
    for (const [key, value] of Object.entries(raw.boards)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index > raw.current || !isPlainObject(value)) continue;
      const cells = value.cells;
      if (!Array.isArray(cells) || cells.length !== RIBBON_BOARD_CELL_COUNT || !cells.every((value2) => isIntegerInRange(value2, BLANK, DOT))) continue;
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
const RUNS = (() => {
  const runCounts = new Uint8Array(256);
  for (let mask = 0; mask < 256; mask++) {
    if (mask === 255) {
      runCounts[mask] = 1;
      continue;
    }
    let runs = 0;
    for (let position = 0; position < 8; position++) {
      const here = mask >> position & 1;
      const before = mask >> (position + 7) % 8 & 1;
      if (here === 1 && before === 0) runs++;
    }
    runCounts[mask] = runs;
  }
  return runCounts;
})();
function groupsAround(geometry, centre, filled) {
  const ring = geometry.ring[centre];
  let mask = 0;
  for (let position = 0; position < 8; position++) {
    const cell = ring[position];
    if (cell >= 0 && filled(cell)) mask |= 1 << position;
  }
  return RUNS[mask];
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
const ruleAdjacent = (state, emit) => {
  if (state.shape.inks !== 2) return false;
  let changed = false;
  for (let cell = 0; cell < state.domains.length; cell++) {
    const domain = state.domains[cell];
    if (domain !== INK_A_BIT && domain !== INK_B_BIT) continue;
    const otherInk = domain === INK_A_BIT ? INK_B_BIT : INK_A_BIT;
    for (const neighbour of state.geometry.neighbours[cell]) {
      if ((state.domains[neighbour] & otherInk) === 0) continue;
      if (narrow(state, neighbour, ~otherInk & 7, "adjacent", [cell], emit)) changed = true;
      if (state.failure) return true;
    }
  }
  return changed;
};
const ruleClue = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const openPositions = [];
  for (let i = 0; i < state.domains.length; i++) {
    const clueValue = state.shape.clues[i];
    if (clueValue < 0) continue;
    const ring = geometry.ring[i];
    let inkedMask = 0;
    openPositions.length = 0;
    for (let position = 0; position < 8; position++) {
      const cell = ring[position];
      if (cell < 0) continue;
      const domain = state.domains[cell];
      if (isSureInk(domain)) inkedMask |= 1 << position;
      else if (mayBeInk(domain)) openPositions.push(position);
    }
    const openCount = openPositions.length;
    let canFill = 0;
    let canEmpty = 0;
    let anyFits = false;
    for (let subset = 0; subset < 1 << openCount; subset++) {
      let mask = inkedMask;
      for (let j = 0; j < openCount; j++) if (subset >> j & 1) mask |= 1 << openPositions[j];
      if (RUNS[mask] !== clueValue) continue;
      anyFits = true;
      canFill |= subset;
      canEmpty |= ~subset & (1 << openCount) - 1;
    }
    if (!anyFits) {
      state.failure = { rule: "clue", cells: [i] };
      return true;
    }
    for (let j = 0; j < openCount; j++) {
      const cell = ring[openPositions[j]];
      if ((canFill >> j & 1) === 0) {
        if (narrow(state, cell, EMPTY_BIT, "clue", [i], emit)) changed = true;
      } else if ((canEmpty >> j & 1) === 0) {
        if (narrow(state, cell, ANY_INK_BITS, "clue", [i], emit)) changed = true;
      }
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
const rulePair = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const clueCells = [];
  for (let i = 0; i < state.domains.length; i++) if (state.shape.clues[i] >= 0) clueCells.push(i);
  for (let firstIndex = 0; firstIndex < clueCells.length; firstIndex++) {
    const firstClue = clueCells[firstIndex];
    const firstRing = geometry.ring[firstClue];
    for (let secondIndex = firstIndex + 1; secondIndex < clueCells.length; secondIndex++) {
      const secondClue = clueCells[secondIndex];
      const secondRing = geometry.ring[secondClue];
      if (Math.abs((firstClue / geometry.size | 0) - (secondClue / geometry.size | 0)) > 2 || Math.abs(firstClue % geometry.size - secondClue % geometry.size) > 2) continue;
      const openCells = [];
      let overlaps = false;
      for (const cell of firstRing) {
        if (cell >= 0 && mayBeInk(state.domains[cell]) && !isSureInk(state.domains[cell]) && !openCells.includes(cell)) openCells.push(cell);
      }
      for (const cell of secondRing) {
        if (cell >= 0 && mayBeInk(state.domains[cell]) && !isSureInk(state.domains[cell])) {
          if (openCells.includes(cell)) overlaps = true;
          else openCells.push(cell);
        }
      }
      if (!overlaps || openCells.length > 12) continue;
      const openCount = openCells.length;
      const openIndexOf = /* @__PURE__ */ new Map();
      openCells.forEach((cell, j) => openIndexOf.set(cell, j));
      const candidateBlocks = [];
      const seenBlocks = /* @__PURE__ */ new Set();
      for (const cell of openCells) {
        for (const blockId of geometry.blocksOf[cell]) {
          if (seenBlocks.has(blockId)) continue;
          seenBlocks.add(blockId);
          const cells = geometry.blocks[blockId];
          let fullyCovered = true;
          const openBits = [];
          for (const blockCell of cells) {
            const domain = state.domains[blockCell];
            if (openIndexOf.has(blockCell)) openBits.push(openIndexOf.get(blockCell));
            else if (!isSureInk(domain)) fullyCovered = false;
          }
          if (fullyCovered) candidateBlocks.push({ open: openBits, fixedInk: true });
        }
      }
      const firstClueValue = state.shape.clues[firstClue];
      const secondClueValue = state.shape.clues[secondClue];
      const describeRing = (ring) => {
        const openBitAt = [];
        let inkedMask = 0;
        for (let position = 0; position < 8; position++) {
          const cell = ring[position];
          const bit = cell < 0 ? void 0 : openIndexOf.get(cell);
          openBitAt.push(bit === void 0 ? -1 : bit);
          if (cell >= 0 && bit === void 0 && isSureInk(state.domains[cell])) inkedMask |= 1 << position;
        }
        return { openBitAt, inkedMask };
      };
      const firstRingInfo = describeRing(firstRing);
      const secondRingInfo = describeRing(secondRing);
      const maskOf = (ringInfo, subset) => {
        let mask = ringInfo.inkedMask;
        for (let position = 0; position < 8; position++) {
          const bit = ringInfo.openBitAt[position];
          if (bit >= 0 && (subset >> bit & 1) === 1) mask |= 1 << position;
        }
        return mask;
      };
      let canFill = 0;
      let canEmpty = 0;
      let anyFits = false;
      for (let subset = 0; subset < 1 << openCount; subset++) {
        let coversBlock = false;
        for (const block of candidateBlocks) {
          let allInked = true;
          for (const j of block.open) if ((subset >> j & 1) === 0) allInked = false;
          if (allInked) {
            coversBlock = true;
            break;
          }
        }
        if (coversBlock) continue;
        if (RUNS[maskOf(firstRingInfo, subset)] !== firstClueValue || RUNS[maskOf(secondRingInfo, subset)] !== secondClueValue) continue;
        anyFits = true;
        canFill |= subset;
        canEmpty |= ~subset & (1 << openCount) - 1;
      }
      if (!anyFits) {
        state.failure = { rule: "pair", cells: [firstClue, secondClue] };
        return true;
      }
      for (let j = 0; j < openCount; j++) {
        const cell = openCells[j];
        if ((canFill >> j & 1) === 0) {
          if (narrow(state, cell, EMPTY_BIT, "pair", [firstClue, secondClue], emit)) changed = true;
        } else if ((canEmpty >> j & 1) === 0) {
          if (narrow(state, cell, ANY_INK_BITS, "pair", [firstClue, secondClue], emit)) changed = true;
        }
        if (state.failure) return true;
      }
    }
  }
  return changed;
};
const BASIC_RULES = [ruleBlock, ruleAdjacent, ruleClue, ruleLink];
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
  if (puzzle.inks === 2) {
    for (let i = 0; i < geometry.cellCount; i++) {
      const value = cells[i];
      if (value === 0) continue;
      for (const neighbour of geometry.neighbours[i]) {
        const neighbourValue = cells[neighbour];
        if (neighbourValue !== 0 && neighbourValue !== value) return false;
      }
    }
  }
  for (let colour = 1; colour <= puzzle.inks; colour++) {
    let hasColour = false;
    for (let i = 0; i < geometry.cellCount; i++) if (cells[i] === colour) hasColour = true;
    if (!hasColour) return false;
    if (countComponents(puzzle.n, (i) => cells[i] === colour) !== 1) return false;
  }
  for (let i = 0; i < geometry.cellCount; i++) {
    const clueValue = puzzle.clues[i];
    if (clueValue >= 0 && groupsAround(geometry, i, (cell) => cells[cell] !== 0) !== clueValue) return false;
  }
  return true;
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
  if (puzzle.inks === 2) {
    for (let i = 0; i < geometry.cellCount; i++) {
      const value = cells[i];
      if (!isInk(value)) continue;
      for (const neighbour of geometry.neighbours[i]) {
        const neighbourValue = cells[neighbour];
        if (isInk(neighbourValue) && neighbourValue !== value) {
          badCells.add(i);
          badCells.add(neighbour);
        }
      }
    }
  }
  for (let i = 0; i < geometry.cellCount; i++) {
    const clueValue = puzzle.clues[i];
    if (clueValue < 0) continue;
    const ring = geometry.ring[i];
    let inkedMask = 0;
    const openPositions = [];
    for (let position = 0; position < 8; position++) {
      const cell = ring[position];
      if (cell < 0) continue;
      const value = cells[cell];
      if (isInk(value)) inkedMask |= 1 << position;
      else if (value === BLANK) openPositions.push(position);
    }
    let possible = false;
    for (let subset = 0; subset < 1 << openPositions.length && !possible; subset++) {
      let mask = inkedMask;
      for (let j = 0; j < openPositions.length; j++) if (subset >> j & 1) mask |= 1 << openPositions[j];
      if (RUNS[mask] === clueValue) possible = true;
    }
    if (!possible) {
      badCells.add(i);
      for (let position = 0; position < 8; position++) {
        const cell = ring[position];
        if (cell >= 0 && isInk(cells[cell])) badCells.add(cell);
      }
    }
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
    const start = random.nextInt(size - runLength + 1);
    for (let col = start; col < start + runLength; col++) row[col] = 1;
    return row;
  }
  const mirrored = new SeededRandom(mixSeed("ribbon-side", ribbonSeed)).chance(0.5);
  const half = Math.floor((size - 1) / 2);
  const inkAColumn = random.nextInt(half);
  const inkBColumn = size - 1 - random.nextInt(half);
  row[mirrored ? size - 1 - inkAColumn : inkAColumn] = 1;
  row[mirrored ? size - 1 - inkBColumn : inkBColumn] = 2;
  return row;
}
const valueOf = (domain) => domain === INK_A_BIT ? 1 : domain === INK_B_BIT ? 2 : 0;
function solve(start, puzzle, limit = 2, rules = BASIC_RULES, maxNodes = 2e5) {
  const solutions = [];
  let nodes = 0;
  const geometry = start.geometry;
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
  search(start.clone());
  return { solutions, nodes };
}
const GENERATOR_VERSION = 1;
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
  const isFreeOrGiven = (i) => fixed[i] === FREE || fixed[i] === GIVEN_A || fixed[i] === GIVEN_B;
  const canPlace = (i, colour) => {
    if (solution[i] !== 0 || fixed[i] !== FREE) return false;
    for (const neighbour of geometry.neighbours[i]) {
      const neighbourValue = solution[neighbour];
      if (neighbourValue !== 0 && neighbourValue !== colour) return false;
    }
    for (const blockId of geometry.blocksOf[i]) {
      let inkedCells = 0;
      for (const cell of geometry.blocks[blockId]) if (cell !== i && solution[cell] !== 0) inkedCells++;
      if (inkedCells === 3) return false;
    }
    return true;
  };
  const usableCount = [...Array(cellCount).keys()].filter((i) => fixed[i] !== FIXED_EMPTY).length;
  const targetEach = Math.max(4, Math.round(usableCount * TIERS[spec.difficulty].inkFraction * (0.9 + random.nextFloat() * 0.25) / inks));
  for (let colour = 1; colour <= inks; colour++) {
    if (!solution.includes(colour)) {
      const starts = [...Array(cellCount).keys()].filter((i) => canPlace(i, colour) && !(colour === 2 && geometry.neighbours[i].some((neighbour) => solution[neighbour] === 1)));
      if (starts.length === 0) return null;
      solution[random.pickOne(starts)] = colour;
    }
    for (let guard = 0; guard < 8; guard++) {
      const pieces = pieceList(geometry.size, solution, colour);
      if (pieces.length <= 1) break;
      const route = connect(random, spec, solution, pieces, colour, canPlace);
      if (!route) return null;
      for (const cell of route) {
        if (!canPlace(cell, colour)) return null;
        solution[cell] = colour;
      }
    }
    let count = solution.filter((value) => value === colour).length;
    for (let guard = 0; guard < cellCount * 6 && count < targetEach; guard++) {
      const options = [];
      for (let i = 0; i < cellCount; i++) {
        if (solution[i] !== colour) continue;
        for (const neighbour of geometry.neighbours[i]) {
          if (!canPlace(neighbour, colour) || !isFreeOrGiven(neighbour)) continue;
          let touching = 0;
          for (const nextNeighbour of geometry.neighbours[neighbour]) if (solution[nextNeighbour] === colour) touching++;
          options.push({ cell: neighbour, weight: touching === 1 ? 4 : 1 });
        }
      }
      if (options.length === 0) break;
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
      count++;
    }
    if (count < Math.min(targetEach, 4)) return null;
  }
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
  for (let i = 0; i < cellCount; i++) {
    if (solution[i] === 0 && spec.fixed[i] === FREE) clues[i] = groupsAround(geometry, i, (cell) => solution[cell] !== 0);
  }
  const fixed = spec.fixed.slice();
  const shape = { n: size, inks, clues, fixed };
  for (let colour = 1; colour <= inks; colour++) {
    if (!fixed.some((fixedValue) => fixedValue === (colour === 1 ? GIVEN_A : GIVEN_B))) {
      const cells = [...Array(cellCount).keys()].filter((i) => solution[i] === colour);
      fixed[random.pickOne(cells)] = colour === 1 ? GIVEN_A : GIVEN_B;
    }
  }
  for (let repair = 0; repair < 16; repair++) {
    const solutions = solve(initialState(shape), shape, 2).solutions;
    const alternative = solutions.find((candidate) => candidate.some((value, i) => value !== solution[i]));
    if (!alternative) break;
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
    const keepFixed = fixed[item.cell];
    if (item.kind === "clue") clues[item.cell] = -1;
    else fixed[item.cell] = FREE;
    if (!accepts()) {
      clues[item.cell] = keepClue;
      fixed[item.cell] = keepFixed;
    }
  }
  const result = grade(shape, 3);
  if (!result.solved) {
    return null;
  }
  if (!tier.needs(result)) {
    return null;
  }
  if (!hasUniqueSolution(shape, solution)) return null;
  return {
    v: 1,
    seed: spec.seed,
    difficulty: spec.difficulty,
    variant: inks === 2 ? "two" : "one",
    n: size,
    inks,
    clues,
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
  if (ribbon) {
    const boardIndex = Number(index);
    const layPorts = (row, ports) => {
      for (let col = 0; col < size; col++) fixed[row * size + col] = ports[col] === 1 ? GIVEN_A : ports[col] === 2 ? GIVEN_B : FIXED_EMPTY;
    };
    if (boardIndex > 0) layPorts(0, portRow(seed, boardIndex - 1, inks, size));
    layPorts(size - 1, portRow(seed, boardIndex, inks, size));
  }
  const spec = { difficulty, seed, inks, size, fixed };
  const seedRandom = new SeededRandom(mixSeed("inkflow", GENERATOR_VERSION, kind ?? "one", difficulty, seed, ribbon ? index : ""));
  let best = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const puzzle = buildPuzzle(spec, seedRandom.fork());
    if (puzzle) {
      best = puzzle;
      break;
    }
  }
  if (!best) throw new Error(`Inkflow: could not make a ${difficulty} puzzle for seed ${seed}`);
  if (ribbon) best.variant = kind ?? "one";
  return best;
}
function stateFromBoard(puzzle, board) {
  const cellCount = puzzle.n * puzzle.n;
  const domains = new Uint8Array(cellCount);
  const openDomain = puzzle.inks === 2 ? EMPTY_BIT | ANY_INK_BITS : EMPTY_BIT | INK_A_BIT;
  for (let i = 0; i < cellCount; i++) {
    const value = board.cells[i];
    if (puzzle.clues[i] >= 0 || puzzle.fixed[i] === FIXED_EMPTY) domains[i] = EMPTY_BIT;
    else if (puzzle.fixed[i] === GIVEN_A) domains[i] = INK_A_BIT;
    else if (puzzle.fixed[i] === GIVEN_B) domains[i] = INK_B_BIT;
    else if (value === INK_A) domains[i] = INK_A_BIT;
    else if (value === INK_B) domains[i] = INK_B_BIT;
    else if (value === DOT) domains[i] = EMPTY_BIT;
    else domains[i] = openDomain;
  }
  return new State(puzzle, domains);
}
const cellName = (size, cell) => `row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
const inkName = (colour) => colour === 2 ? "second ink" : "first ink";
function groupsWord(count) {
  return count === 1 ? "1 group" : `${count} groups`;
}
function failReason(puzzle, rule, cells) {
  switch (rule) {
    case "block":
      return "a 2×2 block of ink would be filled in, which is not allowed";
    case "adjacent":
      return "the two inks would touch";
    case "link":
      return "some ink would be cut off from the rest of its shape";
    case "pair":
      return "two neighbouring numbers could not both be right";
    case "clue": {
      const clueCell = cells[0];
      return `the ${puzzle.clues[clueCell]} at ${cellName(puzzle.n, clueCell)} could no longer have exactly ${groupsWord(puzzle.clues[clueCell])} of ink around it`;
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
function explain(puzzle, board, deduction) {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const where = cellName(size, deduction.cell);
  const becomesInk = deduction.to === "ink";
  switch (deduction.rule) {
    case "block":
      return `Three of these four cells are already ink, so ${where} must stay empty: a 2×2 block of ink is not allowed.`;
    case "adjacent": {
      const inkedNeighbour = deduction.reasonCells[0];
      return `${where} touches the ${inkName(board.cells[inkedNeighbour] === INK_B ? 2 : 1)}, and the two inks may never touch. ${becomesInk ? "It has to be ink of the other kind." : "It must stay empty."}`;
    }
    case "clue": {
      const clueCell = deduction.reasonCells[0];
      const clueValue = puzzle.clues[clueCell];
      if (clueValue === 0) return `A 0 means no ink in any of the eight cells around it, so ${where} stays empty.`;
      const ring = geometry.ring[clueCell];
      let known = 0;
      let unknown = 0;
      let ownPosition = -1;
      for (let position = 0; position < 8; position++) {
        const ringCell = ring[position];
        if (ringCell < 0) continue;
        if (ringCell === deduction.cell) ownPosition = position;
        else if (isInk(board.cells[ringCell]) || puzzle.fixed[ringCell] === GIVEN_A || puzzle.fixed[ringCell] === GIVEN_B) known |= 1 << position;
        else if (board.cells[ringCell] === BLANK && puzzle.clues[ringCell] < 0 && puzzle.fixed[ringCell] === 0) unknown++;
      }
      if (unknown === 0 && ownPosition >= 0) {
        const withInk = RUNS[known | 1 << ownPosition];
        const without = RUNS[known];
        return becomesInk ? `Around the ${clueValue} at ${cellName(size, clueCell)}, the other cells make ${groupsWord(without)} without ${where}, but ${groupsWord(withInk)} with it. The number says ${clueValue}, so ${where} must be ink.` : `Around the ${clueValue} at ${cellName(size, clueCell)}, the other cells make ${groupsWord(without)}. Ink at ${where} would make ${groupsWord(withInk)}, but the number says ${clueValue}, so it stays empty.`;
      }
      return becomesInk ? `Look at the ${clueValue} at ${cellName(size, clueCell)}: however the other cells around it turn out, ${where} has to be ink or the ring could not hold exactly ${groupsWord(clueValue)}.` : `Look at the ${clueValue} at ${cellName(size, clueCell)}: ink at ${where} would make it impossible for the ring to hold exactly ${groupsWord(clueValue)}, so it stays empty.`;
    }
    case "link":
      return deduction.detail === "bridge" ? `Every route between the ink ${cellName(size, deduction.reasonCells[0])} and the ink ${cellName(size, deduction.reasonCells[1] ?? deduction.reasonCells[0])} goes through ${where}, and all the ink must form one shape, so it must be ink.` : `Ink at ${where} could never be joined to the rest of the shape, so it stays empty.`;
    case "pair": {
      const firstClue = deduction.reasonCells[0];
      const secondClue = deduction.reasonCells[1];
      return `Read the ${puzzle.clues[firstClue]} at ${cellName(size, firstClue)} and the ${puzzle.clues[secondClue]} at ${cellName(size, secondClue)} together: only one arrangement of the cells around them gives both numbers, and it needs ${where} to be ${becomesInk ? "ink" : "empty"}.`;
    }
    default:
      return `${where} must be ${becomesInk ? "ink" : "empty"}.`;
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
        text: `Try ${cellName(puzzle.n, cell)} as ${tried}, and follow what that forces: ${failReason(puzzle, failure.rule, failure.cells)}. So it cannot be ${tried}${settles ? `; it must be ${settles}` : ""}.`,
        tone: "info",
        targets: [cell],
        related: failure.cells.filter((failedCell) => failedCell !== cell).slice(0, 4),
        answer: settles ? { cell, value: settles } : void 0
      };
    }
  }
  return null;
}
function inkHint(puzzle, board) {
  const size = puzzle.n;
  const conflicts = findConflicts(puzzle, board);
  const wrong = findWrongCells(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: "Something on the board breaks a rule. The highlighted cells are where; undo or clear one of your marks there.",
      tone: "warn",
      targets: conflicts,
      related: []
    };
  }
  if (wrong.length > 0) {
    const cell = wrong[0];
    const value = board.cells[cell];
    return {
      text: value === DOT ? `The mark at ${cellName(size, cell)} is wrong: that cell has ink in the solution.` : `The ink at ${cellName(size, cell)} is wrong: that cell is empty in the solution${puzzle.inks === 2 && puzzle.solution[cell] !== 0 ? " or has the other ink" : ""}.`,
      tone: "warn",
      targets: [cell],
      related: []
    };
  }
  const state = stateFromBoard(puzzle, board);
  if (!propagateIsConsistent(state)) return null;
  const order = [ruleBlock, ruleAdjacent, ruleClue, ruleLink, rulePair];
  for (const rule of order) {
    const candidates = deductionsBy(rule, state, board, puzzle);
    candidates.sort((first, second) => (first.colour !== 0 || first.to === "empty" ? 0 : 1) - (second.colour !== 0 || second.to === "empty" ? 0 : 1) || first.cell - second.cell);
    const deduction = candidates[0];
    if (deduction) {
      return {
        text: explain(puzzle, board, deduction),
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
  if (cell === void 0) {
    for (let i = 0; i < cellCount; i++) {
      if (board.cells[i] === BLANK && puzzle.clues[i] < 0 && puzzle.fixed[i] === 0 && puzzle.solution[i] !== 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === void 0) {
    for (let i = 0; i < cellCount; i++) {
      if (board.cells[i] === BLANK && puzzle.clues[i] < 0 && puzzle.fixed[i] === 0) {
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
const parseNumberArray = (value, length, min, max) => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value;
};
function parseInkPuzzle(raw) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 4, 10)) return null;
  const cellCount = size * size;
  if (!isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty)) return null;
  const inks = raw.inks;
  if (inks !== 1 && inks !== 2) return null;
  if (raw.variant !== (inks === 2 ? "two" : "one")) return null;
  const clues = parseNumberArray(raw.clues, cellCount, -1, 4);
  const fixed = parseNumberArray(raw.fixed, cellCount, 0, 3);
  const solution = parseNumberArray(raw.solution, cellCount, 0, inks);
  if (!clues || !fixed || !solution) return null;
  const score = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle = { v: 1, n: size, inks, seed: raw.seed, difficulty: raw.difficulty, variant: raw.variant, clues, fixed, solution, score };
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
  const cells = parseNumberArray(raw.cells, puzzle.n * puzzle.n, 0, 3);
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
  hasProgress: (puzzle, board) => board.cells.some((value, i) => puzzle.clues[i] < 0 && puzzle.fixed[i] === FREE && value !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: inkHint,
  reveal: inkReveal,
  sizeLabel: (puzzle) => `${puzzle.n}×${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n
};
function nextValue(puzzle, current) {
  if (current === BLANK) return INK_A;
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
    this.extra.ribbons[kind] = { seed: randomSeed(), difficulty, current: 0, boards: {}, startedAt: Date.now() };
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
  changed(kind) {
    const session = this.active(kind);
    const ribbon = this.save(kind);
    if (!session || !ribbon) return;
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
function createInkBoardView(host) {
  const boardElement = createElement("div", { class: "board ink-board", role: "grid", "aria-label": "Inkflow board" });
  const frame = createElement("div", { class: "board-frame ink-frame" }, boardElement);
  let cellElements = [];
  let builtFor = "";
  let size = 0;
  let current = null;
  let side = 0;
  let focusCell = 0;
  const buildKey = (puzzle) => `${puzzle.seed}|${puzzle.variant}|${puzzle.n}|${puzzle.fixed.join("")}|${puzzle.clues.join(",")}`;
  function build(puzzle) {
    size = puzzle.n;
    boardElement.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardElement.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    boardElement.replaceChildren();
    cellElements = [];
    for (let cell = 0; cell < size * size; cell++) {
      const blob = createElement("span", { class: "blob" });
      const clueLabel = createElement("span", { class: "clue-num" });
      const dot = createElement("span", { class: "dot" });
      const element = createElement("div", { class: "cell ink-cell", role: "gridcell", "data-i": cell, tabindex: cell === 0 ? "0" : "-1" }, blob, clueLabel, dot);
      boardElement.append(element);
      cellElements.push({ element, blob, clueLabel, dot });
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
    const valueAt = (atRow, atCol) => atRow < 0 || atCol < 0 || atRow >= size || atCol >= size ? 0 : board.cells[atRow * size + atCol];
    for (let cell = 0; cell < size * size; cell++) {
      const parts = cellElements[cell];
      const value = board.cells[cell];
      const clue = puzzle.clues[cell];
      const locked = isLocked(puzzle, cell);
      const row = Math.floor(cell / size);
      const col = cell % size;
      const classes = ["cell", "ink-cell"];
      if (clue >= 0) classes.push("has-clue");
      if (locked && clue < 0 && puzzle.fixed[cell] !== FIXED_EMPTY) classes.push("given");
      if (puzzle.fixed[cell] === FIXED_EMPTY) classes.push("wall");
      if (isInk(value)) classes.push(value === INK_B ? "ink-b" : "ink-a");
      if (value === DOT && !locked) classes.push("marked");
      if (badCells.has(cell)) classes.push("conflict");
      if (hintOn && !focus.has(cell)) classes.push("dim");
      if (targets.has(cell)) classes.push("target");
      else if (focus.has(cell)) classes.push("related");
      if (flashing.has(cell)) classes.push("reveal-flash");
      if (cell === focusCell && !render.solved) classes.push("focused");
      const className = classes.join(" ");
      if (parts.element.className !== className) parts.element.className = className;
      if (isInk(value)) {
        const sameInk = (otherRow, otherCol) => flow && valueAt(otherRow, otherCol) === value;
        const up = sameInk(row - 1, col);
        const down = sameInk(row + 1, col);
        const left = sameInk(row, col - 1);
        const right = sameInk(row, col + 1);
        const gap = "12%";
        const overlap = "-0.6px";
        parts.blob.style.inset = `${up ? overlap : gap} ${right ? overlap : gap} ${down ? overlap : gap} ${left ? overlap : gap}`;
        const cornerRadius = (firstJoined, secondJoined) => firstJoined || secondJoined ? "0" : "38%";
        parts.blob.style.borderRadius = `${cornerRadius(up, left)} ${cornerRadius(up, right)} ${cornerRadius(down, right)} ${cornerRadius(down, left)}`;
      }
      parts.clueLabel.textContent = clue >= 0 ? String(clue) : "";
      const label = clue >= 0 ? `${clue}` : value === INK_A ? "ink" : value === INK_B ? "second ink" : value === DOT ? "marked empty" : "empty";
      const text = `${cellName2(cell)}, ${label}${locked && clue < 0 && puzzle.fixed[cell] !== FREE ? ", fixed" : ""}`;
      if (parts.element.getAttribute("aria-label") !== text) parts.element.setAttribute("aria-label", text);
      parts.element.setAttribute("tabindex", cell === focusCell ? "0" : "-1");
    }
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
    } else if (currentValue === BLANK && setCellValue(cell, stroke.value)) hapticTap();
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
const SLOT_HEADER_HEIGHT = 30;
const SLOT_LINK_HEIGHT = 24;
const MAX_BOARD_SIDE = 440;
const MIN_BOARD_SIDE = 200;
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
  const slotHeight = () => SLOT_HEADER_HEIGHT + side + SLOT_LINK_HEIGHT;
  let chosenDifficulty = store.difficulty;
  const inkPicker = createSegmentedControl("Ink", [{ value: "one", label: "One ink" }, { value: "two", label: "Two inks" }], store.variant, (to) => store.setVariant(to));
  const difficultyPicker = createSegmentedControl("Difficulty", DIFFICULTY_OPTIONS, chosenDifficulty, (to) => {
    chosenDifficulty = to;
  });
  const setupInfo = createElement("p", { class: "setup-info" });
  const continueButton = createElement("button", { type: "button", class: "btn-primary", "aria-label": "Continue ribbon" }, "Continue");
  const startButton = createElement("button", { type: "button", class: "btn-quiet", "aria-label": "Start a new ribbon" }, "New ribbon");
  continueButton.addEventListener("click", () => {
    playing = true;
    context.store.notifyListeners();
    requestAnimationFrame(scrollToActive);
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
    requestAnimationFrame(scrollToActive);
  });
  const setup = createElement(
    "main",
    { class: "ribbon-setup" },
    createElement("div", { class: "logo" }, createElement("div", { class: "logo-tile", html: ICONS.ribbon }), createElement("h1", null, "RIBBON"), createElement("p", null, "An endless chain of linked boards. The ink flows from one board into the next.")),
    inkPicker.element,
    difficultyPicker.element,
    setupInfo,
    createElement("div", { class: "stack" }, continueButton, startButton)
  );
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
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Ribbon options", html: ICONS.menu, onClick: () => {
        controller.pause();
        playing = false;
        store.notifyListeners();
      } })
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
  function slotHost(slot) {
    const currentKind = () => kind();
    const isLive = () => controller.save(currentKind())?.current === slot.index && !!controller.active(currentKind());
    const liveHost = () => controller.host(currentKind());
    const frozenBoard = () => ({ cells: controller.boardCells(currentKind(), slot.index) ?? [] });
    return {
      puzzle: () => slot.puzzle,
      board: () => isLive() ? liveHost().board() : frozenBoard(),
      commit: (board) => isLive() && liveHost().commit(board),
      beginStroke: () => isLive() && liveHost().beginStroke(),
      setBoard: (board) => isLive() && liveHost().setBoard(board),
      endStroke: () => isLive() && liveHost().endStroke(),
      setting: (key, fallback) => liveHost().setting(key, fallback),
      notice: (text) => store.showNotice(text)
    };
  }
  function makeSlot(index) {
    const clock = createElement("span", { class: "slot-time" });
    const holder = createElement("div", { class: "slot-board" });
    const element = createElement(
      "div",
      { class: "ribbon-slot", "data-index": index },
      createElement("div", { class: "slot-head" }, createElement("span", { class: "slot-name" }, `Board ${index + 1}`), clock),
      holder
    );
    const slot = { index, element, clock, holder, view: null, puzzle: null, loading: false, signature: "" };
    slot.view = createInkBoardView(slotHost(slot));
    holder.append(slot.view.element);
    column.append(element);
    return slot;
  }
  function linkElement(index, puzzle) {
    const ribbon = controller.save(kind());
    const row = ribbon ? portRow(ribbon.seed, index, puzzle.inks, RIBBON_SIZE) : [];
    const link = createElement("div", { class: "slot-link", "aria-hidden": "true" });
    row.forEach((value, col) => {
      if (value === 0) return;
      const bar = createElement("span", { class: value === 2 ? "bar ink-b" : "bar ink-a" });
      bar.style.left = `${col / RIBBON_SIZE * 100}%`;
      bar.style.width = `${100 / RIBBON_SIZE}%`;
      link.append(bar);
    });
    return link;
  }
  function layoutSlot(slot) {
    slot.element.style.top = `${slot.index * slotHeight()}px`;
    slot.element.style.height = `${slotHeight()}px`;
    slot.holder.style.height = `${side}px`;
    slot.view.resize(side, side);
  }
  function renderSlot(slot) {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !slot.puzzle) return;
    const live = ribbon.current === slot.index;
    const session = live ? controller.active(inkKind) : null;
    if (live && !session) {
      slot.view.element.hidden = true;
      return;
    }
    slot.view.element.hidden = false;
    const cells = live ? session.board.cells : controller.boardCells(inkKind, slot.index);
    if (!cells) return;
    if (!live) {
      const look = `${side}|${store.setting("palette", "")}|${store.setting("flow", true)}|${document.documentElement.dataset.theme ?? ""}|${store.settings.warnWrong}`;
      if (look === slot.signature) return;
      slot.signature = look;
    }
    const wrong = live && store.settings.warnWrong ? session.wrongCells() : [];
    slot.view.render({
      puzzle: slot.puzzle,
      board: { cells },
      hint: live ? session.hint : null,
      conflicts: live ? session.conflicts() : [],
      wrong,
      solved: !live || session.solved,
      revealedCells: live ? session.revealedCells : []
    });
  }
  function slotClock(slot) {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon) return;
    if (slot.index === ribbon.current) {
      const session = controller.active(inkKind);
      slot.clock.textContent = session ? formatDuration(session.clock.elapsedMs()) : "";
      slot.clock.className = "slot-time";
    } else {
      const saved = ribbon.boards[String(slot.index)];
      slot.clock.textContent = saved ? `✓ ${formatDuration(saved.elapsedMs)}${saved.usedHelp ? "" : " · no hints"}` : "";
      slot.clock.className = "slot-time done";
    }
  }
  function syncSlots() {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !playing) return;
    const height = scroll.clientHeight || 600;
    const top = scroll.scrollTop;
    const perSlot = slotHeight();
    const first = Math.max(0, Math.floor((top - height) / perSlot));
    const last = Math.min(ribbon.current, Math.ceil((top + height * 2) / perSlot));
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
            owner.element.append(linkElement(owner.index, puzzle));
            renderSlot(owner);
            slotClock(owner);
            updateLinks();
          },
          () => {
            owner.loading = false;
          }
        );
      } else if (slot.puzzle) {
        renderSlot(slot);
        slotClock(slot);
      }
    }
  }
  function updateLinks() {
    const ribbon = controller.save(kind());
    if (!ribbon) return;
    for (const slot of slots.values()) {
      const link = slot.element.querySelector(".slot-link");
      if (link) link.hidden = slot.index >= ribbon.current;
    }
  }
  function scrollToActive() {
    const ribbon = controller.save(kind());
    if (!ribbon) return;
    const target = Math.max(0, (ribbon.current + 1) * slotHeight() - scroll.clientHeight);
    scroll.scrollTop = target;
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
  const nearBottom = () => scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < slotHeight();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => measure()).observe(scroll);
  window.addEventListener("resize", measure);
  function sizeColumn() {
    const ribbon = controller.save(kind());
    column.style.height = `${((ribbon?.current ?? 0) + 1) * slotHeight()}px`;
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
  let ticks = 0;
  const clockTimer = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!playing || context.current() !== "ribbon") return;
    const session = controller.active(kind());
    if (!session || !session.clock.running) return;
    for (const slot of slots.values()) if (slot.index === controller.save(kind())?.current) slotClock(slot);
    renderSub();
    if (++ticks % 10 === 0) controller.checkpoint(kind());
  }, 1e3);
  function renderSub() {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon) return;
    const inks = inkKind === "two" ? "Two inks" : "One ink";
    subtitleElement.textContent = `${inks} · ${capitalize(ribbon.difficulty)} · ${ribbon.current} solved · ${formatDuration(controller.totalMs(inkKind))}`;
  }
  let lastKey = "";
  return {
    element: root,
    onShow() {
      const inkKind = kind();
      playing = controller.has(inkKind);
      chosenDifficulty = controller.save(inkKind)?.difficulty ?? store.difficulty;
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
      inkPicker.setValue(store.variant);
      difficultyPicker.setValue(chosenDifficulty);
      if (!playing) {
        subtitleElement.textContent = "";
        const done = controller.solvedCount(inkKind);
        continueButton.hidden = !ribbon;
        startButton.textContent = ribbon ? "New ribbon" : "Start ribbon";
        startButton.className = ribbon ? "btn-quiet" : "btn-primary";
        setupInfo.textContent = ribbon ? `A ${capitalize(ribbon.difficulty).toLowerCase()} ribbon is in progress: ${done} ${done === 1 ? "board" : "boards"} solved.` : `Boards are 6×6. Each board hands its ink on to the next, and you can scroll back through every board you have solved.`;
        continueButton.textContent = `Continue (${done} solved)`;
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
      updateLinks();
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
        requestAnimationFrame(() => {
          scroll.scrollTo({ top: Math.max(0, ((controller.save(inkKind)?.current ?? 0) + 1) * slotHeight() - scroll.clientHeight), behavior: "smooth" });
        });
      }
      renderHint();
      renderToast();
    }
  };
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
      body: "A number sits in an empty cell. It counts how many separate groups of ink touch it among its eight neighbours (the cells around it, corners included). Ink cells that touch each other count as one group. A 0 means no ink around it at all."
    },
    { title: "No blocks", body: "Ink may never fill a whole 2×2 square. A shape is a path or a branching ribbon, never a thick patch." },
    {
      title: "Two inks",
      body: "With two inks you draw two shapes, one in each colour. Each ink must form one single shape, and the two inks never touch along a side. Some cells start already inked to get you going."
    },
    { title: "Marking", body: "Tap a cell to ink it, tap again to mark it as empty, and again to clear it. Drag across cells to paint. Cells that start inked or numbered are fixed." },
    {
      title: "Ribbon",
      body: "The ribbon is an endless chain of 6×6 boards. The ink along the bottom of one board continues along the top of the next. Solve a board to move on, and scroll back up to see every board you have solved."
    },
    { title: "Hints", body: "A hint names the clearest next step and explains the rule behind it. Using a hint or Reveal means the puzzle no longer counts as solved without help." }
  ],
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
    "" + new URL("generator.worker-CytZ1khc.js", import.meta.url).href,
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
