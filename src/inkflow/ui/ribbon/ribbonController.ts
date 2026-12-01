/**
 * The ribbon: an endless column of linked 6 x 6 boards, one ribbon per kind of ink.
 *
 * A ribbon is saved as its seed and what the player did on each board. Board k is a pure
 * function of (seed, k) (see engine/ribbon.ts), so the whole ribbon can be rebuilt, and the
 * player can scroll back through everything they have solved.
 */
import type { BoardHost, Difficulty } from '../../../common/gameKit/gameDefinition';
import { Session } from '../../../common/gameKit/session';
import type { GameStore, PuzzleSource } from '../../../common/gameKit/gameStore';
import { randomSeed } from '../../../common/utils/random';
import { addDrawing, defaultExtra, type Drawing, type InkExtra, type RibbonSave, type RibbonStats } from '../../saveData';
import { inkflowDefinition, parseInkBoard } from '../../gameDefinition';
import { PUZZLE_FORMAT, type InkBoard, type InkPuzzle } from '../../engine/types';

export type InkKind = 'one' | 'two';

export class RibbonController {
  private readonly puzzleCache = new Map<string, Promise<InkPuzzle>>();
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
    private readonly store: GameStore<InkPuzzle, InkBoard>,
    private readonly source: PuzzleSource<InkPuzzle>,
  ) {
    store.onPause(() => this.pause());
  }

  private get extra(): InkExtra {
    const saved = this.store.data.extra as Partial<InkExtra>;
    if (!saved.ribbons) Object.assign(this.store.data.extra, defaultExtra());
    return this.store.data.extra as InkExtra;
  }

  save(kind: InkKind): RibbonSave | undefined {
    return this.extra.ribbons[kind];
  }

  has(kind: InkKind): boolean {
    return !!this.save(kind);
  }

  /** Totals over every ribbon of this kind of ink. */
  stats(kind: InkKind): RibbonStats {
    return this.extra.ribbonStats[kind];
  }

  /** The drawing of the ribbon board solved most recently with this kind of ink. */
  lastDrawing(kind: InkKind): Drawing | null {
    const inks = kind === 'two' ? 2 : 1;
    return this.extra.gallery.find((drawing) => drawing.kind === 'ribbon' && drawing.inks === inks) ?? null;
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
    this.puzzleCache.clear();
    this.extra.ribbons[kind] = { v: PUZZLE_FORMAT, seed: randomSeed(), difficulty, current: 0, boards: {}, startedAt: Date.now() };
    this.store.save();
    this.store.notifyListeners();
  }

  /** Throw the ribbon away. */
  discard(kind: InkKind): void {
    this.epoch++;
    this.pause();
    delete this.extra.ribbons[kind];
    this.session = null;
    this.sessionKey = '';
    this.puzzleCache.clear();
    this.store.save();
    this.store.notifyListeners();
  }

  /** The puzzle of board `index`: made on demand from the seed. */
  puzzle(kind: InkKind, index: number): Promise<InkPuzzle> {
    const ribbon = this.save(kind);
    if (!ribbon) return Promise.reject(new Error('no ribbon'));
    const key = `${kind}:${ribbon.seed}:${index}`;
    let job = this.puzzleCache.get(key);
    if (!job) {
      job = this.source.request(ribbon.difficulty, ribbon.seed, `${kind}#${index}`);
      this.puzzleCache.set(key, job);
      job.catch(() => this.puzzleCache.delete(key));
      // keep the cache small: a ribbon can be thousands of boards long
      if (this.puzzleCache.size > 24) {
        const oldest = this.puzzleCache.keys().next().value;
        if (oldest !== undefined && oldest !== key) this.puzzleCache.delete(oldest);
      }
    }
    return job;
  }

  /** Make sure the board being played is loaded. */
  async open(kind: InkKind): Promise<void> {
    const ribbon = this.save(kind);
    if (!ribbon) return;
    const key = `${kind}:${ribbon.seed}:${ribbon.current}`;
    if (this.session && this.sessionKey === key) return;
    const epoch = this.epoch;
    this.loading = true;
    this.failed = false;
    this.store.notifyListeners();
    try {
      const puzzle = await this.puzzle(kind, ribbon.current);
      if (epoch !== this.epoch || this.save(kind)?.current !== ribbon.current) return;
      const saved = ribbon.boards[String(ribbon.current)];
      const session = Session.create(inkflowDefinition, puzzle, { mode: 'level', level: ribbon.current + 1, date: null });
      if (saved) {
        const board = parseInkBoard(puzzle, { cells: saved.cells });
        if (board) session.board = board;
        session.usedHelp = saved.usedHelp;
        session.clock.reset(saved.elapsedMs);
      }
      session.refreshAutoMarks(this.store.autoMarksOn());
      this.session = session;
      this.sessionKey = key;
    } catch {
      if (epoch === this.epoch) this.failed = true;
    } finally {
      this.loading = false;
      this.store.notifyListeners();
    }
  }

  /** The board being played, when it is loaded. */
  active(kind: InkKind): Session<InkPuzzle, InkBoard> | null {
    const ribbon = this.save(kind);
    if (!ribbon || !this.session) return null;
    return this.sessionKey === `${kind}:${ribbon.seed}:${ribbon.current}` ? this.session : null;
  }

  /** Write the clock of the board in play to the save. */
  checkpoint(kind: InkKind): void {
    const session = this.active(kind);
    const ribbon = this.save(kind);
    if (session && ribbon && !session.solved) {
      this.record(ribbon, session);
      this.store.save();
    }
  }

  resume(): void {
    if (this.session && !this.session.solved) this.session.clock.start();
  }

  pause(): void {
    const session = this.session;
    if (!session || !session.clock.running) return;
    session.clock.pause();
    const kind: InkKind = this.sessionKey.startsWith('two') ? 'two' : 'one';
    const ribbon = this.save(kind);
    if (ribbon && !session.solved) {
      this.record(ribbon, session);
      this.store.save();
    }
  }

  /** Time on every board of this ribbon so far. */
  totalMs(kind: InkKind): number {
    const ribbon = this.save(kind);
    if (!ribbon) return 0;
    let total = 0;
    for (const [key, saved] of Object.entries(ribbon.boards)) {
      if (Number(key) === ribbon.current && this.active(kind)) continue;
      total += saved.elapsedMs;
    }
    return total + (this.active(kind)?.clock.elapsedMs() ?? 0);
  }

  /** What the board view may do to the board being played. */
  host(kind: InkKind): BoardHost<InkPuzzle, InkBoard> {
    const session = (): Session<InkPuzzle, InkBoard> => this.active(kind) as Session<InkPuzzle, InkBoard>;
    return {
      puzzle: () => session().puzzle,
      board: () => session().board,
      commit: (board) => {
        const played = session();
        if (played.commit(board)) this.changed(kind);
      },
      beginStroke: () => session().beginStroke(),
      setBoard: (board) => {
        if (session().setBoard(board)) this.store.notifyListeners();
      },
      endStroke: () => {
        if (session().endStroke()) this.changed(kind);
      },
      setting: (key, fallback) => (key === 'assist' ? (this.store.settings.autoAssist as typeof fallback) : this.store.setting(key, fallback)),
      notice: (text) => this.store.showNotice(text),
    };
  }

  /** Redraw Auto-X on the board in play (after the setting was switched). */
  refreshAutoMarks(kind: InkKind): void {
    const session = this.active(kind);
    if (session?.refreshAutoMarks(this.store.autoMarksOn())) this.changed(kind);
  }

  private changed(kind: InkKind): void {
    const session = this.active(kind);
    const ribbon = this.save(kind);
    if (!session || !ribbon) return;
    session.refreshAutoMarks(this.store.autoMarksOn());
    if (this.store.settings.warnWrong && session.wrongCells().length > 0) session.usedHelp = true;
    if (session.checkSolved()) this.solved(kind, session, ribbon);
    else this.record(ribbon, session);
    this.store.save();
    this.store.notifyListeners();
  }

  private record(ribbon: RibbonSave, session: Session<InkPuzzle, InkBoard>): void {
    ribbon.boards[String(ribbon.current)] = { cells: session.board.cells.slice(), solved: session.solved, usedHelp: session.usedHelp, elapsedMs: Math.round(session.clock.elapsedMs()) };
  }

  /* the buttons under the board */

  undo(kind: InkKind): void {
    if (this.active(kind)?.undo()) this.changed(kind);
  }

  redo(kind: InkKind): void {
    if (this.active(kind)?.redo()) this.changed(kind);
  }

  restart(kind: InkKind): void {
    const session = this.active(kind);
    if (!session || session.solved) return;
    session.restart();
    this.changed(kind);
  }

  hint(kind: InkKind): void {
    const session = this.active(kind);
    if (!session || session.solved) return;
    const hint = inkflowDefinition.hint(session.puzzle, session.board);
    this.store.viewState.actionCount++;
    if (!hint) {
      this.store.showNotice('There is nothing to suggest right now.');
      return;
    }
    session.usedHelp = true;
    session.hint = hint;
    this.store.viewState.notice = null;
    this.changed(kind);
  }

  reveal(kind: InkKind): void {
    const session = this.active(kind);
    if (!session || session.solved) return;
    const step = inkflowDefinition.reveal(session.puzzle, session.board);
    this.store.viewState.actionCount++;
    if (!step) {
      this.store.showNotice('Nothing left to reveal.');
      return;
    }
    session.usedHelp = true;
    session.commit(step.board);
    session.revealedCells = step.cells;
    this.store.viewState.notice = null;
    this.changed(kind);
  }

  dismissHint(kind: InkKind): void {
    const session = this.active(kind);
    if (session) session.hint = null;
    this.store.viewState.notice = null;
    this.store.viewState.actionCount++;
    this.store.notifyListeners();
  }

  private solved(kind: InkKind, session: Session<InkPuzzle, InkBoard>, ribbon: RibbonSave): void {
    this.record(ribbon, session);
    const index = ribbon.current;
    const stats = this.extra.ribbonStats[kind];
    stats.boards++;
    if (!session.usedHelp) stats.noHints++;
    stats.longest = Math.max(stats.longest, index + 1);
    addDrawing(this.extra, {
      n: session.puzzle.n,
      inks: session.puzzle.inks,
      cells: session.puzzle.solution.slice(),
      difficulty: ribbon.difficulty,
      kind: 'ribbon',
      elapsedMs: Math.round(session.clock.elapsedMs()),
      at: Date.now(),
    });
    ribbon.current = index + 1;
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
    const ribbon = this.save(kind);
    return !!ribbon && index < ribbon.current;
  }
}
