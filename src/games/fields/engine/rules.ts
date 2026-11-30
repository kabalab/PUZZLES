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
import { geometry, type Geometry } from './geometry';
import { LIGHT, other, SHADOW, type FieldsPuzzle } from './types';

/** A domain is a bit set: bit 1 = light, bit 2 = shadow. A colour's bit is the colour itself. */
export const D_ANY = 3;

export type RuleName = 'done' | 'merge' | 'extend' | 'reach' | 'count' | 'cut' | 'probe' | 'given';

export interface Fail {
  rule: RuleName;
  cells: number[];
}

/** One narrowing, with the reason, as reported to hints. */
export interface Change {
  cell: number;
  /** The new set of possibilities (a subset of the old one). */
  dom: number;
  rule: RuleName;
  /** The cells the reason is about (a field, two numbers, ...). */
  why: number[];
  /** What the rule saw: a numbered cell, a count... (meaning depends on the rule). */
  a?: number;
  b?: number;
}

export interface Shape {
  n: number;
  clues: ArrayLike<number>;
}

export class State {
  readonly g: Geometry;
  dom: Uint8Array;
  fail: Fail | null = null;
  /** The numbered cells (the same for every copy of a state). */
  readonly clueCells: number[];

  constructor(
    readonly shape: Shape,
    dom: Uint8Array,
    clueCells?: number[],
  ) {
    this.g = geometry(shape.n);
    this.dom = dom;
    this.clueCells = clueCells ?? Array.from({ length: shape.n * shape.n }, (_, i) => i).filter((i) => (shape.clues[i] as number) >= 0);
  }

  clone(): State {
    return new State(this.shape, this.dom.slice(), this.clueCells);
  }

  /** Every cell has exactly one colour. */
  get complete(): boolean {
    for (let i = 0; i < this.dom.length; i++) if (this.dom[i] === D_ANY) return false;
    return true;
  }

  undecided(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.dom.length; i++) if (this.dom[i] === D_ANY) out.push(i);
    return out;
  }
}

/** The state at the start of a puzzle: numbered and given cells have their colour, the rest is open. */
export function initialState(p: Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>): State {
  const dom = new Uint8Array(p.n * p.n);
  for (let i = 0; i < dom.length; i++) dom[i] = (p.given[i] as number) !== 0 ? (p.given[i] as number) : D_ANY;
  return new State(p, dom);
}

/** A state from the player's board: coloured cells are taken as decided. */
export function stateFromColours(p: Pick<FieldsPuzzle, 'n' | 'clues' | 'given'>, cells: ArrayLike<number>): State {
  const dom = new Uint8Array(p.n * p.n);
  for (let i = 0; i < dom.length; i++) {
    const g = p.given[i] as number;
    const v = cells[i] as number;
    dom[i] = g !== 0 ? g : v === LIGHT || v === SHADOW ? v : D_ANY;
  }
  return new State(p, dom);
}

/** Restrict a cell. Returns true if it changed; records a failure if nothing is left. */
function narrow(s: State, cell: number, to: number, rule: RuleName, why: number[], emit: ((c: Change) => void) | null, a?: number, b?: number): boolean {
  const old = s.dom[cell] as number;
  const next = old & to;
  if (next === old) return false;
  if (next === 0) {
    s.fail = { rule, cells: [cell, ...why] };
    return true;
  }
  if (emit) emit({ cell, dom: next, rule, why, a, b });
  else s.dom[cell] = next;
  return true;
}

/**
 * Run a rule. With `emit`, changes are reported and NOT applied (the hint code uses this to
 * look at what a rule would do); without it they are applied. Returns true if anything changed.
 */
export type Rule = (s: State, emit: ((c: Change) => void) | null) => boolean;

/* ------------------------------------------------------------- known fields */

interface Comp {
  cells: number[];
  /** The numbered cells in it. */
  clues: number[];
}

interface Known {
  id: Int16Array;
  comps: Comp[];
}

/** The groups of cells already known to be colour `c`. */
function knownComps(s: State, c: number): Known {
  const size = s.dom.length;
  const id = new Int16Array(size).fill(-1);
  const comps: Comp[] = [];
  for (let start = 0; start < size; start++) {
    if (s.dom[start] !== c || (id[start] as number) >= 0) continue;
    const comp: Comp = { cells: [], clues: [] };
    const stack = [start];
    id[start] = comps.length;
    while (stack.length > 0) {
      const x = stack.pop() as number;
      comp.cells.push(x);
      if ((s.shape.clues[x] as number) >= 0) comp.clues.push(x);
      for (const w of s.g.side[x] as number[]) {
        if (s.dom[w] === c && (id[w] as number) < 0) {
          id[w] = comps.length;
          stack.push(w);
        }
      }
    }
    comps.push(comp);
  }
  return { id, comps };
}

const clueOf = (s: State, comp: Comp): number => (comp.clues.length === 1 ? (s.shape.clues[comp.clues[0] as number] as number) : -1);

/* ------------------------------------------------------------------- rules */

/** A field with its number's worth of cells is finished: everything around it is the other colour. */
export const ruleDone: Rule = (s, emit) => {
  let changed = false;
  for (const c of [LIGHT, SHADOW]) {
    const { comps } = knownComps(s, c);
    for (const comp of comps) {
      if (comp.clues.length > 1) {
        s.fail = { rule: 'done', cells: comp.clues.slice() };
        return true;
      }
      if (comp.clues.length === 0) continue;
      const need = clueOf(s, comp);
      if (comp.cells.length > need) {
        s.fail = { rule: 'done', cells: comp.cells.slice() };
        return true;
      }
      if (comp.cells.length < need) continue;
      for (const cell of comp.cells) {
        for (const w of s.g.side[cell] as number[]) {
          if (s.dom[w] === D_ANY && narrow(s, w, other(c), 'done', comp.cells, emit, comp.clues[0])) {
            changed = true;
            if (s.fail) return true;
          }
        }
      }
    }
  }
  return changed;
};

/** A cell that would join two numbers' fields (or make one too big) cannot have that colour. */
export const ruleMerge: Rule = (s, emit) => {
  let changed = false;
  const known = { [LIGHT]: knownComps(s, LIGHT), [SHADOW]: knownComps(s, SHADOW) } as Record<number, Known>;
  for (let i = 0; i < s.dom.length; i++) {
    if (s.dom[i] !== D_ANY) continue;
    for (const c of [LIGHT, SHADOW]) {
      const k = known[c] as Known;
      const seen = new Set<number>();
      for (const w of s.g.side[i] as number[]) if (s.dom[w] === c && (k.id[w] as number) >= 0) seen.add(k.id[w] as number);
      if (seen.size === 0) continue;
      let clueCount = 0;
      let size = 1;
      const clues: number[] = [];
      for (const id of seen) {
        const comp = k.comps[id] as Comp;
        clueCount += comp.clues.length;
        size += comp.cells.length;
        clues.push(...comp.clues);
      }
      const tooMany = clueCount > 1;
      const tooBig = clueCount === 1 && size > (s.shape.clues[clues[0] as number] as number);
      if (!tooMany && !tooBig) continue;
      // the cell's colour is the other one (unless that has already been ruled out: then narrow fails)
      if (narrow(s, i, other(c), 'merge', clues, emit, clues[0], tooMany ? clues[1] : -1)) {
        changed = true;
        if (s.fail) return true;
        break;
      }
    }
  }
  return changed;
};

/** The cells a field could still grow into, with the most cells it may then have used. */
function reachFrom(s: State, c: number, known: Known, comp: Comp, need: number, exclude: number, used: Int16Array): void {
  used.fill(-1);
  const myId = known.id[comp.cells[0] as number] as number;
  const queue: number[] = [];
  for (const cell of comp.cells) {
    used[cell] = comp.cells.length;
    queue.push(cell);
  }
  for (let head = 0; head < queue.length; head++) {
    const x = queue[head] as number;
    const u = used[x] as number;
    if (u >= need) continue;
    for (const w of s.g.side[x] as number[]) {
      if ((used[w] as number) >= 0 || w === exclude) continue;
      const d = s.dom[w] as number;
      if ((d & c) === 0) continue;
      if (d === c) {
        // already this colour: it is part of another field, which is only usable if it has no number
        const there = known.comps[known.id[w] as number];
        if (there && there.clues.length > 0) continue;
      } else {
        // an open cell touching another number's field would join the two
        let blocked = false;
        for (const y of s.g.side[w] as number[]) {
          const there = s.dom[y] === c ? known.comps[known.id[y] as number] : undefined;
          if (there && (known.id[y] as number) !== myId && there.clues.length > 0) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
      }
      used[w] = u + 1;
      queue.push(w);
    }
  }
}

/** A cell that no number of a colour can reach cannot have that colour. */
export const ruleReach: Rule = (s, emit) => {
  let changed = false;
  const used = new Int16Array(s.dom.length);
  for (const c of [LIGHT, SHADOW]) {
    const known = knownComps(s, c);
    const reached = new Uint8Array(s.dom.length);
    for (const comp of known.comps) {
      if (comp.clues.length !== 1) continue;
      const need = clueOf(s, comp);
      if (comp.cells.length > need) continue;
      reachFrom(s, c, known, comp, need, -1, used);
      for (let i = 0; i < used.length; i++) if ((used[i] as number) >= 0) reached[i] = 1;
    }
    for (let i = 0; i < s.dom.length; i++) {
      if (reached[i] || ((s.dom[i] as number) & c) === 0) continue;
      if (narrow(s, i, other(c), 'reach', [], emit, c)) {
        changed = true;
        if (s.fail) return true;
      }
    }
  }
  return changed;
};

/** A field that is short of cells and has only one way to grow must grow there. */
export const ruleExtend: Rule = (s, emit) => {
  let changed = false;
  for (const c of [LIGHT, SHADOW]) {
    const { comps } = knownComps(s, c);
    for (const comp of comps) {
      if (comp.clues.length > 1) continue;
      const need = comp.clues.length === 1 ? clueOf(s, comp) : Infinity;
      if (comp.cells.length >= need) continue;
      const frontier = new Set<number>();
      for (const cell of comp.cells) for (const w of s.g.side[cell] as number[]) if (s.dom[w] === D_ANY) frontier.add(w);
      if (frontier.size === 0) {
        s.fail = { rule: 'extend', cells: comp.cells.slice() };
        return true;
      }
      if (frontier.size === 1) {
        const f = frontier.values().next().value as number;
        if (narrow(s, f, c, 'extend', comp.cells, emit, comp.clues[0] ?? -1, comp.clues.length === 1 ? need - comp.cells.length : -1)) {
          changed = true;
          if (s.fail) return true;
        }
      }
    }
  }
  return changed;
};

/** The numbers of a colour add up to the number of cells of that colour. */
export const ruleCount: Rule = (s, emit) => {
  let changed = false;
  for (const c of [LIGHT, SHADOW]) {
    let total = 0;
    for (const k of s.clueCells) if (s.dom[k] === c) total += s.shape.clues[k] as number;
    let sure = 0;
    let possible = 0;
    for (let i = 0; i < s.dom.length; i++) {
      const d = s.dom[i] as number;
      if (d === c) sure++;
      if (d & c) possible++;
    }
    if (sure > total || possible < total) {
      s.fail = { rule: 'count', cells: [] };
      return true;
    }
    if (sure === total && possible > sure) {
      for (let i = 0; i < s.dom.length; i++) if (s.dom[i] === D_ANY && narrow(s, i, other(c), 'count', [], emit, c, total)) changed = true;
    } else if (possible === total && possible > sure) {
      for (let i = 0; i < s.dom.length; i++) if (s.dom[i] === D_ANY && narrow(s, i, c, 'count', [], emit, c, total)) changed = true;
    }
    if (s.fail) return true;
  }
  return changed;
};

/** A cell without which a short field cannot reach its size must belong to the field. */
export const ruleCut: Rule = (s, emit) => {
  let changed = false;
  const used = new Int16Array(s.dom.length);
  for (const c of [LIGHT, SHADOW]) {
    const known = knownComps(s, c);
    for (const comp of known.comps) {
      if (comp.clues.length !== 1) continue;
      const need = clueOf(s, comp);
      const missing = need - comp.cells.length;
      if (missing <= 0) continue;
      reachFrom(s, c, known, comp, need, -1, used);
      const region: number[] = [];
      for (let i = 0; i < used.length; i++) if ((used[i] as number) >= 0 && known.id[i] !== known.id[comp.cells[0] as number]) region.push(i);
      if (region.length < missing) {
        s.fail = { rule: 'cut', cells: comp.cells.slice() };
        return true;
      }
      for (const y of region) {
        if (s.dom[y] !== D_ANY) continue;
        reachFrom(s, c, known, comp, need, y, used);
        let count = 0;
        for (let i = 0; i < used.length; i++) if ((used[i] as number) >= 0 && known.id[i] !== known.id[comp.cells[0] as number]) count++;
        if (count < missing && narrow(s, y, c, 'cut', comp.cells, emit, comp.clues[0], missing)) {
          changed = true;
          if (s.fail) return true;
        }
      }
    }
  }
  return changed;
};

export const STAGE0: readonly Rule[] = [ruleDone, ruleMerge, ruleExtend, ruleReach];
export const STAGE1: readonly Rule[] = [ruleDone, ruleMerge, ruleExtend, ruleReach, ruleCount, ruleCut];

/**
 * Run one rule against the state as it is now, then apply everything it found at once (so a rule
 * never works from a half-updated picture). Returns true if anything changed.
 */
export function applyRule(s: State, rule: Rule): boolean {
  const found: Change[] = [];
  rule(s, (c) => found.push(c));
  if (s.fail) return true;
  let changed = false;
  for (const c of found) {
    const old = s.dom[c.cell] as number;
    const next = old & c.dom;
    if (next === old) continue;
    if (next === 0) {
      s.fail = { rule: c.rule, cells: [c.cell, ...c.why] };
      return true;
    }
    s.dom[c.cell] = next;
    changed = true;
  }
  return changed;
}

/** Apply the rules until nothing changes. Returns false if the state is contradictory. */
export function propagate(s: State, rules: readonly Rule[] = STAGE1): boolean {
  for (let guard = 0; guard < 500; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (applyRule(s, rule)) changed = true;
      if (s.fail) return false;
    }
    if (!changed) return true;
  }
  return true;
}
