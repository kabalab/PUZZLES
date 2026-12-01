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
import type { HintInfo } from '../../common/gameKit/gameDefinition';
import { cellName } from './geometry';
import { applyRule, propagate, ruleForced, ruleFull, ruleLoop, stateFromBoard, ON, OFF, UNKNOWN, type Change, type Failure, type Rule, type RuleName, type State } from './rules';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from './types';
import { findConflicts, findWrongMarks, isSolved } from './validate';

interface Deduction {
  edge: number;
  to: typeof ON | typeof OFF;
  change: Change;
}

const markName = (to: number): string => (to === ON ? 'a line' : 'a cross');

/** The edges a rule can settle that the player has not marked. */
function deductionsBy(rule: Rule, state: State, board: LoopyBoard): Deduction[] {
  const deductions: Deduction[] = [];
  const probe = state.clone();
  rule(probe, (change) => {
    if (board.edges[change.edge] !== BLANK || state.edgeValues[change.edge] !== UNKNOWN) return;
    deductions.push({ edge: change.edge, to: change.to, change });
  });
  deductions.sort((a, b) => a.edge - b.edge);
  return deductions;
}

function explain(puzzle: LoopyPuzzle, state: State, deduction: Deduction): string {
  const size = puzzle.n;
  const change = deduction.change;
  const cell = change.reasonCells[0] as number;
  const where = cellName(cell, size);
  switch (change.rule) {
    case 'full':
      return `The cell at ${where} already has its two lines, so the loop cannot use any other side of it. Mark this one with a cross.`;
    case 'forced': {
      const { on } = state.countAround(cell);
      return on === 1
        ? `The cell at ${where} has one line and only one way left to go: the other sides are walls, blocked cells or crosses. The loop has to pass through it, so draw this line.`
        : `The cell at ${where} has only two ways out: the other sides are walls, blocked cells, the edge of the board or crosses. The loop has to pass through every cell, so it must use both. Draw this line.`;
    }
    case 'loop': {
      const fromCell = cellName(change.reasonCells[0] as number, size);
      const toCell = cellName((change.reasonCells[1] ?? change.reasonCells[0]) as number, size);
      return `The path that runs from ${fromCell} to ${toCell} has cells outside it. A line here would close it into a small loop, and there can only be one loop through every cell. Mark this edge with a cross.`;
    }
    default:
      return `This edge must be ${markName(deduction.to)}.`;
  }
}

/** Why a trial failed, said as a clause. */
function failReason(fail: Failure, size: number): string {
  switch (fail.rule) {
    case 'degree':
    case 'full':
    case 'forced':
      return `the cell at ${cellName(fail.cells[0] as number, size)} would be left with the wrong number of lines`;
    case 'loop':
      return 'a small loop would close without going through every cell';
    case 'connect':
      return 'some cells would be cut off from the rest of the board';
    case 'cut':
      return `the cell at ${cellName(fail.cells[0] as number, size)} would be the only link between two parts of the board, and a loop cannot pass through a cell like that`;
    default:
      return 'the rules could no longer be met';
  }
}

function probeHint(puzzle: LoopyPuzzle, board: LoopyBoard, state: State, deep: boolean): HintInfo | null {
  const edgeIdOffset = puzzle.n * puzzle.n;
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (board.edges[edge] !== BLANK || state.edgeValues[edge] !== UNKNOWN) continue;
    for (const option of [ON, OFF]) {
      const trial = state.clone();
      trial.edgeValues[edge] = option;
      if (propagate(trial, deep)) continue;
      const fail = trial.failure as Failure;
      const correct = option === ON ? OFF : ON;
      return {
        text: `Try ${markName(option)} on this edge and follow what that forces: ${failReason(fail, puzzle.n)}. So it cannot be ${markName(option)}; it must be ${markName(correct)}.`,
        tone: 'info',
        targets: [edgeIdOffset + edge],
        related: fail.cells.slice(0, 4),
        answer: { cell: edgeIdOffset + edge, value: correct === ON ? 'ink' : 'empty' },
      };
    }
  }
  return null;
}

export function loopyHint(puzzle: LoopyPuzzle, board: LoopyBoard): HintInfo | null {
  const edgeIdOffset = puzzle.n * puzzle.n;
  if (isSolved(puzzle, board)) return null;
  // 1. a wrong mark first
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: 'Something on the board breaks a rule: a cell with three lines, a loop that closes too soon, or a cell that can no longer get two lines. The highlighted cells are where; undo or clear a mark there.',
      tone: 'warn',
      targets: conflicts,
      related: [],
    };
  }
  const wrong = findWrongMarks(puzzle, board);
  if (wrong.length > 0) {
    const edge = (wrong[0] as number) - edgeIdOffset;
    const isLine = board.edges[edge] === LINE;
    return {
      text: isLine ? 'This line is wrong: the loop does not run along this edge.' : 'This cross is wrong: the loop does run along this edge.',
      tone: 'warn',
      targets: [wrong[0] as number],
      related: [],
    };
  }
  // 2. the simplest rule that settles an edge
  const state = stateFromBoard(puzzle, board.edges);
  const check = state.clone();
  if (!propagate(check, true)) return null;
  for (const rule of [ruleFull, ruleForced, ruleLoop]) {
    const deduction = deductionsBy(rule, state, board)[0];
    if (deduction) {
      return {
        text: explain(puzzle, state, deduction),
        tone: 'info',
        targets: [edgeIdOffset + deduction.edge],
        related: Array.from(new Set(deduction.change.reasonCells.filter((cell) => cell >= 0))).slice(0, 4),
        answer: { cell: edgeIdOffset + deduction.edge, value: deduction.to === ON ? 'ink' : 'empty' },
      };
    }
  }
  // 3. what if
  const trial = probeHint(puzzle, board, state, false) ?? probeHint(puzzle, board, state, true);
  if (trial) return trial;
  // 4. needs a longer chain
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (board.edges[edge] !== BLANK || state.edgeValues[edge] !== UNKNOWN) continue;
    const onLoop = puzzle.solution[edge] === 1;
    return {
      text: `This edge must be ${onLoop ? 'a line' : 'a cross'}, but no short rule shows it. Try it the other way and follow the consequences through several steps.`,
      tone: 'info',
      targets: [edgeIdOffset + edge],
      related: [],
      answer: { cell: edgeIdOffset + edge, value: onLoop ? 'ink' : 'empty' },
    };
  }
  return null;
}

/** Reveal: set one edge right. Wrong marks are corrected first; then the edge the hint names. */
export function loopyReveal(puzzle: LoopyPuzzle, board: LoopyBoard): { board: LoopyBoard; cells: number[] } | null {
  const edgeIdOffset = puzzle.n * puzzle.n;
  if (isSolved(puzzle, board)) return null;
  let id = findWrongMarks(puzzle, board)[0];
  if (id === undefined) {
    const hint = loopyHint(puzzle, board);
    if (hint && hint.tone === 'info' && hint.targets.length === 1) id = hint.targets[0];
  }
  if (id === undefined) {
    const state = stateFromBoard(puzzle, board.edges);
    const edge = Array.from(state.edgeValues).findIndex((value, index) => value === UNKNOWN && board.edges[index] === BLANK);
    if (edge >= 0) id = edgeIdOffset + edge;
  }
  if (id === undefined) return null;
  const edge = id - edgeIdOffset;
  const edges = board.edges.slice();
  edges[edge] = puzzle.solution[edge] === 1 ? LINE : CROSS;
  return { board: { edges }, cells: [id] };
}

/** The optional assist: cross the open sides of every cell that already has its two lines. One look, no chains. */
export function assistCrosses(puzzle: LoopyPuzzle, board: LoopyBoard): number[] {
  const state = stateFromBoard(puzzle, board.edges);
  const afterRule = state.clone();
  applyRule(afterRule, ruleFull);
  if (afterRule.failure) return [];
  const crossEdges: number[] = [];
  for (let edge = 0; edge < afterRule.edgeValues.length; edge++) if (state.edgeValues[edge] === UNKNOWN && afterRule.edgeValues[edge] === OFF && board.edges[edge] === BLANK) crossEdges.push(edge);
  return crossEdges;
}

export type { RuleName };
