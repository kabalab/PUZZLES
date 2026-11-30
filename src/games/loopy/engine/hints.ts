/**
 * Hints, reveal and the optional assist. A hint is always a real, checkable deduction made by the
 * same rules the grader uses, so it is never a guess and it names exactly one edge.
 *
 * Edges are named by id n*n + edge (cells come first), so a hint can point at either.
 *
 *   1. If something on the board is wrong (or already breaks a rule), say so first.
 *   2. Otherwise report the simplest rule that settles an edge the player has not marked:
 *      a cell that is full, a cell with only two ways left, a loop that would close too soon.
 *   3. If none applies, "what if": try an edge both ways and show where it breaks.
 *   4. Failing even that, name an edge and say it needs a longer chain of thought.
 */
import type { HintInfo } from '../../../kit/def';
import { cellName } from './geometry';
import { applyRule, propagate, ruleForced, ruleFull, ruleLoop, stateFromBoard, ON, OFF, UNKNOWN, type Change, type Fail, type Rule, type RuleName, type State } from './rules';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from './types';
import { findConflicts, findWrong, isSolved } from './validate';

interface Found {
  edge: number;
  to: typeof ON | typeof OFF;
  change: Change;
}

const word = (to: number): string => (to === ON ? 'a line' : 'a cross');

/** The edges a rule can settle that the player has not marked. */
function settled(rule: Rule, s: State, board: LoopyBoard): Found[] {
  const out: Found[] = [];
  const probe = s.clone();
  rule(probe, (c) => {
    if (board.edges[c.edge] !== BLANK || s.val[c.edge] !== UNKNOWN) return;
    out.push({ edge: c.edge, to: c.to, change: c });
  });
  out.sort((a, b) => a.edge - b.edge);
  return out;
}

function describe(p: LoopyPuzzle, s: State, f: Found): string {
  const n = p.n;
  const ch = f.change;
  const cell = ch.why[0] as number;
  const where = cellName(cell, n);
  switch (ch.rule) {
    case 'full':
      return `The cell at ${where} already has its two lines, so the loop cannot use any other side of it. Mark this one with a cross.`;
    case 'forced': {
      const { on } = s.around(cell);
      return on === 1
        ? `The cell at ${where} has one line and only one way left to go: the other sides are walls, blocked cells or crosses. The loop has to pass through it, so draw this line.`
        : `The cell at ${where} has only two ways out: the other sides are walls, blocked cells, the edge of the board or crosses. The loop has to pass through every cell, so it must use both. Draw this line.`;
    }
    case 'loop': {
      const a = cellName(ch.why[0] as number, n);
      const b = cellName((ch.why[1] ?? ch.why[0]) as number, n);
      return `The path that runs from ${a} to ${b} has cells outside it. A line here would close it into a small loop, and there can only be one loop through every cell. Mark this edge with a cross.`;
    }
    default:
      return `This edge must be ${word(f.to)}.`;
  }
}

/** Why a trial failed, said as a clause. */
function failReason(fail: Fail, n: number): string {
  switch (fail.rule) {
    case 'degree':
    case 'full':
    case 'forced':
      return `the cell at ${cellName(fail.cells[0] as number, n)} would be left with the wrong number of lines`;
    case 'loop':
      return 'a small loop would close without going through every cell';
    case 'connect':
      return 'some cells would be cut off from the rest of the board';
    case 'cut':
      return `the cell at ${cellName(fail.cells[0] as number, n)} would be the only link between two parts of the board, and a loop cannot pass through a cell like that`;
    default:
      return 'the rules could no longer be met';
  }
}

function probeHint(p: LoopyPuzzle, board: LoopyBoard, s: State, deep: boolean): HintInfo | null {
  const base = p.n * p.n;
  for (let e = 0; e < s.val.length; e++) {
    if (board.edges[e] !== BLANK || s.val[e] !== UNKNOWN) continue;
    for (const option of [ON, OFF]) {
      const t = s.clone();
      t.val[e] = option;
      if (propagate(t, deep)) continue;
      const fail = t.fail as Fail;
      const want = option === ON ? OFF : ON;
      return {
        text: `Try ${word(option)} on this edge and follow what that forces: ${failReason(fail, p.n)}. So it cannot be ${word(option)}; it must be ${word(want)}.`,
        tone: 'info',
        targets: [base + e],
        related: fail.cells.slice(0, 4),
        answer: { cell: base + e, value: want === ON ? 'ink' : 'empty' },
      };
    }
  }
  return null;
}

export function loopyHint(p: LoopyPuzzle, board: LoopyBoard): HintInfo | null {
  const base = p.n * p.n;
  if (isSolved(p, board)) return null;
  // 1. a wrong mark first
  const conflicts = findConflicts(p, board);
  if (conflicts.length > 0) {
    return {
      text: 'Something on the board breaks a rule: a cell with three lines, a loop that closes too soon, or a cell that can no longer get two lines. The highlighted cells are where; undo or clear a mark there.',
      tone: 'warn',
      targets: conflicts,
      related: [],
    };
  }
  const wrong = findWrong(p, board);
  if (wrong.length > 0) {
    const e = (wrong[0] as number) - base;
    const isLine = board.edges[e] === LINE;
    return {
      text: isLine ? 'This line is wrong: the loop does not run along this edge.' : 'This cross is wrong: the loop does run along this edge.',
      tone: 'warn',
      targets: [wrong[0] as number],
      related: [],
    };
  }
  // 2. the simplest rule that settles an edge
  const s = stateFromBoard(p, board.edges);
  const check = s.clone();
  if (!propagate(check, true)) return null;
  for (const rule of [ruleFull, ruleForced, ruleLoop]) {
    const f = settled(rule, s, board)[0];
    if (f) {
      return {
        text: describe(p, s, f),
        tone: 'info',
        targets: [base + f.edge],
        related: Array.from(new Set(f.change.why.filter((c) => c >= 0))).slice(0, 4),
        answer: { cell: base + f.edge, value: f.to === ON ? 'ink' : 'empty' },
      };
    }
  }
  // 3. what if
  const trial = probeHint(p, board, s, false) ?? probeHint(p, board, s, true);
  if (trial) return trial;
  // 4. needs a longer chain
  for (let e = 0; e < s.val.length; e++) {
    if (board.edges[e] !== BLANK || s.val[e] !== UNKNOWN) continue;
    const want = p.solution[e] === 1;
    return {
      text: `This edge must be ${want ? 'a line' : 'a cross'}, but no short rule shows it. Try it the other way and follow the consequences through several steps.`,
      tone: 'info',
      targets: [base + e],
      related: [],
      answer: { cell: base + e, value: want ? 'ink' : 'empty' },
    };
  }
  return null;
}

/** Reveal: set one edge right. Wrong marks are corrected first; then the edge the hint names. */
export function loopyReveal(p: LoopyPuzzle, board: LoopyBoard): { board: LoopyBoard; cells: number[] } | null {
  const base = p.n * p.n;
  if (isSolved(p, board)) return null;
  let id = findWrong(p, board)[0];
  if (id === undefined) {
    const h = loopyHint(p, board);
    if (h && h.tone === 'info' && h.targets.length === 1) id = h.targets[0];
  }
  if (id === undefined) {
    const s = stateFromBoard(p, board.edges);
    const e = Array.from(s.val).findIndex((v, k) => v === UNKNOWN && board.edges[k] === BLANK);
    if (e >= 0) id = base + e;
  }
  if (id === undefined) return null;
  const e = id - base;
  const edges = board.edges.slice();
  edges[e] = p.solution[e] === 1 ? LINE : CROSS;
  return { board: { edges }, cells: [id] };
}

/** The optional assist: cross the open sides of every cell that already has its two lines. One look, no chains. */
export function assistCrosses(p: LoopyPuzzle, board: LoopyBoard): number[] {
  const s = stateFromBoard(p, board.edges);
  const work = s.clone();
  applyRule(work, ruleFull);
  if (work.fail) return [];
  const out: number[] = [];
  for (let e = 0; e < work.val.length; e++) if (s.val[e] === UNKNOWN && work.val[e] === OFF && board.edges[e] === BLANK) out.push(e);
  return out;
}

export type { RuleName };
