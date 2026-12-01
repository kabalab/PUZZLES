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
import type { HintInfo } from '../../common/gameKit/gameDefinition';
import { cellName } from './geometry';
import {
  ANY_COLOUR,
  applyRule,
  propagate,
  ruleCount,
  ruleCut,
  ruleDone,
  ruleExtend,
  ruleMerge,
  ruleReach,
  STAGE_1_RULES,
  stateFromColours,
  type Change,
  type Rule,
  type RuleName,
  type State,
} from './rules';
import { BLANK, LIGHT, otherColour, SHADOW, type FieldsBoard, type FieldsPuzzle } from './types';
import { findConflicts, findWrongCells } from './validate';

const colourName = (colour: number): string => (colour === LIGHT ? 'light' : 'shadow');
const answerOf = (colour: number): 'light' | 'shadow' => (colour === LIGHT ? 'light' : 'shadow');
const cellsWord = (count: number): string => (count === 1 ? '1 cell' : `${count} cells`);

interface Deduction {
  cell: number;
  colour: number;
  change: Change;
}

/** The cells a rule can settle that the player has not coloured. */
function deductionsBy(rule: Rule, state: State, board: FieldsBoard, puzzle: FieldsPuzzle): Deduction[] {
  const deductions: Deduction[] = [];
  const probe = state.clone();
  rule(probe, (change) => {
    if (board.cells[change.cell] !== BLANK || puzzle.given[change.cell] !== 0) return;
    if (change.domain === LIGHT || change.domain === SHADOW) deductions.push({ cell: change.cell, colour: change.domain, change });
  });
  deductions.sort((a, b) => a.cell - b.cell);
  return deductions;
}

function explain(puzzle: FieldsPuzzle, deduction: Deduction): string {
  const size = puzzle.n;
  const where = cellName(deduction.cell, size);
  const colour = deduction.colour;
  const change = deduction.change;
  const clueAt = (cell: number | undefined): string => (cell !== undefined && cell >= 0 ? `${puzzle.clues[cell]} at ${cellName(cell, size)}` : 'number');
  switch (change.rule) {
    case 'done':
      return `The ${clueAt(change.firstDetail)} already has all its cells, so the field is finished. Every cell around it must be ${colourName(colour)}, including ${where}.`;
    case 'merge': {
      if (change.secondDetail !== undefined && change.secondDetail >= 0) {
        return `${where} touches the field of the ${clueAt(change.firstDetail)} and the field of the ${clueAt(change.secondDetail)}. If it were ${colourName(otherColour(colour))} it would join them into one field with two numbers, so it must be ${colourName(colour)}.`;
      }
      return `If ${where} were ${colourName(otherColour(colour))} it would join the field of the ${clueAt(change.firstDetail)} to cells that would make it bigger than its number, so it must be ${colourName(colour)}.`;
    }
    case 'extend':
      if (change.firstDetail !== undefined && change.firstDetail >= 0) {
        return `The field of the ${clueAt(change.firstDetail)} still needs ${cellsWord(change.secondDetail ?? 1)} and ${where} is the only open cell next to it, so it must be ${colourName(colour)}.`;
      }
      return `This group of ${colourName(colour)} cells has no number yet, and ${where} is its only way out to one, so it must be ${colourName(colour)}.`;
    case 'reach':
      return `No ${colourName(otherColour(colour))} number can grow far enough to reach ${where}, so it cannot be ${colourName(otherColour(colour))}. It must be ${colourName(colour)}.`;
    case 'count': {
      const total = change.secondDetail ?? 0;
      return change.firstDetail === colour
        ? `All the ${colourName(colour)} numbers add up to ${total}, and only ${total} cells can still be ${colourName(colour)}. Every one of them must be, including ${where}.`
        : `All the ${colourName(otherColour(colour))} numbers add up to ${total}, and ${total} cells are already ${colourName(otherColour(colour))}. Every other cell must be ${colourName(colour)}, including ${where}.`;
    }
    case 'cut':
      return `The field of the ${clueAt(change.firstDetail)} still needs ${cellsWord(change.secondDetail ?? 1)} and can only get enough by going through ${where}, so it must be ${colourName(colour)}.`;
    default:
      return `${where} must be ${colourName(colour)}.`;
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

function probeHint(puzzle: FieldsPuzzle, board: FieldsBoard, state: State): HintInfo | null {
  for (let cell = 0; cell < state.domains.length; cell++) {
    if (board.cells[cell] !== BLANK || puzzle.given[cell] !== 0 || state.domains[cell] !== ANY_COLOUR) continue;
    for (const option of [LIGHT, SHADOW]) {
      const trial = state.clone();
      trial.domains[cell] = option;
      if (propagate(trial, STAGE_1_RULES)) continue;
      const failure = trial.failure as { rule: RuleName; cells: number[] };
      const correct = otherColour(option);
      return {
        text: `Try ${cellName(cell, puzzle.n)} as ${colourName(option)} and follow what that forces: ${failReason(failure.rule)}. So it cannot be ${colourName(option)}; it must be ${colourName(correct)}.`,
        tone: 'info',
        targets: [cell],
        related: failure.cells.filter((failedCell) => failedCell !== cell && failedCell >= 0).slice(0, 5),
        answer: { cell, value: answerOf(correct) },
      };
    }
  }
  return null;
}

export function fieldsHint(puzzle: FieldsPuzzle, board: FieldsBoard): HintInfo | null {
  // 1. a wrong colour first
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: 'A field on the board already breaks a rule: too many cells, two numbers, or no room left to grow. The highlighted cells are where; undo or clear a colour there.',
      tone: 'warn',
      targets: conflicts,
      related: [],
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0] as number;
    return {
      text: `The colour at ${cellName(cell, puzzle.n)} is wrong: in the solution that cell is ${colourName(puzzle.solution[cell] as number)}.`,
      tone: 'warn',
      targets: [cell],
      related: [],
    };
  }
  // 2. the simplest rule that settles a cell
  const state = stateFromColours(puzzle, board.cells);
  const check = state.clone();
  if (!propagate(check, STAGE_1_RULES)) return null;
  for (const rule of [ruleDone, ruleMerge, ruleExtend, ruleReach, ruleCount, ruleCut]) {
    const deduction = deductionsBy(rule, state, board, puzzle)[0];
    if (deduction) {
      return {
        text: explain(puzzle, deduction),
        tone: 'info',
        targets: [deduction.cell],
        related: deduction.change.reasonCells.filter((cell) => cell !== deduction.cell && cell >= 0).slice(0, 8),
        answer: { cell: deduction.cell, value: answerOf(deduction.colour) },
      };
    }
  }
  // 3. what if
  const trial = probeHint(puzzle, board, state);
  if (trial) return trial;
  // 4. needs a longer chain
  for (let i = 0; i < state.domains.length; i++) {
    if (board.cells[i] !== BLANK || puzzle.given[i] !== 0) continue;
    const correct = puzzle.solution[i] as number;
    return {
      text: `${cellName(i, puzzle.n)} must be ${colourName(correct)}, but no short rule shows it. Try it the other way and follow the consequences through several steps.`,
      tone: 'info',
      targets: [i],
      related: [],
      answer: { cell: i, value: answerOf(correct) },
    };
  }
  return null;
}

/** Reveal: set one cell right. Wrong colours are corrected first; then the cell the hint would name. */
export function fieldsReveal(puzzle: FieldsPuzzle, board: FieldsBoard): { board: FieldsBoard; cells: number[] } | null {
  let cell = findWrongCells(puzzle, board)[0];
  if (cell === undefined) {
    const hint = fieldsHint(puzzle, board);
    if (hint && hint.tone === 'info' && hint.targets.length === 1) cell = hint.targets[0];
  }
  if (cell === undefined) cell = board.cells.findIndex((value, i) => value === BLANK && puzzle.given[i] === 0);
  if (cell < 0) return null;
  const cells = board.cells.slice();
  cells[cell] = puzzle.solution[cell] as number;
  return { board: { cells }, cells: [cell] };
}

/**
 * The optional assist: colour every blank cell around a field that is already the size of its
 * number. One look, no chains.
 */
export function assistFill(puzzle: FieldsPuzzle, board: FieldsBoard): { cell: number; colour: number }[] {
  const state = stateFromColours(puzzle, board.cells);
  const afterRule = state.clone();
  applyRule(afterRule, ruleDone);
  if (afterRule.failure) return [];
  const fills: { cell: number; colour: number }[] = [];
  for (let i = 0; i < afterRule.domains.length; i++) {
    const domain = afterRule.domains[i] as number;
    if (board.cells[i] === BLANK && puzzle.given[i] === 0 && (domain === LIGHT || domain === SHADOW)) fills.push({ cell: i, colour: domain });
  }
  return fills;
}
