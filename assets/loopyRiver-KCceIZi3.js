var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { i as isDifficulty, m as mountGame } from "./mountGame-VVj2mta_.js";
import { v as mixSeed, i as isPlainObject, a as isIntegerInRange, g as registerThemeExtension, u as siteTheme, h as createElement, t as applyTheme } from "./index-B733mcnk.js";
import { S as SeededRandom, h as hapticTap, d as createPickerRow, g as createToggleRow } from "./tutorialScreen-c0F8DFji.js";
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
const cellName = (cell, size) => `row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
function edgeBetween(geometry, fromCell, toCell) {
  for (const edge of geometry.edgesAround[fromCell]) if (across(geometry, edge, fromCell) === toCell) return edge;
  return -1;
}
const BLANK = 0;
const LINE = 1;
const CROSS = 2;
const SIZES = { easy: 5, medium: 6, hard: 8, expert: 10 };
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
function stateFromBoard(puzzle, edges) {
  const state = initialState(puzzle);
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (state.edgeValues[edge] !== UNKNOWN) continue;
    const value = edges[edge];
    if (value === 1) state.edgeValues[edge] = ON;
    else if (value === 2) state.edgeValues[edge] = OFF;
  }
  return state;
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
function solutionIsLoop(puzzle, solution) {
  const state = initialState(puzzle);
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    const value = solution[edge];
    if (state.edgeValues[edge] === OFF) {
      if (value !== 0) return false;
    } else {
      state.edgeValues[edge] = value === 1 ? ON : OFF;
    }
  }
  return isLoop(state);
}
function isSolved(puzzle, board) {
  const state = stateFromBoard(puzzle, board.edges);
  for (let edge = 0; edge < state.edgeValues.length; edge++) if (state.edgeValues[edge] === UNKNOWN) state.edgeValues[edge] = OFF;
  return isLoop(state);
}
function findConflicts(puzzle, board) {
  const geometry = boardGeometry(puzzle.n);
  const badCells = /* @__PURE__ */ new Set();
  const state = stateFromBoard(puzzle, board.edges);
  for (let cell = 0; cell < geometry.cellCount; cell++) {
    if (!state.openCells[cell]) continue;
    const { on, unknown } = state.countAround(cell);
    if (on > 2 || on + unknown < 2) badCells.add(cell);
  }
  if (badCells.size === 0) {
    for (const path of pathsOf(state)) if (path.closed && path.cells.length < state.openCellCount) for (const cell of path.cells) badCells.add(cell);
  }
  return Array.from(badCells).sort((a, b) => a - b);
}
function findWrongMarks(puzzle, board) {
  const wrongMarks = [];
  const edgeIdOffset = puzzle.n * puzzle.n;
  for (let edge = 0; edge < board.edges.length; edge++) {
    const value = board.edges[edge];
    if (value === LINE && puzzle.solution[edge] !== 1 || value === CROSS && puzzle.solution[edge] === 1) wrongMarks.push(edgeIdOffset + edge);
  }
  return wrongMarks;
}
const NUMBER_WORDS = ["no", "one", "two", "three", "four"];
const countWord = (count) => NUMBER_WORDS[count] ?? String(count);
function deductionsBy(rule, state, board) {
  const deductions = [];
  const probe = state.clone();
  rule(probe, (change) => {
    if (board.edges[change.edge] !== BLANK || state.edgeValues[change.edge] !== UNKNOWN) return;
    deductions.push({ edge: change.edge, to: change.to, change });
  });
  deductions.sort((a, b) => a.edge - b.edge);
  return deductions;
}
function direction(size, from, to) {
  if (to === from - size) return "above it";
  if (to === from + size) return "below it";
  if (to === from - 1) return "to its left";
  return "to its right";
}
function closedSides(puzzle, board, state, quiet, cell, except) {
  const size = puzzle.n;
  const geometry = state.geometry;
  const row = Math.floor(cell / size);
  const col = cell % size;
  const reasons = [];
  if (row === 0) reasons.push("above it is the edge of the board");
  if (row === size - 1) reasons.push("below it is the edge of the board");
  if (col === 0) reasons.push("to its left is the edge of the board");
  if (col === size - 1) reasons.push("to its right is the edge of the board");
  for (const edge of geometry.edgesAround[cell]) {
    if (edge === except || state.edgeValues[edge] !== OFF) continue;
    const neighbour = across(geometry, edge, cell);
    const where = direction(size, cell, neighbour);
    const why = quiet.get(edge);
    if (puzzle.blocked[neighbour]) reasons.push(`the cell ${where} is blocked`);
    else if (puzzle.walls[edge]) reasons.push(`there is a wall ${where}`);
    else if (board.edges[edge] === CROSS) reasons.push(`the side ${where} is crossed out`);
    else if (why?.rule === "full") reasons.push(`the cell ${where} already has its two pipes`);
    else if (why?.rule === "loop") reasons.push(`a pipe ${where} would close a small loop too early`);
    else reasons.push(`the side ${where} is closed`);
  }
  return reasons;
}
const joinWords = (parts) => parts.length <= 1 ? parts[0] ?? "" : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
function explainPipe(puzzle, board, state, quiet, deduction) {
  const size = puzzle.n;
  const geometry = state.geometry;
  const cell = deduction.change.reasonCells[0];
  const where = cellName(cell, size);
  const { on } = state.countAround(cell);
  const next = across(geometry, deduction.edge, cell);
  const toward = next === cell - size ? "up" : next === cell + size ? "down" : next === cell - 1 ? "left" : "right";
  const closed = closedSides(puzzle, board, state, quiet, cell, deduction.edge);
  const general = "The loop passes through every open cell, so each one needs exactly two pipes.";
  const count = on === 1 ? `The cell at ${where} has one pipe already and only one other side is still open` : `Only two sides of the cell at ${where} are still open`;
  return `${general} ${count}, because ${joinWords(closed)}. So draw the pipe leading ${toward} from it.`;
}
function explainCross(puzzle, state, deduction) {
  const size = puzzle.n;
  const change = deduction.change;
  const cell = change.reasonCells[0];
  const where = cellName(cell, size);
  if (change.rule === "full") {
    return `Each cell has exactly two pipes, one in and one out. The cell at ${where} already has both, so the loop cannot use any other side of it: cross this one out.`;
  }
  const fromCell = cellName(change.reasonCells[0], size);
  const toCell = cellName(change.reasonCells[1] ?? change.reasonCells[0], size);
  return `There is only one loop and it passes through all ${state.openCellCount} open cells. The pipes from ${fromCell} to ${toCell} already form one path; joining its two ends here would close a loop that leaves cells out, so cross this edge out.`;
}
function failReason(fail, size) {
  switch (fail.rule) {
    case "degree":
    case "full":
    case "forced":
      return `the cell at ${cellName(fail.cells[0], size)} would be left with the wrong number of pipes (every cell needs exactly two)`;
    case "loop":
      return "a small loop would close without going through every cell";
    case "connect":
      return "some cells would be cut off from the rest of the board, so the loop could not reach them";
    case "cut":
      return `the cell at ${cellName(fail.cells[0], size)} would be the only link between two parts of the board, and a loop cannot pass through a cell like that and come back`;
    default:
      return "the rules could no longer be met";
  }
}
function probeHint(puzzle, board, state, deep, pipesOnly) {
  const edgeIdOffset = puzzle.n * puzzle.n;
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (board.edges[edge] !== BLANK || state.edgeValues[edge] !== UNKNOWN) continue;
    for (const option of pipesOnly ? [OFF] : [ON, OFF]) {
      const trial = state.clone();
      trial.edgeValues[edge] = option;
      if (propagate(trial, deep)) continue;
      const fail = trial.failure;
      const correct = option === ON ? OFF : ON;
      const text = correct === ON ? `Draw a pipe here. Suppose this edge stayed empty and follow what that forces: ${failReason(fail, puzzle.n)}. So the loop must run along it.` : `Suppose there were a pipe here and follow what that forces: ${failReason(fail, puzzle.n)}. So this edge must be crossed out.`;
      return {
        text,
        tone: "info",
        targets: [edgeIdOffset + edge],
        related: fail.cells.slice(0, 4),
        answer: { cell: edgeIdOffset + edge, value: correct === ON ? "ink" : "empty" }
      };
    }
  }
  return null;
}
function mistakeHint(puzzle, board) {
  const size = puzzle.n;
  const edgeIdOffset = size * size;
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    const state = stateFromBoard(puzzle, board.edges);
    const cell = conflicts[0];
    const { on, unknown } = state.countAround(cell);
    const where = cellName(cell, size);
    let text;
    if (on > 2) text = `Every cell has exactly two pipes, one in and one out, but the cell at ${where} has ${countWord(on)}. Remove one of them.`;
    else if (on + unknown < 2) text = `Every cell needs two pipes, but the cell at ${where} has only ${countWord(on + unknown)} ${on + unknown === 1 ? "side" : "sides"} left that could take one. One of the crosses around it is wrong.`;
    else text = `These pipes close into a loop, but it leaves cells out. There is only one loop and it must pass through every open cell, so one of these pipes is wrong.`;
    return { text, tone: "warn", targets: conflicts, related: [] };
  }
  const wrong = findWrongMarks(puzzle, board);
  if (wrong.length > 0) {
    const edge = wrong[0] - edgeIdOffset;
    const isLine = board.edges[edge] === LINE;
    return {
      text: isLine ? "This pipe is wrong: the loop does not run along this edge. Remove it before going on, or the next steps will go astray." : "This cross is wrong: the loop does run along this edge. Clear it and draw a pipe instead.",
      tone: "warn",
      targets: [wrong[0]],
      related: []
    };
  }
  return null;
}
function loopyHint(puzzle, board) {
  const edgeIdOffset = puzzle.n * puzzle.n;
  if (isSolved(puzzle, board)) return null;
  const mistake = mistakeHint(puzzle, board);
  if (mistake) return mistake;
  const state = stateFromBoard(puzzle, board.edges);
  const check = state.clone();
  if (!propagate(check, true)) return null;
  const work = state.clone();
  const quiet = /* @__PURE__ */ new Map();
  for (let round = 0; round < 80; round++) {
    const pipe = deductionsBy(ruleForced, work, board)[0];
    if (pipe) {
      return {
        text: explainPipe(puzzle, board, work, quiet, pipe),
        tone: "info",
        targets: [edgeIdOffset + pipe.edge],
        related: [pipe.change.reasonCells[0]],
        answer: { cell: edgeIdOffset + pipe.edge, value: "ink" }
      };
    }
    let crossed = false;
    for (const rule of [ruleFull, ruleLoop]) {
      for (const deduction of deductionsBy(rule, work, board)) {
        if (quiet.has(deduction.edge)) continue;
        quiet.set(deduction.edge, deduction.change);
        work.edgeValues[deduction.edge] = OFF;
        crossed = true;
      }
    }
    if (!crossed) break;
  }
  const pipeTrial = probeHint(puzzle, board, work, false, true) ?? probeHint(puzzle, board, work, true, true);
  if (pipeTrial) return pipeTrial;
  for (const rule of [ruleFull, ruleLoop]) {
    const deduction = deductionsBy(rule, state, board)[0];
    if (deduction) {
      return {
        text: explainCross(puzzle, state, deduction),
        tone: "info",
        targets: [edgeIdOffset + deduction.edge],
        related: Array.from(new Set(deduction.change.reasonCells.filter((cell) => cell >= 0))).slice(0, 4),
        answer: { cell: edgeIdOffset + deduction.edge, value: "empty" }
      };
    }
  }
  const trial = probeHint(puzzle, board, state, false, false) ?? probeHint(puzzle, board, state, true, false);
  if (trial) return trial;
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (board.edges[edge] !== BLANK || state.edgeValues[edge] !== UNKNOWN) continue;
    if (puzzle.solution[edge] !== 1) continue;
    return {
      text: "Draw a pipe here. No short rule shows it yet: try leaving it out and follow the consequences through several steps.",
      tone: "info",
      targets: [edgeIdOffset + edge],
      related: [],
      answer: { cell: edgeIdOffset + edge, value: "ink" }
    };
  }
  return null;
}
function loopyReveal(puzzle, board) {
  const edgeIdOffset = puzzle.n * puzzle.n;
  if (isSolved(puzzle, board)) return null;
  let id = findWrongMarks(puzzle, board)[0];
  if (id === void 0) {
    const hint = loopyHint(puzzle, board);
    if (hint && hint.tone === "info" && hint.targets.length === 1) id = hint.targets[0];
  }
  if (id === void 0) {
    const state = stateFromBoard(puzzle, board.edges);
    const edge2 = Array.from(state.edgeValues).findIndex((value, index) => value === UNKNOWN && board.edges[index] === BLANK);
    if (edge2 >= 0) id = edgeIdOffset + edge2;
  }
  if (id === void 0) return null;
  const edge = id - edgeIdOffset;
  const edges = board.edges.slice();
  edges[edge] = puzzle.solution[edge] === 1 ? LINE : CROSS;
  return { board: { edges }, cells: [id] };
}
function assistCrosses(puzzle, board) {
  const state = stateFromBoard(puzzle, board.edges);
  const afterRule = state.clone();
  applyRule(afterRule, ruleFull);
  if (afterRule.failure) return [];
  const crossEdges = [];
  for (let edge = 0; edge < afterRule.edgeValues.length; edge++) if (state.edgeValues[edge] === UNKNOWN && afterRule.edgeValues[edge] === OFF && board.edges[edge] === BLANK) crossEdges.push(edge);
  return crossEdges;
}
const parseNumberArray = (value, length, min, max) => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value;
};
function parseLoopyPuzzle(raw) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 3, 14)) return null;
  if (!isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== "classic") return null;
  const geometry = boardGeometry(size);
  const blocked = parseNumberArray(raw.blocked, geometry.cellCount, 0, 1);
  const walls = parseNumberArray(raw.walls, geometry.edgeCount, 0, 1);
  const solution = parseNumberArray(raw.solution, geometry.edgeCount, 0, 1);
  if (!blocked || !walls || !solution) return null;
  for (let edge = 0; edge < geometry.edgeCount; edge++) if (walls[edge] === 1 && (blocked[geometry.firstCellOf[edge]] === 1 || blocked[geometry.secondCellOf[edge]] === 1)) return null;
  const score = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle = { v: 1, n: size, seed: raw.seed, difficulty: raw.difficulty, variant: "classic", blocked, walls, solution, score };
  return solutionIsLoop(puzzle, solution) ? puzzle : null;
}
const newLoopyBoard = (puzzle) => ({ edges: new Array(boardGeometry(puzzle.n).edgeCount).fill(BLANK) });
function parseLoopyBoard(puzzle, raw) {
  if (!isPlainObject(raw)) return null;
  const geometry = boardGeometry(puzzle.n);
  const edges = parseNumberArray(raw.edges, geometry.edgeCount, 0, 2);
  if (!edges) return null;
  const state = initialState(puzzle);
  return { edges: edges.map((value, edge) => state.edgeValues[edge] === UNKNOWN ? value : BLANK) };
}
const boardsEqual = (first, second) => first.edges.length === second.edges.length && first.edges.every((value, i) => value === second.edges[i]);
const loopySolution = (puzzle) => ({ edges: puzzle.solution.map((value) => value === 1 ? LINE : BLANK) });
const loopyDefinition = {
  id: "loopy",
  name: "Loopy River",
  storageKey: "loopy.save.v1",
  variants: [{ id: "classic", label: "Classic" }],
  variantTitle: "Style",
  generate: (difficulty, seed, variant) => generateLoopyPuzzle(difficulty, seed, variant),
  parsePuzzle: parseLoopyPuzzle,
  newBoard: newLoopyBoard,
  parseBoard: parseLoopyBoard,
  boardsEqual,
  solution: loopySolution,
  isSolved,
  hasProgress: (_puzzle, board) => board.edges.some((value) => value !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrongMarks,
  hint: loopyHint,
  reveal: loopyReveal,
  sizeLabel: (puzzle) => `${puzzle.n}×${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n
};
const nextMark = (current) => current === CROSS ? BLANK : CROSS;
function withAssist(puzzle, board) {
  const crossEdges = assistCrosses(puzzle, board);
  if (crossEdges.length === 0) return board;
  const edges = board.edges.slice();
  for (const edge of crossEdges) edges[edge] = CROSS;
  return { edges };
}
const PALETTES = [
  {
    id: "stream",
    label: "Stream",
    dark: { river: "#3FA7F5", riverHighlight: "#9AD4FF", wall: "#C9A06B" },
    light: { river: "#1478C9", riverHighlight: "#7DBDF0", wall: "#8A5A22" }
  },
  {
    id: "jade",
    label: "Jade",
    dark: { river: "#2FCBA0", riverHighlight: "#98EBD2", wall: "#D2A9C9" },
    light: { river: "#0E8F6D", riverHighlight: "#6CCFB1", wall: "#8A3F7E" }
  },
  {
    id: "sunset",
    label: "Sunset",
    dark: { river: "#FF8A5C", riverHighlight: "#FFC4A8", wall: "#8FB8E8" },
    light: { river: "#D9501F", riverHighlight: "#F4A582", wall: "#2F5F9E" }
  },
  {
    id: "violet",
    label: "Violet",
    dark: { river: "#A98BFF", riverHighlight: "#D6C8FF", wall: "#E0C86B" },
    light: { river: "#6A45D6", riverHighlight: "#B5A0F0", wall: "#8C6D0A" }
  }
];
const DEFAULT_PALETTE = "stream";
const paletteById = (id) => PALETTES.find((palette) => palette.id === id) ?? PALETTES[0];
function riverColours(paletteId, theme = siteTheme.get()) {
  return paletteById(paletteId)[theme];
}
let activePaletteId = DEFAULT_PALETTE;
function setActivePalette(id) {
  const next = paletteById(id).id;
  if (next === activePaletteId) return false;
  activePaletteId = next;
  return true;
}
function riverVariables(theme) {
  const colours = riverColours(activePaletteId, theme);
  return { "--lp-river": colours.river, "--lp-river-hi": colours.riverHighlight, "--lp-wall": colours.wall };
}
registerThemeExtension(riverVariables);
function paletteSwatch(palette) {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><path d="M5 26h12V12h14" fill="none" stroke="${colours.river}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 26h12V12h14" fill="none" stroke="${colours.riverHighlight}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/><path d="M24 22v10" stroke="${colours.wall}" stroke-width="4" stroke-linecap="round"/></svg>`;
}
const SETTING_PALETTE = "palette";
const SETTING_DOTS = "dots";
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
function svgNode(tag, attrs = {}, className) {
  const element = document.createElementNS(SVG_NAMESPACE, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  if (className) element.setAttribute("class", className);
  return element;
}
function createLoopyBoardView(host) {
  const svg = svgNode("svg", { class: "lp-board", role: "application", "aria-label": "Loopy River board", tabindex: 0 });
  const frame = createElement("div", { class: "board-frame lp-frame" });
  frame.append(svg);
  const layers = {
    cells: svgNode("g"),
    lines: svgNode("g"),
    marks: svgNode("g"),
    over: svgNode("g")
  };
  svg.append(layers.cells, layers.lines, layers.marks, layers.over);
  let builtFor = "";
  let size = 0;
  let current = null;
  let initialEdgeValues = [];
  let focusCell = 0;
  let stroke = null;
  const buildKey = (puzzle, dots) => `${puzzle.seed}|${puzzle.n}|${puzzle.blocked.join("")}|${puzzle.walls.join("")}|${dots}`;
  const centreOf = (i) => [i % size + 0.5, Math.floor(i / size) + 0.5];
  function build(puzzle, dots) {
    size = puzzle.n;
    const geometry = boardGeometry(size);
    initialEdgeValues = initialState(puzzle).edgeValues;
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    layers.cells.replaceChildren();
    for (let i = 0; i < geometry.cellCount; i++) {
      const row = Math.floor(i / size);
      const col = i % size;
      const blocked = puzzle.blocked[i] === 1;
      const rect = svgNode("rect", { x: col, y: row, width: 1, height: 1, "data-i": i }, blocked ? "lp-block" : "lp-cell");
      layers.cells.append(rect);
      if (blocked) {
        layers.cells.append(svgNode("path", { d: `M${col + 0.3} ${row + 0.3}L${col + 0.7} ${row + 0.7}M${col + 0.7} ${row + 0.3}L${col + 0.3} ${row + 0.7}` }, "lp-block-mark"));
      } else if (dots) {
        layers.cells.append(svgNode("circle", { cx: col + 0.5, cy: row + 0.5, r: 0.06 }, "lp-dot"));
      }
    }
    for (let edge = 0; edge < geometry.edgeCount; edge++) {
      if (puzzle.walls[edge] !== 1) continue;
      const firstCell = geometry.firstCellOf[edge];
      const horizontalEdge = edge < size * (size - 1);
      const row = Math.floor(firstCell / size);
      const col = firstCell % size;
      const wallPath = horizontalEdge ? `M${col + 1} ${row + 0.04}L${col + 1} ${row + 0.96}` : `M${col + 0.04} ${row + 1}L${col + 0.96} ${row + 1}`;
      layers.cells.append(svgNode("path", { d: wallPath }, "lp-wall"));
    }
    builtFor = buildKey(puzzle, dots);
  }
  function paint(render) {
    const { puzzle, board } = render;
    const geometry = boardGeometry(size);
    const colours = riverColours(host.setting(SETTING_PALETTE, DEFAULT_PALETTE), siteTheme.get());
    svg.style.setProperty("--lp-river", colours.river);
    svg.style.setProperty("--lp-river-hi", colours.riverHighlight);
    svg.style.setProperty("--lp-wall", colours.wall);
    svg.classList.toggle("solved", render.solved);
    const edgeIdOffset = size * size;
    layers.lines.replaceChildren();
    layers.marks.replaceChildren();
    let riverPath = "";
    for (let edge = 0; edge < geometry.edgeCount; edge++) {
      const value = board.edges[edge];
      const [ax, ay] = centreOf(geometry.firstCellOf[edge]);
      const [bx, by] = centreOf(geometry.secondCellOf[edge]);
      if (value === LINE) riverPath += `M${ax} ${ay}L${bx} ${by}`;
      else if (value === CROSS) {
        const midX = (ax + bx) / 2;
        const midY = (ay + by) / 2;
        const crossSize = 0.1;
        layers.marks.append(svgNode("path", { d: `M${midX - crossSize} ${midY - crossSize}L${midX + crossSize} ${midY + crossSize}M${midX + crossSize} ${midY - crossSize}L${midX - crossSize} ${midY + crossSize}` }, "lp-cross"));
      }
    }
    if (riverPath) {
      layers.lines.append(svgNode("path", { d: riverPath }, "lp-river"), svgNode("path", { d: riverPath }, "lp-river-hi"));
    }
    layers.over.replaceChildren();
    const hint = render.hint;
    const focusCells = /* @__PURE__ */ new Set();
    const edgeTargets = [];
    const cellTargets = [];
    if (hint) {
      for (const target of hint.targets) {
        if (target >= edgeIdOffset) {
          edgeTargets.push(target - edgeIdOffset);
          focusCells.add(geometry.firstCellOf[target - edgeIdOffset]);
          focusCells.add(geometry.secondCellOf[target - edgeIdOffset]);
        } else {
          cellTargets.push(target);
          focusCells.add(target);
        }
      }
      for (const target of hint.related) focusCells.add(target >= edgeIdOffset ? geometry.firstCellOf[target - edgeIdOffset] : target);
      for (let i = 0; i < geometry.cellCount; i++) {
        if (focusCells.has(i) || puzzle.blocked[i] === 1) continue;
        layers.over.append(svgNode("rect", { x: i % size, y: Math.floor(i / size), width: 1, height: 1 }, "lp-dim"));
      }
    }
    const drawRing = (i, kind) => {
      const [cx, cy] = centreOf(i);
      layers.over.append(svgNode("circle", { cx, cy, r: 0.36 }, `lp-ring ${kind}`));
    };
    const drawEdge = (edge, kind) => {
      const [ax, ay] = centreOf(geometry.firstCellOf[edge]);
      const [bx, by] = centreOf(geometry.secondCellOf[edge]);
      layers.over.append(svgNode("path", { d: `M${ax} ${ay}L${bx} ${by}` }, kind));
    };
    const ghostPipe = hint?.answer?.value === "ink" && hint.tone === "info";
    for (const edge of edgeTargets) {
      drawEdge(edge, "lp-target");
      if (ghostPipe && board.edges[edge] !== LINE) drawEdge(edge, "lp-ghost");
    }
    for (const i of cellTargets) drawRing(i, "target");
    if (hint) {
      for (const target of hint.related) if (target < edgeIdOffset && !cellTargets.includes(target)) drawRing(target, "related");
    }
    for (const i of render.conflicts) if (i < edgeIdOffset) drawRing(i, "conflict");
    for (const wrongId of render.wrong) if (wrongId >= edgeIdOffset) drawEdge(wrongId - edgeIdOffset, "lp-wrong");
    for (const flashId of render.revealedCells) if (flashId >= edgeIdOffset) drawEdge(flashId - edgeIdOffset, "lp-flash");
    if (!render.solved && document.activeElement === svg) {
      const [cx, cy] = centreOf(focusCell);
      layers.over.append(svgNode("rect", { x: cx - 0.45, y: cy - 0.45, width: 0.9, height: 0.9, rx: 0.12 }, "lp-focus"));
    }
  }
  const toBoard = (clientX, clientY) => {
    const rect = svg.getBoundingClientRect();
    return { x: (clientX - rect.left) / rect.width * size, y: (clientY - rect.top) / rect.height * size };
  };
  const cellOf = (x, y) => {
    const col = Math.floor(x);
    const row = Math.floor(y);
    return col < 0 || row < 0 || col >= size || row >= size ? -1 : row * size + col;
  };
  const usable = (edge) => edge >= 0 && initialEdgeValues[edge] === UNKNOWN;
  function setEdge(edge, value) {
    const board = host.board();
    if (board.edges[edge] === value) return;
    const edges = board.edges.slice();
    edges[edge] = value;
    host.setBoard({ edges });
    hapticTap();
  }
  function step(from, to) {
    if (!stroke) return;
    const geometry = boardGeometry(size);
    const edge = edgeBetween(geometry, from, to);
    if (edge < 0 || !usable(edge)) return;
    const lastChange = stroke.changes[stroke.changes.length - 1];
    if (lastChange && lastChange.edge === edge) {
      setEdge(edge, lastChange.previous);
      stroke.changes.pop();
      return;
    }
    const currentMark = host.board().edges[edge];
    if (stroke.mode === null) stroke.mode = currentMark === LINE ? "erase" : "draw";
    if (stroke.mode === "draw" && currentMark !== LINE) {
      stroke.changes.push({ edge, previous: currentMark });
      setEdge(edge, LINE);
    } else if (stroke.mode === "erase" && currentMark === LINE) {
      stroke.changes.push({ edge, previous: currentMark });
      setEdge(edge, BLANK);
    }
  }
  function follow(x, y) {
    if (!stroke) return;
    const dx = x - stroke.x;
    const dy = y - stroke.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.2));
    for (let stepIndex = 1; stepIndex <= steps; stepIndex++) {
      const pointX = stroke.x + dx * stepIndex / steps;
      const pointY = stroke.y + dy * stepIndex / steps;
      const cell = cellOf(pointX, pointY);
      if (cell < 0 || cell === stroke.cell) continue;
      stroke.moved = true;
      if (stroke.cell >= 0) step(stroke.cell, cell);
      stroke.cell = cell;
      focusCell = cell;
    }
    stroke.x = x;
    stroke.y = y;
  }
  function tap(cell, fractionX, fractionY) {
    const dx = fractionX - 0.5;
    const dy = fractionY - 0.5;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.16) return;
    const geometry = boardGeometry(size);
    const to = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? cell + 1 : cell - 1 : dy > 0 ? cell + size : cell - size;
    if (to < 0 || to >= geometry.cellCount) return;
    if (Math.abs(dx) > Math.abs(dy) && Math.floor(to / size) !== Math.floor(cell / size)) return;
    const edge = edgeBetween(geometry, cell, to);
    if (edge < 0 || !usable(edge)) {
      host.notice("A wall or a blocked cell is there: the river cannot pass.");
      return;
    }
    const currentMark = host.board().edges[edge];
    setEdge(edge, currentMark === LINE ? BLANK : nextMark(currentMark));
  }
  function endStroke() {
    if (!stroke) return;
    const ended = stroke;
    stroke = null;
    if (!ended.moved && ended.start >= 0) tap(ended.start, ended.downX - Math.floor(ended.downX), ended.downY - Math.floor(ended.downY));
    if (host.setting("assist", false)) host.setBoard(withAssist(host.puzzle(), host.board()));
    host.endStroke();
  }
  svg.addEventListener("pointerdown", (event) => {
    if (!current || current.solved || event.button > 0) return;
    const { x, y } = toBoard(event.clientX, event.clientY);
    const cell = cellOf(x, y);
    if (cell < 0) return;
    event.preventDefault();
    focusCell = cell;
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
    }
    host.beginStroke();
    stroke = { cell, x, y, start: cell, downX: x, downY: y, moved: false, mode: null, changes: [] };
  });
  svg.addEventListener("pointermove", (event) => {
    if (!stroke) return;
    const { x, y } = toBoard(event.clientX, event.clientY);
    follow(x, y);
  });
  const finish2 = () => endStroke();
  svg.addEventListener("pointerup", finish2);
  svg.addEventListener("pointercancel", finish2);
  svg.addEventListener("lostpointercapture", finish2);
  svg.addEventListener("focus", () => current && paint(current));
  svg.addEventListener("blur", () => current && paint(current));
  svg.addEventListener("keydown", (event) => {
    if (!current || current.solved) return;
    const moves = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 };
    const stepBy = moves[event.key];
    if (stepBy === void 0) return;
    event.preventDefault();
    const to = focusCell + stepBy;
    const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
    if (to < 0 || to >= size * size || horizontal && Math.floor(to / size) !== Math.floor(focusCell / size)) return;
    if (event.shiftKey || event.altKey) {
      const geometry = boardGeometry(size);
      const edge = edgeBetween(geometry, focusCell, to);
      if (edge >= 0 && usable(edge)) {
        const currentMark = host.board().edges[edge];
        const next = event.shiftKey ? currentMark === LINE ? BLANK : LINE : currentMark === CROSS ? BLANK : CROSS;
        const edges = host.board().edges.slice();
        edges[edge] = next;
        host.commit({ edges });
      }
    }
    focusCell = to;
    paint(current);
  });
  return {
    element: frame,
    aspect: () => 1,
    resize(width, height) {
      const side = Math.floor(Math.min(width, height));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
      frame.style.setProperty("--thick", "2px");
    },
    render(state) {
      current = state;
      const dots = host.setting(SETTING_DOTS, true);
      if (buildKey(state.puzzle, dots) !== builtFor) build(state.puzzle, dots);
      paint(state);
    }
  };
}
function sketch(n, loop, blocked = [], walls = []) {
  const geometry = boardGeometry(n);
  const solution = new Array(geometry.edgeCount).fill(0);
  loop.forEach((cell, i) => solution[edgeBetween(geometry, cell, loop[(i + 1) % loop.length])] = 1);
  const wallEdges = new Array(geometry.edgeCount).fill(0);
  for (const [first, second] of walls) wallEdges[edgeBetween(geometry, first, second)] = 1;
  return {
    v: 1,
    seed: 0,
    difficulty: "easy",
    variant: "",
    n,
    blocked: Array.from({ length: n * n }, (_, cell) => blocked.includes(cell) ? 1 : 0),
    walls: wallEdges,
    solution,
    score: 0
  };
}
function withLines(puzzle, lines) {
  const geometry = boardGeometry(puzzle.n);
  const edges = new Array(geometry.edgeCount).fill(0);
  for (const [first, second] of lines) edges[edgeBetween(geometry, first, second)] = LINE;
  return { edges };
}
function loopyTutorial() {
  const square = sketch(2, [0, 1, 3, 2]);
  const ring = sketch(3, [0, 1, 2, 5, 8, 7, 6, 3], [4]);
  const walled = sketch(4, [0, 1, 2, 3, 7, 6, 5, 9, 10, 11, 15, 14, 13, 12, 8, 4], [], [
    [4, 5],
    [8, 9],
    [6, 10]
  ]);
  const crossEdge = edgeBetween(boardGeometry(4), 1, 5);
  return [
    {
      title: "Draw the river",
      text: "The river is one closed loop. It runs from the middle of a cell to the middle of a neighbour, up, down, left or right, and passes through every open cell exactly once. Drag from cell to cell to draw it, and drag back over a line to take it away.",
      task: "Draw a loop through all four cells.",
      doneText: "A closed loop through every cell: solved.",
      stage: { puzzle: square }
    },
    {
      title: "Blocked cells",
      text: "A blocked cell is left out: the river never enters it. Every other cell is on the loop, so each open cell has exactly two lines, one in and one out.",
      task: "Finish the river around the blocked cell in the middle.",
      doneText: "Every open cell has its two lines.",
      stage: {
        puzzle: ring,
        board: withLines(ring, [
          [3, 0],
          [0, 1],
          [1, 2],
          [8, 7],
          [7, 6]
        ])
      }
    },
    {
      title: "Walls and crosses",
      text: "The river never crosses a wall, the thick bars between cells. When you know the river cannot use a side of a cell, tap near that side to put a cross on it; tap it again to clear it.",
      task: "The highlighted cell already has its two lines, so the river cannot leave through its top. Tap near its top side to cross it.",
      doneText: "Crossed: that side is ruled out.",
      stage: {
        puzzle: walled,
        board: withLines(walled, [
          [5, 6],
          [5, 9]
        ]),
        highlight: [5],
        goal: (board) => board.edges[crossEdge] === CROSS
      }
    },
    {
      title: "One loop",
      text: "The lines must make one single loop. A small closed loop that leaves cells out turns red, and so does a cell with three lines. Corners are a good start: a corner cell has only two sides, so the river uses both.",
      task: "Finish the river on this board.",
      doneText: "One loop through every cell: that is a solved board.",
      stage: {
        puzzle: walled,
        board: withLines(walled, [
          [5, 6],
          [5, 9],
          [4, 8]
        ])
      }
    },
    {
      title: "Ready",
      text: "Bigger boards work the same way. If you get stuck, Hint shows where the next line goes and explains why, and warns you first if something on the board is wrong."
    }
  ];
}
const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M14 15h12v9h8v9H20v-9h-6z" fill="none" stroke="var(--lp-river)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M14 15h12v9h8v9H20v-9h-6z" fill="none" stroke="var(--lp-river-hi)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/></svg>`;
function loopPicture(puzzle) {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const pointOf = (i) => `${i % size + 0.5} ${Math.floor(i / size) + 0.5}`;
  let riverPath = "";
  for (let edge = 0; edge < geometry.edgeCount; edge++) if (puzzle.solution[edge] === 1) riverPath += `M${pointOf(geometry.firstCellOf[edge])}L${pointOf(geometry.secondCellOf[edge])}`;
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false"><path d="${riverPath}" class="lp-river"/><path d="${riverPath}" class="lp-river-hi"/></svg>`;
}
const loopyUi = {
  definition: loopyDefinition,
  tagline: "Draw one loop through every cell.",
  logo: LOGO,
  rules: [
    { title: "The goal", body: "Draw a single closed loop, a river, that passes through every open cell exactly once. It travels from the middle of a cell to the middle of a neighbour: up, down, left or right." },
    {
      title: "Walls and blocked cells",
      body: "The loop never enters a blocked cell and never crosses a wall (the thick bars between two cells). Every other cell must be on the loop, and the loop never crosses or touches itself."
    },
    { title: "One loop", body: "Every cell has exactly two lines. When every cell does and the lines make one circuit, the puzzle is solved. Several small loops are not allowed." },
    {
      title: "Drawing",
      body: "Drag from cell to cell to draw the river. Drag back over a line to take it away. Tap near the side of a cell to put a cross on that edge when you know the loop cannot use it; tap again to clear it."
    },
    { title: "Hints", body: "A hint names the clearest next step and explains the rule behind it, or warns you about a wrong mark first. Using a hint or Reveal means the puzzle no longer counts as solved without help." }
  ],
  tutorial: loopyTutorial,
  assist: { name: "Cross finished cells", description: "After you draw, put a cross on the other sides of every cell that already has its two lines." },
  hintDescription: "Show the Hint button. A hint names the next sure step and the rule behind it.",
  revealDescription: "Show the Reveal button, which fixes a wrong mark or fills in one correct edge.",
  deleteSummary: "your Loopy River progress, statistics, daily records and settings",
  statsNote: "Daily puzzles are not counted in these totals.",
  createBoardView: (host) => createLoopyBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: "River",
        className: "glyph-group",
        rows: [
          createPickerRow(
            "River colours",
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value)
          ),
          createToggleRow("Show cell dots", "Mark the middle of every open cell with a small dot.", () => store.setting(SETTING_DOTS, true), (on) => store.setSetting(SETTING_DOTS, on))
        ]
      }
    ];
  },
  completionBadge: (session) => `<div class="badge-loopy">${loopPicture(session.puzzle)}</div>`,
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
    "" + new URL("generator.worker-Cn1l-F-T.js", import.meta.url).href,
    {
      name: options?.name
    }
  );
}
const spawnLoopyWorker = () => {
  if (typeof Worker === "undefined") return null;
  return new WorkerWrapper();
};
async function mount(host, shell) {
  return mountGame(host, shell, { ui: loopyUi, spawnWorker: spawnLoopyWorker });
}
const gameModule = { mount };
export {
  gameModule,
  mount
};
