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
import type { HintInfo } from '../../common/gameKit/gameDefinition';
import { boardGeometry, RUNS } from './geometry';
import {
  BASIC_RULES,
  INK_A_BIT,
  INK_B_BIT,
  EMPTY_BIT,
  ANY_INK_BITS,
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
import { findConflicts, findWrongCells } from './validate';

/** What the player has settled, as a state: inks and marked-empty cells are known, blank cells open. */
export function stateFromBoard(puzzle: InkPuzzle, board: InkBoard): State {
  const cellCount = puzzle.n * puzzle.n;
  const domains = new Uint8Array(cellCount);
  const openDomain = puzzle.inks === 2 ? EMPTY_BIT | ANY_INK_BITS : EMPTY_BIT | INK_A_BIT;
  for (let i = 0; i < cellCount; i++) {
    const value = board.cells[i] as number;
    if (puzzle.clues[i]! >= 0 || puzzle.fixed[i] === FIXED_EMPTY) domains[i] = EMPTY_BIT;
    else if (puzzle.fixed[i] === GIVEN_A) domains[i] = INK_A_BIT;
    else if (puzzle.fixed[i] === GIVEN_B) domains[i] = INK_B_BIT;
    else if (value === INK_A) domains[i] = INK_A_BIT;
    else if (value === INK_B) domains[i] = INK_B_BIT;
    else if (value === DOT) domains[i] = EMPTY_BIT;
    else domains[i] = openDomain;
  }
  return new State(puzzle, domains);
}

export const cellName = (size: number, cell: number): string => `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;

const inkName = (colour: number): string => (colour === 2 ? 'second ink' : 'first ink');

function groupsWord(count: number): string {
  return count === 1 ? '1 group' : `${count} groups`;
}

/** Why a rule stopped a trial: said in a clause that follows "...it would be a contradiction because". */
function failReason(puzzle: InkPuzzle, rule: RuleName, cells: number[]): string {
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
      const clueCell = cells[0] as number;
      return `the ${puzzle.clues[clueCell]} at ${cellName(puzzle.n, clueCell)} could no longer have exactly ${groupsWord(puzzle.clues[clueCell] as number)} of ink around it`;
    }
    default:
      return 'the rules could no longer be met';
  }
}

interface Deduction {
  cell: number;
  to: 'empty' | 'ink';
  /** For two inks, which one, when it is known. */
  colour: number;
  rule: RuleName;
  reasonCells: number[];
  detail?: string;
}

/** The cells a rule can settle that the player has not settled. */
function deductionsBy(rule: Rule, state: State, board: InkBoard, puzzle: InkPuzzle): Deduction[] {
  const deductions: Deduction[] = [];
  const emit = (change: Change): void => {
    if (board.cells[change.cell] !== BLANK) return;
    if (puzzle.clues[change.cell]! >= 0 || puzzle.fixed[change.cell] !== 0) return;
    if (change.domain === EMPTY_BIT) deductions.push({ cell: change.cell, to: 'empty', colour: 0, rule: change.rule, reasonCells: change.reasonCells, detail: change.detail });
    else if ((change.domain & EMPTY_BIT) === 0) deductions.push({ cell: change.cell, to: 'ink', colour: change.domain === INK_A_BIT ? 1 : change.domain === INK_B_BIT ? 2 : 0, rule: change.rule, reasonCells: change.reasonCells, detail: change.detail });
  };
  const probe = state.clone();
  rule(probe, emit);
  return deductions;
}

function explain(puzzle: InkPuzzle, board: InkBoard, deduction: Deduction): string {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const where = cellName(size, deduction.cell);
  const becomesInk = deduction.to === 'ink';
  switch (deduction.rule) {
    case 'block':
      return `Three of these four cells are already ink, so ${where} must stay empty: a 2\u00d72 block of ink is not allowed.`;
    case 'adjacent': {
      const inkedNeighbour = deduction.reasonCells[0] as number;
      return `${where} touches the ${inkName(board.cells[inkedNeighbour] === INK_B ? 2 : 1)}, and the two inks may never touch. ${becomesInk ? 'It has to be ink of the other kind.' : 'It must stay empty.'}`;
    }
    case 'clue': {
      const clueCell = deduction.reasonCells[0] as number;
      const clueValue = puzzle.clues[clueCell] as number;
      if (clueValue === 0) return `A 0 means no ink in any of the eight cells around it, so ${where} stays empty.`;
      // count the groups around the number with this cell inked and with it empty, everything else as it stands
      const ring = geometry.ring[clueCell] as number[];
      let known = 0;
      let unknown = 0;
      let ownPosition = -1;
      for (let position = 0; position < 8; position++) {
        const ringCell = ring[position] as number;
        if (ringCell < 0) continue;
        if (ringCell === deduction.cell) ownPosition = position;
        else if (isInk(board.cells[ringCell] as number) || puzzle.fixed[ringCell] === GIVEN_A || puzzle.fixed[ringCell] === GIVEN_B) known |= 1 << position;
        else if (board.cells[ringCell] === BLANK && puzzle.clues[ringCell]! < 0 && puzzle.fixed[ringCell] === 0) unknown++;
      }
      if (unknown === 0 && ownPosition >= 0) {
        const withInk = RUNS[known | (1 << ownPosition)] as number;
        const without = RUNS[known] as number;
        return becomesInk
          ? `Around the ${clueValue} at ${cellName(size, clueCell)}, the other cells make ${groupsWord(without)} without ${where}, but ${groupsWord(withInk)} with it. The number says ${clueValue}, so ${where} must be ink.`
          : `Around the ${clueValue} at ${cellName(size, clueCell)}, the other cells make ${groupsWord(without)}. Ink at ${where} would make ${groupsWord(withInk)}, but the number says ${clueValue}, so it stays empty.`;
      }
      return becomesInk
        ? `Look at the ${clueValue} at ${cellName(size, clueCell)}: however the other cells around it turn out, ${where} has to be ink or the ring could not hold exactly ${groupsWord(clueValue)}.`
        : `Look at the ${clueValue} at ${cellName(size, clueCell)}: ink at ${where} would make it impossible for the ring to hold exactly ${groupsWord(clueValue)}, so it stays empty.`;
    }
    case 'link':
      return deduction.detail === 'bridge'
        ? `Every route between the ink ${cellName(size, deduction.reasonCells[0] as number)} and the ink ${cellName(size, (deduction.reasonCells[1] ?? deduction.reasonCells[0]) as number)} goes through ${where}, and all the ink must form one shape, so it must be ink.`
        : `Ink at ${where} could never be joined to the rest of the shape, so it stays empty.`;
    case 'pair': {
      const firstClue = deduction.reasonCells[0] as number;
      const secondClue = deduction.reasonCells[1] as number;
      return `Read the ${puzzle.clues[firstClue]} at ${cellName(size, firstClue)} and the ${puzzle.clues[secondClue]} at ${cellName(size, secondClue)} together: only one arrangement of the cells around them gives both numbers, and it needs ${where} to be ${becomesInk ? 'ink' : 'empty'}.`;
    }
    default:
      return `${where} must be ${becomesInk ? 'ink' : 'empty'}.`;
  }
}

/** "What if" on one cell: returns a hint if a quick trial of either value breaks the rules. */
function probeHint(puzzle: InkPuzzle, board: InkBoard, state: State): HintInfo | null {
  const cellCount = puzzle.n * puzzle.n;
  for (let cell = 0; cell < cellCount; cell++) {
    if (board.cells[cell] !== BLANK || puzzle.clues[cell]! >= 0 || puzzle.fixed[cell] !== 0) continue;
    const domain = state.domains[cell] as number;
    for (const option of [INK_A_BIT, INK_B_BIT, EMPTY_BIT]) {
      if ((domain & option) === 0) continue;
      const trial = state.clone();
      trial.domains[cell] = option;
      if (propagate(trial, BASIC_RULES)) continue;
      const failure = trial.failure as { rule: RuleName; cells: number[] };
      const tried = option === EMPTY_BIT ? "empty" : puzzle.inks === 2 ? (option === INK_A_BIT ? "the first ink" : "the second ink") : "ink";
      const remaining = domain & ~option;
      const settles = remaining === EMPTY_BIT ? "empty" : (remaining & EMPTY_BIT) === 0 ? "ink" : null;
      return {
        text: `Try ${cellName(puzzle.n, cell)} as ${tried}, and follow what that forces: ${failReason(puzzle, failure.rule, failure.cells)}. So it cannot be ${tried}${settles ? `; it must be ${settles}` : ""}.`,
        tone: "info",
        targets: [cell],
        related: failure.cells.filter((failedCell) => failedCell !== cell).slice(0, 4),
        answer: settles ? { cell, value: settles } : undefined,
      };
    }
  }
  return null;
}

export function inkHint(puzzle: InkPuzzle, board: InkBoard): HintInfo | null {
  const size = puzzle.n;
  // 1. a wrong mark first
  const conflicts = findConflicts(puzzle, board);
  const wrong = findWrongCells(puzzle, board);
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
    const value = board.cells[cell] as number;
    return {
      text: value === DOT ? `The mark at ${cellName(size, cell)} is wrong: that cell has ink in the solution.` : `The ink at ${cellName(size, cell)} is wrong: that cell is empty in the solution${puzzle.inks === 2 && puzzle.solution[cell] !== 0 ? ' or has the other ink' : ''}.`,
      tone: 'warn',
      targets: [cell],
      related: [],
    };
  }
  // 2. the simplest rule that settles a cell
  const state = stateFromBoard(puzzle, board);
  if (!propagateIsConsistent(state)) return null;
  const order: Rule[] = [ruleBlock, ruleAdjacent, ruleClue, ruleLink, rulePair];
  for (const rule of order) {
    const candidates = deductionsBy(rule, state, board, puzzle);
    // a rule that only narrows two inks to "some ink" still says something; prefer firm answers
    candidates.sort((first, second) => (first.colour !== 0 || first.to === 'empty' ? 0 : 1) - (second.colour !== 0 || second.to === 'empty' ? 0 : 1) || first.cell - second.cell);
    const deduction = candidates[0];
    if (deduction) {
      return {
        text: explain(puzzle, board, deduction),
        tone: 'info',
        targets: [deduction.cell],
        related: deduction.reasonCells.filter((reasonCell) => reasonCell !== deduction.cell),
        answer: { cell: deduction.cell, value: deduction.to },
      };
    }
  }
  // 3. what if
  const trial = probeHint(puzzle, board, state);
  if (trial) return trial;
  // 4. needs a longer chain: name a cell
  const cellCount = puzzle.n * puzzle.n;
  for (let i = 0; i < cellCount; i++) {
    if (board.cells[i] !== BLANK || puzzle.clues[i]! >= 0 || puzzle.fixed[i] !== 0) continue;
    const correct = puzzle.solution[i] as number;
    return {
      text: `${cellName(size, i)} must be ${correct === 0 ? 'empty' : 'ink'}, but no short rule shows it. Try it the other way and follow the consequences several steps.`,
      tone: 'info',
      targets: [i],
      related: [],
      answer: { cell: i, value: correct === 0 ? 'empty' : 'ink' },
    };
  }
  return null;
}

function propagateIsConsistent(state: State): boolean {
  const trial = state.clone();
  return propagate(trial, BASIC_RULES);
}

/** Reveal: set one cell right. Wrong marks are corrected first; then the cell the hint would name. */
export function inkReveal(puzzle: InkPuzzle, board: InkBoard): { board: InkBoard; cells: number[] } | null {
  const cellCount = puzzle.n * puzzle.n;
  let cell = findWrongCells(puzzle, board)[0];
  if (cell === undefined) {
    const hint = inkHint(puzzle, board);
    if (hint && hint.tone === 'info' && hint.targets.length === 1) cell = hint.targets[0];
  }
  if (cell === undefined) {
    for (let i = 0; i < cellCount; i++) {
      if (board.cells[i] === BLANK && puzzle.clues[i]! < 0 && puzzle.fixed[i] === 0 && puzzle.solution[i] !== 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === undefined) {
    for (let i = 0; i < cellCount; i++) {
      if (board.cells[i] === BLANK && puzzle.clues[i]! < 0 && puzzle.fixed[i] === 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === undefined) return null;
  const cells = board.cells.slice();
  const correct = puzzle.solution[cell] as number;
  cells[cell] = correct === 1 ? INK_A : correct === 2 ? INK_B : DOT;
  return { board: { cells }, cells: [cell] };
}

/** Cells that must be empty because of what is inked now (one look, no chains). Used by "Mark empty cells". */
export function assistDots(puzzle: InkPuzzle, board: InkBoard): number[] {
  const state = stateFromBoard(puzzle, board);
  const dots: number[] = [];
  for (const rule of [ruleBlock, ruleClue]) {
    for (const deduction of deductionsBy(rule, state, board, puzzle)) if (deduction.to === 'empty' && !dots.includes(deduction.cell)) dots.push(deduction.cell);
  }
  return dots;
}
