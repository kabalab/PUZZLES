/**
 * The app's single source of truth. Screens subscribe and re-render; actions mutate and persist.
 * Everything is injected (storage, puzzle source, colours) so the whole thing runs in tests.
 *
 * Two kinds of game share one "game in hand" slot:
 *   standard  numbered levels. Each difficulty keeps its own counter and statistics.
 *   custom    the difficulty and board size the player chose. No level number, no statistics.
 */
import { dailyKey, dailySeed, dateKey } from '../../common/utils/daily';
import { Stopwatch } from '../../common/utils/stopwatch';
import { liveStreak, recordFullDay } from '../../common/utils/streak';
import { canonicalLayoutKey, hashKey } from '../engine/board';
import { cellName } from '../engine/explain';
import { logicalHint } from '../engine/hints';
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
} from './gameState';
import { hapticTap } from '../../common/ui/haptics';
import { freshView, type GameView } from './gameView';
import { BoardGesture, type CellState } from './gesture';
import { loadData, STORAGE_KEY, type KeyValueStore } from './saveData';
import {
  defaultData,
  RECENT_LIMIT,
  type AppData,
  type CustomSettings,
  type DailyRecord,
  type DifficultyStats,
  type GameMode,
  type KingGlyph,
  type Settings,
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
  storage: KeyValueStore;
  source: PuzzleProvider;
  /** Choose a palette index for each region (see ui/palette.ts). */
  assignColors: (size: number, regions: readonly number[]) => number[];
  /** Display name of a palette colour, used in hint text. */
  regionName: (paletteIndex: number) => string;
}

/** What a new game should be: the difficulty and, for custom games, the board size. */
interface Target {
  difficulty: Difficulty;
  size: number | undefined;
}

/** One undoable board state (cells + which kings Reveal locked). */
interface BoardSnapshot {
  cells: Uint8Array;
  revealed: number[];
}

const HISTORY_LIMIT = 400;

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
  /** The game screen is showing, so a puzzle put in hand starts its stopwatch at once. */
  private clockWanted = false;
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
  private undoStack: BoardSnapshot[] = [];
  private redoStack: BoardSnapshot[] = [];
  /** Board before the current finger stroke; pushed to undo when the stroke changes something. */
  private strokeBase: BoardSnapshot | null = null;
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
    const data = await loadData(deps.storage);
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

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of Array.from(this.listeners)) listener();
  }

  /** Wait until everything queued for storage has been written. */
  flush(): Promise<void> {
    return this.saving;
  }

  private persist(): void {
    // the clock belongs to the game on screen
    const shown = this.game;
    if (shown) shown.elapsedMs = this.clock.elapsedMs();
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
      .then(() => this.deps.storage.set(STORAGE_KEY, json))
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
    const game = this.slotFor(mode);
    return !!game && !game.solved && (mode === undefined || game.mode === mode);
  }

  /** ...with player input on it, so that replacing it would lose something? */
  hasUnsavedProgress(mode?: GameMode): boolean {
    const game = this.slotFor(mode);
    return this.hasGameInProgress(mode) && hasProgress(game as GameState);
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
    if (leaving) leaving.elapsedMs = this.clock.elapsedMs();
    this.clock.pause();
    this.gesture.reset();
    this.clearHistory();
    this.active = slot;
    this.view = freshView();
    this.clock.reset(this.game?.elapsedMs ?? 0);
    if (this.clockWanted) this.resumeClock();
  }

  /* ---------------------------------------------------------------- the clock and daily puzzles */

  /** Start counting (the game screen is showing an unfinished puzzle). */
  resumeClock(): void {
    this.clockWanted = true;
    const game = this.game;
    if (game && !game.solved) this.clock.start();
  }

  /** Stop counting and save the time (the game screen was left or hidden). */
  pauseClock(): void {
    this.clockWanted = false;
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
    return this.game ? this.clock.elapsedMs() : 0;
  }

  /** The record of a daily puzzle, if it has been opened. Defaults to today. */
  dailyRecord(difficulty: Difficulty, date: string = dateKey()): DailyRecord | null {
    return this.data.dailies[dailyKey(date, difficulty)] ?? null;
  }

  /** Days in a row (up to today or yesterday) with all four dailies solved. */
  streak(): number {
    return liveStreak(this.data.streak);
  }

  /** Remember that the tutorial was opened, so it does not open by itself again. */
  markTutorialSeen(): void {
    if (this.data.tutorialSeen) return;
    this.data.tutorialSeen = true;
    this.persist();
  }

  /** How many of the four dailies of `date` are finished. */
  dailiesDone(date: string = dateKey()): number {
    return DIFFICULTIES.filter((difficulty) => this.dailyRecord(difficulty, date)?.status === 'done').length;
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

  regionNames(game: GameState): string[] {
    return Array.from({ length: game.puzzle.n }, (_, region) => this.deps.regionName(game.palette[region] as number));
  }

  /* ---------------------------------------------------------------- settings */

  private updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (this.data.settings[key] === value) return;
    this.data.settings[key] = value;
    this.persist();
    this.emit();
  }

  setTheme(theme: Theme): void {
    this.updateSetting('theme', theme);
  }

  setHintEnabled(enabled: boolean): void {
    this.updateSetting('hintEnabled', enabled);
  }

  setRevealEnabled(enabled: boolean): void {
    this.updateSetting('revealEnabled', enabled);
  }

  setVerifyKings(enabled: boolean): void {
    this.updateSetting('verifyKings', enabled);
  }

  setAutoMark(enabled: boolean): void {
    this.updateSetting('autoMark', enabled);
  }

  setGlyph(glyph: KingGlyph): void {
    this.updateSetting('glyph', glyph);
  }

  setDancingCat(enabled: boolean): void {
    this.updateSetting('dancingCat', enabled);
  }

  get canUndo(): boolean {
    return !!this.game && !this.game.solved && this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return !!this.game && !this.game.solved && this.redoStack.length > 0;
  }

  undo(): void {
    const game = this.game;
    const previous = this.undoStack.pop();
    if (!game || game.solved || previous === undefined) return;
    this.redoStack.push(this.snapshot(game));
    this.restore(game, previous);
    this.afterHistoryJump();
  }

  redo(): void {
    const game = this.game;
    const next = this.redoStack.pop();
    if (!game || game.solved || next === undefined) return;
    this.undoStack.push(this.snapshot(game));
    this.restore(game, next);
    this.afterHistoryJump();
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
        this.clearHistory();
        this.gesture.reset();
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
    this.data.recent = [...this.data.recent.filter((hash) => hash !== key), key].slice(-RECENT_LIMIT);
    const palette = this.deps.assignColors(puzzle.n, puzzle.regions);
    const level = mode === 'standard' ? this.levelFor(puzzle.difficulty) : 0;
    this.main = createGame(puzzle, level, palette, mode);
    this.active = 'main';
    this.view = freshView();
    this.gesture.reset();
    this.clearHistory();
    this.clock.reset(0);
    if (this.clockWanted) this.resumeClock();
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
    const game = this.game as GameState;
    if (game.revealed.has(cell)) return 'locked';
    const value = game.cells[cell] as number;
    return value === KING ? 'king' : isMarkValue(value) ? 'mark' : 'empty';
  }

  /**
   * After a king lands on `cell`: optionally warn if it is not in the unique solution, and
   * refresh Auto-X footprints. Reveal placements skip the warning (they are always correct).
   */
  private afterKingPlaced(cell: number, options: { verify: boolean } = { verify: true }): void {
    const game = this.game as GameState;
    const settings = this.data.settings;
    if (options.verify && settings.verifyKings && !isSolutionCell(game, cell)) {
      game.usedVerify = true;
      this.view.notice = { text: "That isn't where the king goes.", tone: 'warn' };
      this.view.lockedFlash = cell;
    }
    if (settings.autoMark) refreshAutoMarks(game, true);
  }

  private snapshot(game: GameState): BoardSnapshot {
    return { cells: game.cells.slice(), revealed: Array.from(game.revealed) };
  }

  private restore(game: GameState, snap: BoardSnapshot): void {
    game.cells.set(snap.cells);
    game.revealed = new Set(snap.revealed);
    refreshAutoMarks(game, this.data.settings.autoMark);
  }

  private clearHistory(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.strokeBase = null;
  }

  private pushUndo(base: BoardSnapshot): void {
    this.undoStack.push(base);
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  private afterHistoryJump(): void {
    this.strokeBase = null;
    this.gesture.reset();
    this.view.hint = null;
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = null;
    this.view.selected = null;
    this.edits++;
    this.bump();
    this.persist();
    this.emit();
  }

  private putOnCell(cell: number, to: 'empty' | 'mark' | 'king'): void {
    const game = this.game as GameState;
    const previous = game.cells[cell] as number;
    const wasKing = previous === KING;
    game.cells[cell] = to === 'king' ? KING : to === 'mark' ? MARK : EMPTY;
    this.edits++;
    if (to === 'mark' || (to === 'empty' && isMarkValue(previous))) hapticTap();
    if (to === 'king') this.afterKingPlaced(cell);
    else if (wasKing) refreshAutoMarks(game, this.data.settings.autoMark);
    // Removing a wrong extra king can leave a solved board — check after every edit.
    if (isComplete(game)) this.complete(game);
  }

  private finishGesture(changed: boolean): void {
    if (changed && this.strokeBase) this.pushUndo(this.strokeBase);
    this.strokeBase = null;
    const game = this.game;
    if (changed && game && !game.solved) this.persist();
  }

  /**
   * A finger went down on a cell, at time `now` in milliseconds (the event's timestamp). What it
   * does depends on what follows: a tap, a second quick tap, or a drag. See BoardGesture.
   */
  touchDown(cell: number, now: number): void {
    const game = this.game;
    if (!game || game.solved || this.gesture.busy || !Number.isInteger(cell) || cell < 0 || cell >= game.cells.length) return;
    this.strokeBase = this.snapshot(game);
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
    const game = this.game;
    if (!game || game.solved || !this.gesture.busy || !Number.isInteger(cell) || cell < 0 || cell >= game.cells.length) return;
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
    const game = this.game;
    if (!game || game.solved) return;
    const base = this.snapshot(game);
    const previous = game.cells[cell] as number;
    const outcome = tapCell(game, cell);
    this.view.selected = cell;
    this.view.hint = null;
    this.view.notice = null;
    this.view.revealedFlash = null;
    this.view.lockedFlash = outcome === 'locked' ? cell : null;
    this.bump();
    if (outcome === 'changed') {
      this.pushUndo(base);
      const next = game.cells[cell] as number;
      if (next === MARK || (next === EMPTY && isMarkValue(previous))) hapticTap();
      if (next === KING) this.afterKingPlaced(cell);
      else if (previous === KING) refreshAutoMarks(game, this.data.settings.autoMark);
      // Removing a wrong extra king can leave a solved board — check after every edit.
      if (isComplete(game)) this.complete(game);
      else this.persist();
    }
    this.emit();
  }

  /** Logical hint: explains a real deduction, never names a king. Counts as hint use. */
  useHint(): void {
    const game = this.game;
    if (!game || game.solved || !this.data.settings.hintEnabled) return;
    game.usedLogicHint = true;
    const hint = logicalHint(
      {
        n: game.puzzle.n,
        regions: game.puzzle.regions,
        solution: game.puzzle.solution,
        kings: kingsOf(game),
        marks: marksOf(game),
      },
      this.regionNames(game),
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
    const game = this.game;
    if (!game || game.solved || !this.data.settings.revealEnabled) return;
    const choice = chooseReveal({
      n: game.puzzle.n,
      regions: game.puzzle.regions,
      solution: game.puzzle.solution,
      kings: kingsOf(game),
    });
    if (!choice) return;
    const base = this.snapshot(game);
    placeRevealed(game, choice.cell, choice.remove);
    this.pushUndo(base);
    this.afterKingPlaced(choice.cell, { verify: false });
    this.view.selected = choice.cell;
    this.view.hint = null;
    this.view.revealedFlash = choice.cell;
    this.view.lockedFlash = null;
    this.view.notice =
      choice.remove.length > 0
        ? {
            text: `Took off your king at ${cellName(game.puzzle.n, choice.remove[0] as number)}${choice.remove.length > 1 ? ' and another' : ''}: it was in the way.`,
            tone: 'info',
          }
        : null;
    this.bump();
    if (isComplete(game)) this.complete(game);
    else this.persist();
    this.emit();
  }

  /** Clear the board. Hint-used flags are kept so a restart cannot erase them. */
  restart(): void {
    const game = this.game;
    if (!game) return;
    restartGame(game);
    this.gesture.reset();
    this.clearHistory();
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
    this.clearHistory();
    this.main = null;
    this.dailyGame = null;
    this.active = 'main';
    this.clock.reset(0);
    this.view = freshView();
    this.data = defaultData();
    // after anything already queued, so a late save cannot bring the old data back
    this.saving = this.saving.then(() => this.deps.storage.remove(STORAGE_KEY)).catch(() => undefined);
    this.emit();
    this.deps.source.prefetch(this.data.difficulty);
    await this.saving;
  }

  private complete(game: GameState): void {
    if (game.solved) return;
    game.solved = true;
    this.clock.pause();
    game.elapsedMs = this.clock.elapsedMs();
    const noHints = !usedAnyHelp(game);
    if (game.mode === 'standard') {
      // each difficulty has its own counters; a custom puzzle has none
      const stats = this.data.stats[game.puzzle.difficulty];
      stats.completed += 1;
      if (noHints) stats.noHints += 1;
      if (stats.bestMs === null || game.elapsedMs < stats.bestMs) stats.bestMs = game.elapsedMs;
    } else if (game.mode === 'daily' && game.date) {
      // a daily has its own record: the time it took, and whether it needed help
      const record = this.data.dailies[dailyKey(game.date, game.puzzle.difficulty)];
      if (record) {
        record.status = 'done';
        record.elapsedMs = game.elapsedMs;
        record.noHints = noHints;
      }
      if (this.dailiesDone(game.date) === DIFFICULTIES.length) recordFullDay(this.data.streak, game.date, dateKey());
    }
    this.view.completion = { mode: game.mode, level: game.level, noHints, elapsedMs: game.elapsedMs };
    this.view.hint = null;
    this.view.notice = null;
    this.persist();
  }
}
