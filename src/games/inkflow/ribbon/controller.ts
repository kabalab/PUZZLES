/**
 * The ribbon: an endless column of linked 6 x 6 boards, one ribbon per kind of ink.
 *
 * A ribbon is saved as its seed and what the player did on each board. Board k is a pure
 * function of (seed, k) (see engine/ribbon.ts), so the whole ribbon can be rebuilt, and the
 * player can scroll back through everything they have solved.
 */
import type { BoardHost, Difficulty } from '../../../kit/def';
import { Session } from '../../../kit/session';
import type { KitStore, PuzzleSource } from '../../../kit/store';
import { randomSeed } from '../../../shared/rng';
import { addDrawing, defaultExtra, type InkExtra, type RibbonSave } from '../extra';
import { inkflowDef, newInkBoard, parseInkBoard } from '../game';
import { isInk, type InkBoard, type InkPuzzle } from '../engine/types';

export type InkKind = 'one' | 'two';

export class RibbonController {
  private readonly cache = new Map<string, Promise<InkPuzzle>>();
  private session: Session<InkPuzzle, InkBoard> | null = null;
  private sessionKey = '';
  /** True while the next board is being made. */
  loading = false;
  /** Set when the next board could not be made; cleared by the next try. */
  failed = false;
  /** Set to the index of a board just solved (the screen uses it for a short celebration). */
  justSolved: number | null = null;
  private epoch = 0;

  constructor(
    private readonly store: KitStore<InkPuzzle, InkBoard>,
    private readonly source: PuzzleSource<InkPuzzle>,
  ) {
    store.onPause(() => this.pause());
  }

  private get extra(): InkExtra {
    const e = this.store.data.extra as Partial<InkExtra>;
    if (!e.ribbons) Object.assign(this.store.data.extra, defaultExtra());
    return this.store.data.extra as InkExtra;
  }

  save(kind: InkKind): RibbonSave | undefined {
    return this.extra.ribbons[kind];
  }

  has(kind: InkKind): boolean {
    return !!this.save(kind);
  }

  /** Boards solved in the ribbon of this kind (the one being played). */
  solvedCount(kind: InkKind): number {
    return this.save(kind)?.current ?? 0;
  }

  /** Start a new ribbon (replacing the one of this kind). */
  start(kind: InkKind, difficulty: Difficulty): void {
    this.epoch++;
    this.pause();
    this.session = null;
    this.sessionKey = '';
    this.cache.clear();
    this.extra.ribbons[kind] = { seed: randomSeed(), difficulty, current: 0, boards: {}, startedAt: Date.now() };
    this.store.save();
    this.store.emit();
  }

  /** Throw the ribbon away. */
  discard(kind: InkKind): void {
    this.epoch++;
    this.pause();
    delete this.extra.ribbons[kind];
    this.session = null;
    this.sessionKey = '';
    this.cache.clear();
    this.store.save();
    this.store.emit();
  }

  /** The puzzle of board `index`: made on demand from the seed. */
  puzzle(kind: InkKind, index: number): Promise<InkPuzzle> {
    const r = this.save(kind);
    if (!r) return Promise.reject(new Error('no ribbon'));
    const key = `${kind}:${r.seed}:${index}`;
    let job = this.cache.get(key);
    if (!job) {
      job = this.source.request(r.difficulty, r.seed, `${kind}#${index}`);
      this.cache.set(key, job);
      job.catch(() => this.cache.delete(key));
      // keep the cache small: a ribbon can be thousands of boards long
      if (this.cache.size > 24) {
        const oldest = this.cache.keys().next().value;
        if (oldest !== undefined && oldest !== key) this.cache.delete(oldest);
      }
    }
    return job;
  }

  /** Make sure the board being played is loaded. */
  async open(kind: InkKind): Promise<void> {
    const r = this.save(kind);
    if (!r) return;
    const key = `${kind}:${r.seed}:${r.current}`;
    if (this.session && this.sessionKey === key) return;
    const epoch = this.epoch;
    this.loading = true;
    this.failed = false;
    this.store.emit();
    try {
      const puzzle = await this.puzzle(kind, r.current);
      if (epoch !== this.epoch || this.save(kind)?.current !== r.current) return;
      const saved = r.boards[String(r.current)];
      const session = Session.create(inkflowDef, puzzle, { mode: 'level', level: r.current + 1, date: null });
      if (saved) {
        const board = parseInkBoard(puzzle, { cells: saved.cells });
        if (board) session.board = board;
        session.usedHelp = saved.usedHelp;
        session.clock.reset(saved.elapsedMs);
      }
      this.session = session;
      this.sessionKey = key;
    } catch {
      if (epoch === this.epoch) this.failed = true;
    } finally {
      this.loading = false;
      this.store.emit();
    }
  }

  /** The board being played, when it is loaded. */
  active(kind: InkKind): Session<InkPuzzle, InkBoard> | null {
    const r = this.save(kind);
    if (!r || !this.session) return null;
    return this.sessionKey === `${kind}:${r.seed}:${r.current}` ? this.session : null;
  }

  /** Write the clock of the board in play to the save. */
  checkpoint(kind: InkKind): void {
    const s = this.active(kind);
    const r = this.save(kind);
    if (s && r && !s.solved) {
      this.record(r, s);
      this.store.save();
    }
  }

  resume(): void {
    if (this.session && !this.session.solved) this.session.clock.start();
  }

  pause(): void {
    const s = this.session;
    if (!s || !s.clock.running) return;
    s.clock.pause();
    const kind: InkKind = this.sessionKey.startsWith('two') ? 'two' : 'one';
    const r = this.save(kind);
    if (r && !s.solved) {
      this.record(r, s);
      this.store.save();
    }
  }

  /** Time on every board of this ribbon so far. */
  totalMs(kind: InkKind): number {
    const r = this.save(kind);
    if (!r) return 0;
    let total = 0;
    for (const [key, b] of Object.entries(r.boards)) {
      if (Number(key) === r.current && this.active(kind)) continue;
      total += b.elapsedMs;
    }
    return total + (this.active(kind)?.clock.elapsed() ?? 0);
  }

  /** What the board view may do to the board being played. */
  host(kind: InkKind): BoardHost<InkPuzzle, InkBoard> {
    const session = (): Session<InkPuzzle, InkBoard> => this.active(kind) as Session<InkPuzzle, InkBoard>;
    return {
      puzzle: () => session().puzzle,
      board: () => session().board,
      commit: (board) => {
        const s = session();
        if (s.commit(board)) this.changed(kind);
      },
      beginStroke: () => session().beginStroke(),
      setBoard: (board) => {
        if (session().setBoard(board)) this.store.emit();
      },
      endStroke: () => {
        if (session().endStroke()) this.changed(kind);
      },
      setting: (key, fallback) => (key === 'assist' ? (this.store.settings.autoAssist as typeof fallback) : this.store.setting(key, fallback)),
      notice: (text) => this.store.notify(text),
    };
  }

  private changed(kind: InkKind): void {
    const s = this.active(kind);
    const r = this.save(kind);
    if (!s || !r) return;
    if (this.store.settings.warnWrong && s.wrong().length > 0) s.usedHelp = true;
    if (s.checkSolved()) this.solved(kind, s, r);
    else this.record(r, s);
    this.store.save();
    this.store.emit();
  }

  private record(r: RibbonSave, s: Session<InkPuzzle, InkBoard>): void {
    r.boards[String(r.current)] = { cells: s.board.cells.slice(), solved: s.solved, usedHelp: s.usedHelp, elapsedMs: Math.round(s.clock.elapsed()) };
  }

  /* the buttons under the board */

  undo(kind: InkKind): void {
    if (this.active(kind)?.undo()) this.changed(kind);
  }

  redo(kind: InkKind): void {
    if (this.active(kind)?.redo()) this.changed(kind);
  }

  restart(kind: InkKind): void {
    const s = this.active(kind);
    if (!s || s.solved) return;
    s.restart();
    this.changed(kind);
  }

  hint(kind: InkKind): void {
    const s = this.active(kind);
    if (!s || s.solved) return;
    const hint = inkflowDef.hint(s.puzzle, s.board);
    this.store.view.tick++;
    if (!hint) {
      this.store.notify('There is nothing to suggest right now.');
      return;
    }
    s.usedHelp = true;
    s.hint = hint;
    this.store.view.notice = null;
    this.changed(kind);
  }

  reveal(kind: InkKind): void {
    const s = this.active(kind);
    if (!s || s.solved) return;
    const step = inkflowDef.reveal(s.puzzle, s.board);
    this.store.view.tick++;
    if (!step) {
      this.store.notify('Nothing left to reveal.');
      return;
    }
    s.usedHelp = true;
    s.commit(step.board);
    s.flash = step.cells;
    this.store.view.notice = null;
    this.changed(kind);
  }

  dismissHint(kind: InkKind): void {
    const s = this.active(kind);
    if (s) s.hint = null;
    this.store.view.notice = null;
    this.store.view.tick++;
    this.store.emit();
  }

  private solved(kind: InkKind, s: Session<InkPuzzle, InkBoard>, r: RibbonSave): void {
    this.record(r, s);
    const index = r.current;
    const stats = this.extra.ribbonStats[kind];
    stats.boards++;
    if (!s.usedHelp) stats.noHints++;
    stats.longest = Math.max(stats.longest, index + 1);
    addDrawing(this.extra, {
      n: s.puzzle.n,
      inks: s.puzzle.inks,
      cells: s.puzzle.solution.slice(),
      difficulty: r.difficulty,
      kind: 'ribbon',
      elapsedMs: Math.round(s.clock.elapsed()),
      at: Date.now(),
    });
    r.current = index + 1;
    this.justSolved = index;
    this.session = null;
    this.sessionKey = '';
    // the next board is made straight away, so it is there when the player looks
    void this.open(kind);
  }

  /** The cells of a solved board, as the player left them (for drawing it again). */
  boardCells(kind: InkKind, index: number): number[] | null {
    return this.save(kind)?.boards[String(index)]?.cells ?? null;
  }

  isSolved(kind: InkKind, index: number): boolean {
    const r = this.save(kind);
    return !!r && index < r.current;
  }

  /** A fresh empty board (for placeholders). */
  emptyBoard(p: InkPuzzle): InkBoard {
    return newInkBoard(p);
  }

  /** Inked cells only (the picture of a finished board). */
  static picture(cells: number[]): number[] {
    return cells.map((v) => (isInk(v) ? v : 0));
  }
}
