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
  function runLengths(mask) {
    if (mask === 0) return [];
    if (mask === 255) return [8];
    let start = 0;
    while (mask >> start & 1) start++;
    const lengths = [];
    let run = 0;
    for (let step = 1; step <= 8; step++) {
      const position = (start + step) % 8;
      if (mask >> position & 1) run++;
      else if (run > 0) {
        lengths.push(run);
        run = 0;
      }
    }
    if (run > 0) lengths.push(run);
    return lengths.sort((a, b) => b - a);
  }
  const codeOf = (lengths) => lengths.reduce((code, length) => code * 10 + length, 0);
  const RUN_CODE = (() => {
    const codes = new Uint16Array(256);
    for (let mask = 0; mask < 256; mask++) codes[mask] = codeOf(runLengths(mask));
    return codes;
  })();
  const MASKS_BY_CODE = (() => {
    const byCode = /* @__PURE__ */ new Map();
    for (let mask = 0; mask < 256; mask++) {
      const code = RUN_CODE[mask];
      let list = byCode.get(code);
      if (!list) byCode.set(code, list = []);
      list.push(mask);
    }
    return byCode;
  })();
  function ringMask(geometry, centre, filled) {
    const ring = geometry.ring[centre];
    let mask = 0;
    for (let position = 0; position < 8; position++) {
      const cell = ring[position];
      if (cell >= 0 && filled(cell)) mask |= 1 << position;
    }
    return mask;
  }
  function runCodeAround(geometry, centre, filled) {
    return RUN_CODE[ringMask(geometry, centre, filled)];
  }
  const INK_A = 1;
  const INK_B = 2;
  const inkCount = (variant) => variant === "two" ? 2 : 1;
  const SIZES = { easy: 5, medium: 6, hard: 7, expert: 8 };
  const RIBBON_SIZE = 6;
  const FREE = 0;
  const GIVEN_A = 1;
  const GIVEN_B = 2;
  const FIXED_EMPTY = 3;
  const PUZZLE_FORMAT = 2;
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
  function clueOptions(shape, geometry, clueCell, domainOf) {
    const ring = geometry.ring[clueCell];
    let allowA = 0;
    let allowB = 0;
    let allowEmpty = 0;
    for (let position = 0; position < 8; position++) {
      const cell = ring[position];
      const bit = 1 << position;
      if (cell < 0) {
        allowEmpty |= bit;
        continue;
      }
      const domain = domainOf(cell);
      if (domain & INK_A_BIT) allowA |= bit;
      if (domain & INK_B_BIT) allowB |= bit;
      if (domain & EMPTY_BIT) allowEmpty |= bit;
    }
    const masksA = MASKS_BY_CODE.get(shape.clues[clueCell]) ?? [];
    const masksB = shape.inks === 2 ? MASKS_BY_CODE.get(shape.cluesB[clueCell]) ?? [] : [0];
    const options = [];
    for (const a of masksA) {
      if (a & ~allowA) continue;
      for (const b of masksB) {
        if (b & ~allowB || a & b) continue;
        if (~(a | b) & 255 & ~allowEmpty) continue;
        options.push({ a, b });
      }
    }
    return options;
  }
  const optionBit = (option, position) => option.a >> position & 1 ? INK_A_BIT : option.b >> position & 1 ? INK_B_BIT : EMPTY_BIT;
  const ruleClue = (state, emit) => {
    let changed = false;
    const { geometry } = state;
    const domainOf = (cell) => state.domains[cell];
    for (let i = 0; i < state.domains.length; i++) {
      if (state.shape.clues[i] < 0) continue;
      const ring = geometry.ring[i];
      const options = clueOptions(state.shape, geometry, i, domainOf);
      if (options.length === 0) {
        state.failure = { rule: "clue", cells: [i] };
        return true;
      }
      for (let position = 0; position < 8; position++) {
        const cell = ring[position];
        if (cell < 0) continue;
        let allowed = 0;
        for (const option of options) allowed |= optionBit(option, position);
        if (narrow(state, cell, allowed, "clue", [i], emit)) changed = true;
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
  const PAIR_COMBINATION_LIMIT = 6e3;
  const rulePair = (state, emit) => {
    let changed = false;
    const { geometry } = state;
    const size = geometry.size;
    const domainOf = (cell) => state.domains[cell];
    const clueCells = [];
    for (let i = 0; i < state.domains.length; i++) if (state.shape.clues[i] >= 0) clueCells.push(i);
    for (let firstIndex = 0; firstIndex < clueCells.length; firstIndex++) {
      const firstClue = clueCells[firstIndex];
      const firstRing = geometry.ring[firstClue];
      for (let secondIndex = firstIndex + 1; secondIndex < clueCells.length; secondIndex++) {
        const secondClue = clueCells[secondIndex];
        if (Math.abs((firstClue / size | 0) - (secondClue / size | 0)) > 2 || Math.abs(firstClue % size - secondClue % size) > 2) continue;
        const secondRing = geometry.ring[secondClue];
        const unionCells = [];
        const indexOf = (cell) => {
          let index = unionCells.indexOf(cell);
          if (index < 0) index = unionCells.push(cell) - 1;
          return index;
        };
        const firstAt = firstRing.map((cell) => cell < 0 ? -1 : indexOf(cell));
        const secondAt = secondRing.map((cell) => cell < 0 ? -1 : indexOf(cell));
        const sharedPositions = [];
        for (let position = 0; position < 8; position++) {
          const index = secondAt[position];
          if (index < 0) continue;
          const firstPosition = firstAt.indexOf(index);
          if (firstPosition >= 0) sharedPositions.push([firstPosition, position]);
        }
        if (sharedPositions.length === 0) continue;
        if (sharedPositions.every(([firstPosition]) => isSingle(domainOf(firstRing[firstPosition])))) continue;
        const firstOptions = clueOptions(state.shape, geometry, firstClue, domainOf);
        const secondOptions = clueOptions(state.shape, geometry, secondClue, domainOf);
        if (firstOptions.length === 0 || secondOptions.length === 0) {
          state.failure = { rule: "pair", cells: [firstClue, secondClue] };
          return true;
        }
        if (firstOptions.length < 2 && secondOptions.length < 2) continue;
        if (firstOptions.length * secondOptions.length > PAIR_COMBINATION_LIMIT * 8) continue;
        const sharedKey = (option, positionOf) => {
          let key = 0;
          for (const pair of sharedPositions) key = key * 8 + optionBit(option, positionOf(pair));
          return key;
        };
        const byKey = /* @__PURE__ */ new Map();
        for (const option of secondOptions) {
          const key = sharedKey(option, (pair) => pair[1]);
          let list = byKey.get(key);
          if (!list) byKey.set(key, list = []);
          list.push(option);
        }
        const unionCount = unionCells.length;
        const blocks = [];
        const seenBlocks = /* @__PURE__ */ new Set();
        for (const cell of unionCells) {
          for (const blockId of geometry.blocksOf[cell]) {
            if (seenBlocks.has(blockId)) continue;
            seenBlocks.add(blockId);
            const indices = [];
            let possible = true;
            for (const blockCell of geometry.blocks[blockId]) {
              const index = unionCells.indexOf(blockCell);
              if (index >= 0) indices.push(index);
              else if (!isSureInk(domainOf(blockCell))) possible = false;
            }
            if (possible) blocks.push(indices);
          }
        }
        const values = new Uint8Array(unionCount);
        const allowed = new Uint8Array(unionCount);
        let anyFits = false;
        let combinations = 0;
        for (const firstOption of firstOptions) {
          const matches = byKey.get(sharedKey(firstOption, (pair) => pair[0]));
          if (!matches) continue;
          for (const secondOption of matches) {
            if (++combinations > PAIR_COMBINATION_LIMIT) break;
            values.fill(0);
            for (let position = 0; position < 8; position++) {
              const firstIndexAt = firstAt[position];
              if (firstIndexAt >= 0) values[firstIndexAt] = optionBit(firstOption, position);
              const secondIndexAt = secondAt[position];
              if (secondIndexAt >= 0) values[secondIndexAt] = optionBit(secondOption, position);
            }
            let fits = true;
            for (const block of blocks) {
              if (block.every((index) => values[index] !== EMPTY_BIT)) {
                fits = false;
                break;
              }
            }
            if (!fits) continue;
            anyFits = true;
            for (let index = 0; index < unionCount; index++) allowed[index] = allowed[index] | values[index];
          }
          if (combinations > PAIR_COMBINATION_LIMIT) break;
        }
        if (combinations > PAIR_COMBINATION_LIMIT) continue;
        if (!anyFits) {
          state.failure = { rule: "pair", cells: [firstClue, secondClue] };
          return true;
        }
        for (let index = 0; index < unionCount; index++) {
          if (narrow(state, unionCells[index], allowed[index], "pair", [firstClue, secondClue], emit)) changed = true;
          if (state.failure) return true;
        }
      }
    }
    return changed;
  };
  const isSingle = (domain) => domain === EMPTY_BIT || domain === INK_A_BIT || domain === INK_B_BIT;
  const BASIC_RULES = [ruleBlock, ruleClue, ruleLink];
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
    for (let colour = 1; colour <= puzzle.inks; colour++) {
      let hasColour = false;
      for (let i = 0; i < geometry.cellCount; i++) if (cells[i] === colour) hasColour = true;
      if (!hasColour) return false;
      if (countComponents(puzzle.n, (i) => cells[i] === colour) !== 1) return false;
    }
    for (let i = 0; i < geometry.cellCount; i++) {
      const clueValue = puzzle.clues[i];
      if (clueValue < 0) continue;
      if (puzzle.inks === 1) {
        if (runCodeAround(geometry, i, (cell) => cells[cell] !== 0) !== clueValue) return false;
      } else {
        if (runCodeAround(geometry, i, (cell) => cells[cell] === INK_A) !== clueValue) return false;
        if (runCodeAround(geometry, i, (cell) => cells[cell] === INK_B) !== puzzle.cluesB[i]) return false;
      }
    }
    return true;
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
    const left = random.nextInt(size - 2);
    const right = left + 2 + random.nextInt(size - 2 - left);
    const leftWide = left + 2 < right && random.chance(0.3);
    const rightWide = right + 1 < size && random.chance(0.3);
    const columnsOf = (first, wide) => wide ? [first, first + 1] : [first];
    const leftColumns = columnsOf(left, leftWide);
    const rightColumns = columnsOf(right, rightWide);
    for (const col of leftColumns) row[mirrored ? size - 1 - col : col] = 1;
    for (const col of rightColumns) row[mirrored ? size - 1 - col : col] = 2;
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
  const GENERATOR_VERSION = 3;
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
    const bottomStart = cellCount - size;
    const settled = (i) => fixed[i] !== FREE || spec.bottomRow !== null && i >= bottomStart;
    if (spec.bottomRow) spec.bottomRow.forEach((value, col) => solution[bottomStart + col] = value);
    const isFreeOrGiven = (i) => fixed[i] === FREE || fixed[i] === GIVEN_A || fixed[i] === GIVEN_B;
    const canPlace = (i, _colour) => {
      if (solution[i] !== 0 || settled(i)) return false;
      for (const blockId of geometry.blocksOf[i]) {
        let inkedCells = 0;
        for (const cell of geometry.blocks[blockId]) if (cell !== i && solution[cell] !== 0) inkedCells++;
        if (inkedCells === 3) return false;
      }
      return true;
    };
    const usableCount = [...Array(cellCount).keys()].filter((i) => !settled(i)).length + size;
    const targetEach = Math.max(4, Math.round(usableCount * TIERS[spec.difficulty].inkFraction * (0.9 + random.nextFloat() * 0.25) / inks));
    for (let colour = 1; colour <= inks; colour++) {
      if (!solution.includes(colour)) {
        const starts = [...Array(cellCount).keys()].filter((i) => canPlace(i));
        if (starts.length === 0) return null;
        solution[random.pickOne(starts)] = colour;
      }
      for (let guard = 0; guard < 8; guard++) {
        const pieces = pieceList(geometry.size, solution, colour);
        if (pieces.length <= 1) break;
        const route = connect(random, spec, solution, pieces, colour, canPlace);
        if (!route) return null;
        for (const cell of route) {
          if (!canPlace(cell)) return null;
          solution[cell] = colour;
        }
      }
    }
    const grow = (colour) => {
      const options = [];
      for (let i = 0; i < cellCount; i++) {
        if (solution[i] !== colour) continue;
        for (const neighbour of geometry.neighbours[i]) {
          if (!canPlace(neighbour) || !isFreeOrGiven(neighbour)) continue;
          let touching = 0;
          let touchingOther = 0;
          for (const nextNeighbour of geometry.neighbours[neighbour]) {
            if (solution[nextNeighbour] === colour) touching++;
            else if (solution[nextNeighbour] !== 0) touchingOther++;
          }
          options.push({ cell: neighbour, weight: (touching === 1 ? 4 : 1) * (touchingOther > 0 ? 5 : 1) });
        }
      }
      if (options.length === 0) return false;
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
      return true;
    };
    const counts = new Array(inks + 1).fill(0);
    for (const value of solution) if (value > 0) counts[value] = counts[value] + 1;
    const stuck = new Array(inks + 1).fill(false);
    for (let guard = 0; guard < cellCount * 6 * inks; guard++) {
      let any = false;
      for (let colour = 1; colour <= inks; colour++) {
        if (stuck[colour] || counts[colour] >= targetEach) continue;
        if (grow(colour)) {
          counts[colour] = counts[colour] + 1;
          any = true;
        } else stuck[colour] = true;
      }
      if (!any) break;
    }
    for (let colour = 1; colour <= inks; colour++) if (counts[colour] < Math.min(targetEach, 4)) return null;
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
    const cluesB = new Array(cellCount).fill(-1);
    for (let i = 0; i < cellCount; i++) {
      if (solution[i] !== 0 || spec.fixed[i] !== FREE) continue;
      if (spec.bottomRow && i >= cellCount - size) continue;
      if (inks === 1) {
        clues[i] = runCodeAround(geometry, i, (cell) => solution[cell] !== 0);
        cluesB[i] = 0;
      } else {
        clues[i] = runCodeAround(geometry, i, (cell) => solution[cell] === 1);
        cluesB[i] = runCodeAround(geometry, i, (cell) => solution[cell] === 2);
      }
    }
    const fixed = spec.fixed.slice();
    const shape = { n: size, inks, clues, cluesB, fixed };
    for (let repair = 0; repair < 16; repair++) {
      const solutions = solve(initialState(shape), shape, 2).solutions;
      const alternative = solutions.find((candidate) => candidate.some((value, i) => value !== solution[i]));
      if (!alternative || !spec.allowGivens) break;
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
      const keepClueB = cluesB[item.cell];
      const keepFixed = fixed[item.cell];
      if (item.kind === "clue") {
        clues[item.cell] = -1;
        cluesB[item.cell] = -1;
      } else fixed[item.cell] = FREE;
      if (!accepts()) {
        clues[item.cell] = keepClue;
        cluesB[item.cell] = keepClueB;
        fixed[item.cell] = keepFixed;
      }
    }
    const result = grade(shape, 3);
    if (!result.solved) {
      return null;
    }
    if (!spec.relaxed && !tier.needs(result)) {
      return null;
    }
    if (!hasUniqueSolution(shape, solution)) return null;
    return {
      v: PUZZLE_FORMAT,
      seed: spec.seed,
      difficulty: spec.difficulty,
      variant: inks === 2 ? "two" : "one",
      n: size,
      inks,
      clues,
      cluesB,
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
    let bottomRow = null;
    if (ribbon) {
      const boardIndex = Number(index);
      if (boardIndex > 0) {
        const ports = portRow(seed, boardIndex - 1, inks, size);
        for (let col = 0; col < size; col++) fixed[col] = ports[col] === 1 ? GIVEN_A : ports[col] === 2 ? GIVEN_B : FIXED_EMPTY;
      }
      bottomRow = portRow(seed, boardIndex, inks, size);
    }
    const spec = { difficulty, seed, inks, size, fixed, bottomRow, allowGivens: !ribbon };
    const version = inks === 2 ? GENERATOR_VERSION : 2;
    const seedRandom = new SeededRandom(mixSeed("inkflow", version, kind ?? "one", difficulty, seed, ribbon ? index : ""));
    let best = null;
    const relaxedAfter = ribbon ? 120 : 400;
    for (let attempt = 0; attempt < relaxedAfter + 200 && !best; attempt++) {
      best = buildPuzzle(attempt < relaxedAfter ? spec : { ...spec, relaxed: true }, seedRandom.fork());
    }
    if (!best) throw new Error(`Inkflow: could not make a ${difficulty} puzzle for seed ${seed}`);
    if (ribbon) best.variant = kind ?? "one";
    return best;
  }
  serveGenerator(generateInkPuzzle);
})();
