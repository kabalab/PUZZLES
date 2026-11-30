import { Stopwatch } from '../shared/timer';
import type { GameDef, HintInfo, PuzzleBase } from './def';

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
export class Session<P extends PuzzleBase, B> {
  readonly clock: Stopwatch;
  private undoStack: B[] = [];
  private redoStack: B[] = [];
  private strokeBase: B | null = null;
  private strokeChanged = false;
  /** Bumped by every board change, so a view can skip redraws that change nothing. */
  edits = 0;
  usedHelp: boolean;
  solved: boolean;
  hint: HintInfo | null = null;
  /** Cells given by Reveal a moment ago (for a short flash). */
  flash: number[] = [];

  constructor(
    readonly def: GameDef<P, B>,
    readonly puzzle: P,
    public board: B,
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

  static create<P extends PuzzleBase, B>(
    def: GameDef<P, B>,
    puzzle: P,
    meta: { mode: SessionMode; level: number; date: string | null },
  ): Session<P, B> {
    return new Session(def, puzzle, def.newBoard(puzzle), meta);
  }

  /** Rebuild a session from storage; null if anything in it does not hold up. */
  static restore<P extends PuzzleBase, B>(def: GameDef<P, B>, raw: unknown): Session<P, B> | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const s = raw as Partial<SavedSession>;
    if (s.mode !== 'level' && s.mode !== 'daily') return null;
    const puzzle = def.parsePuzzle(s.puzzle);
    if (!puzzle) return null;
    const board = def.parseBoard(puzzle, s.board);
    if (!board) return null;
    const level = typeof s.level === 'number' && Number.isInteger(s.level) && s.level >= 0 ? s.level : 0;
    const date = typeof s.date === 'string' ? s.date : null;
    const elapsedMs = typeof s.elapsedMs === 'number' && Number.isFinite(s.elapsedMs) && s.elapsedMs >= 0 ? s.elapsedMs : 0;
    const solved = s.solved === true && def.isSolved(puzzle, board);
    return new Session(def, puzzle, board, { mode: s.mode, level, date, usedHelp: s.usedHelp === true, elapsedMs, solved });
  }

  serialize(): SavedSession {
    return {
      puzzle: this.puzzle,
      board: this.board,
      mode: this.meta.mode,
      level: this.meta.level,
      date: this.meta.date,
      usedHelp: this.usedHelp,
      elapsedMs: Math.round(this.clock.elapsed()),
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
  setBoard(board: B): boolean {
    if (this.solved || this.def.boardsEqual(this.board, board)) return false;
    this.board = board;
    this.strokeChanged = true;
    this.edits++;
    this.hint = null;
    this.flash = [];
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
  commit(board: B): boolean {
    this.beginStroke();
    this.setBoard(board);
    return this.endStroke();
  }

  undo(): boolean {
    const previous = this.undoStack.pop();
    if (previous === undefined || this.solved) return false;
    this.redoStack.push(this.board);
    this.board = previous;
    this.edits++;
    this.hint = null;
    this.flash = [];
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (next === undefined || this.solved) return false;
    this.undoStack.push(this.board);
    this.board = next;
    this.edits++;
    this.hint = null;
    this.flash = [];
    return true;
  }

  /** Clear the board (help already used still counts). */
  restart(): void {
    if (this.solved) return;
    this.board = this.def.newBoard(this.puzzle);
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.strokeBase = null;
    this.hint = null;
    this.flash = [];
    this.edits++;
  }

  /** Mark the puzzle solved if the board is right. */
  checkSolved(): boolean {
    if (!this.solved && this.def.isSolved(this.puzzle, this.board)) {
      this.solved = true;
      this.hint = null;
      this.clock.pause();
    }
    return this.solved;
  }

  get hasProgress(): boolean {
    return this.def.hasProgress(this.puzzle, this.board);
  }

  conflicts(): number[] {
    return this.solved ? [] : this.def.conflicts(this.puzzle, this.board);
  }

  wrong(): number[] {
    return this.solved ? [] : this.def.wrongCells(this.puzzle, this.board);
  }
}
