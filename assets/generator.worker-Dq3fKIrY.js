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
  const BLANK = 0;
  const LIGHT = 1;
  const SHADOW = 2;
  const otherColour = (colour) => colour === LIGHT ? SHADOW : LIGHT;
  const SIZES = { easy: 5, medium: 6, hard: 8, expert: 9 };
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
    for (let start = 0; start < size; start++) {
      if (state.domains[start] !== colour || groupOf[start] >= 0) continue;
      const group = { cells: [], clues: [] };
      const stack = [start];
      groupOf[start] = groups.length;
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
    for (let start = 0; start < geometry.cellCount; start++) {
      const colour = cells[start];
      if (seen[start] || colour !== LIGHT && colour !== SHADOW) continue;
      const field = { colour, cells: [], clues: [], closed: true };
      const stack = [start];
      seen[start] = 1;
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
  function solve(start, puzzle, limit = 2, rules = STAGE_1_RULES, maxNodes = 6e4) {
    const solutions = [];
    let nodes = 0;
    let gaveUp = false;
    const geometry = start.geometry;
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
    search(start.clone());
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
  serveGenerator(generateFieldsPuzzle);
})();
