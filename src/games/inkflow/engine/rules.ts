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
import { geometry, RUNS, type Geometry } from './geometry';
import { FIXED_EMPTY, GIVEN_A, GIVEN_B, type InkPuzzle } from './types';

export const D_E = 1;
export const D_A = 2;
export const D_B = 4;
export const D_INK = D_A | D_B;

export type RuleName = 'block' | 'clue' | 'adjacent' | 'link' | 'pair' | 'probe' | 'given';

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
  /** The cells the reason is about (a numbered cell, three cells of a block, ...). */
  why: number[];
  /** What the rule saw, so a hint can describe it. */
  detail?: string;
}

export interface Shape {
  n: number;
  inks: 1 | 2;
  clues: ArrayLike<number>;
}

export class State {
  readonly g: Geometry;
  dom: Uint8Array;
  fail: Fail | null = null;
  /** Set by `propagate` so a caller can see which rules did work. */
  constructor(
    readonly shape: Shape,
    dom: Uint8Array,
  ) {
    this.g = geometry(shape.n);
    this.dom = dom;
  }

  clone(): State {
    return new State(this.shape, this.dom.slice());
  }

  /** Every cell has exactly one possibility. */
  get complete(): boolean {
    for (let i = 0; i < this.dom.length; i++) {
      const d = this.dom[i] as number;
      if (d !== D_E && d !== D_A && d !== D_B) return false;
    }
    return true;
  }

  /** Cells that still have more than one possibility. */
  undecided(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.dom.length; i++) {
      const d = this.dom[i] as number;
      if (d !== D_E && d !== D_A && d !== D_B) out.push(i);
    }
    return out;
  }
}

/** The state at the start of a puzzle: numbers are empty, given inks are inked, the rest is open. */
export function initialState(p: Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'fixed'>): State {
  const size = p.n * p.n;
  const dom = new Uint8Array(size);
  const open = p.inks === 2 ? D_E | D_INK : D_E | D_A;
  for (let i = 0; i < size; i++) {
    if ((p.clues[i] as number) >= 0) dom[i] = D_E;
    else if (p.fixed[i] === GIVEN_A) dom[i] = D_A;
    else if (p.fixed[i] === GIVEN_B) dom[i] = D_B;
    else if (p.fixed[i] === FIXED_EMPTY) dom[i] = D_E;
    else dom[i] = open;
  }
  return new State(p, dom);
}

const popcount = (d: number): number => (d & 1) + ((d >> 1) & 1) + ((d >> 2) & 1);

/** Restrict a cell. Returns true if it changed; records a failure if nothing is left. */
function narrow(s: State, cell: number, to: number, rule: RuleName, why: number[], emit: ((c: Change) => void) | null, detail?: string): boolean {
  const old = s.dom[cell] as number;
  const next = old & to;
  if (next === old) return false;
  if (next === 0) {
    s.fail = { rule, cells: [cell, ...why] };
    return true;
  }
  if (emit) {
    emit({ cell, dom: next, rule, why, detail });
  } else s.dom[cell] = next;
  return true;
}

/**
 * Run a rule. With `emit`, changes are reported and NOT applied (the hint code uses this to
 * look at what a rule would do); without it they are applied. Returns true if anything changed.
 */
export type Rule = (s: State, emit: ((c: Change) => void) | null) => boolean;

const isInkDom = (d: number): boolean => (d & D_E) === 0;
const canInk = (d: number): boolean => (d & D_INK) !== 0;

/** Rule 2: three inked cells of a 2 x 2 block leave the fourth empty. */
export const ruleBlock: Rule = (s, emit) => {
  let changed = false;
  for (const b of s.g.blocks) {
    let ink = 0;
    let other = -1;
    for (const c of b) {
      if (isInkDom(s.dom[c] as number)) ink++;
      else other = c;
    }
    if (ink === 4) {
      s.fail = { rule: 'block', cells: b.slice() };
      return true;
    }
    if (ink === 3 && other >= 0 && canInk(s.dom[other] as number)) {
      const why = b.filter((c) => c !== other);
      if (narrow(s, other, D_E, 'block', why, emit)) changed = true;
      if (s.fail) return true;
    }
  }
  return changed;
};

/** Rule 3: ink A never touches ink B. */
export const ruleAdjacent: Rule = (s, emit) => {
  if (s.shape.inks !== 2) return false;
  let changed = false;
  for (let a = 0; a < s.dom.length; a++) {
    const d = s.dom[a] as number;
    if (d !== D_A && d !== D_B) continue;
    const forbid = d === D_A ? D_B : D_A;
    for (const b of s.g.side[a] as number[]) {
      if (((s.dom[b] as number) & forbid) === 0) continue;
      if (narrow(s, b, ~forbid & 7, 'adjacent', [a], emit)) changed = true;
      if (s.fail) return true;
    }
  }
  return changed;
};

/** Rule 4 looked at one number at a time. */
export const ruleClue: Rule = (s, emit) => {
  let changed = false;
  const { g } = s;
  const unknownPos: number[] = [];
  for (let i = 0; i < s.dom.length; i++) {
    const want = s.shape.clues[i] as number;
    if (want < 0) continue;
    const ring = g.ring[i] as number[];
    let forced = 0;
    unknownPos.length = 0;
    for (let k = 0; k < 8; k++) {
      const cell = ring[k] as number;
      if (cell < 0) continue;
      const d = s.dom[cell] as number;
      if (isInkDom(d)) forced |= 1 << k;
      else if (canInk(d)) unknownPos.push(k);
    }
    const u = unknownPos.length;
    let canFill = 0;
    let canEmpty = 0;
    let any = false;
    for (let sub = 0; sub < 1 << u; sub++) {
      let mask = forced;
      for (let j = 0; j < u; j++) if ((sub >> j) & 1) mask |= 1 << (unknownPos[j] as number);
      if ((RUNS[mask] as number) !== want) continue;
      any = true;
      canFill |= sub;
      canEmpty |= ~sub & ((1 << u) - 1);
    }
    if (!any) {
      s.fail = { rule: 'clue', cells: [i] };
      return true;
    }
    for (let j = 0; j < u; j++) {
      const cell = ring[unknownPos[j] as number] as number;
      if (((canFill >> j) & 1) === 0) {
        if (narrow(s, cell, D_E, 'clue', [i], emit)) changed = true;
      } else if (((canEmpty >> j) & 1) === 0) {
        if (narrow(s, cell, D_INK, 'clue', [i], emit)) changed = true;
      }
      if (s.fail) return true;
    }
  }
  return changed;
};

/**
 * Rule 1: the ink of a colour must be able to reach all of itself. A cell that no route
 * from the ink can reach cannot be that ink; a cell that every route runs through must be ink.
 */
export const ruleLink: Rule = (s, emit) => {
  let changed = false;
  const colours = s.shape.inks === 2 ? [D_A, D_B] : [D_A];
  const size = s.dom.length;
  for (const colour of colours) {
    let root = -1;
    let mustCount = 0;
    for (let i = 0; i < size; i++) {
      if (s.dom[i] === colour) {
        if (root < 0) root = i;
        mustCount++;
      }
    }
    if (root < 0) continue;
    // depth-first search over cells that can hold this colour, with low-links
    const disc = new Int32Array(size).fill(-1);
    const low = new Int32Array(size);
    const subMust = new Int32Array(size);
    const parent = new Int32Array(size).fill(-1);
    let time = 0;
    const forcedBy = new Map<number, number>();
    const visit = (v: number): void => {
      disc[v] = low[v] = time++;
      subMust[v] = s.dom[v] === colour ? 1 : 0;
      for (const w of s.g.side[v] as number[]) {
        if (((s.dom[w] as number) & colour) === 0) continue;
        if (disc[w] === -1) {
          parent[w] = v;
          visit(w);
          low[v] = Math.min(low[v] as number, low[w] as number);
          subMust[v] = (subMust[v] as number) + (subMust[w] as number);
          if (v !== root && (low[w] as number) >= (disc[v] as number) && (subMust[w] as number) > 0 && s.dom[v] !== colour) {
            if (!forcedBy.has(v)) forcedBy.set(v, w);
          }
        } else if (w !== parent[v]) {
          low[v] = Math.min(low[v] as number, disc[w] as number);
        }
      }
    };
    visit(root);
    // every cell that must be this colour has to be reachable
    let reached = 0;
    for (let i = 0; i < size; i++) if (s.dom[i] === colour && (disc[i] as number) >= 0) reached++;
    if (reached < mustCount) {
      const lost = [...Array(size).keys()].find((i) => s.dom[i] === colour && disc[i] === -1) as number;
      s.fail = { rule: 'link', cells: [lost, root] };
      return true;
    }
    for (let i = 0; i < size; i++) {
      if ((disc[i] as number) === -1 && ((s.dom[i] as number) & colour) !== 0) {
        if (narrow(s, i, ~colour & 7, 'link', [root], emit, 'cut-off')) changed = true;
        if (s.fail) return true;
      }
    }
    for (const [v, w] of forcedBy) {
      // a cell of this colour on the far side of v, for the explanation
      let far = -1;
      for (let i = 0; i < size; i++) {
        if (s.dom[i] === colour && isDescendant(i, w, parent)) {
          far = i;
          break;
        }
      }
      if (narrow(s, v, colour, "link", far >= 0 ? [root, far] : [root], emit, "bridge")) changed = true;
      if (s.fail) return true;
    }
  }
  return changed;
};

function isDescendant(x: number, ancestor: number, parent: Int32Array): boolean {
  for (let v = x; v >= 0; v = parent[v] as number) if (v === ancestor) return true;
  return false;
}

/** Rule 4 looked at two nearby numbers together (with the 2 x 2 rule inside the cells they share). */
export const rulePair: Rule = (s, emit) => {
  let changed = false;
  const { g } = s;
  const clueCells: number[] = [];
  for (let i = 0; i < s.dom.length; i++) if ((s.shape.clues[i] as number) >= 0) clueCells.push(i);
  for (let x = 0; x < clueCells.length; x++) {
    const a = clueCells[x] as number;
    const ra = g.ring[a] as number[];
    for (let y = x + 1; y < clueCells.length; y++) {
      const b = clueCells[y] as number;
      const rb = g.ring[b] as number[];
      if (Math.abs(((a / g.n) | 0) - ((b / g.n) | 0)) > 2 || Math.abs((a % g.n) - (b % g.n)) > 2) continue;
      // cells that are still open in either ring
      const open: number[] = [];
      let shared = false;
      for (const c of ra) {
        if (c >= 0 && canInk(s.dom[c] as number) && !isInkDom(s.dom[c] as number) && !open.includes(c)) open.push(c);
      }
      for (const c of rb) {
        if (c >= 0 && canInk(s.dom[c] as number) && !isInkDom(s.dom[c] as number)) {
          if (open.includes(c)) shared = true;
          else open.push(c);
        }
      }
      if (!shared || open.length > 12) continue;
      const u = open.length;
      const index = new Map<number, number>();
      open.forEach((c, j) => index.set(c, j));
      // blocks fully inside (known ink or open) cells: used to throw out assignments
      const blockList: { open: number[]; fixedInk: boolean }[] = [];
      const seen = new Set<number>();
      for (const c of open) {
        for (const bid of g.blocksOf[c] as number[]) {
          if (seen.has(bid)) continue;
          seen.add(bid);
          const cells = g.blocks[bid] as number[];
          let ok = true;
          const inOpen: number[] = [];
          for (const q of cells) {
            const d = s.dom[q] as number;
            if (index.has(q)) inOpen.push(index.get(q) as number);
            else if (!isInkDom(d)) ok = false;
          }
          if (ok) blockList.push({ open: inOpen, fixedInk: true });
        }
      }
      const wantA = s.shape.clues[a] as number;
      const wantB = s.shape.clues[b] as number;
      const prep = (ring: number[]): { idx: number[]; base: number } => {
        const idx: number[] = [];
        let base = 0;
        for (let k = 0; k < 8; k++) {
          const c = ring[k] as number;
          const j = c < 0 ? undefined : index.get(c);
          idx.push(j === undefined ? -1 : j);
          if (c >= 0 && j === undefined && isInkDom(s.dom[c] as number)) base |= 1 << k;
        }
        return { idx, base };
      };
      const pa = prep(ra);
      const pb = prep(rb);
      const maskOf = (pp: { idx: number[]; base: number }, sub: number): number => {
        let m = pp.base;
        for (let k = 0; k < 8; k++) {
          const j = pp.idx[k] as number;
          if (j >= 0 && ((sub >> j) & 1) === 1) m |= 1 << k;
        }
        return m;
      };
      let canFill = 0;
      let canEmpty = 0;
      let any = false;
      for (let sub = 0; sub < 1 << u; sub++) {
        let bad = false;
        for (const bl of blockList) {
          let all = true;
          for (const j of bl.open) if (((sub >> j) & 1) === 0) all = false;
          if (all) {
            bad = true;
            break;
          }
        }
        if (bad) continue;
        if ((RUNS[maskOf(pa, sub)] as number) !== wantA || (RUNS[maskOf(pb, sub)] as number) !== wantB) continue;
        any = true;
        canFill |= sub;
        canEmpty |= ~sub & ((1 << u) - 1);
      }
      if (!any) {
        s.fail = { rule: 'pair', cells: [a, b] };
        return true;
      }
      for (let j = 0; j < u; j++) {
        const cell = open[j] as number;
        if (((canFill >> j) & 1) === 0) {
          if (narrow(s, cell, D_E, 'pair', [a, b], emit)) changed = true;
        } else if (((canEmpty >> j) & 1) === 0) {
          if (narrow(s, cell, D_INK, 'pair', [a, b], emit)) changed = true;
        }
        if (s.fail) return true;
      }
    }
  }
  return changed;
};

/** The cheap rules, in the order they are tried. */
export const CHEAP: readonly Rule[] = [ruleBlock, ruleAdjacent, ruleClue, ruleLink];
export const WITH_PAIR: readonly Rule[] = [ruleBlock, ruleAdjacent, ruleClue, ruleLink, rulePair];

/** Apply rules until nothing changes. Returns false if a contradiction was found (see `s.fail`). */
export function propagate(s: State, rules: readonly Rule[] = CHEAP): boolean {
  for (let guard = 0; guard < 400; guard++) {
    let changed = false;
    for (const rule of rules) {
      if (rule(s, null)) changed = true;
      if (s.fail) return false;
    }
    if (!changed) return true;
  }
  return true;
}

export { popcount };
