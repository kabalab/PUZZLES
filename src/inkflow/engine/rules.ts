/**
 * Everything Inkflow knows how to deduce, one rule at a time. A state holds, for every cell,
 * the set of things it can still be (empty, ink A, ink B). A rule narrows those sets and says
 * why; the grader runs them in order of difficulty, the hints report the first one that fires,
 * and the solver runs them to a fixed point between guesses.
 *
 * The rules of the game:
 *   1. The ink of one colour forms one single shape (cells joined along their sides).
 *   2. Ink never fills a whole 2 x 2 block.
 *   3. (Two inks may touch freely: there is no rule against it.)
 *   4. A number lists the lengths of the runs of ink among the eight cells around it ("3 1": a run
 *      of three and a single). With two inks each ink has its own number; no number means none.
 *   5. Numbered cells are never inked.
 */
import { boardGeometry, MASKS_BY_CODE, type Geometry } from './geometry';
import { FIXED_EMPTY, GIVEN_A, GIVEN_B, type InkPuzzle } from './types';

export const EMPTY_BIT = 1;
export const INK_A_BIT = 2;
export const INK_B_BIT = 4;
export const ANY_INK_BITS = INK_A_BIT | INK_B_BIT;

export type RuleName = 'block' | 'clue' | 'link' | 'pair' | 'probe' | 'given';

export interface Failure {
  rule: RuleName;
  cells: number[];
}

/** One narrowing, with the reason, as reported to hints. */
export interface Change {
  cell: number;
  /** The new set of possibilities (a subset of the old one). */
  domain: number;
  rule: RuleName;
  /** The cells the reason is about (a numbered cell, three cells of a block, ...). */
  reasonCells: number[];
  /** What the rule saw, so a hint can describe it. */
  detail?: string;
}

export interface PuzzleShape {
  n: number;
  inks: 1 | 2;
  clues: ArrayLike<number>;
  cluesB: ArrayLike<number>;
}

export class State {
  readonly geometry: Geometry;
  domains: Uint8Array;
  failure: Failure | null = null;
  constructor(
    readonly shape: PuzzleShape,
    domains: Uint8Array,
  ) {
    this.geometry = boardGeometry(shape.n);
    this.domains = domains;
  }

  clone(): State {
    return new State(this.shape, this.domains.slice());
  }

  /** Every cell has exactly one possibility. */
  get complete(): boolean {
    for (let i = 0; i < this.domains.length; i++) {
      const domain = this.domains[i] as number;
      if (domain !== EMPTY_BIT && domain !== INK_A_BIT && domain !== INK_B_BIT) return false;
    }
    return true;
  }

  /** Cells that still have more than one possibility. */
  undecidedCells(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.domains.length; i++) {
      const domain = this.domains[i] as number;
      if (domain !== EMPTY_BIT && domain !== INK_A_BIT && domain !== INK_B_BIT) out.push(i);
    }
    return out;
  }
}

/** The state at the start of a puzzle: numbers are empty, given inks are inked, the rest is open. */
export function initialState(puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'cluesB' | 'fixed'>): State {
  const cellCount = puzzle.n * puzzle.n;
  const domains = new Uint8Array(cellCount);
  const openDomain = puzzle.inks === 2 ? EMPTY_BIT | ANY_INK_BITS : EMPTY_BIT | INK_A_BIT;
  for (let i = 0; i < cellCount; i++) {
    if ((puzzle.clues[i] as number) >= 0) domains[i] = EMPTY_BIT;
    else if (puzzle.fixed[i] === GIVEN_A) domains[i] = INK_A_BIT;
    else if (puzzle.fixed[i] === GIVEN_B) domains[i] = INK_B_BIT;
    else if (puzzle.fixed[i] === FIXED_EMPTY) domains[i] = EMPTY_BIT;
    else domains[i] = openDomain;
  }
  return new State(puzzle, domains);
}

/** Restrict a cell. Returns true if it changed; records a failure if nothing is left. */
function narrow(state: State, cell: number, allowed: number, rule: RuleName, reasonCells: number[], emit: ((change: Change) => void) | null, detail?: string): boolean {
  const oldDomain = state.domains[cell] as number;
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

/**
 * Run a rule. With `emit`, changes are reported and NOT applied (the hint code uses this to
 * look at what a rule would do); without it they are applied. Returns true if anything changed.
 */
export type Rule = (state: State, emit: ((change: Change) => void) | null) => boolean;

const isSureInk = (domain: number): boolean => (domain & EMPTY_BIT) === 0;
const mayBeInk = (domain: number): boolean => (domain & ANY_INK_BITS) !== 0;

/** Rule 2: three inked cells of a 2 x 2 block leave the fourth empty. */
export const ruleBlock: Rule = (state, emit) => {
  let changed = false;
  for (const block of state.geometry.blocks) {
    let inkedCount = 0;
    let openCell = -1;
    for (const cell of block) {
      if (isSureInk(state.domains[cell] as number)) inkedCount++;
      else openCell = cell;
    }
    if (inkedCount === 4) {
      state.failure = { rule: 'block', cells: block.slice() };
      return true;
    }
    if (inkedCount === 3 && openCell >= 0 && mayBeInk(state.domains[openCell] as number)) {
      const why = block.filter((cell) => cell !== openCell);
      if (narrow(state, openCell, EMPTY_BIT, 'block', why, emit)) changed = true;
      if (state.failure) return true;
    }
  }
  return changed;
};

/** One way the ring around a number can be filled: the positions of ink A and of ink B. */
export interface RingOption {
  a: number;
  b: number;
}

/**
 * Every way the ring around `clueCell` can be filled that shows its number (for each ink) and
 * fits what each ring cell can still be. With two inks the two colours may sit side by side.
 */
export function clueOptions(shape: PuzzleShape, geometry: Geometry, clueCell: number, domainOf: (cell: number) => number): RingOption[] {
  const ring = geometry.ring[clueCell] as number[];
  let allowA = 0;
  let allowB = 0;
  let allowEmpty = 0;
  for (let position = 0; position < 8; position++) {
    const cell = ring[position] as number;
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
  const masksA = MASKS_BY_CODE.get(shape.clues[clueCell] as number) ?? [];
  const masksB = shape.inks === 2 ? (MASKS_BY_CODE.get(shape.cluesB[clueCell] as number) ?? []) : [0];
  const options: RingOption[] = [];
  for (const a of masksA) {
    if (a & ~allowA) continue;
    for (const b of masksB) {
      if (b & ~allowB || a & b) continue;
      if (~(a | b) & 0xff & ~allowEmpty) continue;
      options.push({ a, b });
    }
  }
  return options;
}

/** What a ring position holds in an option, as a domain bit. */
const optionBit = (option: RingOption, position: number): number =>
  (option.a >> position) & 1 ? INK_A_BIT : (option.b >> position) & 1 ? INK_B_BIT : EMPTY_BIT;

/** Rule 4 looked at one number at a time. */
export const ruleClue: Rule = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const domainOf = (cell: number): number => state.domains[cell] as number;
  for (let i = 0; i < state.domains.length; i++) {
    if ((state.shape.clues[i] as number) < 0) continue;
    const ring = geometry.ring[i] as number[];
    const options = clueOptions(state.shape, geometry, i, domainOf);
    if (options.length === 0) {
      state.failure = { rule: 'clue', cells: [i] };
      return true;
    }
    for (let position = 0; position < 8; position++) {
      const cell = ring[position] as number;
      if (cell < 0) continue;
      let allowed = 0;
      for (const option of options) allowed |= optionBit(option, position);
      if (narrow(state, cell, allowed, 'clue', [i], emit)) changed = true;
      if (state.failure) return true;
    }
  }
  return changed;
};

/**
 * Rule 1: the ink of a colour must be able to reach all of itself. A cell that no route
 * from the ink can reach cannot be that ink; a cell that every route runs through must be ink.
 */
export const ruleLink: Rule = (state, emit) => {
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
    // depth-first search over cells that can hold this colour, with low-links
    const discoveryOrder = new Int32Array(cellCount).fill(-1);
    const lowestReachable = new Int32Array(cellCount);
    const mustCountBelow = new Int32Array(cellCount);
    const parent = new Int32Array(cellCount).fill(-1);
    let visitCounter = 0;
    const bridges = new Map<number, number>();
    const visit = (cell: number): void => {
      discoveryOrder[cell] = lowestReachable[cell] = visitCounter++;
      mustCountBelow[cell] = state.domains[cell] === colour ? 1 : 0;
      for (const neighbour of state.geometry.neighbours[cell] as number[]) {
        if (((state.domains[neighbour] as number) & colour) === 0) continue;
        if (discoveryOrder[neighbour] === -1) {
          parent[neighbour] = cell;
          visit(neighbour);
          lowestReachable[cell] = Math.min(lowestReachable[cell] as number, lowestReachable[neighbour] as number);
          mustCountBelow[cell] = (mustCountBelow[cell] as number) + (mustCountBelow[neighbour] as number);
          if (cell !== root && (lowestReachable[neighbour] as number) >= (discoveryOrder[cell] as number) && (mustCountBelow[neighbour] as number) > 0 && state.domains[cell] !== colour) {
            if (!bridges.has(cell)) bridges.set(cell, neighbour);
          }
        } else if (neighbour !== parent[cell]) {
          lowestReachable[cell] = Math.min(lowestReachable[cell] as number, discoveryOrder[neighbour] as number);
        }
      }
    };
    visit(root);
    // every cell that must be this colour has to be reachable
    let reached = 0;
    for (let i = 0; i < cellCount; i++) if (state.domains[i] === colour && (discoveryOrder[i] as number) >= 0) reached++;
    if (reached < mustCount) {
      const unreachable = [...Array(cellCount).keys()].find((i) => state.domains[i] === colour && discoveryOrder[i] === -1) as number;
      state.failure = { rule: 'link', cells: [unreachable, root] };
      return true;
    }
    for (let i = 0; i < cellCount; i++) {
      if ((discoveryOrder[i] as number) === -1 && ((state.domains[i] as number) & colour) !== 0) {
        if (narrow(state, i, ~colour & 7, 'link', [root], emit, 'cut-off')) changed = true;
        if (state.failure) return true;
      }
    }
    for (const [cell, neighbour] of bridges) {
      // a cell of this colour on the far side of v, for the explanation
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

function isDescendant(cell: number, ancestor: number, parent: Int32Array): boolean {
  for (let current = cell; current >= 0; current = parent[current] as number) if (current === ancestor) return true;
  return false;
}

/** The largest number of combined ways of filling two rings that the pair rule looks through. */
const PAIR_COMBINATION_LIMIT = 6000;

/**
 * Rule 4 looked at two nearby numbers together: only the ways of filling both rings that agree on
 * the cells they share, never fill a 2 x 2 block are kept.
 */
export const rulePair: Rule = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const size = geometry.size;
  const domainOf = (cell: number): number => state.domains[cell] as number;
  const clueCells: number[] = [];
  for (let i = 0; i < state.domains.length; i++) if ((state.shape.clues[i] as number) >= 0) clueCells.push(i);
  for (let firstIndex = 0; firstIndex < clueCells.length; firstIndex++) {
    const firstClue = clueCells[firstIndex] as number;
    const firstRing = geometry.ring[firstClue] as number[];
    for (let secondIndex = firstIndex + 1; secondIndex < clueCells.length; secondIndex++) {
      const secondClue = clueCells[secondIndex] as number;
      if (Math.abs(((firstClue / size) | 0) - ((secondClue / size) | 0)) > 2 || Math.abs((firstClue % size) - (secondClue % size)) > 2) continue;
      const secondRing = geometry.ring[secondClue] as number[];
      // the cells of both rings, and where each ring position is among them
      const unionCells: number[] = [];
      const indexOf = (cell: number): number => {
        let index = unionCells.indexOf(cell);
        if (index < 0) index = unionCells.push(cell) - 1;
        return index;
      };
      const firstAt = firstRing.map((cell) => (cell < 0 ? -1 : indexOf(cell)));
      const secondAt = secondRing.map((cell) => (cell < 0 ? -1 : indexOf(cell)));
      const sharedPositions: [number, number][] = [];
      for (let position = 0; position < 8; position++) {
        const index = secondAt[position] as number;
        if (index < 0) continue;
        const firstPosition = firstAt.indexOf(index);
        if (firstPosition >= 0) sharedPositions.push([firstPosition, position]);
      }
      if (sharedPositions.length === 0) continue;
      // nothing to learn when every shared cell is settled already
      if (sharedPositions.every(([firstPosition]) => isSingle(domainOf(firstRing[firstPosition] as number)))) continue;
      const firstOptions = clueOptions(state.shape, geometry, firstClue, domainOf);
      const secondOptions = clueOptions(state.shape, geometry, secondClue, domainOf);
      if (firstOptions.length === 0 || secondOptions.length === 0) {
        state.failure = { rule: 'pair', cells: [firstClue, secondClue] };
        return true;
      }
      if (firstOptions.length < 2 && secondOptions.length < 2) continue;
      if (firstOptions.length * secondOptions.length > PAIR_COMBINATION_LIMIT * 8) continue;
      // second-ring options, grouped by what they put on the shared cells
      const sharedKey = (option: RingOption, positionOf: (pair: [number, number]) => number): number => {
        let key = 0;
        for (const pair of sharedPositions) key = key * 8 + optionBit(option, positionOf(pair));
        return key;
      };
      const byKey = new Map<number, RingOption[]>();
      for (const option of secondOptions) {
        const key = sharedKey(option, (pair) => pair[1]);
        let list = byKey.get(key);
        if (!list) byKey.set(key, (list = []));
        list.push(option);
      }
      // 2 x 2 blocks lying inside the two rings and cells already inked
      const unionCount = unionCells.length;
      const blocks: number[][] = [];
      const seenBlocks = new Set<number>();
      for (const cell of unionCells) {
        for (const blockId of geometry.blocksOf[cell] as number[]) {
          if (seenBlocks.has(blockId)) continue;
          seenBlocks.add(blockId);
          const indices: number[] = [];
          let possible = true;
          for (const blockCell of geometry.blocks[blockId] as number[]) {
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
            const firstIndexAt = firstAt[position] as number;
            if (firstIndexAt >= 0) values[firstIndexAt] = optionBit(firstOption, position);
            const secondIndexAt = secondAt[position] as number;
            if (secondIndexAt >= 0) values[secondIndexAt] = optionBit(secondOption, position);
          }
          let fits = true;
          for (const block of blocks) {
            if (block.every((index) => (values[index] as number) !== EMPTY_BIT)) {
              fits = false;
              break;
            }
          }
          if (!fits) continue;
          anyFits = true;
          for (let index = 0; index < unionCount; index++) allowed[index] = (allowed[index] as number) | (values[index] as number);
        }
        if (combinations > PAIR_COMBINATION_LIMIT) break;
      }
      // too many ways to look through: say nothing rather than something unproven
      if (combinations > PAIR_COMBINATION_LIMIT) continue;
      if (!anyFits) {
        state.failure = { rule: 'pair', cells: [firstClue, secondClue] };
        return true;
      }
      for (let index = 0; index < unionCount; index++) {
        if (narrow(state, unionCells[index] as number, allowed[index] as number, 'pair', [firstClue, secondClue], emit)) changed = true;
        if (state.failure) return true;
      }
    }
  }
  return changed;
};

const isSingle = (domain: number): boolean => domain === EMPTY_BIT || domain === INK_A_BIT || domain === INK_B_BIT;

/** The cheap rules, in the order they are tried. */
export const BASIC_RULES: readonly Rule[] = [ruleBlock, ruleClue, ruleLink];
export const RULES_WITH_PAIR: readonly Rule[] = [ruleBlock, ruleClue, ruleLink, rulePair];

/** Apply rules until nothing changes. Returns false if a contradiction was found (see `s.fail`). */
export function propagate(state: State, rules: readonly Rule[] = BASIC_RULES): boolean {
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
