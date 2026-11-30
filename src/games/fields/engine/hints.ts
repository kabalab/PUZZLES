/**
 * Hints, reveal and the optional assist. A hint is always a real, checkable deduction made by the
 * same rules the grader uses, so it is never a guess and never names more than one cell.
 *
 *   1. If a colour on the board is wrong (or a field already breaks a rule), say so first.
 *   2. Otherwise report the simplest rule that settles a cell the player has not coloured:
 *      finishing a field, keeping numbers apart, growing the only way, reaching, counting, cutting.
 *   3. If none applies, "what if": try a cell both ways and show where it breaks.
 *   4. Failing even that, name a cell and say it needs a longer chain of thought.
 */
import type { HintInfo } from '../../../kit/def';
import { cellName } from './geometry';
import {
  applyRule,
  propagate,
  ruleCount,
  ruleCut,
  ruleDone,
  ruleExtend,
  ruleMerge,
  ruleReach,
  STAGE1,
  stateFromColours,
  type Change,
  type Rule,
  type RuleName,
  type State,
} from './rules';
import { BLANK, LIGHT, other, SHADOW, type FieldsBoard, type FieldsPuzzle } from './types';
import { findConflicts, findWrong } from './validate';

const colourName = (c: number): string => (c === LIGHT ? 'light' : 'shadow');
const answerOf = (c: number): 'light' | 'shadow' => (c === LIGHT ? 'light' : 'shadow');
const cellsWord = (k: number): string => (k === 1 ? '1 cell' : `${k} cells`);

interface Found {
  cell: number;
  colour: number;
  change: Change;
}

/** The cells a rule can settle that the player has not coloured. */
function settled(rule: Rule, s: State, board: FieldsBoard, p: FieldsPuzzle): Found[] {
  const out: Found[] = [];
  const probe = s.clone();
  rule(probe, (c) => {
    if (board.cells[c.cell] !== BLANK || p.given[c.cell] !== 0) return;
    if (c.dom === LIGHT || c.dom === SHADOW) out.push({ cell: c.cell, colour: c.dom, change: c });
  });
  out.sort((a, b) => a.cell - b.cell);
  return out;
}

function describe(p: FieldsPuzzle, f: Found): string {
  const n = p.n;
  const where = cellName(f.cell, n);
  const c = f.colour;
  const ch = f.change;
  const clueAt = (cell: number | undefined): string => (cell !== undefined && cell >= 0 ? `${p.clues[cell]} at ${cellName(cell, n)}` : 'number');
  switch (ch.rule) {
    case 'done':
      return `The ${clueAt(ch.a)} already has all its cells, so the field is finished. Every cell around it must be ${colourName(c)}, including ${where}.`;
    case 'merge': {
      if (ch.b !== undefined && ch.b >= 0) {
        return `${where} touches the field of the ${clueAt(ch.a)} and the field of the ${clueAt(ch.b)}. If it were ${colourName(other(c))} it would join them into one field with two numbers, so it must be ${colourName(c)}.`;
      }
      return `If ${where} were ${colourName(other(c))} it would join the field of the ${clueAt(ch.a)} to cells that would make it bigger than its number, so it must be ${colourName(c)}.`;
    }
    case 'extend':
      if (ch.a !== undefined && ch.a >= 0) {
        return `The field of the ${clueAt(ch.a)} still needs ${cellsWord(ch.b ?? 1)} and ${where} is the only open cell next to it, so it must be ${colourName(c)}.`;
      }
      return `This group of ${colourName(c)} cells has no number yet, and ${where} is its only way out to one, so it must be ${colourName(c)}.`;
    case 'reach':
      return `No ${colourName(other(c))} number can grow far enough to reach ${where}, so it cannot be ${colourName(other(c))}. It must be ${colourName(c)}.`;
    case 'count': {
      const total = ch.b ?? 0;
      return ch.a === c
        ? `All the ${colourName(c)} numbers add up to ${total}, and only ${total} cells can still be ${colourName(c)}. Every one of them must be, including ${where}.`
        : `All the ${colourName(other(c))} numbers add up to ${total}, and ${total} cells are already ${colourName(other(c))}. Every other cell must be ${colourName(c)}, including ${where}.`;
    }
    case 'cut':
      return `The field of the ${clueAt(ch.a)} still needs ${cellsWord(ch.b ?? 1)} and can only get enough by going through ${where}, so it must be ${colourName(c)}.`;
    default:
      return `${where} must be ${colourName(c)}.`;
  }
}

/** Why a trial failed, said as a clause. */
function failReason(rule: RuleName): string {
  switch (rule) {
    case 'done':
      return 'a field would end up with the wrong number of cells, or with two numbers';
    case 'merge':
      return 'two numbers would be forced into one field';
    case 'extend':
      return 'a field would be shut in with too few cells';
    case 'reach':
      return 'some cells could not belong to any number';
    case 'count':
      return 'the numbers could no longer add up to the cells of each colour';
    case 'cut':
      return 'a field could no longer reach the size of its number';
    default:
      return 'the rules could no longer be met';
  }
}

function probeHint(p: FieldsPuzzle, board: FieldsBoard, s: State): HintInfo | null {
  for (let cell = 0; cell < s.dom.length; cell++) {
    if (board.cells[cell] !== BLANK || p.given[cell] !== 0 || s.dom[cell] !== 3) continue;
    for (const option of [LIGHT, SHADOW]) {
      const t = s.clone();
      t.dom[cell] = option;
      if (propagate(t, STAGE1)) continue;
      const fail = t.fail as { rule: RuleName; cells: number[] };
      const want = other(option);
      return {
        text: `Try ${cellName(cell, p.n)} as ${colourName(option)} and follow what that forces: ${failReason(fail.rule)}. So it cannot be ${colourName(option)}; it must be ${colourName(want)}.`,
        tone: 'info',
        targets: [cell],
        related: fail.cells.filter((x) => x !== cell && x >= 0).slice(0, 5),
        answer: { cell, value: answerOf(want) },
      };
    }
  }
  return null;
}

export function fieldsHint(p: FieldsPuzzle, board: FieldsBoard): HintInfo | null {
  // 1. a wrong colour first
  const conflicts = findConflicts(p, board);
  if (conflicts.length > 0) {
    return {
      text: 'A field on the board already breaks a rule: too many cells, two numbers, or no room left to grow. The highlighted cells are where; undo or clear a colour there.',
      tone: 'warn',
      targets: conflicts,
      related: [],
    };
  }
  const wrong = findWrong(p, board);
  if (wrong.length > 0) {
    const cell = wrong[0] as number;
    return {
      text: `The colour at ${cellName(cell, p.n)} is wrong: in the solution that cell is ${colourName(p.solution[cell] as number)}.`,
      tone: 'warn',
      targets: [cell],
      related: [],
    };
  }
  // 2. the simplest rule that settles a cell
  const s = stateFromColours(p, board.cells);
  const check = s.clone();
  if (!propagate(check, STAGE1)) return null;
  for (const rule of [ruleDone, ruleMerge, ruleExtend, ruleReach, ruleCount, ruleCut]) {
    const f = settled(rule, s, board, p)[0];
    if (f) {
      return {
        text: describe(p, f),
        tone: 'info',
        targets: [f.cell],
        related: f.change.why.filter((c) => c !== f.cell && c >= 0).slice(0, 8),
        answer: { cell: f.cell, value: answerOf(f.colour) },
      };
    }
  }
  // 3. what if
  const trial = probeHint(p, board, s);
  if (trial) return trial;
  // 4. needs a longer chain
  for (let i = 0; i < s.dom.length; i++) {
    if (board.cells[i] !== BLANK || p.given[i] !== 0) continue;
    const want = p.solution[i] as number;
    return {
      text: `${cellName(i, p.n)} must be ${colourName(want)}, but no short rule shows it. Try it the other way and follow the consequences through several steps.`,
      tone: 'info',
      targets: [i],
      related: [],
      answer: { cell: i, value: answerOf(want) },
    };
  }
  return null;
}

/** Reveal: set one cell right. Wrong colours are corrected first; then the cell the hint would name. */
export function fieldsReveal(p: FieldsPuzzle, board: FieldsBoard): { board: FieldsBoard; cells: number[] } | null {
  let cell = findWrong(p, board)[0];
  if (cell === undefined) {
    const h = fieldsHint(p, board);
    if (h && h.tone === 'info' && h.targets.length === 1) cell = h.targets[0];
  }
  if (cell === undefined) cell = board.cells.findIndex((v, i) => v === BLANK && p.given[i] === 0);
  if (cell < 0) return null;
  const cells = board.cells.slice();
  cells[cell] = p.solution[cell] as number;
  return { board: { cells }, cells: [cell] };
}

/**
 * The optional assist: colour every blank cell around a field that is already the size of its
 * number. One look, no chains.
 */
export function assistFill(p: FieldsPuzzle, board: FieldsBoard): { cell: number; colour: number }[] {
  const s = stateFromColours(p, board.cells);
  const work = s.clone();
  applyRule(work, ruleDone);
  if (work.fail) return [];
  const out: { cell: number; colour: number }[] = [];
  for (let i = 0; i < work.dom.length; i++) {
    const d = work.dom[i] as number;
    if (board.cells[i] === BLANK && p.given[i] === 0 && (d === LIGHT || d === SHADOW)) out.push({ cell: i, colour: d });
  }
  return out;
}
