/**
 * Hints, reveal and the optional assist. A hint is always a real, checkable deduction made by
 * the same rules the grader uses, so it is never a guess and never names more than one cell.
 *
 *   1. If a mark on the board is wrong, say so first (it would poison every other deduction).
 *   2. Otherwise report the simplest rule that settles a cell the player has not settled yet:
 *      2 x 2 blocks, touching inks, one number alone, joining the shape, two numbers together.
 *   3. If none applies, "what if": try a cell both ways and show where it breaks.
 *   4. Failing even that, name a cell and say it needs a longer chain of thought.
 */
import type { HintInfo } from '../../../kit/def';
import { geometry, RUNS } from './geometry';
import {
  CHEAP,
  D_A,
  D_B,
  D_E,
  D_INK,
  propagate,
  ruleAdjacent,
  ruleBlock,
  ruleClue,
  ruleLink,
  rulePair,
  State,
  type Change,
  type Rule,
  type RuleName,
} from './rules';
import { BLANK, DOT, FIXED_EMPTY, GIVEN_A, GIVEN_B, INK_A, INK_B, isInk, type InkBoard, type InkPuzzle } from './types';
import { findConflicts, findWrong } from './validate';

/** What the player has settled, as a state: inks and marked-empty cells are known, blank cells open. */
export function stateFromBoard(p: InkPuzzle, board: InkBoard): State {
  const size = p.n * p.n;
  const dom = new Uint8Array(size);
  const open = p.inks === 2 ? D_E | D_INK : D_E | D_A;
  for (let i = 0; i < size; i++) {
    const v = board.cells[i] as number;
    if (p.clues[i]! >= 0 || p.fixed[i] === FIXED_EMPTY) dom[i] = D_E;
    else if (p.fixed[i] === GIVEN_A) dom[i] = D_A;
    else if (p.fixed[i] === GIVEN_B) dom[i] = D_B;
    else if (v === INK_A) dom[i] = D_A;
    else if (v === INK_B) dom[i] = D_B;
    else if (v === DOT) dom[i] = D_E;
    else dom[i] = open;
  }
  return new State(p, dom);
}

export const cellName = (n: number, i: number): string => `row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;

const inkName = (colour: number): string => (colour === 2 ? 'second ink' : 'first ink');

function groupsWord(k: number): string {
  return k === 1 ? '1 group' : `${k} groups`;
}

/** Why a rule stopped a trial: said in a clause that follows "...it would be a contradiction because". */
function failReason(p: InkPuzzle, rule: RuleName, cells: number[]): string {
  switch (rule) {
    case 'block':
      return 'a 2\u00d72 block of ink would be filled in, which is not allowed';
    case 'adjacent':
      return 'the two inks would touch';
    case 'link':
      return 'some ink would be cut off from the rest of its shape';
    case 'pair':
      return 'two neighbouring numbers could not both be right';
    case 'clue': {
      const c = cells[0] as number;
      return `the ${p.clues[c]} at ${cellName(p.n, c)} could no longer have exactly ${groupsWord(p.clues[c] as number)} of ink around it`;
    }
    default:
      return 'the rules could no longer be met';
  }
}

interface Found {
  cell: number;
  to: 'empty' | 'ink';
  /** For two inks, which one, when it is known. */
  colour: number;
  rule: RuleName;
  why: number[];
  detail?: string;
}

/** The cells a rule can settle that the player has not settled. */
function settled(rule: Rule, s: State, board: InkBoard, p: InkPuzzle): Found[] {
  const out: Found[] = [];
  const emit = (c: Change): void => {
    if (board.cells[c.cell] !== BLANK) return;
    if (p.clues[c.cell]! >= 0 || p.fixed[c.cell] !== 0) return;
    if (c.dom === D_E) out.push({ cell: c.cell, to: 'empty', colour: 0, rule: c.rule, why: c.why, detail: c.detail });
    else if ((c.dom & D_E) === 0) out.push({ cell: c.cell, to: 'ink', colour: c.dom === D_A ? 1 : c.dom === D_B ? 2 : 0, rule: c.rule, why: c.why, detail: c.detail });
  };
  const probe = s.clone();
  rule(probe, emit);
  return out;
}

function describe(p: InkPuzzle, board: InkBoard, f: Found): string {
  const n = p.n;
  const g = geometry(n);
  const where = cellName(n, f.cell);
  const ink = f.to === 'ink';
  switch (f.rule) {
    case 'block':
      return `Three of these four cells are already ink, so ${where} must stay empty: a 2\u00d72 block of ink is not allowed.`;
    case 'adjacent': {
      const other = f.why[0] as number;
      return `${where} touches the ${inkName(board.cells[other] === INK_B ? 2 : 1)}, and the two inks may never touch. ${ink ? 'It has to be ink of the other kind.' : 'It must stay empty.'}`;
    }
    case 'clue': {
      const c = f.why[0] as number;
      const want = p.clues[c] as number;
      if (want === 0) return `A 0 means no ink in any of the eight cells around it, so ${where} stays empty.`;
      // count the groups around the number with this cell inked and with it empty, everything else as it stands
      const ring = g.ring[c] as number[];
      let known = 0;
      let unknown = 0;
      let mine = -1;
      for (let k = 0; k < 8; k++) {
        const q = ring[k] as number;
        if (q < 0) continue;
        if (q === f.cell) mine = k;
        else if (isInk(board.cells[q] as number) || p.fixed[q] === GIVEN_A || p.fixed[q] === GIVEN_B) known |= 1 << k;
        else if (board.cells[q] === BLANK && p.clues[q]! < 0 && p.fixed[q] === 0) unknown++;
      }
      if (unknown === 0 && mine >= 0) {
        const withInk = RUNS[known | (1 << mine)] as number;
        const without = RUNS[known] as number;
        return ink
          ? `Around the ${want} at ${cellName(n, c)}, the other cells make ${groupsWord(without)} without ${where}, but ${groupsWord(withInk)} with it. The number says ${want}, so ${where} must be ink.`
          : `Around the ${want} at ${cellName(n, c)}, the other cells make ${groupsWord(without)}. Ink at ${where} would make ${groupsWord(withInk)}, but the number says ${want}, so it stays empty.`;
      }
      return ink
        ? `Look at the ${want} at ${cellName(n, c)}: however the other cells around it turn out, ${where} has to be ink or the ring could not hold exactly ${groupsWord(want)}.`
        : `Look at the ${want} at ${cellName(n, c)}: ink at ${where} would make it impossible for the ring to hold exactly ${groupsWord(want)}, so it stays empty.`;
    }
    case 'link':
      return f.detail === 'bridge'
        ? `Every route between the ink ${cellName(n, f.why[0] as number)} and the ink ${cellName(n, (f.why[1] ?? f.why[0]) as number)} goes through ${where}, and all the ink must form one shape, so it must be ink.`
        : `Ink at ${where} could never be joined to the rest of the shape, so it stays empty.`;
    case 'pair': {
      const a = f.why[0] as number;
      const b = f.why[1] as number;
      return `Read the ${p.clues[a]} at ${cellName(n, a)} and the ${p.clues[b]} at ${cellName(n, b)} together: only one arrangement of the cells around them gives both numbers, and it needs ${where} to be ${ink ? 'ink' : 'empty'}.`;
    }
    default:
      return `${where} must be ${ink ? 'ink' : 'empty'}.`;
  }
}

/** "What if" on one cell: returns a hint if a quick trial of either value breaks the rules. */
function probeHint(p: InkPuzzle, board: InkBoard, s: State): HintInfo | null {
  const size = p.n * p.n;
  for (let cell = 0; cell < size; cell++) {
    if (board.cells[cell] !== BLANK || p.clues[cell]! >= 0 || p.fixed[cell] !== 0) continue;
    const d = s.dom[cell] as number;
    for (const option of [D_A, D_B, D_E]) {
      if ((d & option) === 0) continue;
      const t = s.clone();
      t.dom[cell] = option;
      if (propagate(t, CHEAP)) continue;
      const fail = t.fail as { rule: RuleName; cells: number[] };
      const what = option === D_E ? "empty" : p.inks === 2 ? (option === D_A ? "the first ink" : "the second ink") : "ink";
      const rest = d & ~option;
      const settles = rest === D_E ? "empty" : (rest & D_E) === 0 ? "ink" : null;
      return {
        text: `Try ${cellName(p.n, cell)} as ${what}, and follow what that forces: ${failReason(p, fail.rule, fail.cells)}. So it cannot be ${what}${settles ? `; it must be ${settles}` : ""}.`,
        tone: "info",
        targets: [cell],
        related: fail.cells.filter((c) => c !== cell).slice(0, 4),
        answer: settles ? { cell, value: settles } : undefined,
      };
    }
  }
  return null;
}

export function inkHint(p: InkPuzzle, board: InkBoard): HintInfo | null {
  const n = p.n;
  // 1. a wrong mark first
  const conflicts = findConflicts(p, board);
  const wrong = findWrong(p, board);
  if (conflicts.length > 0) {
    return {
      text: 'Something on the board breaks a rule. The highlighted cells are where; undo or clear one of your marks there.',
      tone: 'warn',
      targets: conflicts,
      related: [],
    };
  }
  if (wrong.length > 0) {
    const cell = wrong[0] as number;
    const v = board.cells[cell] as number;
    return {
      text: v === DOT ? `The mark at ${cellName(n, cell)} is wrong: that cell has ink in the solution.` : `The ink at ${cellName(n, cell)} is wrong: that cell is empty in the solution${p.inks === 2 && p.solution[cell] !== 0 ? ' or has the other ink' : ''}.`,
      tone: 'warn',
      targets: [cell],
      related: [],
    };
  }
  // 2. the simplest rule that settles a cell
  const s = stateFromBoard(p, board);
  if (!propagateIsConsistent(s)) return null;
  const order: Rule[] = [ruleBlock, ruleAdjacent, ruleClue, ruleLink, rulePair];
  for (const rule of order) {
    const found = settled(rule, s, board, p);
    // a rule that only narrows two inks to "some ink" still says something; prefer firm answers
    found.sort((a, b) => (a.colour !== 0 || a.to === 'empty' ? 0 : 1) - (b.colour !== 0 || b.to === 'empty' ? 0 : 1) || a.cell - b.cell);
    const f = found[0];
    if (f) {
      return {
        text: describe(p, board, f),
        tone: 'info',
        targets: [f.cell],
        related: f.why.filter((c) => c !== f.cell),
        answer: { cell: f.cell, value: f.to },
      };
    }
  }
  // 3. what if
  const trial = probeHint(p, board, s);
  if (trial) return trial;
  // 4. needs a longer chain: name a cell
  const size = p.n * p.n;
  for (let i = 0; i < size; i++) {
    if (board.cells[i] !== BLANK || p.clues[i]! >= 0 || p.fixed[i] !== 0) continue;
    const want = p.solution[i] as number;
    return {
      text: `${cellName(n, i)} must be ${want === 0 ? 'empty' : 'ink'}, but no short rule shows it. Try it the other way and follow the consequences several steps.`,
      tone: 'info',
      targets: [i],
      related: [],
      answer: { cell: i, value: want === 0 ? 'empty' : 'ink' },
    };
  }
  return null;
}

function propagateIsConsistent(s: State): boolean {
  const t = s.clone();
  return propagate(t, CHEAP);
}

/** Reveal: set one cell right. Wrong marks are corrected first; then the cell the hint would name. */
export function inkReveal(p: InkPuzzle, board: InkBoard): { board: InkBoard; cells: number[] } | null {
  const size = p.n * p.n;
  let cell = findWrong(p, board)[0];
  if (cell === undefined) {
    const h = inkHint(p, board);
    if (h && h.tone === 'info' && h.targets.length === 1) cell = h.targets[0];
  }
  if (cell === undefined) {
    for (let i = 0; i < size; i++) {
      if (board.cells[i] === BLANK && p.clues[i]! < 0 && p.fixed[i] === 0 && p.solution[i] !== 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === undefined) {
    for (let i = 0; i < size; i++) {
      if (board.cells[i] === BLANK && p.clues[i]! < 0 && p.fixed[i] === 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === undefined) return null;
  const cells = board.cells.slice();
  const want = p.solution[cell] as number;
  cells[cell] = want === 1 ? INK_A : want === 2 ? INK_B : DOT;
  return { board: { cells }, cells: [cell] };
}

/** Cells that must be empty because of what is inked now (one look, no chains). Used by "Mark empty cells". */
export function assistDots(p: InkPuzzle, board: InkBoard): number[] {
  const s = stateFromBoard(p, board);
  const out: number[] = [];
  for (const rule of [ruleBlock, ruleClue]) {
    for (const f of settled(rule, s, board, p)) if (f.to === 'empty' && !out.includes(f.cell)) out.push(f.cell);
  }
  return out;
}
