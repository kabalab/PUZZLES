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
  const cellRow = (cell, size) => Math.floor(cell / size);
  const cellCol = (cell, size) => cell % size;
  const cellAt = (row, col, size) => row * size + col;
  function buildCorridors(size, atoms) {
    const atomAt = /* @__PURE__ */ new Map();
    atoms.forEach((atom, index) => atomAt.set(atom.cell, index));
    const corridors = [];
    for (let i = 0; i < atoms.length; i++) {
      for (let j = i + 1; j < atoms.length; j++) {
        const a = atoms[i];
        const b = atoms[j];
        const ra = cellRow(a.cell, size);
        const ca = cellCol(a.cell, size);
        const rb = cellRow(b.cell, size);
        const cb = cellCol(b.cell, size);
        if (ra === rb) {
          const row = ra;
          const c0 = Math.min(ca, cb);
          const c1 = Math.max(ca, cb);
          if (c1 - c0 < 2) continue;
          let clear = true;
          const path = [];
          for (let c = c0 + 1; c < c1; c++) {
            const cell = cellAt(row, c, size);
            if (atomAt.has(cell)) {
              clear = false;
              break;
            }
            path.push(cell);
          }
          if (clear) corridors.push({ a: i, b: j, dir: "h", path });
        } else if (ca === cb) {
          const col = ca;
          const r0 = Math.min(ra, rb);
          const r1 = Math.max(ra, rb);
          if (r1 - r0 < 2) continue;
          let clear = true;
          const path = [];
          for (let r = r0 + 1; r < r1; r++) {
            const cell = cellAt(r, col, size);
            if (atomAt.has(cell)) {
              clear = false;
              break;
            }
            path.push(cell);
          }
          if (clear) corridors.push({ a: i, b: j, dir: "v", path });
        }
      }
    }
    return corridors;
  }
  function corridorsCross(first, second) {
    if (first.dir === second.dir) return false;
    const horizontal = first.dir === "h" ? first : second;
    const vertical = first.dir === "v" ? first : second;
    const pathSet = new Set(horizontal.path);
    return vertical.path.some((cell) => pathSet.has(cell));
  }
  function crossingTable(corridors) {
    const table = corridors.map(() => []);
    for (let i = 0; i < corridors.length; i++) {
      for (let j = i + 1; j < corridors.length; j++) {
        if (corridorsCross(corridors[i], corridors[j])) {
          table[i].push(j);
          table[j].push(i);
        }
      }
    }
    return table;
  }
  function incidentTable(atomCount, corridors) {
    const table = Array.from({ length: atomCount }, () => []);
    corridors.forEach((corridor, index) => {
      table[corridor.a].push(index);
      table[corridor.b].push(index);
    });
    return table;
  }
  const ANY_BRIDGES = 7;
  class State {
    constructor(puzzle, domains) {
      __publicField(this, "puzzle");
      __publicField(this, "domains");
      __publicField(this, "failure", null);
      __publicField(this, "crossings");
      __publicField(this, "incidents");
      this.puzzle = puzzle;
      this.domains = domains;
      this.crossings = crossingTable(puzzle.corridors);
      this.incidents = incidentTable(puzzle.atoms.length, puzzle.corridors);
    }
    clone() {
      return new State(this.puzzle, this.domains.slice());
    }
    get complete() {
      for (let i = 0; i < this.domains.length; i++) {
        const domain = this.domains[i];
        if (domain !== 1 && domain !== 2 && domain !== 4) return false;
      }
      return true;
    }
    valueOf(corridor) {
      const domain = this.domains[corridor];
      if (domain === 1) return 0;
      if (domain === 2) return 1;
      if (domain === 4) return 2;
      return null;
    }
    undecided() {
      const out = [];
      for (let i = 0; i < this.domains.length; i++) if (this.valueOf(i) === null) out.push(i);
      return out;
    }
  }
  function initialState(puzzle) {
    return new State(puzzle, new Uint8Array(puzzle.corridors.length).fill(ANY_BRIDGES));
  }
  function domainMin(domain) {
    if (domain & 1) return 0;
    if (domain & 2) return 1;
    if (domain & 4) return 2;
    return 3;
  }
  function domainMax(domain) {
    if (domain & 4) return 2;
    if (domain & 2) return 1;
    if (domain & 1) return 0;
    return -1;
  }
  function narrow(state, corridor, allowed, rule, reasonAtoms, emit, detail) {
    const oldDomain = state.domains[corridor];
    const newDomain = oldDomain & allowed;
    if (newDomain === oldDomain) return false;
    if (newDomain === 0) {
      state.failure = { rule, cells: [corridor, ...reasonAtoms] };
      return true;
    }
    state.domains[corridor] = newDomain;
    emit?.({ corridor, domain: newDomain, rule, reasonAtoms, detail });
    return true;
  }
  function ruleCross(state, emit) {
    let changed = false;
    for (let c = 0; c < state.domains.length; c++) {
      const domain = state.domains[c];
      const mustBridge = (domain & 1) === 0 && domain !== 0;
      if (!mustBridge) continue;
      for (const other of state.crossings[c]) {
        if (narrow(state, other, 1, "cross", [state.puzzle.corridors[c].a, state.puzzle.corridors[c].b], emit, c)) changed = true;
        if (state.failure) return changed;
      }
    }
    return changed;
  }
  function ruleDegree(state, emit) {
    let changed = false;
    const { puzzle } = state;
    for (let atom = 0; atom < puzzle.atoms.length; atom++) {
      const need = puzzle.atoms[atom].need;
      const incidents = state.incidents[atom];
      let minSum = 0;
      let maxSum = 0;
      for (const c of incidents) {
        minSum += domainMin(state.domains[c]);
        maxSum += domainMax(state.domains[c]);
      }
      if (minSum > need || maxSum < need) {
        state.failure = { rule: "degree", cells: [atom] };
        return true;
      }
      for (const c of incidents) {
        const domain = state.domains[c];
        const othersMin = minSum - domainMin(domain);
        const othersMax = maxSum - domainMax(domain);
        let allowed = 0;
        for (const value of [0, 1, 2]) {
          if ((domain >> value & 1) === 0) continue;
          const totalMin = othersMin + value;
          const totalMax = othersMax + value;
          if (totalMin <= need && totalMax >= need) allowed |= 1 << value;
        }
        if (narrow(state, c, allowed, "degree", [atom], emit, need)) changed = true;
        if (state.failure) return changed;
      }
    }
    return changed;
  }
  function ruleForce(state, emit) {
    let changed = false;
    const { puzzle } = state;
    for (let atom = 0; atom < puzzle.atoms.length; atom++) {
      const need = puzzle.atoms[atom].need;
      const incidents = state.incidents[atom];
      let minSum = 0;
      let maxSum = 0;
      for (const c of incidents) {
        minSum += domainMin(state.domains[c]);
        maxSum += domainMax(state.domains[c]);
      }
      if (maxSum === need) {
        for (const c of incidents) {
          const max = domainMax(state.domains[c]);
          if (narrow(state, c, 1 << max, "force", [atom], emit, need)) changed = true;
          if (state.failure) return changed;
        }
      }
      if (minSum === need) {
        for (const c of incidents) {
          const min = domainMin(state.domains[c]);
          if (narrow(state, c, 1 << min, "force", [atom], emit, need)) changed = true;
          if (state.failure) return changed;
        }
      }
    }
    return changed;
  }
  const STAGE_0_RULES = [ruleCross, ruleDegree, ruleForce];
  const STAGE_1_RULES = STAGE_0_RULES;
  function propagate(state, rules = STAGE_1_RULES) {
    for (let guard = 0; guard < 400; guard++) {
      let changed = false;
      for (const rule of rules) {
        if (rule(state, null)) changed = true;
        if (state.failure) return false;
      }
      if (!changed) return true;
    }
    return !state.failure;
  }
  function degreeOf(puzzle, bridges, atomIndex) {
    let degree = 0;
    for (let c = 0; c < puzzle.corridors.length; c++) {
      const corridor = puzzle.corridors[c];
      if (corridor.a === atomIndex || corridor.b === atomIndex) degree += bridges[c];
    }
    return degree;
  }
  function isConnected(puzzle, bridges) {
    const atomCount = puzzle.atoms.length;
    if (atomCount <= 1) return true;
    const seen = new Uint8Array(atomCount);
    const stack = [0];
    seen[0] = 1;
    let found = 1;
    while (stack.length > 0) {
      const atom = stack.pop();
      for (let c = 0; c < puzzle.corridors.length; c++) {
        if (bridges[c] <= 0) continue;
        const corridor = puzzle.corridors[c];
        const other = corridor.a === atom ? corridor.b : corridor.b === atom ? corridor.a : -1;
        if (other < 0 || seen[other]) continue;
        seen[other] = 1;
        found++;
        stack.push(other);
      }
    }
    return found === atomCount;
  }
  function satisfiesRules(puzzle, bridges) {
    if (bridges.length !== puzzle.corridors.length) return false;
    for (let c = 0; c < bridges.length; c++) {
      const value = bridges[c];
      if (value < 0 || value > 2) return false;
    }
    const crossings = crossingTable(puzzle.corridors);
    for (let c = 0; c < bridges.length; c++) {
      if (bridges[c] <= 0) continue;
      for (const other of crossings[c]) if (bridges[other] > 0) return false;
    }
    for (let a = 0; a < puzzle.atoms.length; a++) {
      if (degreeOf(puzzle, bridges, a) !== puzzle.atoms[a].need) return false;
    }
    return isConnected(puzzle, bridges);
  }
  function materialize$1(state) {
    const bridges = [];
    for (let i = 0; i < state.domains.length; i++) bridges.push(state.valueOf(i) ?? 0);
    return bridges;
  }
  function solve(start, puzzle, limit = 2, rules = STAGE_1_RULES, maxNodes = 1e5) {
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
      const open = state.undecided();
      if (open.length === 0) {
        const bridges = materialize$1(state);
        if (satisfiesRules(puzzle, bridges)) solutions.push(bridges);
        return;
      }
      let best = open[0];
      let bestCount = 4;
      for (const c of open) {
        const domain2 = state.domains[c];
        const count = (domain2 & 1) + (domain2 >> 1 & 1) + (domain2 >> 2 & 1);
        if (count < bestCount) {
          bestCount = count;
          best = c;
        }
      }
      const domain = state.domains[best];
      for (const value of [0, 1, 2]) {
        if ((domain >> value & 1) === 0) continue;
        const child = state.clone();
        child.domains[best] = 1 << value;
        search(child);
        if (solutions.length >= limit || gaveUp) return;
      }
    };
    search(start.clone());
    return { solutions, nodes, gaveUp };
  }
  function solvePuzzle(puzzle, limit = 2) {
    return solve(initialState(puzzle), puzzle, limit);
  }
  function materialize(state) {
    return Array.from(state.domains, (_, i) => state.valueOf(i) ?? -1);
  }
  function probeSweep(state, check) {
    let found = 0;
    for (const corridor of state.undecided()) {
      const domain = state.domains[corridor];
      for (const value of [0, 1, 2]) {
        if ((domain >> value & 1) === 0) continue;
        const trial = state.clone();
        trial.domains[corridor] = 1 << value;
        if (!check(trial)) {
          state.domains[corridor] = domain & ~(1 << value);
          found++;
          break;
        }
      }
    }
    return found;
  }
  const passesStage1 = (trial) => propagate(trial, STAGE_1_RULES);
  function grade(puzzle, maxStage = 3) {
    const state = initialState(puzzle);
    const result = { solved: false, stage: 0, probes: 0, deepProbes: 0, score: 0 };
    if (!propagate(state, STAGE_0_RULES)) return finish(result, state, puzzle);
    for (let guard = 0; guard < 200 && !state.complete; guard++) {
      if (maxStage >= 1) {
        const before = state.domains.slice();
        if (!propagate(state, STAGE_1_RULES)) return finish(result, state, puzzle);
        if (!same(before, state.domains)) {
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
        materialize(state);
        const open = state.undecided();
        if (open.length === 0) break;
        const search = solve(state, puzzle, 2);
        if (!search.gaveUp && search.solutions.length === 1) {
          result.deepProbes += open.length;
          result.stage = 3;
          const sol = search.solutions[0];
          for (let i = 0; i < state.domains.length; i++) state.domains[i] = 1 << sol[i];
          break;
        }
      }
      break;
    }
    return finish(result, state, puzzle);
  }
  function same(a, b) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function finish(result, state, puzzle) {
    if (!state.failure && state.complete) {
      const bridges = materialize(state);
      result.solved = bridges.every((v) => v >= 0) && satisfiesRules(puzzle, bridges);
    }
    result.score = result.stage * 1e3 + result.probes * 40 + result.deepProbes * 80 + puzzle.atoms.length * 5;
    return result;
  }
  const SIZES = { easy: 6, medium: 8, hard: 10, expert: 12 };
  const ATOM_COUNTS = {
    easy: { min: 5, max: 7 },
    medium: { min: 8, max: 11 },
    hard: { min: 12, max: 16 },
    expert: { min: 16, max: 22 }
  };
  const TIERS = {
    easy: { removeWith: 0, needs: (result) => result.stage <= 1 && result.probes === 0 },
    medium: { removeWith: 2, needs: (result) => result.stage >= 1 && result.probes <= 20 },
    hard: { removeWith: 2, needs: (result) => result.stage >= 2 && result.probes >= 4 && result.probes < 50 },
    expert: { removeWith: 3, needs: (result) => result.stage >= 2 && result.probes + result.deepProbes >= 20 }
  };
  function placeAtoms(random, size, count) {
    const cells = [];
    const occupied = /* @__PURE__ */ new Set();
    const candidates = [...Array(size * size).keys()];
    random.shuffle(candidates);
    for (const cell of candidates) {
      if (cells.length >= count) break;
      const row = cellRow(cell, size);
      const col = cellCol(cell, size);
      let ok = true;
      for (const [dr, dc] of [
        [0, 0],
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0]
      ]) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        if (occupied.has(cellAt(r, c, size))) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      cells.push(cell);
      occupied.add(cell);
    }
    return cells.length >= count ? cells : null;
  }
  function buildBridgePlan(random, corridors, atomCount) {
    if (corridors.length === 0) return null;
    const bridges = new Array(corridors.length).fill(0);
    const order = [...Array(corridors.length).keys()];
    random.shuffle(order);
    const parent = Array.from({ length: atomCount }, (_, i) => i);
    const find = (x) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const unite = (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra === rb) return false;
      parent[rb] = ra;
      return true;
    };
    let edges = 0;
    for (const index of order) {
      if (edges >= atomCount - 1) break;
      const corridor = corridors[index];
      let crosses = false;
      for (let other = 0; other < corridors.length; other++) {
        if (bridges[other] > 0 && corridorsCross(corridor, corridors[other])) {
          crosses = true;
          break;
        }
      }
      if (crosses) continue;
      if (unite(corridor.a, corridor.b)) {
        bridges[index] = 1;
        edges++;
      }
    }
    if (edges < atomCount - 1) return null;
    random.shuffle(order);
    for (const index of order) {
      if (bridges[index] > 0) {
        if (random.chance(0.25)) bridges[index] = 2;
        continue;
      }
      if (!random.chance(0.2)) continue;
      const corridor = corridors[index];
      let crosses = false;
      for (let other = 0; other < corridors.length; other++) {
        if (bridges[other] > 0 && corridorsCross(corridor, corridors[other])) {
          crosses = true;
          break;
        }
      }
      if (crosses) continue;
      bridges[index] = random.chance(0.3) ? 2 : 1;
    }
    return bridges;
  }
  function puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, score) {
    const atoms = cells.map((cell, index) => {
      let need = 0;
      corridors.forEach((corridor, c) => {
        if (corridor.a === index || corridor.b === index) need += bridges[c];
      });
      return { cell, need };
    });
    return {
      v: 1,
      n: size,
      seed,
      difficulty,
      variant: "classic",
      atoms,
      corridors,
      solution: bridges.slice(),
      score
    };
  }
  function buildPuzzle(difficulty, seed, random) {
    const size = SIZES[difficulty];
    const range = ATOM_COUNTS[difficulty];
    const count = range.min + random.nextInt(range.max - range.min + 1);
    const cells = placeAtoms(random, size, count);
    if (!cells) {
      return null;
    }
    const stubAtoms = cells.map((cell) => ({ cell, need: 1 }));
    const corridors = buildCorridors(size, stubAtoms);
    if (corridors.length < count - 1) {
      return null;
    }
    const bridges = buildBridgePlan(random, corridors, count);
    if (!bridges) {
      return null;
    }
    const draft = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
    if (!satisfiesRules(draft, bridges)) {
      return null;
    }
    if (draft.atoms.some((atom) => atom.need < 1 || atom.need > 8)) {
      return null;
    }
    const unique = solvePuzzle(draft, 2);
    if (unique.gaveUp || unique.solutions.length !== 1) {
      return null;
    }
    const tier = TIERS[difficulty];
    const result = grade(draft, 3);
    if (!result.solved) {
      if (difficulty === "easy" || difficulty === "medium") {
        draft.score = result.score || unique.nodes;
        return draft;
      }
      return null;
    }
    if (!tier.needs(result) && difficulty !== "easy") {
      if (difficulty === "medium" && result.solved) {
        draft.score = result.score;
        return draft;
      }
      return null;
    }
    draft.score = result.score;
    return draft;
  }
  function generateAtomsPuzzle(difficulty, seed, _variant = "classic") {
    const root = new SeededRandom(mixSeed("atoms", difficulty, seed));
    for (let attempt = 0; attempt < 200; attempt++) {
      const puzzle = buildPuzzle(difficulty, seed, root.fork());
      if (puzzle) return puzzle;
    }
    const size = SIZES[difficulty];
    const inset = Math.max(1, Math.floor(size / 5));
    const far = size - 1 - inset;
    const cells = [cellAt(inset, inset, size), cellAt(inset, far, size), cellAt(far, inset, size), cellAt(far, far, size)];
    const stub = cells.map((cell) => ({ cell, need: 1 }));
    const corridors = buildCorridors(size, stub);
    const wanted = /* @__PURE__ */ new Set(["0-1", "0-2", "1-3", "2-3"]);
    const bridges = corridors.map((corridor) => {
      const key = `${Math.min(corridor.a, corridor.b)}-${Math.max(corridor.a, corridor.b)}`;
      return wanted.has(key) ? 1 : 0;
    });
    return puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
  }
  serveGenerator(generateAtomsPuzzle);
})();
