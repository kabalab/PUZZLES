/**
 * Hints, reveal and optional auto-fill of forced cells.
 */
import type { HintInfo } from '../../common/gameKit/gameDefinition';
import { cellName } from './geometry';
import {
  applyRule,
  propagate,
  ruleBalance,
  ruleLink,
  ruleThree,
  ruleUnique,
  STAGE_1_RULES,
  stateFromColours,
  type Change,
  type Rule,
  type RuleName,
  type State,
} from './rules';
import { BLANK, COLOUR_A, COLOUR_B, otherColour, type MamboBoard, type MamboPuzzle } from './types';
import { findConflicts, findWrongCells } from './validate';

const colourName = (colour: number): string => (colour === COLOUR_A ? 'the first colour' : 'the second colour');
const answerOf = (colour: number): 'light' | 'shadow' => (colour === COLOUR_A ? 'light' : 'shadow');

interface Deduction {
  cell: number;
  colour: number;
  change: Change;
}

function deductionsBy(rule: Rule, state: State, board: MamboBoard, puzzle: MamboPuzzle): Deduction[] {
  const deductions: Deduction[] = [];
  const probe = state.clone();
  applyRule(probe, rule);
  // re-run collecting from a fresh clone with emit
  const fresh = state.clone();
  rule(fresh, (change) => {
    if (board.cells[change.cell] !== BLANK || puzzle.given[change.cell] !== 0) return;
    if (change.domain === COLOUR_A || change.domain === COLOUR_B) deductions.push({ cell: change.cell, colour: change.domain, change });
  });
  deductions.sort((a, b) => a.cell - b.cell);
  return deductions;
}

function explain(puzzle: MamboPuzzle, deduction: Deduction): string {
  const size = puzzle.n;
  const where = cellName(deduction.cell, size);
  const colour = deduction.colour;
  const change = deduction.change;
  switch (change.rule) {
    case 'three':
      return `No three cells of the same colour may sit in a line. Looking at ${where} and its neighbours, only ${colourName(colour)} keeps that rule.`;
    case 'balance':
      return `Every row and column has exactly half of each colour. This line already has all ${size / 2} of one colour, so ${where} must be ${colourName(colour)}.`;
    case 'unique':
      return `No two rows or columns may match. If ${where} were ${colourName(otherColour(colour))}, this line would copy another finished line. So it must be ${colourName(colour)}.`;
    case 'link': {
      const other = change.reasonCells[0];
      const link = other !== undefined ? ` the clue between ${where} and ${cellName(other, size)}` : ' an = or ≠ clue';
      return `Because of${link}, ${where} must be ${colourName(colour)}.`;
    }
    default:
      return `${where} must be ${colourName(colour)}.`;
  }
}

function failReason(rule: RuleName): string {
  switch (rule) {
    case 'three':
      return 'three cells of the same colour would sit in a line';
    case 'balance':
      return 'a row or column would have too many of one colour';
    case 'unique':
      return 'two rows or columns would match';
    case 'link':
      return 'an = or ≠ clue would be broken';
    default:
      return 'a rule would break';
  }
}

export function mamboHint(puzzle: MamboPuzzle, board: MamboBoard): HintInfo | null {
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: 'Something already breaks a rule: a three-in-a-row, a line with too many of one colour, two matching lines, or an = / ≠ clue. Fix the marked cells first.',
      tone: 'warn',
      targets: conflicts.slice(0, 6),
      related: conflicts.slice(6),
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0]!;
    return {
      text: `${cellName(cell, puzzle.n)} does not match the solution. Clear it or change its colour.`,
      tone: 'warn',
      targets: [cell],
      related: [],
    };
  }

  const state = stateFromColours(puzzle, board.cells);
  for (const rule of [ruleThree, ruleBalance, ruleLink, ruleUnique] as Rule[]) {
    const deductions = deductionsBy(rule, state, board, puzzle);
    if (deductions.length > 0) {
      const deduction = deductions[0]!;
      return {
        text: explain(puzzle, deduction),
        tone: 'info',
        targets: [deduction.cell],
        related: deduction.change.reasonCells.filter((c) => c !== deduction.cell).slice(0, 8),
        answer: { cell: deduction.cell, value: answerOf(deduction.colour) },
      };
    }
  }

  // what-if probe
  for (const cell of state.undecidedCells()) {
    if (board.cells[cell] !== BLANK) continue;
    for (const option of [COLOUR_A, COLOUR_B]) {
      const trial = state.clone();
      trial.domains[cell] = option;
      if (!propagate(trial, STAGE_1_RULES)) {
        const forced = otherColour(option);
        return {
          text: `If ${cellName(cell, puzzle.n)} were ${colourName(option)}, ${failReason(trial.failure?.rule ?? 'probe')}. So it must be ${colourName(forced)}.`,
          tone: 'info',
          targets: [cell],
          related: trial.failure?.cells.filter((c) => c !== cell).slice(0, 8) ?? [],
          answer: { cell, value: answerOf(forced) },
        };
      }
    }
  }

  const blank = board.cells.findIndex((value, i) => value === BLANK && puzzle.given[i] === 0);
  if (blank < 0) return null;
  return {
    text: `${cellName(blank, puzzle.n)} needs a longer chain of thought. Try both colours and see which one survives.`,
    tone: 'info',
    targets: [blank],
    related: [],
  };
}

export function mamboReveal(puzzle: MamboPuzzle, board: MamboBoard): { board: MamboBoard; cells: number[] } | null {
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0]!;
    const cells = board.cells.slice();
    cells[cell] = puzzle.solution[cell]!;
    return { board: { cells }, cells: [cell] };
  }
  const hint = mamboHint(puzzle, board);
  if (hint?.answer) {
    const cells = board.cells.slice();
    cells[hint.answer.cell] = puzzle.solution[hint.answer.cell]!;
    return { board: { cells }, cells: [hint.answer.cell] };
  }
  const blank = board.cells.findIndex((value, i) => value === BLANK && puzzle.given[i] === 0);
  if (blank < 0) return null;
  const cells = board.cells.slice();
  cells[blank] = puzzle.solution[blank]!;
  return { board: { cells }, cells: [blank] };
}

