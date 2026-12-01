/**
 * Everything Fields knows how to deduce, one rule at a time. A state holds, for every cell, the
 * set of colours it can still be (light, shadow). A rule narrows those sets and says why; the
 * grader runs them in order of difficulty, the hints report the first one that fires, and the
 * solver runs them to a fixed point between guesses.
 *
 * The rules of the game:
 *   1. Every cell is light or shadow. A field is a group of same-coloured cells joined by sides.
 *   2. Every field has exactly one number, and the number is the size of the field.
 *   (so two fields of one colour never share a side: they would be one field)
 */
import { boardGeometry, type Geometry } from './geometry';
import { LIGHT, otherColour, SHADOW, type FieldsPuzzle } from './types';

/** A domain is a bit set: bit 1 = light, bit 2 = shadow. A colour's bit is the colour itself. */
export const ANY_COLOUR = 3;

export type RuleName = 'done' | 'merge' | 'extend' | 'reach' | 'count' | 'cut' | 'probe' | 'given';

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
  /** The cells the reason is about (a field, two numbers, ...). */
  reasonCells: number[];
  /** What the rule saw: a numbered cell, a count... (meaning depends on the rule). */
  firstDetail?: number;
  secondDetail?: number;
}

export interface PuzzleShape {
  n: number;
  clues: ArrayLike<number>;
}

export class State {
  readonly geometry: Geometry;
  domains: Uint8Array;
  failure: Failure | null = null;
  /** The numbered cells (the same for every copy of a state). */
  readonly clueCells: number[];

  constructor(
    readonly shape: PuzzleShape,
    domains: Uint8Array,
    clueCells?: number[],
  ) {
    this.geometry = boardGeometry(shape.n);
    this.domains = domains;
    this.clueCells = clueCells ?? Array.from({ length: shape.n * shape.n }, (_, i) => i).filter((i) => (shape.clues[i] as number) >= 0);
  }

  clone(): State {
    return new State(this.shape, this.domains.slice(), this.clueCells);
  }

  /** Every cell has exactly one colour. */
  get complete(): boolean {
    for (let i = 0; i < this.domains.length; i++) if (this.domains[i] === ANY_COLOUR) return false;
    return true;
  }

  undecidedCells(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.domains.length; i++) if (this.domains[i] === ANY_COLOUR) out.push(i);
    return out;
  }
}

/** The state at the start of a puzzle: numbered and given cells have their colour, the rest is open. */
export function initialState(puzzle: Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>): State {
  const domains = new Uint8Array(puzzle.n * puzzle.n);
  for (let i = 0; i < domains.length; i++) domains[i] = (puzzle.given[i] as number) !== 0 ? (puzzle.given[i] as number) : ANY_COLOUR;
  return new State(puzzle, domains);
}

/** A state from the player's board: coloured cells are taken as decided. */
export function stateFromColours(puzzle: Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>, cells: ArrayLike<number>): State {
  const domains = new Uint8Array(puzzle.n * puzzle.n);
  for (let i = 0; i < domains.length; i++) {
    const givenColour = puzzle.given[i] as number;
    const value = cells[i] as number;
    domains[i] = givenColour !== 0 ? givenColour : value === LIGHT || value === SHADOW ? value : ANY_COLOUR;
  }
  return new State(puzzle, domains);
}

/** Restrict a cell. Returns true if it changed; records a failure if nothing is left. */
function narrow(state: State, cell: number, allowed: number, rule: RuleName, reasonCells: number[], emit: ((change: Change) => void) | null, firstDetail?: number, secondDetail?: number): boolean {
  const oldDomain = state.domains[cell] as number;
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

/**
 * Run a rule. With `emit`, changes are reported and NOT applied (the hint code uses this to
 * look at what a rule would do); without it they are applied. Returns true if anything changed.
 */
export type Rule = (state: State, emit: ((change: Change) => void) | null) => boolean;

/* ------------------------------------------------------------- known fields */

interface Group {
  cells: number[];
  /** The numbered cells in it. */
  clues: number[];
}

interface KnownGroups {
  groupOf: Int16Array;
  groups: Group[];
}

/** The groups of cells already known to be colour `c`. */
function knownGroups(state: State, colour: number): KnownGroups {
  const size = state.domains.length;
  const groupOf = new Int16Array(size).fill(-1);
  const groups: Group[] = [];
  for (let start = 0; start < size; start++) {
    if (state.domains[start] !== colour || (groupOf[start] as number) >= 0) continue;
    const group: Group = { cells: [], clues: [] };
    const stack = [start];
    groupOf[start] = groups.length;
    while (stack.length > 0) {
      const cell = stack.pop() as number;
      group.cells.push(cell);
      if ((state.shape.clues[cell] as number) >= 0) group.clues.push(cell);
      for (const neighbour of state.geometry.neighbours[cell] as number[]) {
        if (state.domains[neighbour] === colour && (groupOf[neighbour] as number) < 0) {
          groupOf[neighbour] = groups.length;
          stack.push(neighbour);
        }
      }
    }
    groups.push(group);
  }
  return { groupOf, groups };
}

const clueOf = (state: State, group: Group): number => (group.clues.length === 1 ? (state.shape.clues[group.clues[0] as number] as number) : -1);

/* ------------------------------------------------------------------- rules */

/** A field with its number's worth of cells is finished: everything around it is the other colour. */
export const ruleDone: Rule = (state, emit) => {
  let changed = false;
  for (const colour of [LIGHT, SHADOW]) {
    const { groups } = knownGroups(state, colour);
    for (const group of groups) {
      if (group.clues.length > 1) {
        state.failure = { rule: 'done', cells: group.clues.slice() };
        return true;
      }
      if (group.clues.length === 0) continue;
      const need = clueOf(state, group);
      if (group.cells.length > need) {
        state.failure = { rule: 'done', cells: group.cells.slice() };
        return true;
      }
      if (group.cells.length < need) continue;
      for (const cell of group.cells) {
        for (const neighbour of state.geometry.neighbours[cell] as number[]) {
          if (state.domains[neighbour] === ANY_COLOUR && narrow(state, neighbour, otherColour(colour), 'done', group.cells, emit, group.clues[0])) {
            changed = true;
            if (state.failure) return true;
          }
        }
      }
    }
  }
  return changed;
};

/** A cell that would join two numbers' fields (or make one too big) cannot have that colour. */
export const ruleMerge: Rule = (state, emit) => {
  let changed = false;
  const known = { [LIGHT]: knownGroups(state, LIGHT), [SHADOW]: knownGroups(state, SHADOW) } as Record<number, KnownGroups>;
  for (let i = 0; i < state.domains.length; i++) {
    if (state.domains[i] !== ANY_COLOUR) continue;
    for (const colour of [LIGHT, SHADOW]) {
      const colourGroups = known[colour] as KnownGroups;
      const touchingGroups = new Set<number>();
      for (const neighbour of state.geometry.neighbours[i] as number[]) if (state.domains[neighbour] === colour && (colourGroups.groupOf[neighbour] as number) >= 0) touchingGroups.add(colourGroups.groupOf[neighbour] as number);
      if (touchingGroups.size === 0) continue;
      let clueCount = 0;
      let size = 1;
      const clues: number[] = [];
      for (const groupId of touchingGroups) {
        const group = colourGroups.groups[groupId] as Group;
        clueCount += group.clues.length;
        size += group.cells.length;
        clues.push(...group.clues);
      }
      const tooMany = clueCount > 1;
      const tooBig = clueCount === 1 && size > (state.shape.clues[clues[0] as number] as number);
      if (!tooMany && !tooBig) continue;
      // the cell's colour is the other one (unless that has already been ruled out: then narrow fails)
      if (narrow(state, i, otherColour(colour), 'merge', clues, emit, clues[0], tooMany ? clues[1] : -1)) {
        changed = true;
        if (state.failure) return true;
        break;
      }
    }
  }
  return changed;
};

/** The cells a field could still grow into, with the most cells it may then have used. */
function reachFrom(state: State, colour: number, known: KnownGroups, group: Group, need: number, exclude: number, used: Int16Array): void {
  used.fill(-1);
  const ownGroupId = known.groupOf[group.cells[0] as number] as number;
  const queue: number[] = [];
  for (const cell of group.cells) {
    used[cell] = group.cells.length;
    queue.push(cell);
  }
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head] as number;
    const usedSoFar = used[cell] as number;
    if (usedSoFar >= need) continue;
    for (const neighbour of state.geometry.neighbours[cell] as number[]) {
      if ((used[neighbour] as number) >= 0 || neighbour === exclude) continue;
      const domain = state.domains[neighbour] as number;
      if ((domain & colour) === 0) continue;
      if (domain === colour) {
        // already this colour: it is part of another field, which is only usable if it has no number
        const otherGroup = known.groups[known.groupOf[neighbour] as number];
        if (otherGroup && otherGroup.clues.length > 0) continue;
      } else {
        // an open cell touching another number's field would join the two
        let blocked = false;
        for (const beyond of state.geometry.neighbours[neighbour] as number[]) {
          const otherGroup = state.domains[beyond] === colour ? known.groups[known.groupOf[beyond] as number] : undefined;
          if (otherGroup && (known.groupOf[beyond] as number) !== ownGroupId && otherGroup.clues.length > 0) {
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

/** A cell that no number of a colour can reach cannot have that colour. */
export const ruleReach: Rule = (state, emit) => {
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
      for (let i = 0; i < used.length; i++) if ((used[i] as number) >= 0) reached[i] = 1;
    }
    for (let i = 0; i < state.domains.length; i++) {
      if (reached[i] || ((state.domains[i] as number) & colour) === 0) continue;
      if (narrow(state, i, otherColour(colour), 'reach', [], emit, colour)) {
        changed = true;
        if (state.failure) return true;
      }
    }
  }
  return changed;
};

/** A field that is short of cells and has only one way to grow must grow there. */
export const ruleExtend: Rule = (state, emit) => {
  let changed = false;
  for (const colour of [LIGHT, SHADOW]) {
    const { groups } = knownGroups(state, colour);
    for (const group of groups) {
      if (group.clues.length > 1) continue;
      const need = group.clues.length === 1 ? clueOf(state, group) : Infinity;
      if (group.cells.length >= need) continue;
      const frontier = new Set<number>();
      for (const cell of group.cells) for (const neighbour of state.geometry.neighbours[cell] as number[]) if (state.domains[neighbour] === ANY_COLOUR) frontier.add(neighbour);
      if (frontier.size === 0) {
        state.failure = { rule: 'extend', cells: group.cells.slice() };
        return true;
      }
      if (frontier.size === 1) {
        const onlyWay = frontier.values().next().value as number;
        if (narrow(state, onlyWay, colour, 'extend', group.cells, emit, group.clues[0] ?? -1, group.clues.length === 1 ? need - group.cells.length : -1)) {
          changed = true;
          if (state.failure) return true;
        }
      }
    }
  }
  return changed;
};

/** The numbers of a colour add up to the number of cells of that colour. */
export const ruleCount: Rule = (state, emit) => {
  let changed = false;
  for (const colour of [LIGHT, SHADOW]) {
    let total = 0;
    for (const clueCell of state.clueCells) if (state.domains[clueCell] === colour) total += state.shape.clues[clueCell] as number;
    let sure = 0;
    let possible = 0;
    for (let i = 0; i < state.domains.length; i++) {
      const domain = state.domains[i] as number;
      if (domain === colour) sure++;
      if (domain & colour) possible++;
    }
    if (sure > total || possible < total) {
      state.failure = { rule: 'count', cells: [] };
      return true;
    }
    if (sure === total && possible > sure) {
      for (let i = 0; i < state.domains.length; i++) if (state.domains[i] === ANY_COLOUR && narrow(state, i, otherColour(colour), 'count', [], emit, colour, total)) changed = true;
    } else if (possible === total && possible > sure) {
      for (let i = 0; i < state.domains.length; i++) if (state.domains[i] === ANY_COLOUR && narrow(state, i, colour, 'count', [], emit, colour, total)) changed = true;
    }
    if (state.failure) return true;
  }
  return changed;
};

/** A cell without which a short field cannot reach its size must belong to the field. */
export const ruleCut: Rule = (state, emit) => {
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
      const region: number[] = [];
      for (let i = 0; i < used.length; i++) if ((used[i] as number) >= 0 && known.groupOf[i] !== known.groupOf[group.cells[0] as number]) region.push(i);
      if (region.length < missing) {
        state.failure = { rule: 'cut', cells: group.cells.slice() };
        return true;
      }
      for (const candidate of region) {
        if (state.domains[candidate] !== ANY_COLOUR) continue;
        reachFrom(state, colour, known, group, need, candidate, used);
        let count = 0;
        for (let i = 0; i < used.length; i++) if ((used[i] as number) >= 0 && known.groupOf[i] !== known.groupOf[group.cells[0] as number]) count++;
        if (count < missing && narrow(state, candidate, colour, 'cut', group.cells, emit, group.clues[0], missing)) {
          changed = true;
          if (state.failure) return true;
        }
      }
    }
  }
  return changed;
};

export const STAGE_0_RULES: readonly Rule[] = [ruleDone, ruleMerge, ruleExtend, ruleReach];
export const STAGE_1_RULES: readonly Rule[] = [ruleDone, ruleMerge, ruleExtend, ruleReach, ruleCount, ruleCut];

/**
 * Run one rule against the state as it is now, then apply everything it found at once (so a rule
 * never works from a half-updated picture). Returns true if anything changed.
 */
export function applyRule(state: State, rule: Rule): boolean {
  const changes: Change[] = [];
  rule(state, (change) => changes.push(change));
  if (state.failure) return true;
  let changed = false;
  for (const change of changes) {
    const oldDomain = state.domains[change.cell] as number;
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

/** Apply the rules until nothing changes. Returns false if the state is contradictory. */
export function propagate(state: State, rules: readonly Rule[] = STAGE_1_RULES): boolean {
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
