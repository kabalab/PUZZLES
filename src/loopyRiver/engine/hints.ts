/**
 * Hints, reveal and the optional assist. A hint is always a real, checkable deduction made by the
 * same rules the grader uses, so it is never a guess and it names exactly one edge.
 *
 * Edges are named by id n*n + edge (cells come first), so a hint can point at either.
 *
 *   1. If something on the board is wrong (or already breaks a rule), say what and why first.
 *   2. Otherwise find a pipe to draw. Crosses that follow from the board are worked out quietly
 *      (a full cell, a loop that would close too soon) until some cell is left with exactly the
 *      sides it needs; the hint names that pipe and says why each other side is closed.
 *   3. If no pipe follows that way, "what if": leave an edge out and show where it breaks.
 *   4. Then a cross the rules give directly, then "what if" either way.
 *   5. Failing all that, name an edge and say it needs a longer chain of thought.
 */
import type { HintInfo } from '../../common/gameKit/gameDefinition';
import { across, cellName } from './geometry';
import { applyRule, propagate, ruleForced, ruleFull, ruleLoop, stateFromBoard, ON, OFF, UNKNOWN, type Change, type Failure, type Rule, type RuleName, type State } from './rules';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from './types';
import { findConflicts, findWrongMarks, isSolved } from './validate';

interface Deduction {
  edge: number;
  to: typeof ON | typeof OFF;
  change: Change;
}

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four'];
const countWord = (count: number): string => NUMBER_WORDS[count] ?? String(count);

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

/** Where a neighbour lies, seen from a cell: "above it", "to its left"... */
function direction(size: number, from: number, to: number): string {
  if (to === from - size) return 'above it';
  if (to === from + size) return 'below it';
  if (to === from - 1) return 'to its left';
  return 'to its right';
}

/**
 * Why each side of `cell` other than its pipes and `except` cannot carry the loop, in words.
 * `quiet` holds the crosses worked out without being on the board, with their reasons.
 */
function closedSides(puzzle: LoopyPuzzle, board: LoopyBoard, state: State, quiet: Map<number, Change>, cell: number, except: number): string[] {
  const size = puzzle.n;
  const geometry = state.geometry;
  const row = Math.floor(cell / size);
  const col = cell % size;
  const reasons: string[] = [];
  if (row === 0) reasons.push('above it is the edge of the board');
  if (row === size - 1) reasons.push('below it is the edge of the board');
  if (col === 0) reasons.push('to its left is the edge of the board');
  if (col === size - 1) reasons.push('to its right is the edge of the board');
  for (const edge of geometry.edgesAround[cell] as number[]) {
    if (edge === except || state.edgeValues[edge] !== OFF) continue;
    const neighbour = across(geometry, edge, cell);
    const where = direction(size, cell, neighbour);
    const why = quiet.get(edge);
    if (puzzle.blocked[neighbour]) reasons.push(`the cell ${where} is blocked`);
    else if (puzzle.walls[edge]) reasons.push(`there is a wall ${where}`);
    else if (board.edges[edge] === CROSS) reasons.push(`the side ${where} is crossed out`);
    else if (why?.rule === 'full') reasons.push(`the cell ${where} already has its two pipes`);
    else if (why?.rule === 'loop') reasons.push(`a pipe ${where} would close a small loop too early`);
    else reasons.push(`the side ${where} is closed`);
  }
  return reasons;
}

const joinWords = (parts: string[]): string => (parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

/** "Draw a pipe here", from a cell that has exactly the sides it needs. */
function explainPipe(puzzle: LoopyPuzzle, board: LoopyBoard, state: State, quiet: Map<number, Change>, deduction: Deduction): string {
  const size = puzzle.n;
  const geometry = state.geometry;
  const cell = deduction.change.reasonCells[0] as number;
  const where = cellName(cell, size);
  const { on } = state.countAround(cell);
  const next = across(geometry, deduction.edge, cell);
  const toward = next === cell - size ? 'up' : next === cell + size ? 'down' : next === cell - 1 ? 'left' : 'right';
  const closed = closedSides(puzzle, board, state, quiet, cell, deduction.edge);
  const general = 'The loop passes through every open cell, so each one needs exactly two pipes.';
  const count =
    on === 1
      ? `The cell at ${where} has one pipe already and only one other side is still open`
      : `Only two sides of the cell at ${where} are still open`;
  return `${general} ${count}, because ${joinWords(closed)}. So draw the pipe leading ${toward} from it.`;
}

/** A cross the rules give directly, explained. */
function explainCross(puzzle: LoopyPuzzle, state: State, deduction: Deduction): string {
  const size = puzzle.n;
  const change = deduction.change;
  const cell = change.reasonCells[0] as number;
  const where = cellName(cell, size);
  if (change.rule === 'full') {
    return `Each cell has exactly two pipes, one in and one out. The cell at ${where} already has both, so the loop cannot use any other side of it: cross this one out.`;
  }
  const fromCell = cellName(change.reasonCells[0] as number, size);
  const toCell = cellName((change.reasonCells[1] ?? change.reasonCells[0]) as number, size);
  return `There is only one loop and it passes through all ${state.openCellCount} open cells. The pipes from ${fromCell} to ${toCell} already form one path; joining its two ends here would close a loop that leaves cells out, so cross this edge out.`;
}

/** Why a trial failed, said as a clause. */
function failReason(fail: Failure, size: number): string {
  switch (fail.rule) {
    case 'degree':
    case 'full':
    case 'forced':
      return `the cell at ${cellName(fail.cells[0] as number, size)} would be left with the wrong number of pipes (every cell needs exactly two)`;
    case 'loop':
      return 'a small loop would close without going through every cell';
    case 'connect':
      return 'some cells would be cut off from the rest of the board, so the loop could not reach them';
    case 'cut':
      return `the cell at ${cellName(fail.cells[0] as number, size)} would be the only link between two parts of the board, and a loop cannot pass through a cell like that and come back`;
    default:
      return 'the rules could no longer be met';
  }
}

/** "What if" on one edge. With `pipesOnly`, only trials that prove a pipe count. */
function probeHint(puzzle: LoopyPuzzle, board: LoopyBoard, state: State, deep: boolean, pipesOnly: boolean): HintInfo | null {
  const edgeIdOffset = puzzle.n * puzzle.n;
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (board.edges[edge] !== BLANK || state.edgeValues[edge] !== UNKNOWN) continue;
    for (const option of pipesOnly ? [OFF] : [ON, OFF]) {
      const trial = state.clone();
      trial.edgeValues[edge] = option;
      if (propagate(trial, deep)) continue;
      const fail = trial.failure as Failure;
      const correct = option === ON ? OFF : ON;
      const text =
        correct === ON
          ? `Draw a pipe here. Suppose this edge stayed empty and follow what that forces: ${failReason(fail, puzzle.n)}. So the loop must run along it.`
          : `Suppose there were a pipe here and follow what that forces: ${failReason(fail, puzzle.n)}. So this edge must be crossed out.`;
      return {
        text,
        tone: 'info',
        targets: [edgeIdOffset + edge],
        related: fail.cells.slice(0, 4),
        answer: { cell: edgeIdOffset + edge, value: correct === ON ? 'ink' : 'empty' },
      };
    }
  }
  return null;
}

/** Say what is wrong on the board, and why. */
function mistakeHint(puzzle: LoopyPuzzle, board: LoopyBoard): HintInfo | null {
  const size = puzzle.n;
  const edgeIdOffset = size * size;
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    const state = stateFromBoard(puzzle, board.edges);
    const cell = conflicts[0] as number;
    const { on, unknown } = state.countAround(cell);
    const where = cellName(cell, size);
    let text: string;
    if (on > 2) text = `Every cell has exactly two pipes, one in and one out, but the cell at ${where} has ${countWord(on)}. Remove one of them.`;
    else if (on + unknown < 2) text = `Every cell needs two pipes, but the cell at ${where} has only ${countWord(on + unknown)} ${on + unknown === 1 ? 'side' : 'sides'} left that could take one. One of the crosses around it is wrong.`;
    else text = `These pipes close into a loop, but it leaves cells out. There is only one loop and it must pass through every open cell, so one of these pipes is wrong.`;
    return { text, tone: 'warn', targets: conflicts, related: [] };
  }
  const wrong = findWrongMarks(puzzle, board);
  if (wrong.length > 0) {
    const edge = (wrong[0] as number) - edgeIdOffset;
    const isLine = board.edges[edge] === LINE;
    return {
      text: isLine
        ? 'This pipe is wrong: the loop does not run along this edge. Remove it before going on, or the next steps will go astray.'
        : 'This cross is wrong: the loop does run along this edge. Clear it and draw a pipe instead.',
      tone: 'warn',
      targets: [wrong[0] as number],
      related: [],
    };
  }
  return null;
}

export function loopyHint(puzzle: LoopyPuzzle, board: LoopyBoard): HintInfo | null {
  const edgeIdOffset = puzzle.n * puzzle.n;
  if (isSolved(puzzle, board)) return null;
  // 1. a wrong mark first
  const mistake = mistakeHint(puzzle, board);
  if (mistake) return mistake;
  const state = stateFromBoard(puzzle, board.edges);
  const check = state.clone();
  if (!propagate(check, true)) return null;

  // 2. a pipe, working out the crosses quietly on the way
  const work = state.clone();
  const quiet = new Map<number, Change>();
  for (let round = 0; round < 80; round++) {
    const pipe = deductionsBy(ruleForced, work, board)[0];
    if (pipe) {
      return {
        text: explainPipe(puzzle, board, work, quiet, pipe),
        tone: 'info',
        targets: [edgeIdOffset + pipe.edge],
        related: [pipe.change.reasonCells[0] as number],
        answer: { cell: edgeIdOffset + pipe.edge, value: 'ink' },
      };
    }
    let crossed = false;
    for (const rule of [ruleFull, ruleLoop]) {
      for (const deduction of deductionsBy(rule, work, board)) {
        if (quiet.has(deduction.edge)) continue;
        quiet.set(deduction.edge, deduction.change);
        work.edgeValues[deduction.edge] = OFF;
        crossed = true;
      }
    }
    if (!crossed) break;
  }

  // 3. a pipe by "what if"
  const pipeTrial = probeHint(puzzle, board, work, false, true) ?? probeHint(puzzle, board, work, true, true);
  if (pipeTrial) return pipeTrial;

  // 4. a cross the rules give directly, then "what if" either way
  for (const rule of [ruleFull, ruleLoop]) {
    const deduction = deductionsBy(rule, state, board)[0];
    if (deduction) {
      return {
        text: explainCross(puzzle, state, deduction),
        tone: 'info',
        targets: [edgeIdOffset + deduction.edge],
        related: Array.from(new Set(deduction.change.reasonCells.filter((cell) => cell >= 0))).slice(0, 4),
        answer: { cell: edgeIdOffset + deduction.edge, value: 'empty' },
      };
    }
  }
  const trial = probeHint(puzzle, board, state, false, false) ?? probeHint(puzzle, board, state, true, false);
  if (trial) return trial;

  // 5. needs a longer chain
  for (let edge = 0; edge < state.edgeValues.length; edge++) {
    if (board.edges[edge] !== BLANK || state.edgeValues[edge] !== UNKNOWN) continue;
    if (puzzle.solution[edge] !== 1) continue;
    return {
      text: 'Draw a pipe here. No short rule shows it yet: try leaving it out and follow the consequences through several steps.',
      tone: 'info',
      targets: [edgeIdOffset + edge],
      related: [],
      answer: { cell: edgeIdOffset + edge, value: 'ink' },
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
