var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { i as isDifficulty, m as mountGame } from "./mountGame-DYg6tD00.js";
import { v as mixSeed, i as isPlainObject, a as isIntegerInRange, g as registerThemeExtension, u as siteTheme, h as createElement, t as applyTheme } from "./index-DHexBx0l.js";
import { S as SeededRandom, h as hapticTap, d as createPickerRow } from "./tutorialScreen-yxOQlt48.js";
const BLANK = 0;
const COLOUR_A = 1;
const COLOUR_B = 2;
const otherColour = (colour) => colour === COLOUR_A ? COLOUR_B : COLOUR_A;
const SIZES = { easy: 6, medium: 8, hard: 10, expert: 12 };
const isLocked = (puzzle, cell) => puzzle.given[cell] !== 0;
function allAdjacencies(size) {
  const pairs = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const cell = row * size + col;
      if (col + 1 < size) pairs.push({ a: cell, b: cell + 1 });
      if (row + 1 < size) pairs.push({ a: cell, b: cell + size });
    }
  }
  return pairs;
}
const geometryCache = /* @__PURE__ */ new Map();
function boardGeometry(size) {
  const cached = geometryCache.get(size);
  if (cached) return cached;
  const neighbours = [];
  const rows = [];
  const cols = Array.from({ length: size }, () => []);
  for (let row = 0; row < size; row++) {
    const line = [];
    for (let col = 0; col < size; col++) {
      const cell = row * size + col;
      line.push(cell);
      cols[col].push(cell);
      const cellNeighbours = [];
      if (row > 0) cellNeighbours.push((row - 1) * size + col);
      if (col > 0) cellNeighbours.push(row * size + col - 1);
      if (col < size - 1) cellNeighbours.push(row * size + col + 1);
      if (row < size - 1) cellNeighbours.push((row + 1) * size + col);
      neighbours.push(cellNeighbours);
    }
    rows.push(line);
  }
  const geometry = { size, cellCount: size * size, half: size / 2, neighbours, rows, cols };
  geometryCache.set(size, geometry);
  return geometry;
}
const cellName = (cell, size) => `row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
const ANY_COLOUR = 3;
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
  get complete() {
    for (let i = 0; i < this.domains.length; i++) if (this.domains[i] === ANY_COLOUR) return false;
    return true;
  }
  undecidedCells() {
    const out = [];
    for (let i = 0; i < this.domains.length; i++) if (this.domains[i] === ANY_COLOUR) out.push(i);
    return out;
  }
}
function initialState(puzzle) {
  const domains = new Uint8Array(puzzle.n * puzzle.n);
  for (let i = 0; i < domains.length; i++) domains[i] = puzzle.given[i] !== 0 ? puzzle.given[i] : ANY_COLOUR;
  return new State(puzzle, domains);
}
function stateFromColours(puzzle, cells) {
  const domains = new Uint8Array(puzzle.n * puzzle.n);
  for (let i = 0; i < domains.length; i++) {
    const given = puzzle.given[i];
    const value = cells[i];
    domains[i] = given !== 0 ? given : value === COLOUR_A || value === COLOUR_B ? value : ANY_COLOUR;
  }
  return new State(puzzle, domains);
}
function narrow(state, cell, allowed, rule, reasonCells, emit, firstDetail, secondDetail) {
  const oldDomain = state.domains[cell];
  const newDomain = oldDomain & allowed;
  if (newDomain === oldDomain) return false;
  if (newDomain === 0) {
    state.failure = { rule, cells: [cell, ...reasonCells] };
    return true;
  }
  state.domains[cell] = newDomain;
  emit?.({ cell, domain: newDomain, rule, reasonCells, firstDetail, secondDetail });
  return true;
}
function ruleThree(state, emit) {
  let changed = false;
  const { size, rows, cols } = state.geometry;
  const scan = (indices) => {
    for (let i = 0; i < size - 2; i++) {
      const a = indices[i];
      const b = indices[i + 1];
      const c = indices[i + 2];
      const da = state.domains[a];
      const db = state.domains[b];
      const dc = state.domains[c];
      if (da === db && (da === COLOUR_A || da === COLOUR_B) && dc === ANY_COLOUR) {
        if (narrow(state, c, otherBit(da), "three", [a, b], emit)) changed = true;
      }
      if (db === dc && (db === COLOUR_A || db === COLOUR_B) && da === ANY_COLOUR) {
        if (narrow(state, a, otherBit(db), "three", [b, c], emit)) changed = true;
      }
      if (da === dc && (da === COLOUR_A || da === COLOUR_B) && db === ANY_COLOUR) {
        if (narrow(state, b, otherBit(da), "three", [a, c], emit)) changed = true;
      }
      if (da === db && db === dc && (da === COLOUR_A || da === COLOUR_B)) {
        state.failure = { rule: "three", cells: [a, b, c] };
        changed = true;
      }
    }
  };
  for (const line of rows) scan(line);
  if (state.failure) return changed;
  for (const line of cols) scan(line);
  return changed;
}
const otherBit = (colour) => colour === COLOUR_A ? COLOUR_B : COLOUR_A;
function ruleBalance(state, emit) {
  let changed = false;
  const half = state.geometry.half;
  const scan = (indices) => {
    let countA = 0;
    let countB = 0;
    const open = [];
    for (const cell of indices) {
      const domain = state.domains[cell];
      if (domain === COLOUR_A) countA++;
      else if (domain === COLOUR_B) countB++;
      else open.push(cell);
    }
    if (countA > half || countB > half) {
      state.failure = { rule: "balance", cells: [...indices] };
      changed = true;
      return;
    }
    if (countA === half && open.length > 0) {
      for (const cell of open) if (narrow(state, cell, COLOUR_B, "balance", indices, emit, COLOUR_A, half)) changed = true;
    }
    if (countB === half && open.length > 0) {
      for (const cell of open) if (narrow(state, cell, COLOUR_A, "balance", indices, emit, COLOUR_B, half)) changed = true;
    }
  };
  for (const line of state.geometry.rows) {
    scan(line);
    if (state.failure) return changed;
  }
  for (const line of state.geometry.cols) {
    scan(line);
    if (state.failure) return changed;
  }
  return changed;
}
function ruleUnique(state, emit) {
  let changed = false;
  const scanGroup = (lines) => {
    const completed = [];
    for (const indices of lines) {
      let key = "";
      let complete = true;
      for (const cell of indices) {
        const domain = state.domains[cell];
        if (domain !== COLOUR_A && domain !== COLOUR_B) {
          complete = false;
          break;
        }
        key += domain;
      }
      if (complete) {
        if (completed.some((entry) => entry.key === key)) {
          state.failure = { rule: "unique", cells: [...indices, ...completed.find((entry) => entry.key === key).indices] };
          changed = true;
          return;
        }
        completed.push({ key, indices });
      }
    }
    for (const indices of lines) {
      const open = [];
      const pattern = [];
      for (const cell of indices) {
        const domain = state.domains[cell];
        if (domain === COLOUR_A || domain === COLOUR_B) pattern.push(domain);
        else {
          pattern.push(0);
          open.push(cell);
        }
      }
      if (open.length !== 1) continue;
      const openAt = pattern.indexOf(0);
      const openCell = indices[openAt];
      for (const colour of [COLOUR_A, COLOUR_B]) {
        if ((state.domains[openCell] & colour) === 0) continue;
        const trial = pattern.slice();
        trial[openAt] = colour;
        const key = trial.join("");
        if (completed.some((entry) => entry.key === key)) {
          if (narrow(state, openCell, otherBit(colour), "unique", [...indices, ...completed.find((entry) => entry.key === key).indices], emit)) changed = true;
        }
      }
    }
  };
  scanGroup(state.geometry.rows);
  if (state.failure) return changed;
  scanGroup(state.geometry.cols);
  return changed;
}
function ruleLink(state, emit) {
  let changed = false;
  const edges = state.shape.edges ?? [];
  for (const edge of edges) {
    const da = state.domains[edge.a];
    const db = state.domains[edge.b];
    if (edge.kind === "eq") {
      if (da === COLOUR_A || da === COLOUR_B) {
        if (narrow(state, edge.b, da, "link", [edge.a], emit)) changed = true;
      } else if (db === COLOUR_A || db === COLOUR_B) {
        if (narrow(state, edge.a, db, "link", [edge.b], emit)) changed = true;
      } else {
        const shared = da & db;
        if (shared !== da && narrow(state, edge.a, shared, "link", [edge.b], emit)) changed = true;
        if (state.failure) return changed;
        const sharedB = state.domains[edge.a] & state.domains[edge.b];
        if (sharedB !== state.domains[edge.b] && narrow(state, edge.b, sharedB, "link", [edge.a], emit)) changed = true;
      }
    } else {
      if (da === COLOUR_A || da === COLOUR_B) {
        if (narrow(state, edge.b, otherBit(da), "link", [edge.a], emit)) changed = true;
      } else if (db === COLOUR_A || db === COLOUR_B) {
        if (narrow(state, edge.a, otherBit(db), "link", [edge.b], emit)) changed = true;
      }
      const na = state.domains[edge.a];
      const nb = state.domains[edge.b];
      if ((na === COLOUR_A || na === COLOUR_B) && na === nb) {
        state.failure = { rule: "link", cells: [edge.a, edge.b] };
        changed = true;
      }
    }
    if (state.failure) return changed;
  }
  return changed;
}
const STAGE_0_RULES = [ruleThree, ruleBalance, ruleLink];
const STAGE_1_RULES = [ruleThree, ruleBalance, ruleLink, ruleUnique];
function applyRule(state, rule) {
  const changes = [];
  rule(state, (change) => changes.push(change));
  return changes;
}
function propagate(state, rules = STAGE_1_RULES) {
  for (let guard = 0; guard < 500; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (rule(state, null)) changed = true;
      if (state.failure) return false;
    }
    if (!changed) return true;
  }
  return !state.failure;
}
function lineValues(cells, indices) {
  return indices.map((i) => cells[i]);
}
function hasThreeInARow(values) {
  for (let i = 0; i < values.length - 2; i++) {
    const a = values[i];
    if (a !== COLOUR_A && a !== COLOUR_B) continue;
    if (a === values[i + 1] && a === values[i + 2]) return true;
  }
  return false;
}
function countColour(values, colour) {
  let count = 0;
  for (const value of values) if (value === colour) count++;
  return count;
}
function lineKey(values) {
  if (values.some((value) => value !== COLOUR_A && value !== COLOUR_B)) return null;
  return values.join("");
}
function edgesOk(cells, edges) {
  if (!edges) return true;
  for (const edge of edges) {
    const a = cells[edge.a];
    const b = cells[edge.b];
    if (a !== COLOUR_A && a !== COLOUR_B) continue;
    if (b !== COLOUR_A && b !== COLOUR_B) continue;
    if (edge.kind === "eq" && a !== b) return false;
    if (edge.kind === "neq" && a === b) return false;
  }
  return true;
}
function satisfiesRules(puzzle, cells) {
  const geometry = boardGeometry(puzzle.n);
  const half = geometry.half;
  for (let i = 0; i < geometry.cellCount; i++) {
    const value = cells[i];
    if (value !== COLOUR_A && value !== COLOUR_B) return false;
    const given = puzzle.given[i];
    if (given !== 0 && given !== value) return false;
  }
  if (!edgesOk(cells, puzzle.edges)) return false;
  const rowKeys = /* @__PURE__ */ new Set();
  const colKeys = /* @__PURE__ */ new Set();
  for (let r = 0; r < geometry.size; r++) {
    const row = lineValues(cells, geometry.rows[r]);
    if (hasThreeInARow(row) || countColour(row, COLOUR_A) !== half || countColour(row, COLOUR_B) !== half) return false;
    const key = lineKey(row);
    if (!key || rowKeys.has(key)) return false;
    rowKeys.add(key);
  }
  for (let c = 0; c < geometry.size; c++) {
    const col = lineValues(cells, geometry.cols[c]);
    if (hasThreeInARow(col) || countColour(col, COLOUR_A) !== half || countColour(col, COLOUR_B) !== half) return false;
    const key = lineKey(col);
    if (!key || colKeys.has(key)) return false;
    colKeys.add(key);
  }
  return true;
}
const isSolved = (puzzle, board) => satisfiesRules(puzzle, board.cells);
function findConflicts(puzzle, board) {
  const geometry = boardGeometry(puzzle.n);
  const half = geometry.half;
  const bad = /* @__PURE__ */ new Set();
  const markThree = (indices, values) => {
    for (let i = 0; i < values.length - 2; i++) {
      const a = values[i];
      if ((a === COLOUR_A || a === COLOUR_B) && a === values[i + 1] && a === values[i + 2]) {
        bad.add(indices[i]);
        bad.add(indices[i + 1]);
        bad.add(indices[i + 2]);
      }
    }
  };
  const markOverfull = (indices, values) => {
    if (countColour(values, COLOUR_A) > half || countColour(values, COLOUR_B) > half) {
      for (let i = 0; i < indices.length; i++) if (values[i] === COLOUR_A || values[i] === COLOUR_B) bad.add(indices[i]);
    }
  };
  const completedRows = /* @__PURE__ */ new Map();
  for (let r = 0; r < geometry.size; r++) {
    const indices = geometry.rows[r];
    const values = lineValues(board.cells, indices);
    markThree(indices, values);
    markOverfull(indices, values);
    const key = lineKey(values);
    if (key) {
      const prior = completedRows.get(key);
      if (prior !== void 0) {
        for (const cell of indices) bad.add(cell);
        for (const cell of geometry.rows[prior]) bad.add(cell);
      } else completedRows.set(key, r);
    }
  }
  const completedCols = /* @__PURE__ */ new Map();
  for (let c = 0; c < geometry.size; c++) {
    const indices = geometry.cols[c];
    const values = lineValues(board.cells, indices);
    markThree(indices, values);
    markOverfull(indices, values);
    const key = lineKey(values);
    if (key) {
      const prior = completedCols.get(key);
      if (prior !== void 0) {
        for (const cell of indices) bad.add(cell);
        for (const cell of geometry.cols[prior]) bad.add(cell);
      } else completedCols.set(key, c);
    }
  }
  for (const edge of puzzle.edges) {
    const a = board.cells[edge.a];
    const b = board.cells[edge.b];
    if (a !== COLOUR_A && a !== COLOUR_B) continue;
    if (b !== COLOUR_A && b !== COLOUR_B) continue;
    const broken = edge.kind === "eq" ? a !== b : a === b;
    if (broken) {
      bad.add(edge.a);
      bad.add(edge.b);
    }
  }
  return Array.from(bad).sort((a, b) => a - b);
}
function findWrongCells(puzzle, board) {
  const wrong = [];
  for (let i = 0; i < board.cells.length; i++) {
    const value = board.cells[i];
    if (value !== BLANK && value !== puzzle.solution[i]) wrong.push(i);
  }
  return wrong;
}
function probeSweep(state, check) {
  let found = 0;
  for (const cell of state.undecidedCells()) {
    if (state.domains[cell] !== ANY_COLOUR) continue;
    for (const option of [COLOUR_A, COLOUR_B]) {
      if ((state.domains[cell] & option) === 0) continue;
      const trial = state.clone();
      trial.domains[cell] = option;
      if (!check(trial)) {
        state.domains[cell] = state.domains[cell] & ~option;
        found++;
        break;
      }
    }
  }
  return found;
}
const passesStage1 = (trial) => propagate(trial, STAGE_1_RULES);
function passesWithProbes(trial) {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(trial, STAGE_1_RULES)) return false;
    if (trial.complete) return true;
    if (probeSweep(trial, passesStage1) === 0) return true;
  }
  return true;
}
function sameDomains(before, after) {
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) return false;
  return true;
}
function grade(puzzle, maxStage = 3) {
  const state = initialState(puzzle);
  const result = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
  if (!propagate(state, STAGE_0_RULES)) return finish(result, state, puzzle);
  for (let guard = 0; guard < 200 && !state.complete; guard++) {
    if (maxStage >= 1) {
      const before = state.domains.slice();
      if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
      if (!sameDomains(before, state.domains)) {
        result.stage = Math.max(result.stage, 1);
        continue;
      }
    }
    if (maxStage >= 2) {
      const found = probeSweep(state, passesStage1);
      if (found > 0) {
        if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
        result.probes += found;
        result.stage = Math.max(result.stage, 2);
        continue;
      }
    }
    if (maxStage >= 3) {
      const found = probeSweep(state, passesWithProbes);
      if (found > 0) {
        if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
        result.deepProbes += found;
        result.stage = 3;
        continue;
      }
    }
    break;
  }
  return finish(result, state, puzzle);
}
function finish(result, state, puzzle) {
  if (!state.failure && state.complete) result.solved = satisfiesRules(puzzle, Array.from(state.domains));
  result.score = result.stage * 1e3 + result.probes * 40 + result.deepProbes * 160;
  return result;
}
function solve(start2, puzzle, limit = 2, rules = STAGE_1_RULES, maxNodes = 8e4) {
  const solutions = [];
  let nodes = 0;
  let gaveUp = false;
  const search = (state) => {
    if (solutions.length >= limit) return;
    if (nodes > maxNodes) {
      gaveUp = true;
      return;
    }
    nodes++;
    if (!propagate(state, rules)) return;
    let branchCell = -1;
    let bestScore = -1;
    for (let i = 0; i < state.geometry.cellCount; i++) {
      if (state.domains[i] !== ANY_COLOUR) continue;
      let score = 0;
      for (const neighbour of state.geometry.neighbours[i]) if (state.domains[neighbour] !== ANY_COLOUR) score++;
      if (score > bestScore) {
        bestScore = score;
        branchCell = i;
      }
    }
    if (branchCell < 0) {
      const cells = Array.from(state.domains);
      if (satisfiesRules(puzzle, cells)) solutions.push(cells);
      return;
    }
    for (const colour of [COLOUR_A, COLOUR_B]) {
      if ((state.domains[branchCell] & colour) === 0) continue;
      const child = state.clone();
      child.domains[branchCell] = colour;
      search(child);
      if (solutions.length >= limit || gaveUp) return;
    }
  };
  search(start2.clone());
  return { solutions, nodes, gaveUp };
}
const GENERATOR_VERSION = 2;
const EDGE_RATE = 0.15;
const TIERS = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, targetGivens: (n) => Math.floor(n * n * 0.48) },
  medium: { removeWith: 1, needs: (result) => result.stage >= 1, targetGivens: (n) => Math.floor(n * n * 0.38) },
  hard: { removeWith: 2, needs: (result) => result.stage >= 1, targetGivens: (n) => Math.floor(n * n * 0.3) },
  expert: { removeWith: 2, needs: (result) => result.stage >= 2, targetGivens: (n) => Math.floor(n * n * 0.26) }
};
function noThree(values) {
  for (let i = 0; i < values.length - 2; i++) {
    if (values[i] !== 0 && values[i] === values[i + 1] && values[i] === values[i + 2]) return false;
  }
  return true;
}
function balanced(values, half) {
  let a = 0;
  let b = 0;
  for (const value of values) {
    if (value === COLOUR_A) a++;
    else if (value === COLOUR_B) b++;
  }
  return a === half && b === half;
}
function columnPartialOk(cells, size, upToRow) {
  const half = size / 2;
  for (let col = 0; col < size; col++) {
    let a = 0;
    let b = 0;
    const values = [];
    for (let row = 0; row <= upToRow; row++) {
      const value = cells[row * size + col];
      values.push(value);
      if (value === COLOUR_A) a++;
      else b++;
    }
    if (a > half || b > half) return false;
    if (!noThree(values)) return false;
    if (upToRow === size - 1 && (a !== half || b !== half)) return false;
  }
  return true;
}
function columnsUnique(cells, size) {
  const keys = /* @__PURE__ */ new Set();
  for (let col = 0; col < size; col++) {
    let key = "";
    for (let row = 0; row < size; row++) key += cells[row * size + col];
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}
function randomSolution(random, size) {
  const half = size / 2;
  const cells = new Array(size * size).fill(0);
  const usedRows = /* @__PURE__ */ new Set();
  const candidates = [];
  const buildRows = (partial) => {
    if (partial.length === size) {
      if (balanced(partial, half) && noThree(partial)) candidates.push(partial.slice());
      return;
    }
    for (const colour of [COLOUR_A, COLOUR_B]) {
      partial.push(colour);
      const a = partial.filter((v) => v === COLOUR_A).length;
      const b = partial.filter((v) => v === COLOUR_B).length;
      if (a <= half && b <= half && noThree(partial)) buildRows(partial);
      partial.pop();
    }
  };
  buildRows([]);
  if (candidates.length === 0) return null;
  random.shuffle(candidates);
  const place = (row) => {
    if (row === size) return columnsUnique(cells, size);
    const order = candidates.slice();
    random.shuffle(order);
    for (const pattern of order) {
      const key = pattern.join("");
      if (usedRows.has(key)) continue;
      for (let col = 0; col < size; col++) cells[row * size + col] = pattern[col];
      if (!columnPartialOk(cells, size, row)) continue;
      usedRows.add(key);
      if (place(row + 1)) return true;
      usedRows.delete(key);
    }
    return false;
  };
  return place(0) ? cells : null;
}
const hasUniqueSolution = (puzzle, solution) => {
  const search = solve(initialState(puzzle), puzzle, 2, void 0, puzzle.n <= 8 ? 4e4 : 2e4);
  const only = search.solutions[0];
  return !search.gaveUp && search.solutions.length === 1 && !!only && only.every((value, i) => value === solution[i]);
};
function placeEdges(solution, size, random) {
  const pairs = allAdjacencies(size);
  random.shuffle(pairs);
  const count = Math.max(1, Math.round(pairs.length * EDGE_RATE));
  const edges = [];
  for (let i = 0; i < count && i < pairs.length; i++) {
    const { a, b } = pairs[i];
    edges.push({ a, b, kind: solution[a] === solution[b] ? "eq" : "neq" });
  }
  return edges;
}
function trimRedundantEdges(given, solution, size, edges, random) {
  if (edges.length === 0) return edges;
  const kept = edges.slice();
  random.shuffle(kept);
  const floor = Math.max(1, Math.round(allAdjacencies(size).length * 0.06));
  for (let i = kept.length - 1; i >= 0 && kept.length > floor; i--) {
    const trial = kept.slice(0, i).concat(kept.slice(i + 1));
    const shape = { n: size, given, edges: trial };
    if (hasUniqueSolution(shape, solution)) kept.splice(i, 1);
  }
  if (!hasUniqueSolution({ n: size, given, edges: kept }, solution)) return edges;
  return kept;
}
function stripGivens(given, solution, size, edges, random, target, stage) {
  const order = [...Array(size * size).keys()];
  random.shuffle(order);
  const shape = { n: size, given, edges };
  for (const cell of order) {
    if (given.filter((v) => v !== 0).length <= target) break;
    given[cell] = 0;
  }
  const blanks = order.filter((cell) => given[cell] === 0);
  random.shuffle(blanks);
  while (!hasUniqueSolution(shape, solution) || stage === 0 && !grade(shape, 0).solved) {
    const cell = blanks.pop();
    if (cell === void 0) break;
    given[cell] = solution[cell];
  }
  if (stage === 0) {
    const removable = order.filter((cell) => given[cell] !== 0);
    random.shuffle(removable);
    for (const cell of removable) {
      if (given.filter((v) => v !== 0).length <= target) break;
      const keep = given[cell];
      given[cell] = 0;
      if (!grade(shape, 0).solved || !hasUniqueSolution(shape, solution)) given[cell] = keep;
    }
  }
}
function buildPuzzle(difficulty, seed, random) {
  const size = SIZES[difficulty];
  const tier = TIERS[difficulty];
  const solution = randomSolution(random, size);
  if (!solution || !satisfiesRules({ n: size, given: new Array(size * size).fill(0), edges: [] }, solution)) {
    return null;
  }
  let edges = placeEdges(solution, size, random.fork());
  const given = solution.slice();
  stripGivens(given, solution, size, edges, random.fork(), tier.targetGivens(size), tier.removeWith);
  edges = trimRedundantEdges(given, solution, size, edges, random.fork());
  if (!hasUniqueSolution({ n: size, given, edges }, solution)) {
    const blanks = [...Array(size * size).keys()].filter((i) => given[i] === 0);
    random.shuffle(blanks);
    for (const cell of blanks) {
      given[cell] = solution[cell];
      if (hasUniqueSolution({ n: size, given, edges }, solution)) break;
    }
  }
  const result = grade({ n: size, given, edges }, 3);
  if (!hasUniqueSolution({ n: size, given, edges }, solution)) {
    return null;
  }
  if (result.solved && !tier.needs(result) && (difficulty === "hard" || difficulty === "expert")) ;
  return {
    v: 2,
    n: size,
    seed,
    difficulty,
    variant: "classic",
    given: given.slice(),
    solution: solution.slice(),
    edges,
    score: result.score
  };
}
function generateMamboPuzzle(difficulty, seed, _variant = "classic") {
  const root = new SeededRandom(mixSeed("mambo", difficulty, seed, `v${GENERATOR_VERSION}`));
  for (let attempt = 0; attempt < 40; attempt++) {
    const puzzle = buildPuzzle(difficulty, seed, root.fork());
    if (puzzle) return puzzle;
  }
  const fallbackRandom = root.fork();
  const size = SIZES[difficulty];
  let solution = null;
  for (let i = 0; i < 20 && !solution; i++) solution = randomSolution(fallbackRandom.fork(), size);
  if (!solution) throw new Error(`Mambo generator failed for ${difficulty}/${seed}`);
  let edges = placeEdges(solution, size, fallbackRandom.fork());
  const given = solution.slice();
  stripGivens(given, solution, size, edges, fallbackRandom, Math.floor(size * size * 0.55), 0);
  edges = trimRedundantEdges(given, solution, size, edges, fallbackRandom.fork());
  if (!hasUniqueSolution({ n: size, given, edges }, solution)) {
    for (let i = 0; i < given.length; i++) given[i] = solution[i];
  }
  const result = grade({ n: size, given, edges }, 3);
  return {
    v: 2,
    n: size,
    seed,
    difficulty,
    variant: "classic",
    given,
    solution,
    edges,
    score: result.score
  };
}
const colourName = (colour) => colour === COLOUR_A ? "the first colour" : "the second colour";
const answerOf = (colour) => colour === COLOUR_A ? "light" : "shadow";
function deductionsBy(rule, state, board, puzzle) {
  const deductions = [];
  const probe = state.clone();
  applyRule(probe, rule);
  const fresh = state.clone();
  rule(fresh, (change) => {
    if (board.cells[change.cell] !== BLANK || puzzle.given[change.cell] !== 0) return;
    if (change.domain === COLOUR_A || change.domain === COLOUR_B) deductions.push({ cell: change.cell, colour: change.domain, change });
  });
  deductions.sort((a, b) => a.cell - b.cell);
  return deductions;
}
function explain(puzzle, deduction) {
  const size = puzzle.n;
  const where = cellName(deduction.cell, size);
  const colour = deduction.colour;
  const change = deduction.change;
  switch (change.rule) {
    case "three":
      return `No three cells of the same colour may sit in a line. Looking at ${where} and its neighbours, only ${colourName(colour)} keeps that rule.`;
    case "balance":
      return `Every row and column has exactly half of each colour. This line already has all ${size / 2} of one colour, so ${where} must be ${colourName(colour)}.`;
    case "unique":
      return `No two rows or columns may match. If ${where} were ${colourName(otherColour(colour))}, this line would copy another finished line. So it must be ${colourName(colour)}.`;
    case "link": {
      const other = change.reasonCells[0];
      const link = other !== void 0 ? ` the clue between ${where} and ${cellName(other, size)}` : " an = or ≠ clue";
      return `Because of${link}, ${where} must be ${colourName(colour)}.`;
    }
    default:
      return `${where} must be ${colourName(colour)}.`;
  }
}
function failReason(rule) {
  switch (rule) {
    case "three":
      return "three cells of the same colour would sit in a line";
    case "balance":
      return "a row or column would have too many of one colour";
    case "unique":
      return "two rows or columns would match";
    case "link":
      return "an = or ≠ clue would be broken";
    default:
      return "a rule would break";
  }
}
function mamboHint(puzzle, board) {
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: "Something already breaks a rule: a three-in-a-row, a line with too many of one colour, two matching lines, or an = / ≠ clue. Fix the marked cells first.",
      tone: "warn",
      targets: conflicts.slice(0, 6),
      related: conflicts.slice(6)
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0];
    return {
      text: `${cellName(cell, puzzle.n)} does not match the solution. Clear it or change its colour.`,
      tone: "warn",
      targets: [cell],
      related: []
    };
  }
  const state = stateFromColours(puzzle, board.cells);
  for (const rule of [ruleThree, ruleBalance, ruleLink, ruleUnique]) {
    const deductions = deductionsBy(rule, state, board, puzzle);
    if (deductions.length > 0) {
      const deduction = deductions[0];
      return {
        text: explain(puzzle, deduction),
        tone: "info",
        targets: [deduction.cell],
        related: deduction.change.reasonCells.filter((c) => c !== deduction.cell).slice(0, 8),
        answer: { cell: deduction.cell, value: answerOf(deduction.colour) }
      };
    }
  }
  for (const cell of state.undecidedCells()) {
    if (board.cells[cell] !== BLANK) continue;
    for (const option of [COLOUR_A, COLOUR_B]) {
      const trial = state.clone();
      trial.domains[cell] = option;
      if (!propagate(trial, STAGE_1_RULES)) {
        const forced = otherColour(option);
        return {
          text: `If ${cellName(cell, puzzle.n)} were ${colourName(option)}, ${failReason(trial.failure?.rule ?? "probe")}. So it must be ${colourName(forced)}.`,
          tone: "info",
          targets: [cell],
          related: trial.failure?.cells.filter((c) => c !== cell).slice(0, 8) ?? [],
          answer: { cell, value: answerOf(forced) }
        };
      }
    }
  }
  const blank = board.cells.findIndex((value, i) => value === BLANK && puzzle.given[i] === 0);
  if (blank < 0) return null;
  return {
    text: `${cellName(blank, puzzle.n)} needs a longer chain of thought. Try both colours and see which one survives.`,
    tone: "info",
    targets: [blank],
    related: []
  };
}
function mamboReveal(puzzle, board) {
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0];
    const cells2 = board.cells.slice();
    cells2[cell] = puzzle.solution[cell];
    return { board: { cells: cells2 }, cells: [cell] };
  }
  const hint = mamboHint(puzzle, board);
  if (hint?.answer) {
    const cells2 = board.cells.slice();
    cells2[hint.answer.cell] = puzzle.solution[hint.answer.cell];
    return { board: { cells: cells2 }, cells: [hint.answer.cell] };
  }
  const blank = board.cells.findIndex((value, i) => value === BLANK && puzzle.given[i] === 0);
  if (blank < 0) return null;
  const cells = board.cells.slice();
  cells[blank] = puzzle.solution[blank];
  return { board: { cells }, cells: [blank] };
}
const parseNumberArray = (value, length, min, max) => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value;
};
function parseEdges(raw, cellCount) {
  if (raw === void 0) return [];
  if (!Array.isArray(raw)) return null;
  const edges = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    if (!isIntegerInRange(item.a, 0, cellCount - 1) || !isIntegerInRange(item.b, 0, cellCount - 1)) return null;
    if (item.a === item.b) return null;
    if (item.kind !== "eq" && item.kind !== "neq") return null;
    const a = Math.min(item.a, item.b);
    const b = Math.max(item.a, item.b);
    const key = `${a}|${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ a, b, kind: item.kind });
  }
  return edges;
}
function parseMamboPuzzle(raw) {
  if (!isPlainObject(raw) || raw.v !== 1 && raw.v !== 2) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 4, 14) || size % 2 !== 0) return null;
  const cellCount = size * size;
  if (!isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== "classic") return null;
  const given = parseNumberArray(raw.given, cellCount, 0, 2);
  const solution = parseNumberArray(raw.solution, cellCount, 1, 2);
  if (!given || !solution) return null;
  for (let i = 0; i < cellCount; i++) if (given[i] !== 0 && given[i] !== solution[i]) return null;
  const edges = parseEdges(raw.edges, cellCount);
  if (!edges) return null;
  if (raw.v === 1 && edges.length > 0) return null;
  const score = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle = {
    v: raw.v === 1 ? 1 : 2,
    n: size,
    seed: raw.seed,
    difficulty: raw.difficulty,
    variant: "classic",
    given,
    solution,
    edges,
    score
  };
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}
function newMamboBoard(puzzle) {
  return { cells: puzzle.given.slice() };
}
function parseMamboBoard(puzzle, raw) {
  if (!isPlainObject(raw)) return null;
  const cells = parseNumberArray(raw.cells, puzzle.n * puzzle.n, 0, 2);
  if (!cells) return null;
  return { cells: cells.map((value, i) => puzzle.given[i] !== 0 ? puzzle.given[i] : value) };
}
const boardsEqual = (first, second) => first.cells.length === second.cells.length && first.cells.every((value, i) => value === second.cells[i]);
const mamboSolution = (puzzle) => ({ cells: puzzle.solution.slice() });
const mamboDefinition = {
  id: "mambo",
  name: "Mambo",
  storageKey: "mambo.save.v1",
  variants: [{ id: "classic", label: "Classic" }],
  variantTitle: "Style",
  generate: (difficulty, seed, variant) => generateMamboPuzzle(difficulty, seed, variant),
  parsePuzzle: parseMamboPuzzle,
  newBoard: newMamboBoard,
  parseBoard: parseMamboBoard,
  boardsEqual,
  solution: mamboSolution,
  isSolved,
  hasProgress: (puzzle, board) => board.cells.some((value, i) => puzzle.given[i] === 0 && value !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: mamboHint,
  reveal: mamboReveal,
  sizeLabel: (puzzle) => `${puzzle.n}×${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n
};
function nextValue(current) {
  if (current === BLANK) return COLOUR_A;
  if (current === COLOUR_A) return COLOUR_B;
  return BLANK;
}
const PALETTES = [
  {
    id: "tide",
    label: "Tide",
    dark: { a: "#7EC8C4", aInk: "#12302E", b: "#1F3A5F", bInk: "#E6F2FF" },
    light: { a: "#9AD6D2", aInk: "#12302E", b: "#2C527F", bInk: "#F0F7FF" }
  },
  {
    id: "ember",
    label: "Ember",
    dark: { a: "#F0A06A", aInk: "#2A1810", b: "#3D2A55", bInk: "#F3E8FF" },
    light: { a: "#F4B483", aInk: "#2A1810", b: "#5A3D78", bInk: "#F8F0FF" }
  },
  {
    id: "orchid",
    label: "Orchid",
    dark: { a: "#E8B4D4", aInk: "#2E1524", b: "#3A4A2E", bInk: "#EAF5DF" },
    light: { a: "#F0C6DF", aInk: "#2E1524", b: "#4E6340", bInk: "#F4FAEC" }
  },
  {
    id: "mono",
    label: "Mono",
    dark: { a: "#E8EAED", aInk: "#1C1F22", b: "#2B3036", bInk: "#ECEFF1" },
    light: { a: "#F4F6F7", aInk: "#1C1F22", b: "#3A4048", bInk: "#F4F6F7" }
  }
];
const CUSTOM_PALETTE_ID = "custom";
const DEFAULT_PALETTE = "tide";
const DEFAULT_CUSTOM_A = "#7EC8C4";
const DEFAULT_CUSTOM_B = "#1F3A5F";
const SETTING_CUSTOM_A = "customA";
const SETTING_CUSTOM_B = "customB";
const HEX = /^#([0-9a-fA-F]{6})$/;
function normalizeHex(value, fallback) {
  const trimmed = value.trim();
  if (HEX.test(trimmed)) return trimmed.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  return fallback;
}
function contrastInk(hex) {
  const match = HEX.exec(hex);
  if (!match) return "#1C1F22";
  const value = Number.parseInt(match[1], 16);
  const r = value >> 16 & 255;
  const g = value >> 8 & 255;
  const b = value & 255;
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.55 ? "#1C1F22" : "#F4F6F7";
}
function customColours(a, b) {
  const colourA = normalizeHex(a, DEFAULT_CUSTOM_A);
  const colourB = normalizeHex(b, DEFAULT_CUSTOM_B);
  return { a: colourA, aInk: contrastInk(colourA), b: colourB, bInk: contrastInk(colourB) };
}
const paletteById = (id) => PALETTES.find((palette) => palette.id === id) ?? PALETTES[0];
let activePaletteId = DEFAULT_PALETTE;
let activeCustomA = DEFAULT_CUSTOM_A;
let activeCustomB = DEFAULT_CUSTOM_B;
function setActivePalette(id, customA = activeCustomA, customB = activeCustomB) {
  const nextId = id === CUSTOM_PALETTE_ID || PALETTES.some((palette) => palette.id === id) ? id : DEFAULT_PALETTE;
  const nextA = normalizeHex(customA, DEFAULT_CUSTOM_A);
  const nextB = normalizeHex(customB, DEFAULT_CUSTOM_B);
  if (nextId === activePaletteId && nextA === activeCustomA && nextB === activeCustomB) return false;
  activePaletteId = nextId;
  activeCustomA = nextA;
  activeCustomB = nextB;
  return true;
}
function mamboColours(paletteId, theme = siteTheme.get(), customA = activeCustomA, customB = activeCustomB) {
  if (paletteId === CUSTOM_PALETTE_ID) return customColours(customA, customB);
  return paletteById(paletteId)[theme];
}
function mamboVariables(theme) {
  const colours = mamboColours(activePaletteId, theme, activeCustomA, activeCustomB);
  return { "--mb-a": colours.a, "--mb-a-ink": colours.aInk, "--mb-b": colours.b, "--mb-b-ink": colours.bInk };
}
registerThemeExtension(mamboVariables);
function paletteSwatch(palette) {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="7" width="15" height="22" rx="4" fill="${colours.a}"/><rect x="18" y="7" width="15" height="22" rx="4" fill="${colours.b}"/></svg>`;
}
function customSwatch(a = activeCustomA, b = activeCustomB) {
  const colours = customColours(a, b);
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="7" width="15" height="22" rx="4" fill="${colours.a}"/><rect x="18" y="7" width="15" height="22" rx="4" fill="${colours.b}"/></svg>`;
}
const SETTING_PALETTE = "palette";
function cornerMarks() {
  return createElement(
    "span",
    { class: "corners", "aria-hidden": "true" },
    createElement("i", { class: "tl" }),
    createElement("i", { class: "tr" }),
    createElement("i", { class: "bl" }),
    createElement("i", { class: "br" })
  );
}
function edgeMark(kind) {
  if (kind === "eq") {
    return '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.25h7M2.5 7.75h7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  }
  return '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.25h7M2.5 7.75h7M3.4 9.1 8.6 2.9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
}
function createMamboBoardView(host) {
  const boardElement = createElement("div", { class: "board mb-board", role: "grid", "aria-label": "Mambo board" });
  const edgesLayer = createElement("div", { class: "mb-edges", "aria-hidden": "true" });
  const frame = createElement("div", { class: "board-frame mb-frame" }, boardElement, edgesLayer);
  let cellElements = [];
  let builtFor = "";
  let size = 0;
  let current = null;
  let side = 0;
  let focusCell = 0;
  const buildKey = (puzzle) => `${puzzle.seed}|${puzzle.n}|${puzzle.given.join("")}|${puzzle.edges.map((edge) => `${edge.a}${edge.kind}${edge.b}`).join(",")}`;
  function placeEdge(edge) {
    const horizontal = edge.b === edge.a + 1;
    const row = Math.floor(edge.a / size);
    const col = edge.a % size;
    const element = createElement("span", {
      class: `mb-edge ${edge.kind}`,
      title: edge.kind === "eq" ? "Same colour" : "Different colours",
      html: edgeMark(edge.kind)
    });
    if (horizontal) {
      element.style.left = `calc(${col + 1} * var(--cell-px))`;
      element.style.top = `calc(${row + 0.5} * var(--cell-px))`;
    } else {
      element.style.left = `calc(${col + 0.5} * var(--cell-px))`;
      element.style.top = `calc(${row + 1} * var(--cell-px))`;
    }
    return element;
  }
  function build(puzzle) {
    size = puzzle.n;
    boardElement.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardElement.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    boardElement.replaceChildren();
    cellElements = [];
    for (let cell = 0; cell < size * size; cell++) {
      const element = createElement(
        "div",
        { class: "cell mb-cell", role: "gridcell", "data-i": cell, tabindex: cell === 0 ? "0" : "-1" },
        createElement("span", { class: "glyph", "aria-hidden": "true" }),
        cornerMarks()
      );
      boardElement.append(element);
      cellElements.push(element);
    }
    edgesLayer.replaceChildren();
    puzzle.edges.map((edge) => {
      const element = placeEdge(edge);
      edgesLayer.append(element);
      return element;
    });
    builtFor = buildKey(puzzle);
  }
  const cellName2 = (cell) => `Row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
  function paint(render) {
    const { puzzle, board } = render;
    const paletteId = host.setting(SETTING_PALETTE, DEFAULT_PALETTE);
    const colours = mamboColours(
      paletteId,
      siteTheme.get(),
      host.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A),
      host.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B)
    );
    boardElement.style.setProperty("--mb-a", colours.a);
    boardElement.style.setProperty("--mb-a-ink", colours.aInk);
    boardElement.style.setProperty("--mb-b", colours.b);
    boardElement.style.setProperty("--mb-b-ink", colours.bInk);
    const hintOn = !!render.hint;
    const focus = /* @__PURE__ */ new Set([...render.hint?.targets ?? [], ...render.hint?.related ?? []]);
    const targets = new Set(render.hint?.targets ?? []);
    const badCells = /* @__PURE__ */ new Set([...render.conflicts, ...render.wrong]);
    const flashing = new Set(render.revealedCells);
    boardElement.classList.toggle("solved", render.solved);
    const half = size / 2;
    const lineSettled = (indices) => {
      const values = indices.map((i) => board.cells[i]);
      if (values.some((value) => value !== COLOUR_A && value !== COLOUR_B)) return false;
      let countA = 0;
      let countB = 0;
      for (const value of values) {
        if (value === COLOUR_A) countA++;
        else countB++;
      }
      if (countA !== half || countB !== half) return false;
      for (let i = 0; i < values.length - 2; i++) {
        if (values[i] === values[i + 1] && values[i] === values[i + 2]) return false;
      }
      return true;
    };
    const settledRows = /* @__PURE__ */ new Set();
    const settledCols = /* @__PURE__ */ new Set();
    const rowKeys = /* @__PURE__ */ new Map();
    const colKeys = /* @__PURE__ */ new Map();
    for (let r = 0; r < size; r++) {
      const indices = Array.from({ length: size }, (_, c) => r * size + c);
      if (!lineSettled(indices)) continue;
      const key = indices.map((i) => board.cells[i]).join("");
      const prior = rowKeys.get(key);
      if (prior !== void 0) {
        settledRows.delete(prior);
        continue;
      }
      rowKeys.set(key, r);
      settledRows.add(r);
    }
    for (let c = 0; c < size; c++) {
      const indices = Array.from({ length: size }, (_, r) => r * size + c);
      if (!lineSettled(indices)) continue;
      const key = indices.map((i) => board.cells[i]).join("");
      const prior = colKeys.get(key);
      if (prior !== void 0) {
        settledCols.delete(prior);
        continue;
      }
      colKeys.set(key, c);
      settledCols.add(c);
    }
    for (let cell = 0; cell < size * size; cell++) {
      const element = cellElements[cell];
      const value = board.cells[cell];
      const locked = isLocked(puzzle, cell);
      const row = Math.floor(cell / size);
      const col = cell % size;
      const classes = ["cell", "mb-cell"];
      if (value === COLOUR_A) classes.push("mb-a");
      else if (value === COLOUR_B) classes.push("mb-b");
      if (locked) classes.push("given");
      if (settledRows.has(row) || settledCols.has(col)) classes.push("line-done");
      if (badCells.has(cell)) classes.push("conflict");
      if (hintOn && !focus.has(cell)) classes.push("dim");
      if (targets.has(cell)) classes.push("target");
      else if (focus.has(cell)) classes.push("related");
      if (flashing.has(cell)) classes.push("reveal-flash");
      if (cell === focusCell && !render.solved) classes.push("focused");
      const className = classes.join(" ");
      if (element.className !== className) element.className = className;
      const colourText = value === COLOUR_A ? "first colour" : value === COLOUR_B ? "second colour" : "blank";
      const ariaLabel = `${cellName2(cell)}, ${colourText}${locked ? ", fixed" : ""}`;
      if (element.getAttribute("aria-label") !== ariaLabel) element.setAttribute("aria-label", ariaLabel);
      element.setAttribute("tabindex", cell === focusCell ? "0" : "-1");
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
    const currentValue = host.board().cells[cell];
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
      host.notice("That cell is part of the puzzle and cannot be changed.");
      return;
    }
    try {
      boardElement.setPointerCapture(event.pointerId);
    } catch {
    }
    host.beginStroke();
    const value = nextValue(host.board().cells[cell]);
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
        cellElements[next]?.focus();
      }
      return;
    }
    const puzzle = host.puzzle();
    if (isLocked(puzzle, focusCell)) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      host.commit(setCell(host.board(), focusCell, nextValue(host.board().cells[focusCell])));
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
const BOARD = ["AABABB", "AABBAB", "BBAABA", "ABAABB", "BABBAA", "BBABAA"];
function puzzleWithOpen(open) {
  const n = 6;
  const solution = BOARD.join("").split("").map((ch) => ch === "A" ? COLOUR_A : COLOUR_B);
  const given = solution.map((colour, i) => open.has(i) ? 0 : colour);
  return { v: 2, seed: 0, difficulty: "easy", variant: "classic", n, given, solution, edges: [], score: 0 };
}
function start(puzzle, rows) {
  const text = [...rows.join("")];
  const board = mamboDefinition.newBoard(puzzle);
  return {
    cells: board.cells.map((value, i) => {
      if (puzzle.given[i]) return value;
      if (text[i] === "a") return COLOUR_A;
      if (text[i] === "b") return COLOUR_B;
      return BLANK;
    })
  };
}
function mamboTutorial() {
  const paint = puzzleWithOpen(/* @__PURE__ */ new Set([2, 3]));
  const three = puzzleWithOpen(/* @__PURE__ */ new Set([2]));
  const balance = puzzleWithOpen(/* @__PURE__ */ new Set([8, 9]));
  const finish2 = puzzleWithOpen(/* @__PURE__ */ new Set([2, 3, 8, 9, 14, 15]));
  return [
    {
      title: "Two colours",
      text: "Every cell ends up one of two colours. Tap once for the first colour, again for the second, and again to clear. Drag across blank cells to paint the same colour.",
      task: "Colour the two outlined cells: second colour, then first colour (two taps, then one tap).",
      doneText: "The top row is balanced and has no three in a line.",
      stage: {
        puzzle: paint,
        highlight: [2, 3],
        goal: (board) => board.cells[2] === COLOUR_B && board.cells[3] === COLOUR_A
      }
    },
    {
      title: "No three in a line",
      text: "Never put three cells of the same colour next to each other in a row or a column. When two of one colour already sit together, the next cell must flip.",
      task: "The top row starts AA…. Fill the outlined cell with the other colour.",
      doneText: "Two the same forces the third to flip.",
      stage: {
        puzzle: three,
        board: start(three, ["AA....", "......", "......", "......", "......", "......"]),
        highlight: [2],
        goal: (board) => board.cells[2] === COLOUR_B
      }
    },
    {
      title: "Half and half",
      text: "Every row and every column must have exactly half of each colour. On a 6×6 board that means three of each.",
      task: "Finish the second row. Fill both outlined blanks with the second colour so the row has three of each.",
      doneText: "Three and three: the row is balanced. Columns follow the same rule.",
      stage: {
        puzzle: balance,
        highlight: [8, 9],
        goal: (board) => board.cells[8] === COLOUR_B && board.cells[9] === COLOUR_B
      }
    },
    {
      title: "Unique lines",
      text: "No two rows may be the same, and no two columns may be the same. That often settles the last open cells when balance and “no three” are not enough by themselves.",
      task: "Fill every remaining blank so the whole board obeys all three rules.",
      doneText: "Balanced, no three in a line, and every row and column unique: solved.",
      stage: { puzzle: finish2, highlight: [2, 3, 8, 9, 14, 15] }
    },
    {
      title: "Ready",
      text: "Bigger Mambo boards use the same rules, plus = and ≠ on some borders (same colour / different colours). Fixed cells show corner marks; a circle means the first colour and a square means the second. Hint names a sure cell if you get stuck."
    }
  ];
}
const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M10 10h12v12H10z" fill="var(--mb-a)"/>
<path d="M26 10h12v12H26z" fill="var(--mb-b)"/>
<path d="M10 26h12v12H10z" fill="var(--mb-b)"/>
<path d="M26 26h12v12H26z" fill="var(--mb-a)"/></svg>`;
function boardPicture(puzzle) {
  const size = puzzle.n;
  const rects = [];
  for (let i = 0; i < size * size; i++) {
    const fill = puzzle.solution[i] === COLOUR_A ? "var(--mb-a)" : "var(--mb-b)";
    rects.push(`<rect x="${i % size}" y="${Math.floor(i / size)}" width="1.02" height="1.02" fill="${fill}"/>`);
  }
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${rects.join("")}</svg>`;
}
function syncPalette(store) {
  const changed = setActivePalette(
    store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
    store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A),
    store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B)
  );
  if (changed) applyTheme(siteTheme.get());
}
function createCustomColourRow(store) {
  const aInput = createElement("input", {
    type: "color",
    value: normalizeHex(store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A), DEFAULT_CUSTOM_A),
    "aria-label": "First colour"
  });
  const bInput = createElement("input", {
    type: "color",
    value: normalizeHex(store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B), DEFAULT_CUSTOM_B),
    "aria-label": "Second colour"
  });
  const apply = () => {
    store.setSetting(SETTING_CUSTOM_A, normalizeHex(aInput.value, DEFAULT_CUSTOM_A));
    store.setSetting(SETTING_CUSTOM_B, normalizeHex(bInput.value, DEFAULT_CUSTOM_B));
    if (store.setting(SETTING_PALETTE, DEFAULT_PALETTE) !== CUSTOM_PALETTE_ID) {
      store.setSetting(SETTING_PALETTE, CUSTOM_PALETTE_ID);
    }
    syncPalette(store);
  };
  aInput.addEventListener("input", apply);
  bInput.addEventListener("input", apply);
  const element = createElement(
    "div",
    { class: "mb-custom-colours" },
    createElement("div", { class: "mb-custom-field" }, createElement("div", { class: "label" }, "First colour"), aInput),
    createElement("div", { class: "mb-custom-field" }, createElement("div", { class: "label" }, "Second colour"), bInput)
  );
  return {
    element,
    update() {
      const selected = store.setting(SETTING_PALETTE, DEFAULT_PALETTE) === CUSTOM_PALETTE_ID;
      element.toggleAttribute("hidden", !selected);
      aInput.value = normalizeHex(store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A), DEFAULT_CUSTOM_A);
      bInput.value = normalizeHex(store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B), DEFAULT_CUSTOM_B);
    }
  };
}
const mamboUi = {
  definition: mamboDefinition,
  tagline: "Fill the grid with two colours. Balance, never three in a row.",
  logo: LOGO,
  rules: [
    {
      title: "The goal",
      body: "Fill every cell with one of two colours. Fixed cells are part of the puzzle and cannot be changed. Fixed cells show small corner marks; the first colour has a circle and the second has a square."
    },
    {
      title: "Balance",
      body: "Every row and every column has exactly half of each colour."
    },
    {
      title: "No three in a line",
      body: "Never put three cells of the same colour next to each other in a row or a column."
    },
    {
      title: "Unique lines",
      body: "No two rows may be the same, and no two columns may be the same."
    },
    {
      title: "Same and different",
      body: "Some borders show = or ≠. Neighbours with = must be the same colour; neighbours with ≠ must be different colours. Those clues are part of the puzzle."
    },
    {
      title: "Marking",
      body: "Tap a cell to cycle blank, first colour, second colour. Drag across cells to paint. Choose a colour pair in Settings, or pick your own Custom colours."
    },
    {
      title: "Hints",
      body: "A hint names the clearest next step and explains the rule behind it, or warns you about a wrong colour first. Using a hint or Reveal means the puzzle no longer counts as solved without help."
    }
  ],
  tutorial: mamboTutorial,
  assist: null,
  hintDescription: "Show the Hint button. A hint names the next sure step and the rule behind it.",
  revealDescription: "Show the Reveal button, which fixes a wrong cell or fills in one correct cell.",
  deleteSummary: "your Mambo progress, statistics, daily records and settings",
  statsNote: "Daily puzzles are not counted in these totals.",
  createBoardView: (host) => createMamboBoardView(host),
  settingsGroups(store) {
    const customRow = createCustomColourRow(store);
    const picker = createPickerRow(
      "Colour pair",
      [
        ...PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
        {
          value: CUSTOM_PALETTE_ID,
          label: "Custom",
          markup: customSwatch(store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A), store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B))
        }
      ],
      () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
      (value) => {
        store.setSetting(SETTING_PALETTE, value);
        syncPalette(store);
        customRow.update();
      }
    );
    return [
      {
        label: "Colours",
        className: "glyph-group",
        rows: [picker, customRow]
      }
    ];
  },
  completionBadge: (session) => `<div class="badge-mambo">${boardPicture(session.puzzle)}</div>`,
  dailyDetail: (difficulty) => {
    const size = SIZES[difficulty];
    return size ? `${size}×${size}` : "";
  },
  onMount(context) {
    const sync = () => syncPalette(context.store);
    sync();
    context.store.subscribe(sync);
  }
};
function WorkerWrapper(options) {
  return new Worker(
    "" + new URL("generator.worker-CCbcJYXR.js", import.meta.url).href,
    {
      name: options?.name
    }
  );
}
const spawnMamboWorker = () => {
  if (typeof Worker === "undefined") return null;
  return new WorkerWrapper();
};
async function mount(host, shell) {
  return mountGame(host, shell, { ui: mamboUi, spawnWorker: spawnMamboWorker });
}
const gameModule = { mount };
export {
  gameModule,
  mount
};
