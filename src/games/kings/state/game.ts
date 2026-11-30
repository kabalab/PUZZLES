/**
 * Pure game logic over a board: no storage, no DOM, no timers. The store wraps it.
 */
import { colOf, findConflicts, isSolved, rowOf, type Conflict } from '../engine/board';
import type { Puzzle } from '../engine/types';
import type { GameMode, GameSave } from './types';

export const EMPTY = 0;
export const MARK = 1;
export const KING = 2;
/** X placed by Auto-X when a king lands. Cleared when that footprint no longer applies. */
export const AUTO_MARK = 3;

export interface GameState {
  mode: GameMode;
  puzzle: Puzzle;
  /** Per cell: EMPTY, MARK, KING or AUTO_MARK. */
  cells: Uint8Array;
  /** King cells placed by Reveal King. Locked: they cannot be removed or changed. */
  revealed: Set<number>;
  usedLogicHint: boolean;
  usedReveal: boolean;
  /** True if verify-against-solution told the player a placement was wrong. */
  usedVerify: boolean;
  /** Level within the puzzle's difficulty; 0 for a custom game, which has no counter. */
  level: number;
  palette: number[];
  solved: boolean;
  /** Milliseconds spent so far (the store keeps it current; see Store.clock). */
  elapsedMs: number;
  /** Calendar day of a daily puzzle (YYYY-MM-DD), else null. */
  date: string | null;
}

export function createGame(
  puzzle: Puzzle,
  level: number,
  palette: number[],
  mode: GameMode = 'standard',
  date: string | null = null,
): GameState {
  return {
    mode,
    puzzle,
    cells: new Uint8Array(puzzle.n * puzzle.n),
    revealed: new Set(),
    usedLogicHint: false,
    usedReveal: false,
    usedVerify: false,
    level: mode === 'standard' ? level : 0,
    palette,
    solved: false,
    elapsedMs: 0,
    date: mode === 'daily' ? date : null,
  };
}

export function kingsOf(g: GameState): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === KING) out.push(i);
  return out;
}

export function isMarkValue(value: number): boolean {
  return value === MARK || value === AUTO_MARK;
}

export function marksOf(g: GameState): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.cells.length; i++) if (isMarkValue(g.cells[i] as number)) out.push(i);
  return out;
}

export function conflictsOf(g: GameState): Conflict[] {
  return findConflicts(g.puzzle.n, g.puzzle.regions, kingsOf(g));
}

/** True when every king is placed and none break a rule. Unique puzzles make this the answer. */
export function isComplete(g: GameState): boolean {
  return isSolved(g.puzzle.n, g.puzzle.regions, kingsOf(g));
}

/** Is this cell the unique solution's king for its row? */
export function isSolutionCell(g: GameState, cell: number): boolean {
  const n = g.puzzle.n;
  return g.puzzle.solution[rowOf(n, cell)] === colOf(n, cell);
}

/**
 * After placing a king, Auto-X every empty cell that shares its row, column or region, or that
 * touches it (including diagonally). Existing kings and marks (player or auto) are left alone.
 */
export function autoMarkAround(g: GameState, cell: number): void {
  const n = g.puzzle.n;
  const regions = g.puzzle.regions;
  const r = rowOf(n, cell);
  const c = colOf(n, cell);
  const region = regions[cell] as number;
  for (let i = 0; i < g.cells.length; i++) {
    if (i === cell || g.cells[i] !== EMPTY) continue;
    const rr = rowOf(n, i);
    const cc = colOf(n, i);
    if (rr === r || cc === c || regions[i] === region || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1)) {
      g.cells[i] = AUTO_MARK;
    }
  }
}

/**
 * Drop every Auto-X, then (when enabled) re-apply Auto-X for each king still on the board.
 * Player Xs are never cleared.
 */
export function refreshAutoMarks(g: GameState, enabled: boolean): void {
  for (let i = 0; i < g.cells.length; i++) {
    if (g.cells[i] === AUTO_MARK) g.cells[i] = EMPTY;
  }
  if (!enabled) return;
  for (const king of kingsOf(g)) autoMarkAround(g, king);
}

/** Any help that disqualifies a "No hints" completion. */
export function usedAnyHelp(g: GameState): boolean {
  return g.usedLogicHint || g.usedReveal || g.usedVerify;
}

export type TapOutcome = 'changed' | 'locked' | 'ignored';

/**
 * Tap a cell: empty -> mark -> king -> empty. Auto-X counts as a mark. A revealed king is locked.
 */
export function tapCell(g: GameState, cell: number): TapOutcome {
  if (g.solved || cell < 0 || cell >= g.cells.length) return 'ignored';
  if (g.revealed.has(cell)) return 'locked';
  const cur = g.cells[cell] as number;
  if (cur === EMPTY) g.cells[cell] = MARK;
  else if (cur === MARK || cur === AUTO_MARK) g.cells[cell] = KING;
  else g.cells[cell] = EMPTY;
  return 'changed';
}

/**
 * Place a revealed king on `cell`, first taking off the wrong kings that were in the way.
 * Any mark on the cell is replaced. The king is locked from then on.
 */
export function placeRevealed(g: GameState, cell: number, remove: readonly number[]): void {
  for (const r of remove) {
    if (!g.revealed.has(r)) g.cells[r] = EMPTY;
  }
  g.cells[cell] = KING;
  g.revealed.add(cell);
  g.usedReveal = true;
}

/**
 * Start the level over. The board is cleared, including revealed kings, but the "hint used"
 * flags are kept on purpose: restarting must not turn a hinted level into a no-hint one.
 */
export function restartGame(g: GameState): void {
  g.cells.fill(EMPTY);
  g.revealed.clear();
  g.solved = false;
}

export function serializeGame(g: GameState): GameSave {
  return {
    mode: g.mode,
    puzzle: g.puzzle,
    cells: Array.from(g.cells).join(''),
    revealed: Array.from(g.revealed).sort((a, b) => a - b),
    usedLogicHint: g.usedLogicHint,
    usedReveal: g.usedReveal,
    usedVerify: g.usedVerify,
    level: g.level,
    palette: g.palette.slice(),
    elapsedMs: Math.max(0, Math.floor(g.elapsedMs)),
    date: g.mode === 'daily' ? g.date : null,
    // only a finished daily is ever kept; any other solved game is simply dropped
    solved: g.mode === 'daily' && g.solved,
  };
}

export function deserializeGame(save: GameSave): GameState {
  const cells = new Uint8Array(save.cells.length);
  for (let i = 0; i < save.cells.length; i++) cells[i] = save.cells.charCodeAt(i) - 48;
  return {
    mode: save.mode,
    puzzle: save.puzzle,
    cells,
    revealed: new Set(save.revealed),
    usedLogicHint: save.usedLogicHint,
    usedReveal: save.usedReveal,
    usedVerify: save.usedVerify,
    level: save.level,
    palette: save.palette.slice(),
    solved: save.solved,
    elapsedMs: save.elapsedMs,
    date: save.date,
  };
}

/** Does this board have any player input (so abandoning it would lose something)? */
export function hasProgress(g: GameState): boolean {
  for (let i = 0; i < g.cells.length; i++) if (g.cells[i] !== EMPTY) return true;
  return false;
}
