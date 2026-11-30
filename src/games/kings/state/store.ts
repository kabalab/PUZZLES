/**
 * The app's single source of truth. Screens subscribe and re-render; actions mutate and persist.
 * Everything is injected (storage, puzzle source, colours) so the whole thing runs in tests.
 *
 * Two kinds of game share one "game in hand" slot:
 *   standard  numbered levels. Each difficulty keeps its own counter and statistics.
 *   custom    the difficulty and board size the player chose. No level number, no statistics.
 */
import { dailyKey, dailySeed, dateKey } from '../../../shared/daily';
import { Stopwatch } from '../../../shared/timer';
import { canonicalLayoutKey, hashKey } from '../engine/board';
import { cellName } from '../engine/explain';
import { logicalHint, type HintKind } from '../engine/hints';
import { chooseReveal } from '../engine/reveal';
import { DIFFICULTIES, MAX_SIZE, MIN_SIZE, type Difficulty, type Puzzle } from '../engine/types';
import { CancelledError } from '../worker/puzzleSource';
import {
  createGame,
  deserializeGame,
  EMPTY,
  hasProgress,
  isComplete,
  isMarkValue,
  isSolutionCell,
  kingsOf,
  KING,
  MARK,
  marksOf,
  placeRevealed,
  refreshAutoMarks,
  restartGame,
  serializeGame,
  tapCell,
  usedAnyHelp,
  type GameState,
} from './game';
import { hapticTap } from '../../../shared/ui/haptics';
import { BoardGesture, type CellState } from './gesture';
import { loadData, STORAGE_KEY, type KeyValueStore } from './storage';
import {
  defaultData,
  RECENT_LIMIT,
  type AppData,
  type CustomSettings,
  type DailyRecord,
  type DifficultyStats,
  type GameMode,
  type KingGlyph,
  type Theme,
} from './types';

export interface PuzzleProvider {
  request(difficulty: Difficulty, size?: number): Promise<Puzzle>;
  /** The one puzzle a seed gives (daily puzzles): the same everywhere, independent of the prefetch job. */
  requestSeeded(difficulty: Difficulty, seed: number): Promise<Puzzle>;
  prefetch(difficulty: Difficulty, size?: number): void;
  cancel(): void;
}

export interface StoreDeps {
  kv: KeyValueStore;
  source: PuzzleProvider;
  /** Choose a palette index for each region (see theme/palette.ts). */
  assignColors: (n: number, regions: readonly number[]) => number[];
  /** Display name of a palette colour, used in hint text. */
  regionName: (paletteIndex: number) => string;
}

export interface Notice {
  text: string;
  tone: 'info' | 'good' | 'warn';
}

export interface ActiveHint {
  kind: HintKind;
  text: string;
  /** Cells that cannot hold a king (or conflicting kings). */
  targets: number[];
  /** Whole units that explain it. */
  related: number[];
}

/** Short-lived, never persisted. */
export interface GameView {
  selected: number | null;
  hint: ActiveHint | null;
  notice: Notice | null;
  /** Set when the puzzle has just been solved. `level` is 0 for a custom game. */
  completion: { mode: GameMode; level: number; noHints: boolean; elapsedMs: number } | null;
  revealedFlash: number | null;
  lockedFlash: number | null;
  /** Bumped by every user action so the UI can replay one-off animations. */
  tick: number;
}

const freshView = (): GameView => ({
  selected: null,
  hint: null,
  notice: null,
  completion: null,
  revealedFlash: null,
  lockedFlash: null,
  tick: 0,
});

interface Target {
  difficulty: Difficulty;
  size: number | undefined;
}

export class Store {
  data: AppData;
  /** The level or custom game in hand (the "main" slot). */
  private main: GameState | null = null;
  /** The daily puzzle in hand, if one has been opened. It never replaces the main game. */
  private dailyGame: GameState | null = null;
  /** Which slot the player is looking at. */
  private active: 'main' | 'daily' = 'main';
  /** Time on the game being looked at. Runs only while the game screen is open and visible. */
  readonly clock = new Stopwatch();
  view: GameView = freshView();
  /** True while a puzzle is being generated for the player to start. */
  loading = false;

  private readonly listeners = new Set<() => void>();
  private saving: Promise<void> = Promise.resolve();
  private loadingPromise: Promise<void> | null = null;
  private loadingMode: GameMode | null = null;
  /** Bumped when everything is deleted, so a puzzle that was still being made is thrown away. */
  private epoch = 0;
  /** How many times the board has been edited (lets a drag skip redraws that change nothing). */
  private edits = 0;
  /** Taps, double taps and drags on the board. The rules are in gesture.ts. */
  private readonly gesture = new BoardGesture({
    stateOf: (cell) => this.cellState(cell),
    put: (cell, to) => this.putOnCell(cell, to),
    refused: (cell) => {
      this.view.lockedFlash = cell;
    },
    finish: (changed) => this.finishGesture(changed),
  });

  private constructor(
    private readonly deps: StoreDeps,
    data: AppData,
  ) {
    this.data = data;
  }

  /** The game on screen: the daily when one is open, otherwise the level or custom game. */
  get game(): GameState | null {
    return this.active === 'daily' ? this.dailyGame : this.main;
  }

  static async create(deps: StoreDeps): Promise<Store> {
    const data = await loadData(deps.kv);
    const store = new Store(deps, data);
    if (data.game) {
      store.main = deserializeGame(data.game);
      store.clock.reset(store.main.elapsedMs);
      // the home selection never disagrees with a standard puzzle in hand
      if (data.game.mode === 'standard') data.difficulty = data.game.puzzle.difficulty;
    }
    return store;
  }

  /**
   * Quietly prepare the next puzzle in the background so the first Play is instant. Separate
   * from create() so the puzzle source can be wired to the loaded history of recent layouts.
   */
  warmUp(): void {
    this.deps.source.prefetch(this.data.difficulty);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of Array.from(this.listeners)) fn();
  }

  /** Wait until everything queued for storage has been written. */
  flush(): Promise<void> {
    return this.saving;
  }

  private persist(): void {
    // the clock belongs to the game on screen
    const shown = this.game;
    if (shown) shown.elapsedMs = this.clock.elapsed();
    this.data.game = this.main && !this.main.solved ? serializeGame(this.main) : null;
    const daily = this.dailyGame;
    if (daily?.date) {
      const record = this.data.dailies[dailyKey(daily.date, daily.puzzle.difficulty)];
      if (record) {
        record.save = serializeGame(daily);
        if (record.status === 'playing') record.elapsedMs = daily.elapsedMs;
      }
    }
    const json = JSON.stringify(this.data);
    this.saving = this.saving
      .then(() => this.deps.kv.set(STORAGE_KEY, json))
      .catch(() => undefined);
  }

  /* ---------------------------------------------------------------- derived */

  get difficulty(): Difficulty {
    return this.data.difficulty;
  }

  /** The level number for a difficulty: how many are completed, plus one. */
  levelFor(difficulty: Difficulty): number {
    return this.data.stats[difficulty].completed + 1;
  }

  /** The level the player is on (or about to start) at the selected difficulty. */
  get level(): number {
    return this.levelFor(this.data.difficulty);
  }

  /** Counters for the selected difficulty. */
  get currentStats(): DifficultyStats {
    return this.data.stats[this.data.difficulty];
  }

  /** Is there an unfinished puzzle (of this kind, if given)? */
  hasGameInProgress(mode?: GameMode): boolean {
    const g = this.slotFor(mode);
    return !!g && !g.solved && (mode === undefined || g.mode === mode);
  }

  /** ...with player input on it, so that replacing it would lose something? */
  hasUnsavedProgress(mode?: GameMode): boolean {
    const g = this.slotFor(mode);
    return this.hasGameInProgress(mode) && hasProgress(g as GameState);
  }

  /** Which game a question about `mode` is about: the daily, the main game, or the one on screen. */
  private slotFor(mode?: GameMode): GameState | null {
    if (mode === undefined) return this.game;
    return mode === 'daily' ? this.dailyGame : this.main;
  }

  /** Look at the level or custom game in hand (after a daily was on screen). */
  showMain(): void {
    if (this.active === 'main') return;
    this.activate('main');
    this.emit();
  }

  /** Switch the screen to the other game slot, carrying the stopwatch over. */
  private activate(slot: 'main' | 'daily'): void {
    const leaving = this.game;
    if (leaving) leaving.elapsedMs = this.clock.elapsed();
    this.clock.pause();
    this.gesture.reset();
    this.active = slot;
    this.view = freshView();
    this.clock.reset(this.game?.elapsedMs ?? 0);
  }

  /* ---------------------------------------------------------------- the clock and daily puzzles */

  /** Start counting (the game screen is showing an unfinished puzzle). */
  resumeClock(): void {
    const g = this.game;
    if (g && !g.solved) this.clock.start();
  }

  /** Stop counting and save the time (the game screen was left or hidden). */
  pauseClock(): void {
    if (!this.clock.running) return;
    this.clock.pause();
    if (this.game && !this.game.solved) this.persist();
  }

  /** Save the running time without stopping (called every few seconds while playing). */
  checkpoint(): void {
    if (this.clock.running && this.game && !this.game.solved) this.persist();
  }

  /** Milliseconds spent on the game on screen. */
  elapsedMs(): number {
    return this.game ? this.clock.elapsed() : 0;
  }

  /** The record of a daily puzzle, if it has been opened. Defaults to today. */
  dailyRecord(difficulty: Difficulty, date: string = dateKey()): DailyRecord | null {
    return this.data.dailies[dailyKey(date, difficulty)] ?? null;
  }

  /** How many of the four dailies of `date` are finished. */
  dailiesDone(date: string = dateKey()): number {
    return DIFFICULTIES.filter((d) => this.dailyRecord(d, date)?.status === 'done').length;
  }

  private readonly dailyLoads = new Map<string, Promise<void>>();

  /**
   * Open the daily puzzle of a difficulty: resume it, look at it again if it is solved, or make it
   * from the day's seed. The same day, difficulty and generator always give the same puzzle.
   * The level or custom game in hand is left exactly as it was.
   */
  openDaily(difficulty: Difficulty, date: string = dateKey()): Promise<void> {
    const key = dailyKey(date, difficulty);
    const pending = this.dailyLoads.get(key);
    if (pending) return pending;
    const run = async (): Promise<void> => {
      const existing = this.data.dailies[key];
      if (existing?.save) {
        this.dailyGame = deserializeGame(existing.save);
        this.activate('daily');
        this.emit();
        return;
      }
      const epoch = this.epoch;
      this.loading = true;
      this.emit();
      try {
        const puzzle = await this.deps.source.requestSeeded(difficulty, dailySeed('kings', difficulty, date));
        if (epoch !== this.epoch) return;
        // another tap may have finished opening it while we waited
        const raced = this.data.dailies[key];
        if (raced?.save) {
          this.dailyGame = deserializeGame(raced.save);
        } else {
          const palette = this.deps.assignColors(puzzle.n, puzzle.regions);
          this.dailyGame = createGame(puzzle, 0, palette, 'daily', date);
          this.data.dailies[key] = { date, difficulty, variant: '', status: 'playing', elapsedMs: 0, noHints: true, save: null };
        }
        this.activate('daily');
        this.persist();
      } finally {
        this.loading = false;
        this.emit();
      }
    };
    const promise = run().finally(() => this.dailyLoads.delete(key));
    this.dailyLoads.set(key, promise);
    return promise;
  }

  regionNames(g: GameState): string[] {
    return Array.from({ length: g.puzzle.n }, (_, region) => this.deps.regionName(g.palette[region] as number));
  }

  /* ---------------------------------------------------------------- settings */

  setTheme(theme: Theme): void {
    if (this.data.settings.theme === theme) return;
    this.data.settings.theme = theme;
    this.persist();
    this.emit();
  }

  setHintEnabled(enabled: boolean): void {
    if (this.data.settings.hintEnabled === enabled) return;
    this.data.settings.hintEnabled = enabled;
    this.persist();
    this.emit();
  }

  setRevealEnabled(enabled: boolean): void {
    if (this.data.settings.revealEnabled === enabled) return;
    this.data.settings.revealEnabled = enabled;
    this.persist();
    this.emit();
  }

  setVerifyKings(enabled: boolean): void {
    if (this.data.settings.verifyKings === enabled) return;
    this.data.settings.verifyKings = enabled;
    this.persist();
    this.emit();
  }

  setAutoMark(enabled: boolean): void {
    if (this.data.settings.autoMark === enabled) return;
    this.data.settings.autoMark = enabled;
    this.persist();
    this.emit();
  }

  setGlyph(glyph: KingGlyph): void {
    if (this.data.settings.glyph === glyph) return;
    this.data.settings.glyph = glyph;
    this.persist();
    this.emit();
  }

  /**
   * Change the standard difficulty at any time. A standard puzzle in hand belongs to the old
   * difficulty, so it is dropped (callers confirm first when hasUnsavedProgress('standard')).
   * A custom puzzle is not affected. Statistics are never touched.
   */
  setDifficulty(difficulty: Difficulty): void {
    if (this.data.difficulty === difficulty) return;
    this.data.difficulty = difficulty;
    if (this.main && this.main.mode === 'standard') {
      this.main = null;
      if (this.active === 'main') {
        this.view = freshView();
        this.clock.reset(0);
      }
    }
    this.deps.source.cancel();
    this.deps.source.prefetch(difficulty);
    this.persist();
    this.emit();
  }

  /** Remember the custom-game choices (the size is kept within the supported range). */
  setCustom(patch: Partial<CustomSettings>): void {
    const next: CustomSettings = { ...this.data.custom, ...patch };
    next.size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(next.size)));
    if (next.difficulty === this.data.custom.difficulty && next.size === this.data.custom.size) return;
    this.data.custom = next;
    this.persist();
    this.emit();
  }

  /* ---------------------------------------------------------------- starting games */

  /** Resume the standard puzzle in progress, or start a new level at the selected difficulty. */
  async play(): Promise<void> {
    if (this.hasGameInProgress('standard')) {
      this.showMain();
      return;
    }
    await this.startLevel();
  }

  /** Begin a new numbered level at the selected difficulty (abandons any puzzle in hand). */
  startLevel(): Promise<void> {
    return this.startGame('standard');
  }

  /** Begin a custom puzzle with the remembered difficulty and size (abandons any puzzle in hand). */
  startCustom(): Promise<void> {
    return this.startGame('custom');
  }

  private target(mode: GameMode): Target {
    return mode === 'standard'
      ? { difficulty: this.data.difficulty, size: undefined }
      : { difficulty: this.data.custom.difficulty, size: this.data.custom.size };
  }

  private startGame(mode: GameMode): Promise<void> {
    if (this.loadingPromise) {
      if (this.loadingMode === mode) return this.loadingPromise;
      // the other kind of game is still being prepared: let it land, then start this one
      return this.loadingPromise.then(() => this.startGame(mode));
    }
    this.loading = true;
    this.loadingMode = mode;
    this.emit();
    const same = (a: Target, b: Target): boolean => a.difficulty === b.difficulty && a.size === b.size;
    const epoch = this.epoch;
    const run = async (): Promise<void> => {
      try {
        for (;;) {
          const wanted = this.target(mode);
          let puzzle: Puzzle;
          try {
            puzzle = await this.deps.source.request(wanted.difficulty, wanted.size);
          } catch (error) {
            if (error instanceof CancelledError) {
              if (epoch !== this.epoch) return; // everything was deleted meanwhile
              if (!same(wanted, this.target(mode))) continue; // the choice changed while waiting: ask again
              return;
            }
            throw error;
          }
          if (epoch !== this.epoch) return; // everything was deleted meanwhile: drop the puzzle
          if (!same(wanted, this.target(mode))) continue; // stale puzzle: discard it
          this.begin(puzzle, mode);
          return;
        }
      } finally {
        this.loading = false;
        this.loadingPromise = null;
        this.loadingMode = null;
        this.emit();
      }
    };
    this.loadingPromise = run();
    return this.loadingPromise;
  }

  /** Start a specific puzzle (used by tests and developer tools). */
  beginWith(puzzle: Puzzle, mode: GameMode = 'standard'): void {
    this.begin(puzzle, mode);
    this.emit();
  }

  private begin(puzzle: Puzzle, mode: GameMode): void {
    const key = hashKey(canonicalLayoutKey(puzzle.n, puzzle.regions));
    this.data.recent = [...this.data.recent.filter((h) => h !== key), key].slice(-RECENT_LIMIT);
    const palette = this.deps.assignColors(puzzle.n, puzzle.regions);
    const level = mode === 'standard' ? this.levelFor(puzzle.difficulty) : 0;
    this.main = createGame(puzzle, level, palette, mode);
    this.active = 'main';
    this.view = freshView();
    this.gesture.reset();
    this.clock.reset(0);
    this.persist();
    // quietly prepare the next puzzle of the same kind
    if (mode === 'standard') this.deps.source.prefetch(this.data.difficulty);
    else this.deps.source.prefetch(this.data.custom.difficulty, this.data.custom.size);
  }

  /* ---------------------------------------------------------------- playing */

  private bump(): void {
    this.view.tick++;
  }

  private cellState(cell: number): CellState {
    const g = this.game as GameState;
    if (g.revealed.has(cell)) return 'locked';
    const value = g.cells[cell] as number;
    return value === KING ? 'king' : isMarkValue(value) ? 'mark' : 'empty';
  }

  /**
   * After a king lands on `cell`: optionally warn if it is not in the unique solution, and
   * refresh Auto-X footprints. Reveal placements skip the warning (they are always correct).
   */
  private afterKingPlaced(cell: number, opts: { verify: boolean } = { verify: true }): void {
    const g = this.game as GameState;
    const s = this.data.settings;
    if (opts.verify && s.verifyKings && !isSolutionCell(g, cell)) {
      g.usedVerify = true;
      this.view.notice = { text: "That isn't where the king goes.", tone: 'warn' };
      this.view.lockedFlash = cell;
    }
    if (s.autoMark) refreshAutoMarks(g, true);
  }

  private putOnCell(cell: number, to: 'empty' | 'mark' | 'king'): void {
    const g = this.game as GameState;
    const prev = g.cells[cell] as number;
    const wasKing = prev === KING;
    g.cells[cell] = to === 'king' ? KING : to === 'mark' ? MARK : EMPTY;
    this.edits++;
    if (to === 'mark' || (to === 'empty' && isMarkValue(prev))) hapticTap();
    if (to === 'king') {
      this.afterKingPlaced(cell);
      if (isComplete(g)) this.complete(g);
    } else if (wasKing) {
      refreshAutoMarks(g, this.data.settings.autoMark);
    }
  }

  private finishGesture(changed: boolean): void {
    const g = this.game;
    if (changed && g && !g.solved) this.persist();
  }

  /**
   * A finger went down on a cell, at time `now` in milliseconds (the event's timestamp). What it
   * does depends on what follows: a tap, a second quick tap, or a drag. See BoardGesture.
   */
  touchDown(cell: number, now: number): void {
    const g = this.game;
    if (!g || g.solved || this.gesture.busy || !Number.isInteger(cell) || cell < 0 || cell >= g.cells.length) return;
    this.view.selected = cell;
    this.view.hint = null;
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = null;
    this.gesture.begin(cell, now);
    this.bump();
    this.emit();
  }

  /** The finger moved onto another cell (call for every cell it crosses). */
  touchDrag(cell: number): void {
    const g = this.game;
    if (!g || g.solved || !this.gesture.busy || !Number.isInteger(cell) || cell < 0 || cell >= g.cells.length) return;
    const before = this.edits;
    this.gesture.drag(cell);
    if (this.edits !== before) this.emit();
  }

  /** The finger lifted. */
  touchUp(): void {
    if (!this.gesture.busy) return;
    this.gesture.end();
    this.emit();
  }

  /** The touch was interrupted by the system: keep what it did so far. */
  touchCancel(): void {
    if (!this.gesture.busy) return;
    this.gesture.cancel();
    this.emit();
  }

  /**
   * Advance a cell through empty, X, king and back: the keyboard and assistive technology way
   * (a fingertip uses touchDown, which needs no cycling).
   */
  tap(cell: number): void {
    const g = this.game;
    if (!g || g.solved) return;
    const prev = g.cells[cell] as number;
    const outcome = tapCell(g, cell);
    this.view.selected = cell;
    this.view.hint = null;
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = outcome === 'locked' ? cell : null;
    this.bump();
    if (outcome === 'changed') {
      const next = g.cells[cell] as number;
      if (next === MARK || (next === EMPTY && isMarkValue(prev))) hapticTap();
      if (next === KING) {
        this.afterKingPlaced(cell);
        if (isComplete(g)) this.complete(g);
        else this.persist();
      } else {
        if (prev === KING) refreshAutoMarks(g, this.data.settings.autoMark);
        this.persist();
      }
    }
    this.emit();
  }

  /** Logical hint: explains a real deduction, never names a king. Counts as hint use. */
  useHint(): void {
    const g = this.game;
    if (!g || g.solved || !this.data.settings.hintEnabled) return;
    g.usedLogicHint = true;
    const hint = logicalHint(
      {
        n: g.puzzle.n,
        regions: g.puzzle.regions,
        solution: g.puzzle.solution,
        kings: kingsOf(g),
        marks: marksOf(g),
      },
      this.regionNames(g),
    );
    this.view.hint = { kind: hint.kind, text: hint.text, targets: hint.targets, related: hint.related };
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = null;
    this.bump();
    this.persist();
    this.emit();
  }

  /** Reveal one correct king and lock it. Counts as hint use. No-op when disabled in Settings. */
  useReveal(): void {
    const g = this.game;
    if (!g || g.solved || !this.data.settings.revealEnabled) return;
    const choice = chooseReveal({
      n: g.puzzle.n,
      regions: g.puzzle.regions,
      solution: g.puzzle.solution,
      kings: kingsOf(g),
    });
    if (!choice) return;
    placeRevealed(g, choice.cell, choice.remove);
    this.afterKingPlaced(choice.cell, { verify: false });
    this.view.selected = choice.cell;
    this.view.hint = null;
    this.view.revealedFlash = choice.cell;
    this.view.lockedFlash = null;
    this.view.notice =
      choice.remove.length > 0
        ? {
            text: `Took off your king at ${cellName(g.puzzle.n, choice.remove[0] as number)}${choice.remove.length > 1 ? ' and another' : ''}: it was in the way.`,
            tone: 'info',
          }
        : null;
    this.bump();
    if (isComplete(g)) this.complete(g);
    else this.persist();
    this.emit();
  }

  /** Clear the board. Hint-used flags are kept so a restart cannot erase them. */
  restart(): void {
    const g = this.game;
    if (!g) return;
    restartGame(g);
    this.gesture.reset();
    this.view = { ...freshView(), tick: this.view.tick + 1 };
    this.persist();
    this.emit();
  }

  dismissHint(): void {
    if (!this.view.hint && !this.view.notice) return;
    this.view.hint = null;
    this.view.notice = null;
    this.emit();
  }

  /**
   * Erase everything this app has saved on the device (statistics, levels, custom choices,
   * the puzzle in progress, settings) and go back to a fresh install. Resolves once the
   * stored copy is gone.
   */
  async deleteAllData(): Promise<void> {
    this.epoch++;
    this.deps.source.cancel();
    this.gesture.reset();
    this.main = null;
    this.dailyGame = null;
    this.active = 'main';
    this.clock.reset(0);
    this.view = freshView();
    this.data = defaultData();
    // after anything already queued, so a late save cannot bring the old data back
    this.saving = this.saving.then(() => this.deps.kv.remove(STORAGE_KEY)).catch(() => undefined);
    this.emit();
    this.deps.source.prefetch(this.data.difficulty);
    await this.saving;
  }

  private complete(g: GameState): void {
    if (g.solved) return;
    g.solved = true;
    this.clock.pause();
    g.elapsedMs = this.clock.elapsed();
    const noHints = !usedAnyHelp(g);
    if (g.mode === 'standard') {
      // each difficulty has its own counters; a custom puzzle has none
      const stats = this.data.stats[g.puzzle.difficulty];
      stats.completed += 1;
      if (noHints) stats.noHints += 1;
    } else if (g.mode === 'daily' && g.date) {
      // a daily has its own record: the time it took, and whether it needed help
      const record = this.data.dailies[dailyKey(g.date, g.puzzle.difficulty)];
      if (record) {
        record.status = 'done';
        record.elapsedMs = g.elapsedMs;
        record.noHints = noHints;
      }
    }
    this.view.completion = { mode: g.mode, level: g.level, noHints, elapsedMs: g.elapsedMs };
    this.view.hint = null;
    this.view.notice = null;
    this.persist();
  }
}
