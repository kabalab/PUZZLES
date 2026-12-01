import { Stopwatch } from '../utils/stopwatch';
import type { GameDefinition, HintInfo, PuzzleBase } from './gameDefinition';

export type SessionMode = 'level' | 'daily';

/** A session as stored: the puzzle, the board and the little that goes with them. */
export interface SavedSession {
  puzzle: unknown;
  board: unknown;
  mode: SessionMode;
  level: number;
  date: string | null;
  usedHelp: boolean;
  elapsedMs: number;
  solved: boolean;
}

const HISTORY_LIMIT = 400;

/**
 * One puzzle in play: the board, its undo and redo history, whether help was used and a
 * stopwatch. It knows nothing about storage or statistics, so the same class serves a
 * numbered level, a daily puzzle and a board of a ribbon.
 */
export class Session<TPuzzle extends PuzzleBase, TBoard> {
  readonly clock: Stopwatch;
  private undoStack: TBoard[] = [];
  private redoStack: TBoard[] = [];
  private strokeBase: TBoard | null = null;
  private strokeChanged = false;
  /** Bumped by every board change, so a view can skip redraws that change nothing. */
  editCount = 0;
  usedHelp: boolean;
  solved: boolean;
  hint: HintInfo | null = null;
  /** Cells given by Reveal a moment ago (for a short flash). */
  revealedCells: number[] = [];

  constructor(
    readonly definition: GameDefinition<TPuzzle, TBoard>,
    readonly puzzle: TPuzzle,
    public board: TBoard,
    readonly meta: { mode: SessionMode; level: number; date: string | null; usedHelp?: boolean; elapsedMs?: number; solved?: boolean },
  ) {
    this.clock = new Stopwatch(meta.elapsedMs ?? 0);
    this.usedHelp = meta.usedHelp ?? false;
    this.solved = meta.solved ?? false;
  }

  get mode(): SessionMode {
    return this.meta.mode;
  }
  get level(): number {
    return this.meta.level;
  }
  get date(): string | null {
    return this.meta.date;
  }
  get canUndo(): boolean {
    return this.undoStack.length > 0 && !this.solved;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0 && !this.solved;
  }

  static create<TPuzzle extends PuzzleBase, TBoard>(
    definition: GameDefinition<TPuzzle, TBoard>,
    puzzle: TPuzzle,
    meta: { mode: SessionMode; level: number; date: string | null },
  ): Session<TPuzzle, TBoard> {
    return new Session(definition, puzzle, definition.newBoard(puzzle), meta);
  }

  /** Rebuild a session from storage; null if anything in it does not hold up. */
  static restore<TPuzzle extends PuzzleBase, TBoard>(definition: GameDefinition<TPuzzle, TBoard>, raw: unknown): Session<TPuzzle, TBoard> | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const saved = raw as Partial<SavedSession>;
    if (saved.mode !== 'level' && saved.mode !== 'daily') return null;
    const puzzle = definition.parsePuzzle(saved.puzzle);
    if (!puzzle) return null;
    const board = definition.parseBoard(puzzle, saved.board);
    if (!board) return null;
    const level = typeof saved.level === 'number' && Number.isInteger(saved.level) && saved.level >= 0 ? saved.level : 0;
    const date = typeof saved.date === 'string' ? saved.date : null;
    const elapsedMs = typeof saved.elapsedMs === 'number' && Number.isFinite(saved.elapsedMs) && saved.elapsedMs >= 0 ? saved.elapsedMs : 0;
    const solved = saved.solved === true && definition.isSolved(puzzle, board);
    return new Session(definition, puzzle, board, { mode: saved.mode, level, date, usedHelp: saved.usedHelp === true, elapsedMs, solved });
  }

  serialize(): SavedSession {
    return {
      puzzle: this.puzzle,
      board: this.board,
      mode: this.meta.mode,
      level: this.meta.level,
      date: this.meta.date,
      usedHelp: this.usedHelp,
      elapsedMs: Math.round(this.clock.elapsedMs()),
      solved: this.solved,
    };
  }

  /* --------------------------------------------------------------- editing */

  beginStroke(): void {
    if (this.solved) return;
    this.strokeBase = this.board;
    this.strokeChanged = false;
  }

  /** Show a new board without making it a step of its own (see endStroke). Returns whether it differs. */
  setBoard(board: TBoard): boolean {
    if (this.solved || this.definition.boardsEqual(this.board, board)) return false;
    this.board = board;
    this.strokeChanged = true;
    this.editCount++;
    this.hint = null;
    this.revealedCells = [];
    return true;
  }

  /** Close a stroke. Returns true when it changed the board (one step of history). */
  endStroke(): boolean {
    const base = this.strokeBase;
    this.strokeBase = null;
    if (base === null || !this.strokeChanged) return false;
    this.strokeChanged = false;
    this.undoStack.push(base);
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack.length = 0;
    return true;
  }

  /** One undoable step. */
  commit(board: TBoard): boolean {
    this.beginStroke();
    this.setBoard(board);
    return this.endStroke();
  }

  undo(): boolean {
    const previous = this.undoStack.pop();
    if (previous === undefined || this.solved) return false;
    this.redoStack.push(this.board);
    this.board = previous;
    this.editCount++;
    this.hint = null;
    this.revealedCells = [];
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (next === undefined || this.solved) return false;
    this.undoStack.push(this.board);
    this.board = next;
    this.editCount++;
    this.hint = null;
    this.revealedCells = [];
    return true;
  }

  /** Redraw the game's automatic marks in place (not a step of history). Returns whether anything changed. */
  refreshAutoMarks(enabled: boolean): boolean {
    const autoMarks = this.definition.autoMarks;
    if (!autoMarks || this.solved) return false;
    const next = autoMarks.apply(this.puzzle, this.board, enabled);
    if (this.definition.boardsEqual(this.board, next)) return false;
    this.board = next;
    this.editCount++;
    return true;
  }

  /** Clear the board (help already used still counts). */
  restart(): void {
    if (this.solved) return;
    this.board = this.definition.newBoard(this.puzzle);
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.strokeBase = null;
    this.hint = null;
    this.revealedCells = [];
    this.editCount++;
  }

  /** Mark the puzzle solved if the board is right. */
  checkSolved(): boolean {
    if (!this.solved && this.definition.isSolved(this.puzzle, this.board)) {
      this.solved = true;
      this.hint = null;
      this.clock.pause();
    }
    return this.solved;
  }

  get hasProgress(): boolean {
    return this.definition.hasProgress(this.puzzle, this.board);
  }

  conflicts(): number[] {
    return this.solved ? [] : this.definition.conflicts(this.puzzle, this.board);
  }

  wrongCells(): number[] {
    return this.solved ? [] : this.definition.wrongCells(this.puzzle, this.board);
  }
}
