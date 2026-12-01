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

export function kingsOf(game: GameState): number[] {
  const out: number[] = [];
  for (let i = 0; i < game.cells.length; i++) if (game.cells[i] === KING) out.push(i);
  return out;
}

export function isMarkValue(value: number): boolean {
  return value === MARK || value === AUTO_MARK;
}

export function marksOf(game: GameState): number[] {
  const out: number[] = [];
  for (let i = 0; i < game.cells.length; i++) if (isMarkValue(game.cells[i] as number)) out.push(i);
  return out;
}

export function conflictsOf(game: GameState): Conflict[] {
  return findConflicts(game.puzzle.n, game.puzzle.regions, kingsOf(game));
}

/** True when every king is placed and none break a rule. Unique puzzles make this the answer. */
export function isComplete(game: GameState): boolean {
  return isSolved(game.puzzle.n, game.puzzle.regions, kingsOf(game));
}

/** Is this cell the unique solution's king for its row? */
export function isSolutionCell(game: GameState, cell: number): boolean {
  const size = game.puzzle.n;
  return game.puzzle.solution[rowOf(size, cell)] === colOf(size, cell);
}

/**
 * After placing a king, Auto-X every empty cell that shares its row, column or region, or that
 * touches it (including diagonally). Existing kings and marks (player or auto) are left alone.
 */
export function autoMarkAround(game: GameState, cell: number): void {
  const size = game.puzzle.n;
  const regions = game.puzzle.regions;
  const row = rowOf(size, cell);
  const col = colOf(size, cell);
  const region = regions[cell] as number;
  for (let i = 0; i < game.cells.length; i++) {
    if (i === cell || game.cells[i] !== EMPTY) continue;
    const otherRow = rowOf(size, i);
    const otherCol = colOf(size, i);
    if (otherRow === row || otherCol === col || regions[i] === region || (Math.abs(otherRow - row) <= 1 && Math.abs(otherCol - col) <= 1)) {
      game.cells[i] = AUTO_MARK;
    }
  }
}

/**
 * Drop every Auto-X, then (when enabled) re-apply Auto-X for each king still on the board.
 * Player Xs are never cleared.
 */
export function refreshAutoMarks(game: GameState, enabled: boolean): void {
  for (let i = 0; i < game.cells.length; i++) {
    if (game.cells[i] === AUTO_MARK) game.cells[i] = EMPTY;
  }
  if (!enabled) return;
  for (const king of kingsOf(game)) autoMarkAround(game, king);
}

/** Any help that disqualifies a "No hints" completion. */
export function usedAnyHelp(game: GameState): boolean {
  return game.usedLogicHint || game.usedReveal || game.usedVerify;
}

export type TapOutcome = 'changed' | 'locked' | 'ignored';

/**
 * Tap a cell: empty -> mark -> king -> empty. Auto-X counts as a mark. A revealed king is locked.
 */
export function tapCell(game: GameState, cell: number): TapOutcome {
  if (game.solved || cell < 0 || cell >= game.cells.length) return 'ignored';
  if (game.revealed.has(cell)) return 'locked';
  const current = game.cells[cell] as number;
  if (current === EMPTY) game.cells[cell] = MARK;
  else if (current === MARK || current === AUTO_MARK) game.cells[cell] = KING;
  else game.cells[cell] = EMPTY;
  return 'changed';
}

/**
 * Place a revealed king on `cell`, first taking off the wrong kings that were in the way.
 * Any mark on the cell is replaced. The king is locked from then on.
 */
export function placeRevealed(game: GameState, cell: number, remove: readonly number[]): void {
  for (const king of remove) {
    if (!game.revealed.has(king)) game.cells[king] = EMPTY;
  }
  game.cells[cell] = KING;
  game.revealed.add(cell);
  game.usedReveal = true;
}

/**
 * Start the level over. The board is cleared, including revealed kings, but the "hint used"
 * flags are kept on purpose: restarting must not turn a hinted level into a no-hint one.
 */
export function restartGame(game: GameState): void {
  game.cells.fill(EMPTY);
  game.revealed.clear();
  game.solved = false;
}

export function serializeGame(game: GameState): GameSave {
  return {
    mode: game.mode,
    puzzle: game.puzzle,
    cells: Array.from(game.cells).join(''),
    revealed: Array.from(game.revealed).sort((a, b) => a - b),
    usedLogicHint: game.usedLogicHint,
    usedReveal: game.usedReveal,
    usedVerify: game.usedVerify,
    level: game.level,
    palette: game.palette.slice(),
    elapsedMs: Math.max(0, Math.floor(game.elapsedMs)),
    date: game.mode === 'daily' ? game.date : null,
    // only a finished daily is ever kept; any other solved game is simply dropped
    solved: game.mode === 'daily' && game.solved,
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
export function hasProgress(game: GameState): boolean {
  for (let i = 0; i < game.cells.length; i++) if (game.cells[i] !== EMPTY) return true;
  return false;
}
