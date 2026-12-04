var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { i as isDifficulty, m as mountGame } from "./mountGame-BRI_D8mQ.js";
import { v as mixSeed, i as isPlainObject, a as isIntegerInRange, g as registerThemeExtension, u as siteTheme, h as createElement, t as applyTheme } from "./index-D7la0eM6.js";
import { S as SeededRandom, h as hapticTap, d as createPickerRow, g as createToggleRow } from "./tutorialScreen-B7sZOZIt.js";
const cellRow = (cell, size) => Math.floor(cell / size);
const cellCol = (cell, size) => cell % size;
const cellAt = (row, col, size) => row * size + col;
const atomName = (atomIndex) => `atom ${atomIndex + 1}`;
const cellName = (cell, size) => `row ${cellRow(cell, size) + 1}, column ${cellCol(cell, size) + 1}`;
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
const SIZES = { easy: 6, medium: 8, hard: 10, expert: 12 };
const ATOM_COUNTS = {
  easy: { min: 5, max: 7 },
  medium: { min: 8, max: 11 },
  hard: { min: 12, max: 16 },
  expert: { min: 16, max: 22 }
};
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
function stateFromBoard(puzzle, bridges) {
  const domains = new Uint8Array(puzzle.corridors.length);
  for (let i = 0; i < domains.length; i++) {
    const value = bridges[i];
    domains[i] = value > 0 ? 1 << value : ANY_BRIDGES;
  }
  return new State(puzzle, domains);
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
const isSolved = (puzzle, board) => satisfiesRules(puzzle, board.bridges);
function corridorHintId$1(puzzle, corridor) {
  return puzzle.atoms.length + corridor;
}
function findConflicts(puzzle, board) {
  const bad = /* @__PURE__ */ new Set();
  const crossings = crossingTable(puzzle.corridors);
  for (let c = 0; c < board.bridges.length; c++) {
    if (board.bridges[c] <= 0) continue;
    for (const other of crossings[c]) {
      if (board.bridges[other] > 0) {
        bad.add(corridorHintId$1(puzzle, c));
        bad.add(corridorHintId$1(puzzle, other));
      }
    }
  }
  for (let a = 0; a < puzzle.atoms.length; a++) {
    if (degreeOf(puzzle, board.bridges, a) > puzzle.atoms[a].need) bad.add(a);
  }
  return Array.from(bad).sort((x, y) => x - y);
}
function findWrongCells(puzzle, board) {
  const wrong = [];
  for (let c = 0; c < board.bridges.length; c++) {
    const value = board.bridges[c];
    if (value !== 0 && value !== puzzle.solution[c]) wrong.push(corridorHintId$1(puzzle, c));
  }
  return wrong;
}
function hasProgress(_puzzle, board) {
  return board.bridges.some((value) => value !== 0);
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
function settledValue(domain) {
  if (domain === 1) return 0;
  if (domain === 2) return 1;
  if (domain === 4) return 2;
  return null;
}
function deductionsBy(rule, state, board) {
  const deductions = [];
  const fresh = state.clone();
  rule(fresh, (change) => {
    const value = settledValue(change.domain);
    if (value === null) return;
    if (board.bridges[change.corridor] === value) return;
    if (board.bridges[change.corridor] > 0 && value === 0) return;
    deductions.push({ corridor: change.corridor, value, change });
  });
  deductions.sort((a, b) => a.corridor - b.corridor);
  return deductions;
}
function explain(puzzle, deduction) {
  const corridor = puzzle.corridors[deduction.corridor];
  const from = atomName(corridor.a);
  const to = atomName(corridor.b);
  switch (deduction.change.rule) {
    case "cross":
      return `Bridges may not cross. A bridge is required on another path that crosses the link between ${from} and ${to}, so that link must stay empty.`;
    case "degree":
    case "force": {
      const atom = deduction.change.reasonAtoms[0];
      const label = atom !== void 0 ? `${atomName(atom)} (needs ${puzzle.atoms[atom].need})` : "an atom";
      return deduction.value === 0 ? `${label} cannot spare any more bridges on the link between ${from} and ${to}, so that link stays empty.` : `${label} forces ${deduction.value} bridge${deduction.value === 1 ? "" : "s"} between ${from} and ${to}.`;
    }
    default:
      return `Set ${deduction.value} bridge${deduction.value === 1 ? "" : "s"} between ${from} and ${to}.`;
  }
}
function atomsHint(puzzle, board) {
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: "Something already breaks a rule: a bridge crosses another, or an atom has more bridges than its number. Fix the marked parts first.",
      tone: "warn",
      targets: conflicts.slice(0, 6),
      related: conflicts.slice(6)
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    return {
      text: "A bridge does not match the solution. Clear it or change its count.",
      tone: "warn",
      targets: [wrong[0]],
      related: []
    };
  }
  const state = stateFromBoard(puzzle, board.bridges);
  for (const rule of [ruleForce, ruleDegree, ruleCross]) {
    const deductions = deductionsBy(rule, state, board);
    const useful = deductions.find((d) => d.value > 0 || board.bridges[d.corridor] === 0);
    const pick = deductions.find((d) => d.value > 0) ?? useful ?? deductions[0];
    if (pick && pick.value > 0) {
      return {
        text: explain(puzzle, pick),
        tone: "info",
        targets: [corridorHintId$1(puzzle, pick.corridor)],
        related: pick.change.reasonAtoms,
        answer: { cell: corridorHintId$1(puzzle, pick.corridor), value: "ink" }
      };
    }
  }
  for (const corridor2 of state.undecided()) {
    for (const value of [0, 1, 2]) {
      if ((state.domains[corridor2] >> value & 1) === 0) continue;
      const trial = state.clone();
      trial.domains[corridor2] = 1 << value;
      if (!propagate(trial, STAGE_1_RULES)) {
        const answer = puzzle.solution[corridor2];
        return {
          text: `If the link between ${atomName(puzzle.corridors[corridor2].a)} and ${atomName(puzzle.corridors[corridor2].b)} were ${value}, a rule would break. It must be ${answer}.`,
          tone: "info",
          targets: [corridorHintId$1(puzzle, corridor2)],
          related: trial.failure?.cells.slice(0, 4) ?? [],
          answer: { cell: corridorHintId$1(puzzle, corridor2), value: "ink" }
        };
      }
    }
  }
  const open = board.bridges.findIndex((value, i) => value !== puzzle.solution[i]);
  if (open < 0) return null;
  const corridor = puzzle.corridors[open];
  return {
    text: `Look at the link between ${atomName(corridor.a)} at ${cellName(puzzle.atoms[corridor.a].cell, puzzle.n)} and ${atomName(corridor.b)}. It needs a longer chain of thought.`,
    tone: "info",
    targets: [corridorHintId$1(puzzle, open)],
    related: [corridor.a, corridor.b]
  };
}
function atomsReveal(puzzle, board) {
  for (let c = 0; c < board.bridges.length; c++) {
    if (board.bridges[c] !== 0 && board.bridges[c] !== puzzle.solution[c]) {
      const bridges = board.bridges.slice();
      bridges[c] = puzzle.solution[c];
      return { board: { bridges }, cells: [corridorHintId$1(puzzle, c)] };
    }
  }
  for (let c = 0; c < board.bridges.length; c++) {
    if (board.bridges[c] !== puzzle.solution[c]) {
      const bridges = board.bridges.slice();
      bridges[c] = puzzle.solution[c];
      return { board: { bridges }, cells: [corridorHintId$1(puzzle, c)] };
    }
  }
  return null;
}
function parseAtoms(raw) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 40) return null;
  const atoms = [];
  for (const item of raw) {
    if (!isPlainObject(item) || !isIntegerInRange(item.cell, 0, 65535) || !isIntegerInRange(item.need, 1, 8)) return null;
    atoms.push({ cell: item.cell, need: item.need });
  }
  return atoms;
}
function parseCorridors(raw, atomCount) {
  if (!Array.isArray(raw) || raw.length > 200) return null;
  const corridors = [];
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    if (!isIntegerInRange(item.a, 0, atomCount - 1) || !isIntegerInRange(item.b, 0, atomCount - 1)) return null;
    if (item.dir !== "h" && item.dir !== "v") return null;
    if (!Array.isArray(item.path)) return null;
    for (const cell of item.path) if (!isIntegerInRange(cell, 0, 65535)) return null;
    corridors.push({ a: item.a, b: item.b, dir: item.dir, path: item.path });
  }
  return corridors;
}
function parseAtomsPuzzle(raw) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  if (!isIntegerInRange(raw.n, 4, 16) || !isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== "classic") return null;
  const atoms = parseAtoms(raw.atoms);
  const corridors = atoms ? parseCorridors(raw.corridors, atoms.length) : null;
  if (!atoms || !corridors) return null;
  if (!Array.isArray(raw.solution) || raw.solution.length !== corridors.length) return null;
  for (const value of raw.solution) if (!isIntegerInRange(value, 0, 2)) return null;
  const cells = new Set(atoms.map((atom) => atom.cell));
  if (cells.size !== atoms.length) return null;
  for (const atom of atoms) if (atom.cell >= raw.n * raw.n) return null;
  const score = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle = {
    v: 1,
    n: raw.n,
    seed: raw.seed,
    difficulty: raw.difficulty,
    variant: "classic",
    atoms,
    corridors,
    solution: raw.solution,
    score
  };
  return satisfiesRules(puzzle, puzzle.solution) ? puzzle : null;
}
function newAtomsBoard(puzzle) {
  return { bridges: new Array(puzzle.corridors.length).fill(0) };
}
function parseAtomsBoard(puzzle, raw) {
  if (!isPlainObject(raw) || !Array.isArray(raw.bridges) || raw.bridges.length !== puzzle.corridors.length) return null;
  for (const value of raw.bridges) if (!isIntegerInRange(value, 0, 2)) return null;
  return { bridges: raw.bridges };
}
const boardsEqual = (first, second) => first.bridges.length === second.bridges.length && first.bridges.every((value, i) => value === second.bridges[i]);
const atomsSolution = (puzzle) => ({ bridges: puzzle.solution.slice() });
const atomsDefinition = {
  id: "atoms",
  name: "Atoms",
  storageKey: "atoms.save.v1",
  variants: [{ id: "classic", label: "Classic" }],
  variantTitle: "Style",
  generate: (difficulty, seed, variant) => generateAtomsPuzzle(difficulty, seed, variant),
  parsePuzzle: parseAtomsPuzzle,
  newBoard: newAtomsBoard,
  parseBoard: parseAtomsBoard,
  boardsEqual,
  solution: atomsSolution,
  isSolved,
  hasProgress,
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: atomsHint,
  reveal: atomsReveal,
  sizeLabel: (puzzle) => `${puzzle.n}×${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n
};
function nextBridge(current) {
  return (current + 1) % 3;
}
const PALETTES = [
  {
    id: "cobalt",
    label: "Cobalt",
    dark: { atom: "#6EB6FF", atomInk: "#0B1C2E", bridge: "#9AD0FF", bridgeHi: "#E6F4FF" },
    light: { atom: "#2F7FD1", atomInk: "#F4F9FF", bridge: "#1A5F9E", bridgeHi: "#7EB7E8" }
  },
  {
    id: "plasma",
    label: "Plasma",
    dark: { atom: "#FF8AD4", atomInk: "#2A1020", bridge: "#FFB8E4", bridgeHi: "#FFE6F5" },
    light: { atom: "#C94A95", atomInk: "#FFF5FA", bridge: "#9A2F6E", bridgeHi: "#E890C0" }
  },
  {
    id: "ion",
    label: "Ion",
    dark: { atom: "#5EE0B5", atomInk: "#0E2A22", bridge: "#9AF0D0", bridgeHi: "#E6FFF6" },
    light: { atom: "#1F9A6F", atomInk: "#F2FFF9", bridge: "#0F6E4D", bridgeHi: "#6FCBAA" }
  },
  {
    id: "mono",
    label: "Mono",
    dark: { atom: "#D7DCE2", atomInk: "#1C1F22", bridge: "#AEB6BF", bridgeHi: "#F0F2F4" },
    light: { atom: "#3A4048", atomInk: "#F4F6F7", bridge: "#5A626C", bridgeHi: "#9AA3AD" }
  }
];
const DEFAULT_PALETTE = "cobalt";
const paletteById = (id) => PALETTES.find((palette) => palette.id === id) ?? PALETTES[0];
function atomColours(paletteId, theme = siteTheme.get()) {
  return paletteById(paletteId)[theme];
}
let activePaletteId = DEFAULT_PALETTE;
function setActivePalette(id) {
  const next = paletteById(id).id;
  if (next === activePaletteId) return false;
  activePaletteId = next;
  return true;
}
function atomVariables(theme) {
  const colours = atomColours(activePaletteId, theme);
  return {
    "--at-atom": colours.atom,
    "--at-atom-ink": colours.atomInk,
    "--at-bridge": colours.bridge,
    "--at-bridge-hi": colours.bridgeHi
  };
}
registerThemeExtension(atomVariables);
function paletteSwatch(palette) {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><circle cx="10" cy="18" r="6" fill="${colours.atom}"/><circle cx="26" cy="18" r="6" fill="${colours.atom}"/><path d="M16 18h4" stroke="${colours.bridge}" stroke-width="3" stroke-linecap="round"/></svg>`;
}
const SETTING_PALETTE = "palette";
const SETTING_DOTS = "dots";
const SVG_NS = "http://www.w3.org/2000/svg";
function svgNode(tag, attrs = {}, className) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  if (className) element.setAttribute("class", className);
  return element;
}
function createAtomsBoardView(host) {
  const svg = svgNode("svg", { class: "at-board", role: "application", "aria-label": "Atoms board", tabindex: 0 });
  const frame = createElement("div", { class: "board-frame at-frame" });
  frame.append(svg);
  const layers = {
    grid: svgNode("g"),
    hit: svgNode("g"),
    bridges: svgNode("g"),
    atoms: svgNode("g"),
    over: svgNode("g")
  };
  svg.append(layers.grid, layers.hit, layers.bridges, layers.atoms, layers.over);
  let builtFor = "";
  let size = 0;
  let current = null;
  let pointerAtom = null;
  let previousBridges = [];
  let previousFull = /* @__PURE__ */ new Set();
  const buildKey = (puzzle, dots) => `${puzzle.seed}|${puzzle.n}|${puzzle.atoms.map((a) => `${a.cell}:${a.need}`).join(",")}|${dots}`;
  const centre = (cell) => [cellCol(cell, size) + 0.5, cellRow(cell, size) + 0.5];
  function build(puzzle, dots) {
    size = puzzle.n;
    previousBridges = [];
    previousFull = /* @__PURE__ */ new Set();
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    layers.grid.replaceChildren();
    layers.hit.replaceChildren();
    if (dots) {
      for (let cell = 0; cell < size * size; cell++) {
        if (puzzle.atoms.some((atom) => atom.cell === cell)) continue;
        const [x, y] = centre(cell);
        layers.grid.append(svgNode("circle", { cx: x, cy: y, r: 0.05 }, "at-dot"));
      }
    }
    puzzle.corridors.forEach((corridor, index) => {
      const [ax, ay] = centre(puzzle.atoms[corridor.a].cell);
      const [bx, by] = centre(puzzle.atoms[corridor.b].cell);
      const hit = svgNode("line", { x1: ax, y1: ay, x2: bx, y2: by, "data-c": index }, "at-hit");
      hit.setAttribute("stroke-width", "0.45");
      hit.setAttribute("stroke", "transparent");
      layers.hit.append(hit);
    });
    builtFor = buildKey(puzzle, dots);
  }
  function paint(render) {
    const { puzzle, board } = render;
    const colours = atomColours(host.setting(SETTING_PALETTE, DEFAULT_PALETTE), siteTheme.get());
    svg.style.setProperty("--at-atom", colours.atom);
    svg.style.setProperty("--at-atom-ink", colours.atomInk);
    svg.style.setProperty("--at-bridge", colours.bridge);
    svg.style.setProperty("--at-bridge-hi", colours.bridgeHi);
    svg.classList.toggle("solved", render.solved);
    const atomOffset = puzzle.atoms.length;
    const bad = new Set(render.conflicts);
    const wrong = new Set(render.wrong);
    const targets = new Set(render.hint?.targets ?? []);
    const related = new Set(render.hint?.related ?? []);
    const hintOn = !!render.hint;
    const flash = new Set(render.revealedCells);
    const nextFull = /* @__PURE__ */ new Set();
    layers.bridges.replaceChildren();
    puzzle.corridors.forEach((corridor, index) => {
      const value = board.bridges[index];
      if (value <= 0) return;
      const [ax, ay] = centre(puzzle.atoms[corridor.a].cell);
      const [bx, by] = centre(puzzle.atoms[corridor.b].cell);
      const id = atomOffset + index;
      const prev = previousBridges[index] ?? 0;
      const classes = ["at-bridge"];
      if (prev < value) classes.push(prev === 0 ? "at-bridge-draw" : "at-bridge-grow");
      if (bad.has(id) || wrong.has(id)) classes.push("conflict");
      if (targets.has(id)) classes.push("target");
      else if (related.has(id)) classes.push("related");
      if (hintOn && !targets.has(id) && !related.has(id)) classes.push("dim");
      if (flash.has(id)) classes.push("reveal-flash");
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const addLine = (x1, y1, x2, y2) => {
        const line = svgNode("line", { x1, y1, x2, y2 }, classes.join(" "));
        line.style.setProperty("--at-len", String(length));
        layers.bridges.append(line);
      };
      if (value === 1) {
        addLine(ax, ay, bx, by);
      } else {
        const dx = bx - ax;
        const dy = by - ay;
        const ox = -dy / length * 0.08;
        const oy = dx / length * 0.08;
        addLine(ax + ox, ay + oy, bx + ox, by + oy);
        addLine(ax - ox, ay - oy, bx - ox, by - oy);
      }
    });
    layers.atoms.replaceChildren();
    puzzle.atoms.forEach((atom, index) => {
      const [x, y] = centre(atom.cell);
      const degree = degreeOf(puzzle, board.bridges, index);
      const full = degree === atom.need;
      if (full) nextFull.add(index);
      const classes = ["at-atom"];
      if (full) classes.push("full");
      if (full && !previousFull.has(index)) classes.push("at-atom-pop");
      if (degree > atom.need) classes.push("over");
      if (bad.has(index)) classes.push("conflict");
      if (targets.has(index)) classes.push("target");
      else if (related.has(index)) classes.push("related");
      if (hintOn && !targets.has(index) && !related.has(index)) classes.push("dim");
      const group = svgNode("g", {}, classes.join(" "));
      if (full) group.append(svgNode("circle", { cx: x, cy: y, r: 0.4 }, "at-atom-ring"));
      group.append(svgNode("circle", { cx: x, cy: y, r: 0.32, "data-a": index }, "at-atom-disk"));
      const label = svgNode("text", { x, y: y + 0.08, "text-anchor": "middle" }, "at-atom-label");
      label.textContent = String(atom.need);
      group.append(label);
      layers.atoms.append(group);
    });
    previousBridges = board.bridges.slice();
    previousFull = nextFull;
  }
  function setBridge(corridor, value) {
    const bridges = host.board().bridges.slice();
    if (bridges[corridor] === value) return;
    bridges[corridor] = value;
    host.commit({ bridges });
    hapticTap();
  }
  function cycleCorridor(corridor) {
    setBridge(corridor, nextBridge(host.board().bridges[corridor]));
  }
  function corridorBetween(a, b) {
    const puzzle = host.puzzle();
    return puzzle.corridors.findIndex(
      (corridor) => corridor.a === a && corridor.b === b || corridor.a === b && corridor.b === a
    );
  }
  function atomAtPoint(clientX, clientY) {
    const puzzle = host.puzzle();
    const rect = svg.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width * size;
    const y = (clientY - rect.top) / rect.height * size;
    let best = -1;
    let bestDist = 0.38;
    puzzle.atoms.forEach((atom, index) => {
      const [ax, ay] = centre(atom.cell);
      const dist = Math.hypot(ax - x, ay - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }
  function corridorAtPoint(clientX, clientY) {
    const puzzle = host.puzzle();
    const rect = svg.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width * size;
    const y = (clientY - rect.top) / rect.height * size;
    let best = -1;
    let bestDist = 0.22;
    puzzle.corridors.forEach((corridor, index) => {
      const [ax, ay] = centre(puzzle.atoms[corridor.a].cell);
      const [bx, by] = centre(puzzle.atoms[corridor.b].cell);
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((x - ax) * dx + (y - ay) * dy) / len2;
      t = Math.max(0.15, Math.min(0.85, t));
      const px = ax + t * dx;
      const py = ay + t * dy;
      const dist = Math.hypot(px - x, py - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }
  svg.addEventListener("pointerdown", (event) => {
    if (!current || current.solved || event.button > 0) return;
    event.preventDefault();
    const atom = atomAtPoint(event.clientX, event.clientY);
    if (atom >= 0) {
      pointerAtom = atom;
      try {
        svg.setPointerCapture(event.pointerId);
      } catch {
      }
      return;
    }
    const corridor = corridorAtPoint(event.clientX, event.clientY);
    if (corridor >= 0) {
      cycleCorridor(corridor);
    }
  });
  svg.addEventListener("pointerup", (event) => {
    if (pointerAtom === null) return;
    const start = pointerAtom;
    pointerAtom = null;
    const end = atomAtPoint(event.clientX, event.clientY);
    if (end >= 0 && end !== start) {
      const corridor = corridorBetween(start, end);
      if (corridor >= 0) {
        cycleCorridor(corridor);
        return;
      }
      host.notice("Those atoms do not share a clear path.");
      return;
    }
    const puzzle = host.puzzle();
    const board = host.board();
    const incidents = puzzle.corridors.map((corridor, index) => ({ corridor, index })).filter(({ corridor }) => corridor.a === start || corridor.b === start);
    const open = incidents.find(({ index }) => board.bridges[index] !== puzzle.solution[index]) ?? incidents[0];
    if (open) {
      open.index;
      cycleCorridor(open.index);
    }
  });
  svg.addEventListener("pointercancel", () => {
    pointerAtom = null;
  });
  return {
    element: frame,
    aspect: () => 1,
    resize(width, height) {
      const side = Math.floor(Math.min(width, height));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
    },
    render(state) {
      current = state;
      const dots = host.setting(SETTING_DOTS, true);
      if (buildKey(state.puzzle, dots) !== builtFor) build(state.puzzle, dots);
      paint(state);
    }
  };
}
function puzzleFrom(n, cells, bridgesFor, doubles = /* @__PURE__ */ new Set()) {
  const stub = cells.map((cell) => ({ cell, need: 1 }));
  const corridors = buildCorridors(n, stub);
  const solution = corridors.map((corridor) => {
    const key = `${Math.min(corridor.a, corridor.b)}-${Math.max(corridor.a, corridor.b)}`;
    if (doubles.has(key)) return 2;
    if (bridgesFor.has(key)) return 1;
    return 0;
  });
  const atoms = cells.map((cell, index) => {
    let need = 0;
    corridors.forEach((corridor, c) => {
      if (corridor.a === index || corridor.b === index) need += solution[c];
    });
    return { cell, need };
  });
  return { v: 1, n, seed: 0, difficulty: "easy", variant: "classic", atoms, corridors, solution, score: 0 };
}
function corridorIndex(puzzle, a, b) {
  return puzzle.corridors.findIndex(
    (corridor) => corridor.a === a && corridor.b === b || corridor.a === b && corridor.b === a
  );
}
function withBridges(puzzle, pairs) {
  const board = atomsDefinition.newBoard(puzzle);
  const bridges = board.bridges.slice();
  for (const [a, b, value] of pairs) {
    const index = corridorIndex(puzzle, a, b);
    if (index >= 0) bridges[index] = value;
  }
  return { bridges };
}
function corridorHintId(puzzle, corridor) {
  return puzzle.atoms.length + corridor;
}
function atomsTutorial() {
  const square = puzzleFrom(
    5,
    [cellAt(1, 1, 5), cellAt(1, 3, 5), cellAt(3, 1, 5), cellAt(3, 3, 5)],
    /* @__PURE__ */ new Set(["0-1", "0-2", "1-3", "2-3"])
  );
  const firstLink = corridorIndex(square, 0, 1);
  const pair = puzzleFrom(4, [cellAt(1, 0, 4), cellAt(1, 3, 4)], /* @__PURE__ */ new Set(), /* @__PURE__ */ new Set(["0-1"]));
  const plus = puzzleFrom(
    5,
    [cellAt(0, 2, 5), cellAt(2, 0, 5), cellAt(2, 4, 5), cellAt(4, 2, 5)],
    /* @__PURE__ */ new Set(["0-1", "1-3", "2-3", "0-2"])
  );
  const crossVertical = corridorIndex(plus, 0, 3);
  const crossHorizontal = corridorIndex(plus, 1, 2);
  const crossBoard = crossVertical >= 0 && crossHorizontal >= 0 ? withBridges(plus, [
    [0, 3, 1],
    [1, 2, 1]
  ]) : atomsDefinition.newBoard(plus);
  return [
    {
      title: "Atoms and bridges",
      text: "Each circle is an atom. Its number is how many bridge ends must touch it. Bridges run in a straight line between two atoms with empty space between them.",
      task: "Tap the space between the top two atoms (or drag from one to the other) to place a single bridge.",
      doneText: "One bridge on that link. Tap again for a double, and again to clear.",
      stage: {
        puzzle: square,
        highlight: firstLink >= 0 ? [corridorHintId(square, firstLink)] : void 0,
        related: [0, 1],
        goal: (board) => firstLink >= 0 && board.bridges[firstLink] >= 1
      }
    },
    {
      title: "Match the numbers",
      text: "When every atom has exactly as many bridge ends as its number, and the bridges form one connected network, the puzzle is solved.",
      task: "Finish this square: one single bridge on each of the four sides.",
      doneText: "Each atom needs 2, and the four sides give them that — one network.",
      stage: {
        puzzle: square,
        board: withBridges(square, [[0, 1, 1]])
      }
    },
    {
      title: "Double bridges",
      text: "Some links need two bridges. Tap a link once for a single, again for a double, and again to clear it. An atom that needs 2 can use one double bridge or two singles.",
      task: "These two atoms each need 2, and they only connect to each other. Place a double bridge between them.",
      doneText: "A double bridge counts as two for each atom.",
      stage: {
        puzzle: pair,
        highlight: pair.corridors.length > 0 ? [corridorHintId(pair, 0)] : void 0,
        related: [0, 1],
        goal: (board) => board.bridges.some((value) => value === 2)
      }
    },
    {
      title: "Bridges never cross",
      text: "Two bridges that pass through the same empty cell are crossing — that is illegal and those links turn red. The north–south and east–west bridges through the middle already cross.",
      task: "Clear both red middle bridges (tap each until empty). Then draw the four outer bridges around the centre instead.",
      doneText: "Around the outside works; through the middle crosses. That is the rule.",
      stage: {
        puzzle: plus,
        board: crossBoard,
        highlight: crossVertical >= 0 && crossHorizontal >= 0 ? [corridorHintId(plus, crossVertical), corridorHintId(plus, crossHorizontal)] : void 0,
        related: [0, 1, 2, 3],
        goal: (board, puzzle) => {
          if (crossVertical >= 0 && board.bridges[crossVertical] > 0) return false;
          if (crossHorizontal >= 0 && board.bridges[crossHorizontal] > 0) return false;
          return atomsDefinition.isSolved(puzzle, board);
        }
      }
    },
    {
      title: "Ready",
      text: "Larger boards use the same ideas: match every number, never cross, keep one network. Hint explains a sure next bridge; Reveal fills one correct link."
    }
  ];
}
const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<circle cx="16" cy="18" r="6" fill="var(--at-atom)"/><circle cx="32" cy="18" r="6" fill="var(--at-atom)"/><circle cx="24" cy="34" r="6" fill="var(--at-atom)"/>
<path d="M22 18h4M18.5 22.5 21.5 29M29.5 22.5 26.5 29" stroke="var(--at-bridge)" stroke-width="3" stroke-linecap="round"/></svg>`;
function networkPicture(puzzle) {
  const size = puzzle.n;
  const parts = [];
  puzzle.corridors.forEach((corridor, index) => {
    if (!puzzle.solution[index]) return;
    const a = puzzle.atoms[corridor.a].cell;
    const b = puzzle.atoms[corridor.b].cell;
    const ax = cellCol(a, size) + 0.5;
    const ay = cellRow(a, size) + 0.5;
    const bx = cellCol(b, size) + 0.5;
    const by = cellRow(b, size) + 0.5;
    parts.push(`<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="at-bridge"/>`);
  });
  for (const atom of puzzle.atoms) {
    const x = cellCol(atom.cell, size) + 0.5;
    const y = cellRow(atom.cell, size) + 0.5;
    parts.push(`<circle cx="${x}" cy="${y}" r="0.28" class="at-atom-disk"/>`);
  }
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${parts.join("")}</svg>`;
}
const atomsUi = {
  definition: atomsDefinition,
  tagline: "Link atoms with bridges into one network.",
  logo: LOGO,
  rules: [
    {
      title: "The goal",
      body: "Connect every atom with bridges so the numbers are satisfied and the whole set forms one network."
    },
    {
      title: "Bridges",
      body: "A bridge runs in a straight line between two atoms with only empty space between them. You may place one or two bridges on a link. Bridges never cross."
    },
    {
      title: "Numbers",
      body: "Each atom’s number is exactly how many bridge ends must touch it."
    },
    {
      title: "One network",
      body: "When every number is right, the atoms must still form a single connected group — no separate clusters."
    },
    {
      title: "Drawing",
      body: "Tap a link between atoms to cycle empty, one bridge, two bridges. You can also drag from one atom to another. Choose colours in Settings."
    },
    {
      title: "Hints",
      body: "A hint names the clearest next bridge and explains the rule behind it, or warns you about a conflict first."
    }
  ],
  tutorial: atomsTutorial,
  assist: null,
  hintDescription: "Show the Hint button. A hint names the next sure bridge and the rule behind it.",
  revealDescription: "Show the Reveal button, which fixes a wrong bridge or fills in one correct link.",
  deleteSummary: "your Atoms progress, statistics, daily records and settings",
  statsNote: "Daily puzzles are not counted in these totals.",
  createBoardView: (host) => createAtomsBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: "Atoms",
        className: "glyph-group",
        rows: [
          createPickerRow(
            "Atom colours",
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value)
          ),
          createToggleRow("Show lattice dots", "Mark empty grid cells with small dots.", () => store.setting(SETTING_DOTS, true), (on) => store.setSetting(SETTING_DOTS, on))
        ]
      }
    ];
  },
  completionBadge: (session) => `<div class="badge-atoms">${networkPicture(session.puzzle)}</div>`,
  dailyDetail: (difficulty) => {
    const size = SIZES[difficulty];
    return size ? `${size}×${size}` : "";
  },
  onMount(context) {
    const sync = () => {
      if (setActivePalette(context.store.setting(SETTING_PALETTE, DEFAULT_PALETTE))) applyTheme(siteTheme.get());
    };
    sync();
    context.store.subscribe(sync);
  }
};
function WorkerWrapper(options) {
  return new Worker(
    "" + new URL("generator.worker-BAUrZ4eb.js", import.meta.url).href,
    {
      name: options?.name
    }
  );
}
const spawnAtomsWorker = () => {
  if (typeof Worker === "undefined") return null;
  return new WorkerWrapper();
};
async function mount(host, shell) {
  return mountGame(host, shell, { ui: atomsUi, spawnWorker: spawnAtomsWorker });
}
const gameModule = { mount };
export {
  gameModule,
  mount
};
