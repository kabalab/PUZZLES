var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
(function() {
  "use strict";
  function serveGenerator(generate) {
    const scope = self;
    scope.onmessage = (event) => {
      const { id, difficulty, seed, variant } = event.data;
      try {
        scope.postMessage({ id, puzzle: generate(difficulty, seed, variant) });
      } catch (error) {
        scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
      }
    };
  }
  function hashString(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 2246822507);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 3266489909);
    hash ^= hash >>> 16;
    return hash >>> 0;
  }
  function mixSeed(...parts) {
    return hashString(parts.join("|"));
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
  const COLOUR_A = 1;
  const COLOUR_B = 2;
  const SIZES = { easy: 6, medium: 8, hard: 10, expert: 12 };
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
  function solve(start, puzzle, limit = 2, rules = STAGE_1_RULES, maxNodes = 8e4) {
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
    search(start.clone());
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
  serveGenerator(generateMamboPuzzle);
})();
