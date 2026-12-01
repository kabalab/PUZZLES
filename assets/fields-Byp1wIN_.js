var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { i as isDifficulty, m as mountGame } from "./mountGame-VVj2mta_.js";
import { v as mixSeed, i as isPlainObject, a as isIntegerInRange, g as registerThemeExtension, u as siteTheme, h as createElement, t as applyTheme } from "./index-B733mcnk.js";
import { S as SeededRandom, h as hapticTap, d as createPickerRow, g as createToggleRow } from "./tutorialScreen-c0F8DFji.js";
const BLANK = 0;
const LIGHT = 1;
const SHADOW = 2;
const otherColour = (colour) => colour === LIGHT ? SHADOW : LIGHT;
const SIZES = { easy: 5, medium: 6, hard: 8, expert: 9 };
const isLocked = (puzzle, cell) => puzzle.given[cell] !== 0;
const geometryCache = /* @__PURE__ */ new Map();
function boardGeometry(size) {
  const cached = geometryCache.get(size);
  if (cached) return cached;
  const neighbours = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const cellNeighbours = [];
      if (row > 0) cellNeighbours.push((row - 1) * size + col);
      if (col > 0) cellNeighbours.push(row * size + col - 1);
      if (col < size - 1) cellNeighbours.push(row * size + col + 1);
      if (row < size - 1) cellNeighbours.push((row + 1) * size + col);
      neighbours.push(cellNeighbours);
    }
  }
  const geometry = { size, cellCount: size * size, neighbours };
  geometryCache.set(size, geometry);
  return geometry;
}
const cellName = (cell, size) => `row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
const ANY_COLOUR = 3;
class State {
  constructor(shape, domains, clueCells) {
    __publicField(this, "shape");
    __publicField(this, "geometry");
    __publicField(this, "domains");
    __publicField(this, "failure", null);
    /** The numbered cells (the same for every copy of a state). */
    __publicField(this, "clueCells");
    this.shape = shape;
    this.geometry = boardGeometry(shape.n);
    this.domains = domains;
    this.clueCells = clueCells ?? Array.from({ length: shape.n * shape.n }, (_, i) => i).filter((i) => shape.clues[i] >= 0);
  }
  clone() {
    return new State(this.shape, this.domains.slice(), this.clueCells);
  }
  /** Every cell has exactly one colour. */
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
    const givenColour = puzzle.given[i];
    const value = cells[i];
    domains[i] = givenColour !== 0 ? givenColour : value === LIGHT || value === SHADOW ? value : ANY_COLOUR;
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
  if (emit) emit({ cell, domain: newDomain, rule, reasonCells, firstDetail, secondDetail });
  else state.domains[cell] = newDomain;
  return true;
}
function knownGroups(state, colour) {
  const size = state.domains.length;
  const groupOf = new Int16Array(size).fill(-1);
  const groups = [];
  for (let start2 = 0; start2 < size; start2++) {
    if (state.domains[start2] !== colour || groupOf[start2] >= 0) continue;
    const group = { cells: [], clues: [] };
    const stack = [start2];
    groupOf[start2] = groups.length;
    while (stack.length > 0) {
      const cell = stack.pop();
      group.cells.push(cell);
      if (state.shape.clues[cell] >= 0) group.clues.push(cell);
      for (const neighbour of state.geometry.neighbours[cell]) {
        if (state.domains[neighbour] === colour && groupOf[neighbour] < 0) {
          groupOf[neighbour] = groups.length;
          stack.push(neighbour);
        }
      }
    }
    groups.push(group);
  }
  return { groupOf, groups };
}
const clueOf = (state, group) => group.clues.length === 1 ? state.shape.clues[group.clues[0]] : -1;
const ruleDone = (state, emit) => {
  let changed = false;
  for (const colour of [LIGHT, SHADOW]) {
    const { groups } = knownGroups(state, colour);
    for (const group of groups) {
      if (group.clues.length > 1) {
        state.failure = { rule: "done", cells: group.clues.slice() };
        return true;
      }
      if (group.clues.length === 0) continue;
      const need = clueOf(state, group);
      if (group.cells.length > need) {
        state.failure = { rule: "done", cells: group.cells.slice() };
        return true;
      }
      if (group.cells.length < need) continue;
      for (const cell of group.cells) {
        for (const neighbour of state.geometry.neighbours[cell]) {
          if (state.domains[neighbour] === ANY_COLOUR && narrow(state, neighbour, otherColour(colour), "done", group.cells, emit, group.clues[0])) {
            changed = true;
            if (state.failure) return true;
          }
        }
      }
    }
  }
  return changed;
};
const ruleMerge = (state, emit) => {
  let changed = false;
  const known = { [LIGHT]: knownGroups(state, LIGHT), [SHADOW]: knownGroups(state, SHADOW) };
  for (let i = 0; i < state.domains.length; i++) {
    if (state.domains[i] !== ANY_COLOUR) continue;
    for (const colour of [LIGHT, SHADOW]) {
      const colourGroups = known[colour];
      const touchingGroups = /* @__PURE__ */ new Set();
      for (const neighbour of state.geometry.neighbours[i]) if (state.domains[neighbour] === colour && colourGroups.groupOf[neighbour] >= 0) touchingGroups.add(colourGroups.groupOf[neighbour]);
      if (touchingGroups.size === 0) continue;
      let clueCount = 0;
      let size = 1;
      const clues = [];
      for (const groupId of touchingGroups) {
        const group = colourGroups.groups[groupId];
        clueCount += group.clues.length;
        size += group.cells.length;
        clues.push(...group.clues);
      }
      const tooMany = clueCount > 1;
      const tooBig = clueCount === 1 && size > state.shape.clues[clues[0]];
      if (!tooMany && !tooBig) continue;
      if (narrow(state, i, otherColour(colour), "merge", clues, emit, clues[0], tooMany ? clues[1] : -1)) {
        changed = true;
        if (state.failure) return true;
        break;
      }
    }
  }
  return changed;
};
function reachFrom(state, colour, known, group, need, exclude, used) {
  used.fill(-1);
  const ownGroupId = known.groupOf[group.cells[0]];
  const queue = [];
  for (const cell of group.cells) {
    used[cell] = group.cells.length;
    queue.push(cell);
  }
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    const usedSoFar = used[cell];
    if (usedSoFar >= need) continue;
    for (const neighbour of state.geometry.neighbours[cell]) {
      if (used[neighbour] >= 0 || neighbour === exclude) continue;
      const domain = state.domains[neighbour];
      if ((domain & colour) === 0) continue;
      if (domain === colour) {
        const otherGroup = known.groups[known.groupOf[neighbour]];
        if (otherGroup && otherGroup.clues.length > 0) continue;
      } else {
        let blocked = false;
        for (const beyond of state.geometry.neighbours[neighbour]) {
          const otherGroup = state.domains[beyond] === colour ? known.groups[known.groupOf[beyond]] : void 0;
          if (otherGroup && known.groupOf[beyond] !== ownGroupId && otherGroup.clues.length > 0) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
      }
      used[neighbour] = usedSoFar + 1;
      queue.push(neighbour);
    }
  }
}
const ruleReach = (state, emit) => {
  let changed = false;
  const used = new Int16Array(state.domains.length);
  for (const colour of [LIGHT, SHADOW]) {
    const known = knownGroups(state, colour);
    const reached = new Uint8Array(state.domains.length);
    for (const group of known.groups) {
      if (group.clues.length !== 1) continue;
      const need = clueOf(state, group);
      if (group.cells.length > need) continue;
      reachFrom(state, colour, known, group, need, -1, used);
      for (let i = 0; i < used.length; i++) if (used[i] >= 0) reached[i] = 1;
    }
    for (let i = 0; i < state.domains.length; i++) {
      if (reached[i] || (state.domains[i] & colour) === 0) continue;
      if (narrow(state, i, otherColour(colour), "reach", [], emit, colour)) {
        changed = true;
        if (state.failure) return true;
      }
    }
  }
  return changed;
};
const ruleExtend = (state, emit) => {
  let changed = false;
  for (const colour of [LIGHT, SHADOW]) {
    const { groups } = knownGroups(state, colour);
    for (const group of groups) {
      if (group.clues.length > 1) continue;
      const need = group.clues.length === 1 ? clueOf(state, group) : Infinity;
      if (group.cells.length >= need) continue;
      const frontier = /* @__PURE__ */ new Set();
      for (const cell of group.cells) for (const neighbour of state.geometry.neighbours[cell]) if (state.domains[neighbour] === ANY_COLOUR) frontier.add(neighbour);
      if (frontier.size === 0) {
        state.failure = { rule: "extend", cells: group.cells.slice() };
        return true;
      }
      if (frontier.size === 1) {
        const onlyWay = frontier.values().next().value;
        if (narrow(state, onlyWay, colour, "extend", group.cells, emit, group.clues[0] ?? -1, group.clues.length === 1 ? need - group.cells.length : -1)) {
          changed = true;
          if (state.failure) return true;
        }
      }
    }
  }
  return changed;
};
const ruleCount = (state, emit) => {
  let changed = false;
  for (const colour of [LIGHT, SHADOW]) {
    let total = 0;
    for (const clueCell of state.clueCells) if (state.domains[clueCell] === colour) total += state.shape.clues[clueCell];
    let sure = 0;
    let possible = 0;
    for (let i = 0; i < state.domains.length; i++) {
      const domain = state.domains[i];
      if (domain === colour) sure++;
      if (domain & colour) possible++;
    }
    if (sure > total || possible < total) {
      state.failure = { rule: "count", cells: [] };
      return true;
    }
    if (sure === total && possible > sure) {
      for (let i = 0; i < state.domains.length; i++) if (state.domains[i] === ANY_COLOUR && narrow(state, i, otherColour(colour), "count", [], emit, colour, total)) changed = true;
    } else if (possible === total && possible > sure) {
      for (let i = 0; i < state.domains.length; i++) if (state.domains[i] === ANY_COLOUR && narrow(state, i, colour, "count", [], emit, colour, total)) changed = true;
    }
    if (state.failure) return true;
  }
  return changed;
};
const ruleCut = (state, emit) => {
  let changed = false;
  const used = new Int16Array(state.domains.length);
  for (const colour of [LIGHT, SHADOW]) {
    const known = knownGroups(state, colour);
    for (const group of known.groups) {
      if (group.clues.length !== 1) continue;
      const need = clueOf(state, group);
      const missing = need - group.cells.length;
      if (missing <= 0) continue;
      reachFrom(state, colour, known, group, need, -1, used);
      const region = [];
      for (let i = 0; i < used.length; i++) if (used[i] >= 0 && known.groupOf[i] !== known.groupOf[group.cells[0]]) region.push(i);
      if (region.length < missing) {
        state.failure = { rule: "cut", cells: group.cells.slice() };
        return true;
      }
      for (const candidate of region) {
        if (state.domains[candidate] !== ANY_COLOUR) continue;
        reachFrom(state, colour, known, group, need, candidate, used);
        let count = 0;
        for (let i = 0; i < used.length; i++) if (used[i] >= 0 && known.groupOf[i] !== known.groupOf[group.cells[0]]) count++;
        if (count < missing && narrow(state, candidate, colour, "cut", group.cells, emit, group.clues[0], missing)) {
          changed = true;
          if (state.failure) return true;
        }
      }
    }
  }
  return changed;
};
const STAGE_0_RULES = [ruleDone, ruleMerge, ruleExtend, ruleReach];
const STAGE_1_RULES = [ruleDone, ruleMerge, ruleExtend, ruleReach, ruleCount, ruleCut];
function applyRule(state, rule) {
  const changes = [];
  rule(state, (change) => changes.push(change));
  if (state.failure) return true;
  let changed = false;
  for (const change of changes) {
    const oldDomain = state.domains[change.cell];
    const newDomain = oldDomain & change.domain;
    if (newDomain === oldDomain) continue;
    if (newDomain === 0) {
      state.failure = { rule: change.rule, cells: [change.cell, ...change.reasonCells] };
      return true;
    }
    state.domains[change.cell] = newDomain;
    changed = true;
  }
  return changed;
}
function propagate(state, rules = STAGE_1_RULES) {
  for (let guard = 0; guard < 500; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (applyRule(state, rule)) changed = true;
      if (state.failure) return false;
    }
    if (!changed) return true;
  }
  return true;
}
function fieldsOf(size, cells, clues) {
  const geometry = boardGeometry(size);
  const seen = new Uint8Array(geometry.cellCount);
  const fields = [];
  for (let start2 = 0; start2 < geometry.cellCount; start2++) {
    const colour = cells[start2];
    if (seen[start2] || colour !== LIGHT && colour !== SHADOW) continue;
    const field = { colour, cells: [], clues: [], closed: true };
    const stack = [start2];
    seen[start2] = 1;
    while (stack.length > 0) {
      const cell = stack.pop();
      field.cells.push(cell);
      if (clues[cell] >= 0) field.clues.push(cell);
      for (const neighbour of geometry.neighbours[cell]) {
        const value = cells[neighbour];
        if (value === BLANK) field.closed = false;
        else if (value === colour && !seen[neighbour]) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
    fields.push(field);
  }
  return fields;
}
function satisfiesRules(puzzle, cells) {
  const size = puzzle.n * puzzle.n;
  for (let i = 0; i < size; i++) {
    const value = cells[i];
    if (value !== LIGHT && value !== SHADOW) return false;
    const givenColour = puzzle.given[i];
    if (givenColour !== 0 && givenColour !== value) return false;
  }
  for (const field of fieldsOf(puzzle.n, cells, puzzle.clues)) {
    if (field.clues.length !== 1) return false;
    if (field.cells.length !== puzzle.clues[field.clues[0]]) return false;
  }
  return true;
}
const isSolved = (puzzle, board) => satisfiesRules(puzzle, board.cells);
function findConflicts(puzzle, board) {
  const badCells = /* @__PURE__ */ new Set();
  for (const field of fieldsOf(puzzle.n, board.cells, puzzle.clues)) {
    if (field.clues.length > 1) {
      for (const clueCell of field.clues) badCells.add(clueCell);
    } else if (field.clues.length === 1) {
      const need = puzzle.clues[field.clues[0]];
      if (field.cells.length > need || field.closed && field.cells.length < need) for (const cell of field.cells) badCells.add(cell);
    } else if (field.closed) {
      for (const cell of field.cells) badCells.add(cell);
    }
  }
  return Array.from(badCells).sort((a, b) => a - b);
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
    for (const option of [LIGHT, SHADOW]) {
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
const passesStage1Rules = (trial) => propagate(trial, STAGE_1_RULES);
function passesWithProbes(trial) {
  for (let guard = 0; guard < 60; guard++) {
    if (!propagate(trial, STAGE_1_RULES)) return false;
    if (trial.complete) return true;
    const found = probeSweep(trial, passesStage1Rules);
    if (found === 0) return true;
  }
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
      const found = probeSweep(state, passesStage1Rules);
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
function sameDomains(before, after) {
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) return false;
  return true;
}
function finish(result, state, puzzle) {
  if (!state.failure && state.complete) result.solved = satisfiesRules(puzzle, Array.from(state.domains));
  result.score = result.stage * 1e3 + result.probes * 40 + result.deepProbes * 160;
  return result;
}
function solve(start2, puzzle, limit = 2, rules = STAGE_1_RULES, maxNodes = 6e4) {
  const solutions = [];
  let nodes = 0;
  let gaveUp = false;
  const geometry = start2.geometry;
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
    for (let i = 0; i < geometry.cellCount; i++) {
      if (state.domains[i] !== ANY_COLOUR) continue;
      let score = 0;
      for (const neighbour of geometry.neighbours[i]) if (state.domains[neighbour] !== ANY_COLOUR) score++;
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
    for (const colour of [LIGHT, SHADOW]) {
      const child = state.clone();
      child.domains[branchCell] = colour;
      search(child);
      if (solutions.length >= limit || gaveUp) return;
    }
  };
  search(start2.clone());
  return { solutions, nodes, gaveUp };
}
const GENERATOR_VERSION = 1;
const TIERS = {
  easy: { removeWith: 0, needs: (result) => result.stage === 0, minFields: 6, maxField: 7, maxSingles: (size) => size },
  medium: { removeWith: 1, needs: (result) => result.stage === 1, minFields: 7, maxField: 9, maxSingles: (size) => size },
  hard: { removeWith: 2, needs: (result) => result.stage === 2 && result.probes < 30, minFields: 10, maxField: 12, maxSingles: (size) => size - 2 },
  expert: { removeWith: 2, needs: (result) => result.stage >= 2 && result.probes + result.deepProbes * 3 >= 30, minFields: 12, maxField: 14, maxSingles: (size) => size - 3 }
};
function randomBoard(random, size, tier) {
  const geometry = boardGeometry(size);
  const noClues = new Array(geometry.cellCount).fill(-1);
  const cells = Array.from({ length: geometry.cellCount }, () => random.chance(0.5) ? LIGHT : SHADOW);
  const maxSingles = tier.maxSingles(size);
  const penalty = (list) => {
    let total = 0;
    let singles = 0;
    for (const field of list) {
      if (field.cells.length > tier.maxField) total += (field.cells.length - tier.maxField) ** 2;
      if (field.cells.length === 1) singles++;
    }
    if (singles > maxSingles) total += 2 * (singles - maxSingles);
    if (list.length < tier.minFields) total += 3 * (tier.minFields - list.length);
    return total;
  };
  let fields = fieldsOf(size, cells, noClues);
  let currentPenalty = penalty(fields);
  for (let step = 0; step < 40 * geometry.cellCount && currentPenalty > 0; step++) {
    let cell;
    const roll = random.nextFloat();
    const badFields = fields.filter((field) => field.cells.length > tier.maxField || field.cells.length === 1);
    if (roll < 0.7 && badFields.length > 0) cell = random.pickOne(random.pickOne(badFields).cells);
    else cell = random.nextInt(geometry.cellCount);
    cells[cell] = otherColour(cells[cell]);
    const nextFields = fieldsOf(size, cells, noClues);
    const nextPenalty = penalty(nextFields);
    if (nextPenalty <= currentPenalty) {
      fields = nextFields;
      currentPenalty = nextPenalty;
    } else cells[cell] = otherColour(cells[cell]);
  }
  return currentPenalty === 0 ? cells : null;
}
const hasUniqueSolution = (puzzle, solution) => {
  const search = solve(initialState(puzzle), puzzle, 2);
  const onlySolution = search.solutions[0];
  return !search.gaveUp && search.solutions.length === 1 && !!onlySolution && onlySolution.every((value, i) => value === solution[i]);
};
function buildPuzzle(difficulty, seed, random) {
  const size = SIZES[difficulty];
  const geometry = boardGeometry(size);
  const cellCount = geometry.cellCount;
  const tier = TIERS[difficulty];
  const solution = randomBoard(random, size, tier);
  if (!solution) {
    return null;
  }
  const fieldList = fieldsOf(size, solution, new Array(cellCount).fill(-1));
  const clues = new Array(cellCount).fill(-1);
  const given = new Array(cellCount).fill(0);
  for (const field of fieldList) {
    const cell = random.pickOne(field.cells);
    clues[cell] = field.cells.length;
    given[cell] = field.colour;
  }
  const shape = { n: size, clues, given };
  const numbered = given.slice();
  for (let repair = 0; repair < cellCount; repair++) {
    if (grade(shape, tier.removeWith).solved) break;
    const state = initialState(shape);
    propagate(state, tier.removeWith === 0 ? STAGE_0_RULES : STAGE_1_RULES);
    const undecided = state.undecidedCells();
    const pool = undecided.length > 0 ? undecided : [...Array(cellCount).keys()].filter((i) => given[i] === 0);
    const cell = random.pickOne(pool);
    given[cell] = solution[cell];
  }
  if (!grade(shape, tier.removeWith).solved) {
    return null;
  }
  const removable = [];
  for (let i = 0; i < cellCount; i++) if (given[i] !== 0 && numbered[i] === 0) removable.push(i);
  random.shuffle(removable);
  for (const cell of removable) {
    const keep = given[cell];
    given[cell] = 0;
    if (!grade(shape, tier.removeWith).solved) given[cell] = keep;
  }
  const result = grade(shape, 3);
  if (!result.solved) {
    return null;
  }
  if (!tier.needs(result)) {
    return null;
  }
  if (!hasUniqueSolution(shape, solution)) {
    return null;
  }
  return { v: 1, seed, difficulty, variant: "classic", n: size, clues, given, solution, score: result.score };
}
function generateFieldsPuzzle(difficulty, seed, _variant = "classic") {
  const seedRandom = new SeededRandom(mixSeed("fields", GENERATOR_VERSION, difficulty, seed));
  for (let attempt = 0; attempt < 600; attempt++) {
    const puzzle = buildPuzzle(difficulty, seed, seedRandom.fork());
    if (puzzle) return puzzle;
  }
  throw new Error(`Fields: could not make a ${difficulty} puzzle for seed ${seed}`);
}
const colourName = (colour) => colour === LIGHT ? "light" : "shadow";
const answerOf = (colour) => colour === LIGHT ? "light" : "shadow";
const cellsWord = (count) => count === 1 ? "1 cell" : `${count} cells`;
function deductionsBy(rule, state, board, puzzle) {
  const deductions = [];
  const probe = state.clone();
  rule(probe, (change) => {
    if (board.cells[change.cell] !== BLANK || puzzle.given[change.cell] !== 0) return;
    if (change.domain === LIGHT || change.domain === SHADOW) deductions.push({ cell: change.cell, colour: change.domain, change });
  });
  deductions.sort((a, b) => a.cell - b.cell);
  return deductions;
}
function explain(puzzle, deduction) {
  const size = puzzle.n;
  const where = cellName(deduction.cell, size);
  const colour = deduction.colour;
  const change = deduction.change;
  const clueAt = (cell) => cell !== void 0 && cell >= 0 ? `${puzzle.clues[cell]} at ${cellName(cell, size)}` : "number";
  const other = colourName(otherColour(colour));
  switch (change.rule) {
    case "done": {
      const size2 = change.firstDetail !== void 0 && change.firstDetail >= 0 ? puzzle.clues[change.firstDetail] : 0;
      return `A field is exactly as big as its number. The ${clueAt(change.firstDetail)} already has all ${cellsWord(size2)}, so its field is finished and cannot grow: every cell touching it, including ${where}, must be the other colour, ${colourName(colour)}.`;
    }
    case "merge": {
      if (change.secondDetail !== void 0 && change.secondDetail >= 0) {
        return `Every field has exactly one number, so two numbered fields of the same colour may never touch. ${where} touches the field of the ${clueAt(change.firstDetail)} and the field of the ${clueAt(change.secondDetail)}; if it were ${other} it would join them into one field with two numbers. So it must be ${colourName(colour)}.`;
      }
      return `A field may not grow past its number. If ${where} were ${other}, it would join the field of the ${clueAt(change.firstDetail)} to other ${other} cells and make it bigger than its number. So it must be ${colourName(colour)}.`;
    }
    case "extend":
      if (change.firstDetail !== void 0 && change.firstDetail >= 0) {
        return `A field has to grow until it is the size of its number. The field of the ${clueAt(change.firstDetail)} still needs ${cellsWord(change.secondDetail ?? 1)}, and ${where} is the only open cell next to it, so the field must grow there: it is ${colourName(colour)}.`;
      }
      return `Every field needs a number. This group of ${colourName(colour)} cells has none yet, and ${where} is its only way out towards one, so it must be ${colourName(colour)} too.`;
    case "reach":
      return `Every cell belongs to some numbered field. No ${other} number is big enough to stretch all the way to ${where}, so it cannot be ${other}: it must be ${colourName(colour)}.`;
    case "count": {
      const total = change.secondDetail ?? 0;
      return change.firstDetail === colour ? `The ${colourName(colour)} numbers add up to the number of ${colourName(colour)} cells. Here they add up to ${total}, and only ${total} cells can still be ${colourName(colour)}, so every one of them must be, including ${where}.` : `The ${other} numbers add up to the number of ${other} cells. Here they add up to ${total}, and ${total} cells are already ${other}, so every other cell must be ${colourName(colour)}, including ${where}.`;
    }
    case "cut":
      return `A field has to reach the size of its number. The field of the ${clueAt(change.firstDetail)} still needs ${cellsWord(change.secondDetail ?? 1)}, and every way to find that many cells passes through ${where}, so it must be ${colourName(colour)}.`;
    default:
      return `${where} must be ${colourName(colour)}.`;
  }
}
function failReason(rule) {
  switch (rule) {
    case "done":
      return "a field would end up with the wrong number of cells, or with two numbers";
    case "merge":
      return "two numbers would be forced into one field";
    case "extend":
      return "a field would be shut in with too few cells";
    case "reach":
      return "some cells could not belong to any number";
    case "count":
      return "the numbers could no longer add up to the cells of each colour";
    case "cut":
      return "a field could no longer reach the size of its number";
    default:
      return "the rules could no longer be met";
  }
}
function probeHint(puzzle, board, state) {
  for (let cell = 0; cell < state.domains.length; cell++) {
    if (board.cells[cell] !== BLANK || puzzle.given[cell] !== 0 || state.domains[cell] !== ANY_COLOUR) continue;
    for (const option of [LIGHT, SHADOW]) {
      const trial = state.clone();
      trial.domains[cell] = option;
      if (propagate(trial, STAGE_1_RULES)) continue;
      const failure = trial.failure;
      const correct = otherColour(option);
      return {
        text: `No single rule settles a cell now, so try one. Suppose ${cellName(cell, puzzle.n)} were ${colourName(option)} and follow what that forces: ${failReason(failure.rule)}. So it cannot be ${colourName(option)}; it must be ${colourName(correct)}.`,
        tone: "info",
        targets: [cell],
        related: failure.cells.filter((failedCell) => failedCell !== cell && failedCell >= 0).slice(0, 5),
        answer: { cell, value: answerOf(correct) }
      };
    }
  }
  return null;
}
function conflictText(puzzle, board) {
  for (const field of fieldsOf(puzzle.n, board.cells, puzzle.clues)) {
    const colour = colourName(field.colour);
    if (field.clues.length > 1) {
      const numbers = field.clues.map((cell) => `${puzzle.clues[cell]} at ${cellName(cell, puzzle.n)}`);
      return `Every field has exactly one number, but this ${colour} field holds ${field.clues.length}: the ${numbers.join(" and the ")}. Some cell joining them must be the other colour.`;
    }
    if (field.clues.length === 1) {
      const clueCell = field.clues[0];
      const need = puzzle.clues[clueCell];
      if (field.cells.length > need) return `A field is exactly as big as its number. The field of the ${need} at ${cellName(clueCell, puzzle.n)} already has ${cellsWord(field.cells.length)}, ${field.cells.length - need} too many.`;
      if (field.closed && field.cells.length < need) return `A field is exactly as big as its number. The field of the ${need} at ${cellName(clueCell, puzzle.n)} is shut in with only ${cellsWord(field.cells.length)}, so it can never reach ${need}.`;
    } else if (field.closed) {
      return `Every field needs a number. These ${colour} cells are shut in by the other colour and have none, so one of them is wrong.`;
    }
  }
  return "A field on the board already breaks a rule. The highlighted cells are where; undo or clear a colour there.";
}
function fieldsHint(puzzle, board) {
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: conflictText(puzzle, board),
      tone: "warn",
      targets: conflicts,
      related: []
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0];
    return {
      text: `The colour at ${cellName(cell, puzzle.n)} is wrong: in the solution that cell is ${colourName(puzzle.solution[cell])}. Fix it before going on, or the next steps will go astray.`,
      tone: "warn",
      targets: [cell],
      related: []
    };
  }
  const state = stateFromColours(puzzle, board.cells);
  const check = state.clone();
  if (!propagate(check, STAGE_1_RULES)) return null;
  for (const rule of [ruleDone, ruleMerge, ruleExtend, ruleReach, ruleCount, ruleCut]) {
    const deduction = deductionsBy(rule, state, board, puzzle)[0];
    if (deduction) {
      return {
        text: explain(puzzle, deduction),
        tone: "info",
        targets: [deduction.cell],
        related: deduction.change.reasonCells.filter((cell) => cell !== deduction.cell && cell >= 0).slice(0, 8),
        answer: { cell: deduction.cell, value: answerOf(deduction.colour) }
      };
    }
  }
  const trial = probeHint(puzzle, board, state);
  if (trial) return trial;
  for (let i = 0; i < state.domains.length; i++) {
    if (board.cells[i] !== BLANK || puzzle.given[i] !== 0) continue;
    const correct = puzzle.solution[i];
    return {
      text: `${cellName(i, puzzle.n)} must be ${colourName(correct)}, but no short rule shows it. Try it the other way and follow the consequences through several steps.`,
      tone: "info",
      targets: [i],
      related: [],
      answer: { cell: i, value: answerOf(correct) }
    };
  }
  return null;
}
function fieldsReveal(puzzle, board) {
  let cell = findWrongCells(puzzle, board)[0];
  if (cell === void 0) {
    const hint = fieldsHint(puzzle, board);
    if (hint && hint.tone === "info" && hint.targets.length === 1) cell = hint.targets[0];
  }
  if (cell === void 0) cell = board.cells.findIndex((value, i) => value === BLANK && puzzle.given[i] === 0);
  if (cell < 0) return null;
  const cells = board.cells.slice();
  cells[cell] = puzzle.solution[cell];
  return { board: { cells }, cells: [cell] };
}
function assistFill(puzzle, board) {
  const state = stateFromColours(puzzle, board.cells);
  const afterRule = state.clone();
  applyRule(afterRule, ruleDone);
  if (afterRule.failure) return [];
  const fills = [];
  for (let i = 0; i < afterRule.domains.length; i++) {
    const domain = afterRule.domains[i];
    if (board.cells[i] === BLANK && puzzle.given[i] === 0 && (domain === LIGHT || domain === SHADOW)) fills.push({ cell: i, colour: domain });
  }
  return fills;
}
const parseNumberArray = (value, length, min, max) => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value;
};
function parseFieldsPuzzle(raw) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 3, 12)) return null;
  const cellCount = size * size;
  if (!isIntegerInRange(raw.seed, 0, 4294967295) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== "classic") return null;
  const clues = parseNumberArray(raw.clues, cellCount, -1, cellCount);
  const given = parseNumberArray(raw.given, cellCount, 0, 2);
  const solution = parseNumberArray(raw.solution, cellCount, 1, 2);
  if (!clues || !given || !solution) return null;
  for (let i = 0; i < cellCount; i++) if (clues[i] >= 0 && given[i] === 0) return null;
  const score = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle = { v: 1, n: size, seed: raw.seed, difficulty: raw.difficulty, variant: "classic", clues, given, solution, score };
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}
function newFieldsBoard(puzzle) {
  return { cells: puzzle.given.slice() };
}
function parseFieldsBoard(puzzle, raw) {
  if (!isPlainObject(raw)) return null;
  const cells = parseNumberArray(raw.cells, puzzle.n * puzzle.n, 0, 2);
  if (!cells) return null;
  return { cells: cells.map((value, i) => puzzle.given[i] !== 0 ? puzzle.given[i] : value) };
}
const boardsEqual = (first, second) => first.cells.length === second.cells.length && first.cells.every((value, i) => value === second.cells[i]);
const fieldsSolution = (puzzle) => ({ cells: puzzle.solution.slice() });
const fieldsDefinition = {
  id: "fields",
  name: "Fields",
  storageKey: "fields.save.v1",
  variants: [{ id: "classic", label: "Classic" }],
  variantTitle: "Style",
  generate: (difficulty, seed, variant) => generateFieldsPuzzle(difficulty, seed, variant),
  parsePuzzle: parseFieldsPuzzle,
  newBoard: newFieldsBoard,
  parseBoard: parseFieldsBoard,
  boardsEqual,
  solution: fieldsSolution,
  isSolved,
  hasProgress: (puzzle, board) => board.cells.some((value, i) => puzzle.given[i] === 0 && value !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: fieldsHint,
  reveal: fieldsReveal,
  sizeLabel: (puzzle) => `${puzzle.n}×${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n
};
function nextValue(current) {
  if (current === BLANK) return LIGHT;
  if (current === LIGHT) return SHADOW;
  return BLANK;
}
function withAssist(puzzle, board) {
  const fills = assistFill(puzzle, board);
  if (fills.length === 0) return board;
  const cells = board.cells.slice();
  for (const { cell, colour } of fills) cells[cell] = colour;
  return { cells };
}
const PALETTES = [
  {
    id: "dusk",
    label: "Dusk",
    dark: { light: "#E8DFC2", lightInk: "#25232B", shadow: "#3B4270", shadowInk: "#E9EBFF" },
    light: { light: "#F6EDCB", lightInk: "#2A2830", shadow: "#454E8A", shadowInk: "#F1F2FF" }
  },
  {
    id: "meadow",
    label: "Meadow",
    dark: { light: "#D4EBD0", lightInk: "#1D2B1F", shadow: "#245A44", shadowInk: "#E3F7EC" },
    light: { light: "#DDF3D8", lightInk: "#1D2B1F", shadow: "#2F7A5C", shadowInk: "#F0FFF7" }
  },
  {
    id: "rose",
    label: "Rose",
    dark: { light: "#F2D6DC", lightInk: "#34202A", shadow: "#7A2F52", shadowInk: "#FFE6F0" },
    light: { light: "#FADDE3", lightInk: "#34202A", shadow: "#9B3C68", shadowInk: "#FFF0F6" }
  },
  {
    id: "mono",
    label: "Mono",
    dark: { light: "#E9ECEF", lightInk: "#1C1F22", shadow: "#2B3036", shadowInk: "#ECEFF1" },
    light: { light: "#F4F6F7", lightInk: "#1C1F22", shadow: "#3A4048", shadowInk: "#F4F6F7" }
  }
];
const DEFAULT_PALETTE = "dusk";
const paletteById = (id) => PALETTES.find((palette) => palette.id === id) ?? PALETTES[0];
function fieldColours(paletteId, theme = siteTheme.get()) {
  return paletteById(paletteId)[theme];
}
let activePaletteId = DEFAULT_PALETTE;
function setActivePalette(id) {
  const next = paletteById(id).id;
  if (next === activePaletteId) return false;
  activePaletteId = next;
  return true;
}
function fieldVariables(theme) {
  const colours = fieldColours(activePaletteId, theme);
  return { "--fld-light": colours.light, "--fld-light-ink": colours.lightInk, "--fld-shadow": colours.shadow, "--fld-shadow-ink": colours.shadowInk };
}
registerThemeExtension(fieldVariables);
function paletteSwatch(palette) {
  const colours = palette.dark;
  return `<svg viewBox="0 0 36 36" class="king" aria-hidden="true"><rect x="3" y="7" width="15" height="22" rx="4" fill="${colours.light}"/><rect x="18" y="7" width="15" height="22" rx="4" fill="${colours.shadow}"/></svg>`;
}
const SETTING_PALETTE = "palette";
const SETTING_FINISHED = "finished";
function createFieldsBoardView(host) {
  const boardElement = createElement("div", { class: "board fld-board", role: "grid", "aria-label": "Fields board" });
  const frame = createElement("div", { class: "board-frame fld-frame" }, boardElement);
  let cellElements = [];
  let builtFor = "";
  let size = 0;
  let current = null;
  let side = 0;
  let focusCell = 0;
  const buildKey = (puzzle) => `${puzzle.seed}|${puzzle.n}|${puzzle.given.join("")}|${puzzle.clues.join(",")}`;
  function build(puzzle) {
    size = puzzle.n;
    boardElement.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardElement.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    boardElement.replaceChildren();
    cellElements = [];
    for (let cell = 0; cell < size * size; cell++) {
      const clueLabel = createElement("span", { class: "clue-num" });
      const pin = createElement("span", { class: "pin" });
      const element = createElement("div", { class: "cell fld-cell", role: "gridcell", "data-i": cell, tabindex: cell === 0 ? "0" : "-1" }, pin, clueLabel);
      boardElement.append(element);
      cellElements.push({ element, clueLabel });
    }
    builtFor = buildKey(puzzle);
  }
  const cellName2 = (cell) => `Row ${Math.floor(cell / size) + 1}, column ${cell % size + 1}`;
  function paint(render) {
    const { puzzle, board } = render;
    const colours = fieldColours(host.setting("palette", DEFAULT_PALETTE), siteTheme.get());
    boardElement.style.setProperty("--fld-light", colours.light);
    boardElement.style.setProperty("--fld-light-ink", colours.lightInk);
    boardElement.style.setProperty("--fld-shadow", colours.shadow);
    boardElement.style.setProperty("--fld-shadow-ink", colours.shadowInk);
    const showFinished = host.setting(SETTING_FINISHED, true);
    const hintOn = !!render.hint;
    const focus = /* @__PURE__ */ new Set([...render.hint?.targets ?? [], ...render.hint?.related ?? []]);
    const targets = new Set(render.hint?.targets ?? []);
    const badCells = /* @__PURE__ */ new Set([...render.conflicts, ...render.wrong]);
    const flashing = new Set(render.revealedCells);
    boardElement.classList.toggle("solved", render.solved);
    const finished = /* @__PURE__ */ new Set();
    if (showFinished) {
      for (const field of fieldsOf(size, board.cells, puzzle.clues)) {
        if (field.clues.length === 1 && field.cells.length === puzzle.clues[field.clues[0]]) for (const cell of field.cells) finished.add(cell);
      }
    }
    for (let cell = 0; cell < size * size; cell++) {
      const parts = cellElements[cell];
      const value = board.cells[cell];
      const clue = puzzle.clues[cell];
      const locked = isLocked(puzzle, cell);
      const classes = ["cell", "fld-cell"];
      if (value === LIGHT) classes.push("f-light");
      else if (value === SHADOW) classes.push("f-shadow");
      if (clue >= 0) classes.push("has-clue");
      if (locked && clue < 0) classes.push("given");
      if (finished.has(cell)) classes.push("finished");
      if (badCells.has(cell)) classes.push("conflict");
      if (hintOn && !focus.has(cell)) classes.push("dim");
      if (targets.has(cell)) classes.push("target");
      else if (focus.has(cell)) classes.push("related");
      if (flashing.has(cell)) classes.push("reveal-flash");
      if (cell === focusCell && !render.solved) classes.push("focused");
      const className = classes.join(" ");
      if (parts.element.className !== className) parts.element.className = className;
      const text = clue >= 0 ? String(clue) : "";
      if (parts.clueLabel.textContent !== text) parts.clueLabel.textContent = text;
      const label = clue >= 0 ? `${clue}, ` : "";
      const colourText = value === LIGHT ? "light" : value === SHADOW ? "shadow" : "blank";
      const ariaLabel = `${cellName2(cell)}, ${label}${colourText}${locked ? ", fixed" : ""}`;
      if (parts.element.getAttribute("aria-label") !== ariaLabel) parts.element.setAttribute("aria-label", ariaLabel);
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
    if (host.setting("assist", false)) host.setBoard(withAssist(host.puzzle(), host.board()));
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
        cellElements[next]?.element.focus();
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
function sketch(rows) {
  const n = rows.length;
  const text = [...rows.join("")];
  const solution = text.map((char) => char.toLowerCase() === "l" ? LIGHT : SHADOW);
  const numbered = text.map((char) => char === "L" || char === "S");
  const clues = text.map(() => -1);
  for (const field of fieldsOf(n, solution, clues)) for (const cell of field.cells) if (numbered[cell]) clues[cell] = field.cells.length;
  return {
    v: 1,
    seed: 0,
    difficulty: "easy",
    variant: "",
    n,
    clues,
    given: solution.map((colour, i) => numbered[i] ? colour : 0),
    solution,
    score: 0
  };
}
function start(puzzle, rows) {
  const text = [...rows.join("")];
  const board = fieldsDefinition.newBoard(puzzle);
  return { cells: board.cells.map((value, i) => puzzle.given[i] ? value : text[i] === "l" ? LIGHT : text[i] === "s" ? SHADOW : BLANK) };
}
function fieldsTutorial() {
  const first = sketch(["Lls", "lss", "ssS"]);
  const second = sketch(["Lls", "ssS", "llL"]);
  return [
    {
      title: "Light and shadow",
      text: "Every cell ends up light or shadow. Cells of the same colour that touch along a side make one field. Tap a cell once for light, twice for shadow and a third time to clear it. You can also drag to paint.",
      task: "Make the top middle cell light (one tap) and the centre cell shadow (two taps).",
      doneText: "Now there are two fields: a light one of 3 cells and a shadow one of 6.",
      stage: { puzzle: first, board: start(first, ["..s", "l.s", "ss."]), highlight: [1, 4] }
    },
    {
      title: "One number per field",
      text: "Every field holds exactly one number, and the number is how many cells the field has. Numbered cells start coloured.",
      task: "Colour the other cells so that every field has as many cells as its number.",
      doneText: "Every field has one number and the right size.",
      stage: { puzzle: second }
    },
    {
      title: "Keeping fields apart",
      text: "Two fields of the same colour never touch along a side: if they did, they would be one field. A field with two numbers, or with too many cells, turns red.",
      task: "The light 2 and the light 3 have run into each other. Change one cell to split them.",
      doneText: "Split apart, with shadow between them.",
      stage: { puzzle: second, board: start(second, ["lls", "sls", "lll"]) }
    },
    {
      title: "Ready",
      text: "Bigger boards work the same way. Start from the numbers: a 1 is a field on its own, so every cell beside it takes the other colour. If you get stuck, Hint explains the next step and the reason for it."
    }
  ];
}
const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M10 10h16v9h-7v10h-9z" fill="var(--fld-light)"/>
<path d="M26 10h12v14h-12z" fill="var(--fld-shadow)"/>
<path d="M19 29h-9v9h14v-9z" fill="var(--fld-shadow)"/>
<path d="M24 24h14v14h-14z" fill="var(--fld-light)"/></svg>`;
function boardPicture(puzzle) {
  const size = puzzle.n;
  const rects = [];
  for (let i = 0; i < size * size; i++) {
    const fill = puzzle.solution[i] === LIGHT ? "var(--fld-light)" : "var(--fld-shadow)";
    rects.push(`<rect x="${i % size}" y="${Math.floor(i / size)}" width="1.02" height="1.02" fill="${fill}"/>`);
  }
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${rects.join("")}</svg>`;
}
const fieldsUi = {
  definition: fieldsDefinition,
  tagline: "Split the board into light and shadow fields.",
  logo: LOGO,
  rules: [
    { title: "The goal", body: "Colour every cell light or shadow. Cells of the same colour that touch along a side make one field." },
    {
      title: "The numbers",
      body: "Every field holds exactly one number, and the number is how many cells the field has. Numbered cells start coloured, and some plain cells start coloured too."
    },
    {
      title: "Keeping fields apart",
      body: "Two fields of the same colour never touch along a side (they would be one field). So a field is always ringed by cells of the other colour or by the edge of the board."
    },
    { title: "Marking", body: "Tap a cell to make it light, tap again for shadow, and again to clear it. Drag across cells to paint. A finished field fades its number." },
    { title: "Hints", body: "A hint names the clearest next step and explains the rule behind it, or warns you about a wrong colour first. Using a hint or Reveal means the puzzle no longer counts as solved without help." }
  ],
  tutorial: fieldsTutorial,
  assist: { name: "Surround finished fields", description: "After you colour a cell, colour the cells around every field that already has its number of cells." },
  hintDescription: "Show the Hint button. A hint names the next sure step and the rule behind it.",
  revealDescription: "Show the Reveal button, which fixes a wrong cell or fills in one correct cell.",
  deleteSummary: "your Fields progress, statistics, daily records and settings",
  statsNote: "Daily puzzles are not counted in these totals.",
  createBoardView: (host) => createFieldsBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: "Colours",
        className: "glyph-group",
        rows: [
          createPickerRow(
            "Light and shadow",
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value)
          ),
          createToggleRow("Fade finished fields", "Dim the numbers of fields that already have the right number of cells.", () => store.setting(SETTING_FINISHED, true), (on) => store.setSetting(SETTING_FINISHED, on))
        ]
      }
    ];
  },
  completionBadge: (session) => `<div class="badge-fields">${boardPicture(session.puzzle)}</div>`,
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
    "" + new URL("generator.worker-Dq3fKIrY.js", import.meta.url).href,
    {
      name: options?.name
    }
  );
}
const spawnFieldsWorker = () => {
  if (typeof Worker === "undefined") return null;
  return new WorkerWrapper();
};
async function mount(host, shell) {
  return mountGame(host, shell, { ui: fieldsUi, spawnWorker: spawnFieldsWorker });
}
const gameModule = { mount };
export {
  gameModule,
  mount
};
