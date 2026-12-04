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
  function ruleConnect(state, emit) {
    const atomCount = state.puzzle.atoms.length;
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
      if (ra !== rb) parent[rb] = ra;
    };
    const canBridge = [];
    for (let c = 0; c < state.domains.length; c++) {
      const domain = state.domains[c];
      if ((domain & 6) === 0) continue;
      canBridge.push(c);
      const corridor = state.puzzle.corridors[c];
      unite(corridor.a, corridor.b);
    }
    const root0 = find(0);
    for (let atom = 1; atom < atomCount; atom++) {
      if (find(atom) !== root0) {
        state.failure = { rule: "connect", cells: [atom] };
        return true;
      }
    }
    let changed = false;
    for (const c of canBridge) {
      const domain = state.domains[c];
      if ((domain & 1) === 0) continue;
      if (state.valueOf(c) !== null) continue;
      for (let i = 0; i < atomCount; i++) parent[i] = i;
      for (const other of canBridge) {
        if (other === c) continue;
        const corridor2 = state.puzzle.corridors[other];
        unite(corridor2.a, corridor2.b);
      }
      const corridor = state.puzzle.corridors[c];
      if (find(corridor.a) === find(corridor.b)) continue;
      if (narrow(state, c, domain & 6, "connect", [corridor.a, corridor.b], emit)) changed = true;
      if (state.failure) return changed;
    }
    return changed;
  }
  const STAGE_0_RULES = [ruleCross, ruleDegree, ruleForce];
  const STAGE_1_RULES = [ruleCross, ruleDegree, ruleForce, ruleConnect];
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
    easy: {
      removeWith: 0,
      needs: (result) => result.stage <= 1 && result.probes === 0,
      acceptSoft: (puzzle, result) => puzzle.atoms.length >= 5 && isSpreadOut(puzzle) && result.solved && result.stage <= 1
    },
    medium: {
      removeWith: 2,
      needs: (result) => result.stage >= 1,
      acceptSoft: (puzzle, result) => puzzle.atoms.length >= 8 && isSpreadOut(puzzle) && result.solved && result.stage >= 1
    },
    hard: {
      removeWith: 2,
      needs: (result) => result.solved && result.stage >= 1,
      acceptSoft: (puzzle, result) => puzzle.atoms.length >= ATOM_COUNTS.hard.min && isSpreadOut(puzzle) && result.solved && result.stage >= 1
    },
    expert: {
      removeWith: 3,
      needs: (result) => result.solved && (result.stage >= 2 || result.probes >= 1 || result.deepProbes >= 1),
      acceptSoft: (puzzle, result) => puzzle.atoms.length >= ATOM_COUNTS.expert.min && isSpreadOut(puzzle) && result.solved && (result.stage >= 2 || result.probes >= 1 || result.deepProbes >= 1)
    }
  };
  function isSpreadOut(puzzle) {
    if (puzzle.atoms.length < 5) return false;
    const rows = new Set(puzzle.atoms.map((atom) => cellRow(atom.cell, puzzle.n)));
    const cols = new Set(puzzle.atoms.map((atom) => cellCol(atom.cell, puzzle.n)));
    const minSpan = puzzle.difficulty === "expert" ? 4 : puzzle.difficulty === "hard" ? 4 : 3;
    return rows.size >= minSpan && cols.size >= minSpan;
  }
  function meetsCount(puzzle) {
    return puzzle.atoms.length >= ATOM_COUNTS[puzzle.difficulty].min;
  }
  function canOccupy(occupied, cell, size) {
    const row = cellRow(cell, size);
    const col = cellCol(cell, size);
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
      if (occupied.has(cellAt(r, c, size))) return false;
    }
    return true;
  }
  function placeAtoms(random, size, count, minSpan) {
    const cells = [];
    const occupied = /* @__PURE__ */ new Set();
    const rowCount = Math.min(size, Math.max(minSpan, Math.ceil(Math.sqrt(count)) + random.nextInt(2)));
    const colCount = Math.min(size, Math.max(minSpan, Math.ceil(count / rowCount) + random.nextInt(2)));
    const rowPool = [...Array(size).keys()];
    const colPool = [...Array(size).keys()];
    random.shuffle(rowPool);
    random.shuffle(colPool);
    const rows = rowPool.slice(0, rowCount).sort((a, b) => a - b);
    const cols = colPool.slice(0, colCount).sort((a, b) => a - b);
    const slots = [];
    for (const r of rows) {
      for (const c of cols) slots.push(cellAt(r, c, size));
    }
    random.shuffle(slots);
    for (const cell of slots) {
      if (cells.length >= count) break;
      if (!canOccupy(occupied, cell, size)) continue;
      cells.push(cell);
      occupied.add(cell);
    }
    if (cells.length < count) {
      const rest = [...Array(size * size).keys()];
      random.shuffle(rest);
      for (const cell of rest) {
        if (cells.length >= count) break;
        if (!canOccupy(occupied, cell, size)) continue;
        cells.push(cell);
        occupied.add(cell);
      }
    }
    if (cells.length < count) return null;
    const usedRows = new Set(cells.map((cell) => cellRow(cell, size)));
    const usedCols = new Set(cells.map((cell) => cellCol(cell, size)));
    if (usedRows.size < minSpan || usedCols.size < minSpan) return null;
    return cells;
  }
  function buildBridgePlan(random, corridors, atomCount, extras, doubleChance = 0.45) {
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
    const wouldCross = (index) => {
      const corridor = corridors[index];
      for (let other = 0; other < corridors.length; other++) {
        if (bridges[other] > 0 && corridorsCross(corridor, corridors[other])) return true;
      }
      return false;
    };
    let edges = 0;
    for (const index of order) {
      if (edges >= atomCount - 1) break;
      if (wouldCross(index)) continue;
      const corridor = corridors[index];
      if (unite(corridor.a, corridor.b)) {
        bridges[index] = 1;
        edges++;
      }
    }
    if (edges < atomCount - 1) return null;
    random.shuffle(order);
    let added = 0;
    for (const index of order) {
      if (bridges[index] > 0) {
        if (random.chance(doubleChance)) bridges[index] = 2;
        continue;
      }
      if (added >= extras) continue;
      if (!random.chance(0.6)) continue;
      if (wouldCross(index)) continue;
      bridges[index] = random.chance(Math.max(0.45, doubleChance)) ? 2 : 1;
      added++;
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
  function isUnique(puzzle) {
    const unique = solvePuzzle(puzzle, 2);
    return !unique.gaveUp && unique.solutions.length === 1 && unique.solutions[0].every((value, i) => value === puzzle.solution[i]);
  }
  function tryBuild(difficulty, seed, random) {
    const size = SIZES[difficulty];
    const range = ATOM_COUNTS[difficulty];
    const count = range.min + random.nextInt(range.max - range.min + 1);
    const minSpan = difficulty === "easy" || difficulty === "medium" ? 3 : 4;
    const cells = placeAtoms(random, size, count, minSpan);
    if (!cells) {
      return null;
    }
    const stubAtoms = cells.map((cell) => ({ cell, need: 1 }));
    const corridors = buildCorridors(size, stubAtoms);
    if (corridors.length < count - 1) {
      return null;
    }
    const extras = difficulty === "easy" ? 2 : difficulty === "medium" ? 4 : difficulty === "hard" ? 7 : 10;
    const doubleChance = difficulty === "expert" ? 0.7 : difficulty === "hard" ? 0.6 : 0.4;
    const bridges = buildBridgePlan(random, corridors, count, extras, doubleChance);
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
    if (!isSpreadOut(draft) || !meetsCount(draft)) {
      return null;
    }
    if (!isUnique(draft)) {
      return null;
    }
    const tier = TIERS[difficulty];
    const result = grade(draft, 3);
    draft.score = result.score || 1;
    if (result.solved && tier.needs(result) || tier.acceptSoft(draft, result)) {
      return draft;
    }
    if (difficulty === "hard" || difficulty === "expert") {
      const hardened = hardenPuzzle(draft, random.fork(), tier);
      if (hardened) {
        return hardened;
      }
    }
    return null;
  }
  function hardenPuzzle(puzzle, random, tier) {
    const bridges = puzzle.solution.slice();
    const open = bridges.map((value, index) => value === 0 ? index : -1).filter((index) => index >= 0);
    random.shuffle(open);
    let current = puzzle;
    for (const index of open) {
      for (const value of [1, 2]) {
        const trialBridges = bridges.slice();
        trialBridges[index] = value;
        const corridor = puzzle.corridors[index];
        let crosses = false;
        for (let other = 0; other < puzzle.corridors.length; other++) {
          if (trialBridges[other] > 0 && other !== index && corridorsCross(corridor, puzzle.corridors[other])) {
            crosses = true;
            break;
          }
        }
        if (crosses) continue;
        const trial = puzzleFromPlan(puzzle.n, puzzle.atoms.map((atom) => atom.cell), puzzle.corridors, trialBridges, puzzle.difficulty, puzzle.seed, 0);
        if (!satisfiesRules(trial, trialBridges)) continue;
        if (trial.atoms.some((atom) => atom.need < 1 || atom.need > 8)) continue;
        if (!isUnique(trial)) continue;
        const result = grade(trial, 3);
        trial.score = result.score;
        if (tier.needs(result) || tier.acceptSoft(trial, result)) return trial;
        if (result.score > current.score) {
          current = trial;
          bridges[index] = value;
        }
        break;
      }
    }
    const finalGrade = grade(current, 3);
    return tier.needs(finalGrade) || tier.acceptSoft(current, finalGrade) ? current : null;
  }
  function considerCandidate(difficulty, seed, cells, random, best) {
    const tier = TIERS[difficulty];
    const size = SIZES[difficulty];
    if (cells.length < ATOM_COUNTS[difficulty].min) return null;
    const stub = cells.map((cell) => ({ cell, need: 1 }));
    const corridors = buildCorridors(size, stub);
    const extras = Math.max(5, Math.floor(cells.length / 2));
    const doubleChance = difficulty === "expert" ? 0.75 : difficulty === "hard" ? 0.65 : 0.45;
    const bridges = buildBridgePlan(random, corridors, cells.length, extras, doubleChance);
    if (!bridges) return null;
    const puzzle = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
    if (!satisfiesRules(puzzle, bridges)) return null;
    if (puzzle.atoms.some((atom) => atom.need < 1 || atom.need > 8)) return null;
    if (!isSpreadOut(puzzle) || !meetsCount(puzzle) || !isUnique(puzzle)) return null;
    const result = grade(puzzle, 3);
    puzzle.score = result.score;
    if (tier.needs(result) || tier.acceptSoft(puzzle, result)) return puzzle;
    if (!best.puzzle || puzzle.score > best.puzzle.score) best.puzzle = puzzle;
    return null;
  }
  function latticeFallback(difficulty, seed, random) {
    const size = SIZES[difficulty];
    const range = ATOM_COUNTS[difficulty];
    const wantRows = difficulty === "hard" ? 4 : difficulty === "expert" ? 5 : 3;
    const wantCols = difficulty === "hard" ? 4 : difficulty === "expert" ? 5 : 4;
    const best = { puzzle: null };
    for (let attempt = 0; attempt < 220; attempt++) {
      const cells2 = [];
      const rowStep = Math.max(2, Math.floor((size - 1) / Math.max(2, wantRows - 1)));
      const colStep = Math.max(2, Math.floor((size - 1) / Math.max(2, wantCols - 1)));
      const rowStart = random.nextInt(Math.max(1, Math.min(2, size - 1)));
      const colStart = random.nextInt(Math.max(1, Math.min(2, size - 1)));
      for (let r = rowStart; r < size; r += rowStep) {
        for (let c = colStart; c < size; c += colStep) {
          if (random.chance(0.08)) continue;
          cells2.push(cellAt(r, c, size));
        }
      }
      random.shuffle(cells2);
      if (cells2.length < range.min) continue;
      const trimmed = cells2.slice(0, Math.min(cells2.length, range.max));
      const rows = new Set(trimmed.map((cell) => cellRow(cell, size)));
      const cols = new Set(trimmed.map((cell) => cellCol(cell, size)));
      if (rows.size < 3 || cols.size < 3) continue;
      const hit = considerCandidate(difficulty, seed, trimmed, random.fork(), best);
      if (hit) return hit;
    }
    const baseCells = [];
    const gridRows = difficulty === "expert" ? 4 : difficulty === "hard" ? 4 : 3;
    const gridCols = difficulty === "expert" ? 5 : difficulty === "hard" ? 4 : 3;
    const rowGap = Math.max(2, Math.floor((size - 1) / (gridRows - 1)));
    const colGap = Math.max(2, Math.floor((size - 1) / (gridCols - 1)));
    for (let r = 1; r < size && baseCells.length < range.max; r += rowGap) {
      for (let c = 1; c < size && baseCells.length < range.max; c += colGap) {
        baseCells.push(cellAt(r, c, size));
      }
    }
    const occupied = new Set(baseCells);
    const open = [...Array(size * size).keys()];
    random.shuffle(open);
    for (const cell of open) {
      if (baseCells.length >= range.min) break;
      if (occupied.has(cell)) continue;
      const row = cellRow(cell, size);
      const col = cellCol(cell, size);
      const blocked = [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0]
      ].some(([dr, dc]) => occupied.has(cellAt(row + dr, col + dc, size)));
      if (blocked) continue;
      baseCells.push(cell);
      occupied.add(cell);
    }
    for (let attempt = 0; attempt < 160; attempt++) {
      const hit = considerCandidate(difficulty, seed, baseCells.slice(), random.fork(), best);
      if (hit) return hit;
    }
    const minSpan = difficulty === "easy" || difficulty === "medium" ? 3 : 4;
    for (let attempt = 0; attempt < 200; attempt++) {
      const count = range.min + random.nextInt(range.max - range.min + 1);
      const cells2 = placeAtoms(random.fork(), size, count, minSpan);
      if (!cells2) continue;
      const hit = considerCandidate(difficulty, seed, cells2, random.fork(), best);
      if (hit) return hit;
    }
    for (let attempt = 0; attempt < 800; attempt++) {
      const count = range.min + random.nextInt(range.max - range.min + 1);
      const cells2 = placeAtoms(random.fork(), size, count, minSpan);
      if (!cells2) continue;
      const draftHit = considerCandidate(difficulty, seed, cells2, random.fork(), best);
      if (draftHit) return draftHit;
      if (best.puzzle) {
        const hardened = hardenPuzzle(best.puzzle, random.fork(), TIERS[difficulty]);
        if (hardened) return hardened;
      }
    }
    if (best.puzzle && isUnique(best.puzzle)) {
      const hardened = hardenPuzzle(best.puzzle, random.fork(), TIERS[difficulty]);
      if (hardened) return hardened;
      const result = grade(best.puzzle, 3);
      if (TIERS[difficulty].acceptSoft(best.puzzle, result) || TIERS[difficulty].needs(result)) return best.puzzle;
    }
    for (let attempt = 0; attempt < 2e3; attempt++) {
      const count = range.min + random.nextInt(range.max - range.min + 1);
      const cells2 = placeAtoms(random.fork(), size, count, minSpan);
      if (!cells2) continue;
      const hit = considerCandidate(difficulty, seed, cells2, random.fork(), best);
      if (hit) return hit;
      if (best.puzzle && isUnique(best.puzzle)) {
        const hardened = hardenPuzzle(best.puzzle, random.fork(), TIERS[difficulty]);
        if (hardened) return hardened;
      }
    }
    if (best.puzzle && isUnique(best.puzzle) && meetsCount(best.puzzle) && isSpreadOut(best.puzzle)) {
      return best.puzzle;
    }
    const cells = baseCells.slice(0, Math.max(range.min, Math.min(baseCells.length, range.max)));
    const stub = cells.map((cell) => ({ cell, need: 1 }));
    const corridors = buildCorridors(size, stub);
    let bridges = buildBridgePlan(random, corridors, cells.length, 0, 0);
    if (!bridges) {
      bridges = new Array(corridors.length).fill(0);
      const parent = Array.from({ length: cells.length }, (_, i) => i);
      const find = (x) => {
        while (parent[x] !== x) {
          parent[x] = parent[parent[x]];
          x = parent[x];
        }
        return x;
      };
      for (let i = 0; i < corridors.length; i++) {
        const corridor = corridors[i];
        const ra = find(corridor.a);
        const rb = find(corridor.b);
        if (ra === rb) continue;
        parent[rb] = ra;
        bridges[i] = 1;
      }
    }
    bridges = bridges.map((value) => value > 0 ? 1 : 0);
    let puzzle = puzzleFromPlan(size, cells, corridors, bridges, difficulty, seed, 0);
    if (isUnique(puzzle) && satisfiesRules(puzzle, bridges)) {
      const hardened = hardenPuzzle(puzzle, random.fork(), TIERS[difficulty]);
      if (hardened) return hardened;
      puzzle.score = grade(puzzle, 3).score;
      return puzzle;
    }
    if (best.puzzle && isUnique(best.puzzle)) return best.puzzle;
    puzzle.score = grade(puzzle, 3).score;
    return puzzle;
  }
  function generateAtomsPuzzle(difficulty, seed, _variant = "classic") {
    const root = new SeededRandom(mixSeed("atoms", "v4", difficulty, seed));
    const tier = TIERS[difficulty];
    let soft = null;
    const attempts = difficulty === "expert" ? 700 : difficulty === "hard" ? 550 : 280;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const puzzle = tryBuild(difficulty, seed, root.fork());
      if (!puzzle) continue;
      const result = grade(puzzle, 3);
      if (result.solved && tier.needs(result)) return puzzle;
      if (tier.acceptSoft(puzzle, result)) soft = soft ?? puzzle;
      if (difficulty === "easy" || difficulty === "medium") return puzzle;
    }
    if (soft && meetsCount(soft) && isSpreadOut(soft) && isUnique(soft)) {
      const result = grade(soft, 3);
      if (tier.acceptSoft(soft, result) || tier.needs(result)) return soft;
    }
    return latticeFallback(difficulty, seed, root.fork());
  }
  serveGenerator(generateAtomsPuzzle);
})();
