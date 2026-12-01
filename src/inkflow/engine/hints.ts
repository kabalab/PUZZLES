/**
 * Hints, reveal and the optional assist. A hint is always a real, checkable deduction made by
 * the same rules the grader uses, so it is never a guess and never names more than one cell.
 *
 *   1. If a mark on the board is wrong, say what and why first (it would poison every other deduction).
 *   2. Otherwise report the simplest rule that settles a cell the player has not settled yet:
 *      2 x 2 blocks, one number alone, joining the shape, two numbers together.
 *      Each hint says the rule in general, then how it applies here, with the counts.
 *   3. If none applies, "what if": try a cell both ways and show where it breaks.
 *   4. Failing even that, name a cell and say it needs a longer chain of thought.
 */
import type { HintInfo } from '../../common/gameKit/gameDefinition';
import { boardGeometry, clueRuns, runCodeAround } from './geometry';
import {
  BASIC_RULES,
  clueOptions,
  INK_A_BIT,
  INK_B_BIT,
  EMPTY_BIT,
  propagate,
  ruleBlock,
  ruleClue,
  ruleLink,
  rulePair,
  State,
  type Change,
  type Rule,
  type RuleName,
} from './rules';
import { AUTO_MARK, BLANK, DOT, FIXED_EMPTY, GIVEN_A, GIVEN_B, INK_A, INK_B, isInk, isMark, type InkBoard, type InkPuzzle } from './types';
import { boardDomain, brokenClues, findWrongCells } from './validate';

/** What the player has settled, as a state: inks and marked-empty cells are known, blank cells open. */
export function stateFromBoard(puzzle: InkPuzzle, board: InkBoard): State {
  const cellCount = puzzle.n * puzzle.n;
  const domains = new Uint8Array(cellCount);
  for (let i = 0; i < cellCount; i++) {
    if (puzzle.clues[i]! >= 0 || puzzle.fixed[i] === FIXED_EMPTY) domains[i] = EMPTY_BIT;
    else if (puzzle.fixed[i] === GIVEN_A) domains[i] = INK_A_BIT;
    else if (puzzle.fixed[i] === GIVEN_B) domains[i] = INK_B_BIT;
    else domains[i] = boardDomain(puzzle, board.cells[i] as number);
  }
  return new State(puzzle, domains);
}

export const cellName = (size: number, cell: number): string => `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;

const inkName = (colour: number): string => (colour === 2 ? 'second ink' : 'first ink');

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const countWord = (count: number): string => NUMBER_WORDS[count] ?? String(count);

/** A clue as it is printed: "3 1", "0". */
export const clueText = (code: number): string => (code <= 0 ? '0' : clueRuns(code).join(' '));

/** What a clue asks for, in words: "a run of three and a separate single cell". */
function runsPhrase(code: number): string {
  const runs = clueRuns(code);
  if (runs.length === 0) return 'no ink at all';
  if (runs.length === 1 && runs[0] === 8) return 'all eight cells inked';
  const part = (length: number): string => (length === 1 ? 'a single cell' : `a run of ${countWord(length)}`);
  if (runs.length === 1) return `one unbroken ${part(runs[0] as number).replace(/^a /, '')}`;
  if (runs.every((length) => length === 1)) return `${countWord(runs.length)} single cells, none touching`;
  const parts = runs.map((length, index) => (index === 0 ? part(length) : `a separate ${part(length).replace(/^a /, '')}`));
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "The 3 1 at row 2, column 4" or, with two inks, "The numbers at row 2, column 4". */
function clueLabel(puzzle: InkPuzzle, clueCell: number): string {
  const where = cellName(puzzle.n, clueCell);
  if (puzzle.inks === 1) return `the ${clueText(puzzle.clues[clueCell] as number)} at ${where}`;
  return `the numbers at ${where}`;
}

/** What a clue asks for, in a clause: "needs a run of three and a separate single cell around it". */
function clueDemand(puzzle: InkPuzzle, clueCell: number): string {
  const first = puzzle.clues[clueCell] as number;
  if (puzzle.inks === 1) return `needs ${runsPhrase(first)} among its eight neighbours`;
  const second = puzzle.cluesB[clueCell] as number;
  return `ask for ${runsPhrase(first)} of the first ink and ${runsPhrase(second)} of the second ink among the eight cells around them`;
}

const inkTotal = (code: number): number => clueRuns(code).reduce((sum, length) => sum + length, 0);

/** Why a rule stopped a trial: said in a clause that follows "...it would be a contradiction because". */
function failReason(puzzle: InkPuzzle, rule: RuleName, cells: number[]): string {
  switch (rule) {
    case 'block':
      return 'a 2\u00d72 block of ink would be filled in, which is not allowed';
    case 'link':
      return 'some ink would be cut off from the rest of its shape';
    case 'pair':
      return 'two neighbouring numbers could not both be right';
    case 'clue': {
      const clueCell = cells[0] as number;
      return `${clueLabel(puzzle, clueCell)} ${clueDemand(puzzle, clueCell)}, and that could no longer fit`;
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

/** "ink", "the first ink" or "the second ink", for what a deduction makes of its cell. */
function becomesWhat(puzzle: InkPuzzle, deduction: Deduction): string {
  if (deduction.to === 'empty') return 'empty';
  if (puzzle.inks === 1 || deduction.colour === 0) return 'ink';
  return `the ${inkName(deduction.colour)}`;
}

/** The single-number explanation: the rule, then the counts around this number. */
function explainClue(puzzle: InkPuzzle, state: State, deduction: Deduction): string {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const clueCell = deduction.reasonCells[0] as number;
  const where = cellName(size, deduction.cell);
  const label = clueLabel(puzzle, clueCell);
  const capital = label.charAt(0).toUpperCase() + label.slice(1);
  const first = puzzle.clues[clueCell] as number;
  const second = puzzle.inks === 2 ? (puzzle.cluesB[clueCell] as number) : 0;
  const general = 'A number lists the lengths of the unbroken runs of ink in the eight cells around it, and separate runs need an empty cell between them.';
  if (first === 0 && second === 0) return `A 0 means none of the eight cells around it hold ink. ${capital} is a 0, so ${where} stays empty.`;

  // the cells around the number: how many are inked already, and how many are still open
  const ring = (geometry.ring[clueCell] as number[]).filter((cell) => cell >= 0);
  const domains = state.domains;
  const inked = ring.filter((cell) => (domains[cell] as number) & ~EMPTY_BIT && ((domains[cell] as number) & EMPTY_BIT) === 0).length;
  const open = ring.filter((cell) => (domains[cell] as number) & EMPTY_BIT && (domains[cell] as number) & ~EMPTY_BIT).length;
  const needed = inkTotal(first) + inkTotal(second);
  if (deduction.to === 'empty' && inked === needed) {
    return `${general} ${capital} ${puzzle.inks === 1 ? 'needs' : 'need'} ${countWord(needed)} inked ${needed === 1 ? 'cell' : 'cells'} in all, and ${needed === 1 ? 'it is' : 'all of them are'} already there, so every other cell around ${puzzle.inks === 1 ? 'it' : 'them'}, including ${where}, stays empty.`;
  }
  if (deduction.to === 'ink' && inked + open === needed) {
    return `${general} ${capital} ${puzzle.inks === 1 ? 'needs' : 'need'} ${countWord(needed)} inked ${needed === 1 ? 'cell' : 'cells'} in all, and only ${countWord(inked + open)} of the cells around ${puzzle.inks === 1 ? 'it' : 'them'} can still hold ink, so they all must: ${where} is ${becomesWhat(puzzle, deduction)}.`;
  }
  const options = clueOptions(state.shape, geometry, clueCell, (cell) => domains[cell] as number).length;
  const fits = options === 1 ? 'only one arrangement of the cells around it still fits what is on the board' : `${countWord(options)} arrangements of the cells around it still fit what is on the board`;
  const every = options === 1 ? 'it' : 'every one of them';
  const verdict = deduction.to === 'empty' ? `leaves ${where} empty` : `puts ${becomesWhat(puzzle, deduction) === 'ink' ? 'ink' : becomesWhat(puzzle, deduction)} on ${where}`;
  return `${general} ${capital} ${clueDemand(puzzle, clueCell)}. Of all the ways to place that, ${fits}, and ${every} ${verdict}.`;
}

function explain(puzzle: InkPuzzle, state: State, deduction: Deduction): string {
  const size = puzzle.n;
  const where = cellName(size, deduction.cell);
  switch (deduction.rule) {
    case 'block':
      return `Ink may never fill a 2\u00d72 square. Three cells of the square next to ${where} are already ink, so ${where} must stay empty.`;
    case 'clue':
      return explainClue(puzzle, state, deduction);
    case 'link':
      return deduction.detail === 'bridge'
        ? `All the ink of a colour must be one connected shape. Every route between the ink at ${cellName(size, deduction.reasonCells[0] as number)} and the ink at ${cellName(size, (deduction.reasonCells[1] ?? deduction.reasonCells[0]) as number)} passes through ${where}, so it must be ${becomesWhat(puzzle, deduction)}.`
        : `All the ink of a colour must be one connected shape. Ink at ${where} would be walled in by empty cells and could never join the rest, so it stays empty.`;
    case 'pair': {
      const firstClue = deduction.reasonCells[0] as number;
      const secondClue = deduction.reasonCells[1] as number;
      return `Two numbers close together share some of their neighbours, so each limits the other. ${clueLabel(puzzle, firstClue).replace(/^t/, 'T')} and ${clueLabel(puzzle, secondClue)} can only both be shown in ways that make ${where} ${becomesWhat(puzzle, deduction)}.`;
    }
    default:
      return `${where} must be ${becomesWhat(puzzle, deduction)}.`;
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
      const tried = option === EMPTY_BIT ? 'empty' : puzzle.inks === 2 ? (option === INK_A_BIT ? 'the first ink' : 'the second ink') : 'ink';
      const remaining = domain & ~option;
      const settles = remaining === EMPTY_BIT ? 'empty' : (remaining & EMPTY_BIT) === 0 ? 'ink' : null;
      return {
        text: `No single rule settles a cell now, so try one. Suppose ${cellName(puzzle.n, cell)} were ${tried} and follow what that forces: ${failReason(puzzle, failure.rule, failure.cells)}. So it cannot be ${tried}${settles ? `; it must be ${settles}` : ''}.`,
        tone: 'info',
        targets: [cell],
        related: failure.cells.filter((failedCell) => failedCell !== cell).slice(0, 4),
        answer: settles ? { cell, value: settles } : undefined,
      };
    }
  }
  return null;
}

/** Say what is wrong on the board, and why, before anything else. */
function mistakeHint(puzzle: InkPuzzle, board: InkBoard): HintInfo | null {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const cells = board.cells;
  for (const block of geometry.blocks) {
    if (block.every((cell) => isInk(cells[cell] as number))) {
      return { text: 'Ink may never fill a 2\u00d72 square, and these four cells are all ink. At least one of them has to be cleared.', tone: 'warn', targets: block.slice(), related: [] };
    }
  }
  const broken = brokenClues(puzzle, board)[0];
  if (broken !== undefined) {
    const ring = (geometry.ring[broken] as number[]).filter((cell) => cell >= 0);
    const label = clueLabel(puzzle, broken);
    const firstNow = runCodeAround(geometry, broken, (cell) => (puzzle.inks === 1 ? isInk(cells[cell] as number) : cells[cell] === INK_A));
    const now = puzzle.inks === 1 ? ` Right now the ink around it reads ${clueText(firstNow)}.` : '';
    return {
      text: `${label.charAt(0).toUpperCase() + label.slice(1)} ${clueDemand(puzzle, broken)}, and the marks around ${puzzle.inks === 1 ? 'it' : 'them'} can no longer give that.${now} Check the highlighted cells.`,
      tone: 'warn',
      targets: [broken],
      related: ring.filter((cell) => isInk(cells[cell] as number) || isMark(cells[cell] as number)),
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    const cell = wrong[0] as number;
    const value = cells[cell] as number;
    const correct = puzzle.solution[cell] as number;
    const text =
      value === DOT
        ? `The X at ${cellName(size, cell)} is wrong: that cell holds ${puzzle.inks === 2 ? `the ${inkName(correct)}` : 'ink'} in the solution. Clear it before going on, or later deductions will go astray.`
        : correct === 0
          ? `The ink at ${cellName(size, cell)} is wrong: that cell is empty in the solution. Clear it before going on, or later deductions will go astray.`
          : `The ink at ${cellName(size, cell)} is the wrong colour: it should be the ${inkName(correct)}.`;
    return { text, tone: 'warn', targets: [cell], related: [] };
  }
  return null;
}

export function inkHint(puzzle: InkPuzzle, board: InkBoard): HintInfo | null {
  const size = puzzle.n;
  // 1. a wrong mark first
  const mistake = mistakeHint(puzzle, board);
  if (mistake) return mistake;
  // 2. the simplest rule that settles a cell
  const state = stateFromBoard(puzzle, board);
  if (!propagateIsConsistent(state)) return null;
  const order: Rule[] = [ruleBlock, ruleClue, ruleLink, rulePair];
  for (const rule of order) {
    const candidates = deductionsBy(rule, state, board, puzzle);
    // a rule that only narrows two inks to "some ink" still says something; prefer firm answers
    candidates.sort((first, second) => (first.colour !== 0 || first.to === 'empty' ? 0 : 1) - (second.colour !== 0 || second.to === 'empty' ? 0 : 1) || first.cell - second.cell);
    const deduction = candidates[0];
    if (deduction) {
      return {
        text: explain(puzzle, state, deduction),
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
  const settled = (i: number): boolean => isInk(board.cells[i] as number) || board.cells[i] === DOT;
  if (cell === undefined) {
    for (let i = 0; i < cellCount; i++) {
      if (!settled(i) && puzzle.clues[i]! < 0 && puzzle.fixed[i] === 0 && puzzle.solution[i] !== 0) {
        cell = i;
        break;
      }
    }
  }
  if (cell === undefined) {
    for (let i = 0; i < cellCount; i++) {
      if (!settled(i) && puzzle.clues[i]! < 0 && puzzle.fixed[i] === 0) {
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

/**
 * Auto-X: the board with every old auto-mark dropped and, when enabled, every blank cell around
 * a number whose ink is already complete marked. Returns the same board when nothing changes.
 */
export function withAutoMarks(puzzle: InkPuzzle, board: InkBoard, enabled: boolean): InkBoard {
  const geometry = boardGeometry(puzzle.n);
  const cells = board.cells.map((value) => (value === AUTO_MARK ? BLANK : value));
  if (enabled) {
    for (let i = 0; i < geometry.cellCount; i++) {
      if ((puzzle.clues[i] as number) < 0) continue;
      const inkA = runCodeAround(geometry, i, (cell) => (puzzle.inks === 1 ? isInk(cells[cell] as number) : cells[cell] === INK_A));
      const inkB = puzzle.inks === 2 ? runCodeAround(geometry, i, (cell) => cells[cell] === INK_B) : 0;
      if (inkA !== puzzle.clues[i] || (puzzle.inks === 2 && inkB !== puzzle.cluesB[i])) continue;
      for (const cell of geometry.ring[i] as number[]) {
        if (cell >= 0 && cells[cell] === BLANK && puzzle.clues[cell]! < 0 && puzzle.fixed[cell] === 0) cells[cell] = AUTO_MARK;
      }
    }
  }
  return cells.every((value, i) => value === board.cells[i]) ? board : { cells };
}
