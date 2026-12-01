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
    const firstCellOf = [];
    const secondCellOf = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size - 1; col++) {
        firstCellOf.push(row * size + col);
        secondCellOf.push(row * size + col + 1);
      }
    }
    for (let row = 0; row < size - 1; row++) {
      for (let col = 0; col < size; col++) {
        firstCellOf.push(row * size + col);
        secondCellOf.push((row + 1) * size + col);
      }
    }
    const edgesAround = Array.from({ length: size * size }, () => []);
    firstCellOf.forEach((cell, edge) => {
      edgesAround[cell].push(edge);
      edgesAround[secondCellOf[edge]].push(edge);
    });
    const geometry = { size, cellCount: size * size, edgeCount: firstCellOf.length, firstCellOf, secondCellOf, edgesAround };
    geometryCache.set(size, geometry);
    return geometry;
  }
  const across = (geometry, edge, cell) => geometry.firstCellOf[edge] === cell ? geometry.secondCellOf[edge] : geometry.firstCellOf[edge];
  const ON = 1;
  const OFF = -1;
  const UNKNOWN = 0;
  class State {
    constructor(geometry, edgeValues, openCells, openCellCount) {
      __publicField(this, "geometry");
      __publicField(this, "edgeValues");
      __publicField(this, "failure", null);
      /** 1 for every open (not blocked) cell. */
      __publicField(this, "openCells");
      __publicField(this, "openCellCount");
      this.geometry = geometry;
      this.edgeValues = edgeValues;
      this.openCells = openCells;
      this.openCellCount = openCellCount;
    }
    clone() {
      return new State(this.geometry, this.edgeValues.slice(), this.openCells, this.openCellCount);
    }
    /** Every edge is decided. */
    get complete() {
      for (let edge = 0; edge < this.edgeValues.length; edge++) if (this.edgeValues[edge] === UNKNOWN) return false;
      return true;
    }
    /** Counts around a cell: how many edges are ON and how many are still open. */
    countAround(cell) {
      let on = 0;
      let unknown = 0;
      for (const edge of this.geometry.edgesAround[cell]) {
        const value = this.edgeValues[edge];
        if (value === ON) on++;
        else if (value === UNKNOWN) unknown++;
      }
      return { on, unknown };
    }
  }
  function initialState(puzzle) {
    const geometry = boardGeometry(puzzle.n);
    const openCells = new Uint8Array(geometry.cellCount);
    let openCellCount = 0;
    for (let i = 0; i < geometry.cellCount; i++) {
      if (puzzle.blocked[i] === 0) {
        openCells[i] = 1;
        openCellCount++;
      }
    }
    const edgeValues = new Int8Array(geometry.edgeCount);
    for (let edge = 0; edge < geometry.edgeCount; edge++) {
      const usable = openCells[geometry.firstCellOf[edge]] === 1 && openCells[geometry.secondCellOf[edge]] === 1 && puzzle.walls[edge] === 0;
      edgeValues[edge] = usable ? UNKNOWN : OFF;
    }
    return new State(geometry, edgeValues, openCells, openCellCount);
  }
  const ruleFull = (state, emit) => {
    for (let cell = 0; cell < state.geometry.cellCount; cell++) {
      if (!state.openCells[cell]) continue;
      const { on, unknown } = state.countAround(cell);
      if (on > 2) {
        state.failure = { rule: "degree", cells: [cell] };
        return;
      }
      if (on === 2 && unknown > 0) {
        for (const edge of state.geometry.edgesAround[cell]) if (state.edgeValues[edge] === UNKNOWN) emit({ edge, to: OFF, rule: "full", reasonCells: [cell] });
      }
    }
  };
  const ruleForced = (state, emit) => {
    for (let cell = 0; cell < state.geometry.cellCount; cell++) {
      if (!state.openCells[cell]) continue;
      const { on, unknown } = state.countAround(cell);
      if (on + unknown < 2) {
        state.failure = { rule: "degree", cells: [cell] };
        return;
      }
      if (on + unknown === 2 && unknown > 0) {
        for (const edge of state.geometry.edgesAround[cell]) if (state.edgeValues[edge] === UNKNOWN) emit({ edge, to: ON, rule: "forced", reasonCells: [cell] });
      }
    }
  };
  function pathsOf(state) {
    const seen = new Uint8Array(state.geometry.cellCount);
    const out = [];
    const next = (cell, from) => {
      for (const edge of state.geometry.edgesAround[cell]) {
        if (state.edgeValues[edge] !== ON) continue;
        const neighbour = across(state.geometry, edge, cell);
        if (neighbour !== from) return neighbour;
      }
      return -1;
    };
    const degree = (cell) => state.countAround(cell).on;
    for (let start = 0; start < state.geometry.cellCount; start++) {
      if (!state.openCells[start] || seen[start] || degree(start) !== 1) continue;
      const cells = [start];
      seen[start] = 1;
      let previous = -1;
      let current = start;
      for (; ; ) {
        const following = next(current, previous);
        if (following < 0) break;
        if (seen[following]) break;
        previous = current;
        current = following;
        seen[current] = 1;
        cells.push(current);
        if (degree(current) !== 2) break;
      }
      out.push({ cells, ends: [start, current], closed: false });
    }
    for (let start = 0; start < state.geometry.cellCount; start++) {
      if (!state.openCells[start] || seen[start] || degree(start) !== 2) continue;
      const cells = [start];
      seen[start] = 1;
      let previous = start;
      let current = next(start, -1);
      while (current >= 0 && current !== start && !seen[current]) {
        seen[current] = 1;
        cells.push(current);
        const following = next(current, previous);
        previous = current;
        current = following;
      }
      out.push({ cells, ends: [], closed: true });
    }
    return out;
  }
  const ruleLoop = (state, emit) => {
    for (const path of pathsOf(state)) {
      if (path.closed) {
        if (path.cells.length < state.openCellCount) {
          state.failure = { rule: "loop", cells: path.cells.slice() };
          return;
        }
        continue;
      }
      if (path.cells.length >= state.openCellCount) continue;
      const [firstEnd, lastEnd] = path.ends;
      for (const edge of state.geometry.edgesAround[firstEnd]) {
        if (state.edgeValues[edge] === UNKNOWN && across(state.geometry, edge, firstEnd) === lastEnd) emit({ edge, to: OFF, rule: "loop", reasonCells: [firstEnd, lastEnd] });
      }
    }
  };
  const STAGE_0_RULES = [ruleFull, ruleForced, ruleLoop];
  function canStillFinish(state, deep) {
    const geometry = state.geometry;
    let root = -1;
    for (let i = 0; i < geometry.cellCount; i++) {
      if (state.openCells[i]) {
        root = i;
        break;
      }
    }
    if (root < 0) return false;
    const usable = (edge) => state.edgeValues[edge] !== OFF;
    const seen = new Uint8Array(geometry.cellCount);
    const stack = [root];
    seen[root] = 1;
    let count = 1;
    while (stack.length > 0) {
      const cell = stack.pop();
      for (const edge of geometry.edgesAround[cell]) {
        if (!usable(edge)) continue;
        const neighbour = across(geometry, edge, cell);
        if (!seen[neighbour]) {
          seen[neighbour] = 1;
          count++;
          stack.push(neighbour);
        }
      }
    }
    if (count !== state.openCellCount) {
      const cells = [];
      for (let i = 0; i < geometry.cellCount; i++) if (state.openCells[i] && !seen[i]) cells.push(i);
      state.failure = { rule: "connect", cells: cells.slice(0, 6) };
      return false;
    }
    if (!deep || state.openCellCount < 3) return true;
    const discoveryOrder = new Int16Array(geometry.cellCount).fill(-1);
    const lowestReachable = new Int16Array(geometry.cellCount);
    let visitCounter = 0;
    let cutCell = -1;
    const visit = (cell, parent) => {
      discoveryOrder[cell] = lowestReachable[cell] = visitCounter++;
      let children = 0;
      for (const edge of geometry.edgesAround[cell]) {
        if (!usable(edge)) continue;
        const neighbour = across(geometry, edge, cell);
        if (discoveryOrder[neighbour] < 0) {
          children++;
          visit(neighbour, cell);
          lowestReachable[cell] = Math.min(lowestReachable[cell], lowestReachable[neighbour]);
          if (parent >= 0 && lowestReachable[neighbour] >= discoveryOrder[cell] && cutCell < 0) cutCell = cell;
        } else if (neighbour !== parent) {
          lowestReachable[cell] = Math.min(lowestReachable[cell], discoveryOrder[neighbour]);
        }
      }
      if (parent < 0 && children > 1 && cutCell < 0) cutCell = cell;
    };
    visit(root, -1);
    if (cutCell >= 0) {
      state.failure = { rule: "cut", cells: [cutCell] };
      return false;
    }
    return true;
  }
  function applyRule(state, rule) {
    const changes = [];
    rule(state, (change) => changes.push(change));
    if (state.failure) return true;
    let changed = false;
    for (const change of changes) {
      const oldValue = state.edgeValues[change.edge];
      if (oldValue === change.to) continue;
      if (oldValue !== UNKNOWN) {
        state.failure = { rule: change.rule, cells: change.reasonCells.slice() };
        return true;
      }
      state.edgeValues[change.edge] = change.to;
      changed = true;
    }
    return changed;
  }
  function propagate(state, deep = false, rules = STAGE_0_RULES) {
    for (let guard = 0; guard < 400; guard++) {
      let changed = false;
      for (const rule of rules) {
        if (applyRule(state, rule)) changed = true;
        if (state.failure) return false;
      }
      if (!canStillFinish(state, deep)) return false;
      if (!changed) return true;
    }
    return true;
  }
  function isLoop(state) {
    for (let cell = 0; cell < state.geometry.cellCount; cell++) {
      if (state.openCells[cell] && state.countAround(cell).on !== 2) return false;
    }
    const paths = pathsOf(state);
    return paths.length === 1 && !!paths[0]?.closed && (paths[0]?.cells.length ?? 0) === state.openCellCount;
  }
  function probeSweep(state, check) {
    let found = 0;
    for (let edge = 0; edge < state.edgeValues.length; edge++) {
      if (state.edgeValues[edge] !== UNKNOWN) continue;
      for (const option of [ON, OFF]) {
        const trial = state.clone();
        trial.edgeValues[edge] = option;
        if (!check(trial)) {
          state.edgeValues[edge] = option === ON ? OFF : ON;
          found++;
          break;
        }
      }
    }
    return found;
  }
  const passesRules = (trial) => propagate(trial, false);
  const passesDeepRules = (trial) => propagate(trial, true);
  function passesWithProbes(trial) {
    for (let guard = 0; guard < 60; guard++) {
      if (!propagate(trial, true)) return false;
      if (trial.complete) return true;
      if (probeSweep(trial, passesDeepRules) === 0) return true;
    }
    return true;
  }
  function grade(puzzle, maxStage = 3) {
    const state = initialState(puzzle);
    const result = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
    if (!propagate(state, false)) return finish(result, state);
    const sweepWith = (check, stage, counter) => {
      const found = probeSweep(state, check);
      if (found === 0) return false;
      if (!propagate(state, stage >= 2)) return true;
      result[counter] += found;
      result.stage = Math.max(result.stage, stage);
      return true;
    };
    for (let guard = 0; guard < 300 && !state.complete && !state.failure; guard++) {
      if (maxStage >= 1 && sweepWith(passesRules, 1, "probes")) continue;
      if (maxStage >= 2 && sweepWith(passesDeepRules, 2, "probes")) continue;
      if (maxStage >= 3 && sweepWith(passesWithProbes, 3, "deepProbes")) continue;
      break;
    }
    return finish(result, state);
  }
  function finish(result, state) {
    if (!state.failure && state.complete) result.solved = isLoop(state);
    result.score = result.stage * 1e3 + result.probes * 25 + result.deepProbes * 120;
    return result;
  }
  function solve(start, limit = 2, maxNodes = 4e4, random) {
    const solutions = [];
    let nodes = 0;
    let gaveUp = false;
    const geometry = start.geometry;
    const search = (state) => {
      if (solutions.length >= limit || gaveUp) return;
      if (nodes > maxNodes) {
        gaveUp = true;
        return;
      }
      nodes++;
      if (!propagate(state, true)) return;
      let branchEdge = -1;
      let bestScore = 99;
      for (let cell = 0; cell < geometry.cellCount; cell++) {
        if (!state.openCells[cell]) continue;
        const { on, unknown } = state.countAround(cell);
        if (unknown === 0) continue;
        const score = unknown * 2 - (on === 1 ? 1 : 0) + (random ? random.nextFloat() * 0.9 : 0);
        if (score < bestScore) {
          bestScore = score;
          branchEdge = geometry.edgesAround[cell].filter((edge) => state.edgeValues[edge] === UNKNOWN)[random ? random.nextInt(unknown) : 0];
        }
      }
      if (branchEdge < 0) {
        if (isLoop(state)) solutions.push(Array.from(state.edgeValues, (value) => value === ON ? 1 : 0));
        return;
      }
      const order = random && random.chance(0.5) ? [-1, 1] : [1, -1];
      for (const value of order) {
        const child = state.clone();
        child.edgeValues[branchEdge] = value;
        search(child);
        if (solutions.length >= limit || gaveUp) return;
      }
    };
    search(start.clone());
    return { solutions, nodes, gaveUp };
  }
  const SIZES = { easy: 5, medium: 6, hard: 8, expert: 10 };
  const GENERATOR_VERSION = 1;
  const attemptStats = { badBlocks: 0, noCycle: 0, ungraded: 0, wrongTier: 0, notUnique: 0, ok: 0, stage0: 0, stage1: 0, stage2: 0, stage3: 0 };
  const TIERS = {
    easy: { removeWith: 0, needs: (result) => result.stage === 0, blockedRange: [1, 3] },
    medium: { removeWith: 1, needs: (result) => result.stage === 1 && result.probes <= 16, blockedRange: [1, 4] },
    hard: { removeWith: 1, needs: (result) => result.stage >= 1 && result.probes >= 20 && result.probes < 60, blockedRange: [0, 3] },
    expert: { removeWith: 1, needs: (result) => result.stage >= 1 && result.probes >= 55, blockedRange: [0, 4] }
  };
  function chooseBlocked(random, size, tier) {
    for (let tries = 0; tries < 40; tries++) {
      const blocked = tryChooseBlocked(random, size, tier);
      if (blocked) return blocked;
    }
    return null;
  }
  function tryChooseBlocked(random, size, tier) {
    const geometry = boardGeometry(size);
    const blocked = new Array(geometry.cellCount).fill(0);
    const wanted = tier.blockedRange[0] + random.nextInt(tier.blockedRange[1] - tier.blockedRange[0] + 1);
    const oddCellExtra = size % 2 === 1 ? 1 : 0;
    const secondColourCount = Math.floor((wanted - oddCellExtra) / 2);
    const firstColourCount = secondColourCount + oddCellExtra;
    const colourOf = (i) => (Math.floor(i / size) + i % size) % 2;
    const cellsOfColour = (wantedColour) => random.shuffle(Array.from({ length: geometry.cellCount }, (_, i) => i).filter((i) => colourOf(i) === wantedColour));
    for (const i of cellsOfColour(0).slice(0, firstColourCount)) blocked[i] = 1;
    for (const i of cellsOfColour(1).slice(0, secondColourCount)) blocked[i] = 1;
    for (let i = 0; i < geometry.cellCount; i++) {
      if (blocked[i]) continue;
      let openNeighbours = 0;
      for (const edge of geometry.edgesAround[i]) {
        const other = geometry.firstCellOf[edge] === i ? geometry.secondCellOf[edge] : geometry.firstCellOf[edge];
        if (!blocked[other]) openNeighbours++;
      }
      if (openNeighbours < 2) return null;
    }
    return blocked;
  }
  const hasUniqueLoop = (puzzle, solution) => {
    const search = solve(initialState(puzzle), 2, 6e4);
    const onlySolution = search.solutions[0];
    return !search.gaveUp && search.solutions.length === 1 && !!onlySolution && onlySolution.every((value, i) => value === solution[i]);
  };
  function buildPuzzle(difficulty, seed, random) {
    const size = SIZES[difficulty];
    const geometry = boardGeometry(size);
    const tier = TIERS[difficulty];
    const blocked = chooseBlocked(random, size, tier);
    if (!blocked) {
      attemptStats.badBlocks++;
      return null;
    }
    const unwalled = { n: size, blocked, walls: new Array(geometry.edgeCount).fill(0) };
    const loopSearch = solve(initialState(unwalled), 1, 4e3, random);
    const solution = loopSearch.solutions[0];
    if (!solution) {
      attemptStats.noCycle++;
      return null;
    }
    const walls = new Array(geometry.edgeCount).fill(0);
    const candidates = [];
    for (let edge = 0; edge < geometry.edgeCount; edge++) {
      if (blocked[geometry.firstCellOf[edge]] || blocked[geometry.secondCellOf[edge]] || solution[edge] === 1) continue;
      walls[edge] = 1;
      candidates.push(edge);
    }
    const shape = { n: size, blocked, walls };
    random.shuffle(candidates);
    for (const edge of candidates) {
      walls[edge] = 0;
      if (!grade(shape, tier.removeWith).solved) walls[edge] = 1;
    }
    const wallCount = () => walls.reduce((total, wall) => total + wall, 0);
    for (const edge of candidates) {
      if (wallCount() >= size) break;
      walls[edge] = 1;
    }
    const result = grade(shape, 3);
    if (!result.solved) {
      attemptStats.ungraded++;
      return null;
    }
    attemptStats[`stage${result.stage}`]++;
    if (!tier.needs(result)) {
      attemptStats.wrongTier++;
      return null;
    }
    if (!hasUniqueLoop(shape, solution)) {
      attemptStats.notUnique++;
      return null;
    }
    attemptStats.ok++;
    return { v: 1, seed, difficulty, variant: "classic", n: size, blocked, walls, solution, score: result.score };
  }
  function generateLoopyPuzzle(difficulty, seed, _variant = "classic") {
    const seedRandom = new SeededRandom(mixSeed("loopy", GENERATOR_VERSION, difficulty, seed));
    for (let attempt = 0; attempt < 400; attempt++) {
      const puzzle = buildPuzzle(difficulty, seed, seedRandom.fork());
      if (puzzle) return puzzle;
    }
    throw new Error(`Loopy River: could not make a ${difficulty} puzzle for seed ${seed}`);
  }
  serveGenerator(generateLoopyPuzzle);
})();
