/**
 * Everything Inkflow knows how to deduce, one rule at a time. A state holds, for every cell,
 * the set of things it can still be (empty, ink A, ink B). A rule narrows those sets and says
 * why; the grader runs them in order of difficulty, the hints report the first one that fires,
 * and the solver runs them to a fixed point between guesses.
 *
 * The rules of the game:
 *   1. The ink of one colour forms one single shape (cells joined along their sides).
 *   2. Ink never fills a whole 2 x 2 block.
 *   3. Two inks never touch along a side.
 *   4. A number says how many separate groups of ink there are among the eight cells around it.
 *   5. Numbered cells are never inked.
 */
import { boardGeometry, RUNS, type Geometry } from './geometry';
import { FIXED_EMPTY, GIVEN_A, GIVEN_B, type InkPuzzle } from './types';

export const EMPTY_BIT = 1;
export const INK_A_BIT = 2;
export const INK_B_BIT = 4;
export const ANY_INK_BITS = INK_A_BIT | INK_B_BIT;

export type RuleName = 'block' | 'clue' | 'adjacent' | 'link' | 'pair' | 'probe' | 'given';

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
export function initialState(puzzle: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>): State {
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

/** Rule 3: ink A never touches ink B. */
export const ruleAdjacent: Rule = (state, emit) => {
  if (state.shape.inks !== 2) return false;
  let changed = false;
  for (let cell = 0; cell < state.domains.length; cell++) {
    const domain = state.domains[cell] as number;
    if (domain !== INK_A_BIT && domain !== INK_B_BIT) continue;
    const otherInk = domain === INK_A_BIT ? INK_B_BIT : INK_A_BIT;
    for (const neighbour of state.geometry.neighbours[cell] as number[]) {
      if (((state.domains[neighbour] as number) & otherInk) === 0) continue;
      if (narrow(state, neighbour, ~otherInk & 7, 'adjacent', [cell], emit)) changed = true;
      if (state.failure) return true;
    }
  }
  return changed;
};

/** Rule 4 looked at one number at a time. */
export const ruleClue: Rule = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const openPositions: number[] = [];
  for (let i = 0; i < state.domains.length; i++) {
    const clueValue = state.shape.clues[i] as number;
    if (clueValue < 0) continue;
    const ring = geometry.ring[i] as number[];
    let inkedMask = 0;
    openPositions.length = 0;
    for (let position = 0; position < 8; position++) {
      const cell = ring[position] as number;
      if (cell < 0) continue;
      const domain = state.domains[cell] as number;
      if (isSureInk(domain)) inkedMask |= 1 << position;
      else if (mayBeInk(domain)) openPositions.push(position);
    }
    const openCount = openPositions.length;
    let canFill = 0;
    let canEmpty = 0;
    let anyFits = false;
    for (let subset = 0; subset < 1 << openCount; subset++) {
      let mask = inkedMask;
      for (let j = 0; j < openCount; j++) if ((subset >> j) & 1) mask |= 1 << (openPositions[j] as number);
      if ((RUNS[mask] as number) !== clueValue) continue;
      anyFits = true;
      canFill |= subset;
      canEmpty |= ~subset & ((1 << openCount) - 1);
    }
    if (!anyFits) {
      state.failure = { rule: 'clue', cells: [i] };
      return true;
    }
    for (let j = 0; j < openCount; j++) {
      const cell = ring[openPositions[j] as number] as number;
      if (((canFill >> j) & 1) === 0) {
        if (narrow(state, cell, EMPTY_BIT, 'clue', [i], emit)) changed = true;
      } else if (((canEmpty >> j) & 1) === 0) {
        if (narrow(state, cell, ANY_INK_BITS, 'clue', [i], emit)) changed = true;
      }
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

/** A number's ring of eight cells, as seen while two numbers are read together. */
interface RingInfo {
  /** Per ring position: which bit of the shared open cells it is, or -1 when the cell is not open. */
  openBitAt: number[];
  /** The ring positions that are already ink, as a bit mask. */
  inkedMask: number;
}

/** Rule 4 looked at two nearby numbers together (with the 2 x 2 rule inside the cells they share). */
export const rulePair: Rule = (state, emit) => {
  let changed = false;
  const { geometry } = state;
  const clueCells: number[] = [];
  for (let i = 0; i < state.domains.length; i++) if ((state.shape.clues[i] as number) >= 0) clueCells.push(i);
  for (let firstIndex = 0; firstIndex < clueCells.length; firstIndex++) {
    const firstClue = clueCells[firstIndex] as number;
    const firstRing = geometry.ring[firstClue] as number[];
    for (let secondIndex = firstIndex + 1; secondIndex < clueCells.length; secondIndex++) {
      const secondClue = clueCells[secondIndex] as number;
      const secondRing = geometry.ring[secondClue] as number[];
      if (Math.abs(((firstClue / geometry.size) | 0) - ((secondClue / geometry.size) | 0)) > 2 || Math.abs((firstClue % geometry.size) - (secondClue % geometry.size)) > 2) continue;
      // cells that are still open in either ring
      const openCells: number[] = [];
      let overlaps = false;
      for (const cell of firstRing) {
        if (cell >= 0 && mayBeInk(state.domains[cell] as number) && !isSureInk(state.domains[cell] as number) && !openCells.includes(cell)) openCells.push(cell);
      }
      for (const cell of secondRing) {
        if (cell >= 0 && mayBeInk(state.domains[cell] as number) && !isSureInk(state.domains[cell] as number)) {
          if (openCells.includes(cell)) overlaps = true;
          else openCells.push(cell);
        }
      }
      if (!overlaps || openCells.length > 12) continue;
      const openCount = openCells.length;
      const openIndexOf = new Map<number, number>();
      openCells.forEach((cell, j) => openIndexOf.set(cell, j));
      // blocks fully inside (known ink or open) cells: used to throw out assignments
      const candidateBlocks: { open: number[]; fixedInk: boolean }[] = [];
      const seenBlocks = new Set<number>();
      for (const cell of openCells) {
        for (const blockId of geometry.blocksOf[cell] as number[]) {
          if (seenBlocks.has(blockId)) continue;
          seenBlocks.add(blockId);
          const cells = geometry.blocks[blockId] as number[];
          let fullyCovered = true;
          const openBits: number[] = [];
          for (const blockCell of cells) {
            const domain = state.domains[blockCell] as number;
            if (openIndexOf.has(blockCell)) openBits.push(openIndexOf.get(blockCell) as number);
            else if (!isSureInk(domain)) fullyCovered = false;
          }
          if (fullyCovered) candidateBlocks.push({ open: openBits, fixedInk: true });
        }
      }
      const firstClueValue = state.shape.clues[firstClue] as number;
      const secondClueValue = state.shape.clues[secondClue] as number;
      const describeRing = (ring: number[]): RingInfo => {
        const openBitAt: number[] = [];
        let inkedMask = 0;
        for (let position = 0; position < 8; position++) {
          const cell = ring[position] as number;
          const bit = cell < 0 ? undefined : openIndexOf.get(cell);
          openBitAt.push(bit === undefined ? -1 : bit);
          if (cell >= 0 && bit === undefined && isSureInk(state.domains[cell] as number)) inkedMask |= 1 << position;
        }
        return { openBitAt, inkedMask };
      };
      const firstRingInfo = describeRing(firstRing);
      const secondRingInfo = describeRing(secondRing);
      const maskOf = (ringInfo: RingInfo, subset: number): number => {
        let mask = ringInfo.inkedMask;
        for (let position = 0; position < 8; position++) {
          const bit = ringInfo.openBitAt[position] as number;
          if (bit >= 0 && ((subset >> bit) & 1) === 1) mask |= 1 << position;
        }
        return mask;
      };
      let canFill = 0;
      let canEmpty = 0;
      let anyFits = false;
      for (let subset = 0; subset < 1 << openCount; subset++) {
        let coversBlock = false;
        for (const block of candidateBlocks) {
          let allInked = true;
          for (const j of block.open) if (((subset >> j) & 1) === 0) allInked = false;
          if (allInked) {
            coversBlock = true;
            break;
          }
        }
        if (coversBlock) continue;
        if ((RUNS[maskOf(firstRingInfo, subset)] as number) !== firstClueValue || (RUNS[maskOf(secondRingInfo, subset)] as number) !== secondClueValue) continue;
        anyFits = true;
        canFill |= subset;
        canEmpty |= ~subset & ((1 << openCount) - 1);
      }
      if (!anyFits) {
        state.failure = { rule: 'pair', cells: [firstClue, secondClue] };
        return true;
      }
      for (let j = 0; j < openCount; j++) {
        const cell = openCells[j] as number;
        if (((canFill >> j) & 1) === 0) {
          if (narrow(state, cell, EMPTY_BIT, 'pair', [firstClue, secondClue], emit)) changed = true;
        } else if (((canEmpty >> j) & 1) === 0) {
          if (narrow(state, cell, ANY_INK_BITS, 'pair', [firstClue, secondClue], emit)) changed = true;
        }
        if (state.failure) return true;
      }
    }
  }
  return changed;
};

/** The cheap rules, in the order they are tried. */
export const BASIC_RULES: readonly Rule[] = [ruleBlock, ruleAdjacent, ruleClue, ruleLink];
export const RULES_WITH_PAIR: readonly Rule[] = [ruleBlock, ruleAdjacent, ruleClue, ruleLink, rulePair];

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
