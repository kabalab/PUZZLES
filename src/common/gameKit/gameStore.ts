/**
 * The state of one kit game: its settings, statistics, the level in hand, today's daily
 * puzzles, and everything the screens need. Screens subscribe and re-render; actions mutate and
 * save. Storage, the puzzle source and the clock are injected, so the whole thing runs in tests.
 */
import { dailyKey, dailySeed, dateKey, DAILY_DIFFICULTIES } from '../utils/daily';
import type { KeyValueStore } from '../utils/storage';
import { emptyStreak, liveStreak, recordFullDay } from '../utils/streak';
import {
  emptyStats,
  loadSaveData,
  type DailyRecord,
  type DifficultyStat,
  type GameSaveData,
  type GameSettings,
  type SettingValue,
} from './saveData';
import type { BoardHost, Difficulty, GameDefinition, HintInfo, PuzzleBase } from './gameDefinition';
import { Session } from './session';

/** Makes puzzles, usually on a background thread. */
export interface PuzzleSource<TPuzzle extends PuzzleBase> {
  /** The puzzle of a seed; with no seed, any fresh one (a prefetched puzzle is used if there is one). */
  request(difficulty: Difficulty, seed: number | null, variant: string): Promise<TPuzzle>;
  /** Quietly get the next puzzle ready. */
  prefetch?(difficulty: Difficulty, variant: string): void;
  dispose?(): void;
}

export interface GameStoreDependencies<TPuzzle extends PuzzleBase, TBoard> {
  definition: GameDefinition<TPuzzle, TBoard>;
  storage: KeyValueStore;
  source: PuzzleSource<TPuzzle>;
  parseExtra?: (raw: unknown) => Record<string, unknown>;
  /** Called when a puzzle of a level or a daily has just been solved. */
  onSolved?: (session: Session<TPuzzle, TBoard>) => void;
  /** Injected for tests. */
  seed?: () => number;
  today?: () => string;
  /** How long to wait before writing a change (milliseconds). Tests use 0. */
  saveDelayMs?: number;
}

export interface Notice {
  text: string;
  tone: 'info' | 'good' | 'warn';
}

export interface Completion {
  mode: 'level' | 'daily';
  level: number;
  noHints: boolean;
  elapsedMs: number;
}

export interface GameViewState {
  notice: Notice | null;
  completion: Completion | null;
  /** Bumped by every player action so the screen can replay one-off animations. */
  actionCount: number;
}

const emptyViewState = (): GameViewState => ({ notice: null, completion: null, actionCount: 0 });

export class GameStore<TPuzzle extends PuzzleBase, TBoard> {
  data: GameSaveData;
  readonly definition: GameDefinition<TPuzzle, TBoard>;
  viewState: GameViewState = emptyViewState();
  loading = false;

  /** The level in hand. */
  private levelSession: Session<TPuzzle, TBoard> | null = null;
  /** The daily puzzle in hand. It never replaces the level. */
  private dailySession: Session<TPuzzle, TBoard> | null = null;
  private activeSlot: 'main' | 'daily' = 'main';
  private readonly listeners = new Set<() => void>();
  private readonly pauseListeners = new Set<() => void>();
  private pendingWrite: Promise<void> = Promise.resolve();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private hasUnsavedChanges = false;
  /** Bumped when everything is deleted, so a puzzle still being made is thrown away. */
  private dataGeneration = 0;
  private dailyLoadsInProgress = new Map<string, Promise<void>>();
  /** The game screen is showing, so a puzzle put in hand starts its stopwatch at once. */
  private clockWanted = false;

  private constructor(
    private readonly dependencies: GameStoreDependencies<TPuzzle, TBoard>,
    data: GameSaveData,
  ) {
    this.definition = dependencies.definition;
    this.data = data;
  }

  static async create<TPuzzle extends PuzzleBase, TBoard>(dependencies: GameStoreDependencies<TPuzzle, TBoard>): Promise<GameStore<TPuzzle, TBoard>> {
    const today = (dependencies.today ?? dateKey)();
    const data = await loadSaveData(dependencies.definition, dependencies.storage, dependencies.parseExtra, today);
    const store = new GameStore(dependencies, data);
    if (data.main) {
      const session = Session.restore(dependencies.definition, data.main);
      if (session) {
        store.levelSession = session;
        // the selection on Home never disagrees with a level in hand
        data.variant = session.puzzle.variant;
        data.difficulty = session.puzzle.difficulty;
      } else data.main = null;
    }
    return store;
  }

  warmUp(): void {
    this.dependencies.source.prefetch?.(this.data.difficulty, this.data.variant);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tell the screens something changed. */
  notifyListeners(): void {
    for (const listener of Array.from(this.listeners)) listener();
  }

  today(): string {
    return (this.dependencies.today ?? dateKey)();
  }

  /* ------------------------------------------------------------ persistence */

  /** Wait until everything queued for storage has been written. */
  flush(): Promise<void> {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.hasUnsavedChanges) this.writeNow();
    return this.pendingWrite;
  }

  /** Save soon (changes in quick succession are written once). Games call this after touching `data.extra`. */
  save(): void {
    this.hasUnsavedChanges = true;
    const delay = this.dependencies.saveDelayMs ?? 150;
    if (delay <= 0) {
      this.writeNow();
      return;
    }
    if (this.saveTimer === null) this.saveTimer = setTimeout(() => this.onSaveTimer(), delay);
  }

  private onSaveTimer(): void {
    this.saveTimer = null;
    if (this.hasUnsavedChanges) this.writeNow();
  }

  private writeNow(): void {
    this.hasUnsavedChanges = false;
    this.copySessionsIntoSaveData();
    const json = JSON.stringify(this.data);
    this.pendingWrite = this.pendingWrite.then(() => this.dependencies.storage.set(this.definition.storageKey, json)).catch(() => undefined);
  }

  /** Copy the boards in hand into the save document. */
  private copySessionsIntoSaveData(): void {
    this.data.main = this.levelSession && !this.levelSession.solved ? this.levelSession.serialize() : null;
    const daily = this.dailySession;
    if (daily?.date) {
      const record = this.data.dailies[this.dailyKeyFor(daily.date, daily.puzzle.difficulty, daily.puzzle.variant)];
      if (record) {
        record.save = daily.solved ? null : daily.serialize();
        if (record.status === 'playing') record.elapsedMs = Math.round(daily.clock.elapsedMs());
      }
    }
  }

  /* ---------------------------------------------------------------- derived */

  get game(): Session<TPuzzle, TBoard> | null {
    return this.activeSlot === 'daily' ? this.dailySession : this.levelSession;
  }

  get variant(): string {
    return this.data.variant;
  }

  get difficulty(): Difficulty {
    return this.data.difficulty;
  }

  get settings(): GameSettings {
    return this.data.settings;
  }

  statsFor(variant: string, difficulty: Difficulty): DifficultyStat {
    return (this.data.stats[variant] ??= emptyStats())[difficulty];
  }

  get currentStats(): DifficultyStat {
    return this.statsFor(this.data.variant, this.data.difficulty);
  }

  /** The level of a difficulty is the number completed, plus one. */
  levelFor(variant: string, difficulty: Difficulty): number {
    return this.statsFor(variant, difficulty).completed + 1;
  }

  get level(): number {
    return this.levelFor(this.data.variant, this.data.difficulty);
  }

  /** Is there an unfinished level (or daily, when `mode` is given)? */
  hasGameInProgress(mode: 'level' | 'daily' = 'level'): boolean {
    const session = mode === 'daily' ? this.dailySession : this.levelSession;
    return !!session && !session.solved;
  }

  /** ...with something done on it, so that replacing it would lose work? */
  hasUnsavedProgress(mode: 'level' | 'daily' = 'level'): boolean {
    const session = mode === 'daily' ? this.dailySession : this.levelSession;
    return !!session && !session.solved && session.hasProgress;
  }

  /** The level in hand matches what Home has selected. */
  levelMatchesSelection(): boolean {
    const session = this.levelSession;
    return !!session && !session.solved && session.puzzle.variant === this.data.variant && session.puzzle.difficulty === this.data.difficulty;
  }

  setting<T extends SettingValue>(key: string, fallback: T): T {
    const value = this.data.settings.extra[key];
    return (typeof value === typeof fallback ? value : fallback) as T;
  }

  setSetting(key: string, value: SettingValue): void {
    this.data.settings.extra[key] = value;
    if (key === this.definition.autoMarks?.setting && this.game) this.refreshAutoMarks(this.game);
    this.save();
    this.notifyListeners();
  }

  setFlag(key: 'hintEnabled' | 'revealEnabled' | 'warnWrong' | 'autoAssist', value: boolean): void {
    this.data.settings[key] = value;
    this.save();
    this.notifyListeners();
  }

  /* --------------------------------------------------------------- the clock */

  /** Time on the game being looked at. */
  elapsedMs(): number {
    return this.game ? this.game.clock.elapsedMs() : 0;
  }

  get clockRunning(): boolean {
    return !!this.game && this.game.clock.running;
  }

  /** Something else with a clock (a ribbon) asks to be told when the clocks stop. */
  onPause(listener: () => void): void {
    this.pauseListeners.add(listener);
  }

  pauseClock(): void {
    this.clockWanted = false;
    this.stopClocks();
    for (const listener of this.pauseListeners) listener();
  }

  private stopClocks(): void {
    this.levelSession?.clock.pause();
    this.dailySession?.clock.pause();
  }

  /** Start the stopwatch of the game on screen (only while the game screen is the visible one). */
  resumeClock(): void {
    this.clockWanted = true;
    const session = this.game;
    if (session && !session.solved) session.clock.start();
  }

  /** Save the elapsed time of the game on screen. */
  checkpoint(): void {
    this.save();
  }

  /* ------------------------------------------------------------- selections */

  setVariant(variant: string): void {
    if (!this.definition.variants.some((knownVariant) => knownVariant.id === variant) || variant === this.data.variant) return;
    this.data.variant = variant;
    this.save();
    this.notifyListeners();
    this.warmUp();
  }

  setDifficulty(difficulty: Difficulty): void {
    if (difficulty === this.data.difficulty) return;
    this.data.difficulty = difficulty;
    this.save();
    this.notifyListeners();
    this.warmUp();
  }

  /* ----------------------------------------------------------------- levels */

  /** Play: continue the level in hand if it matches the selection, otherwise start the selected one. */
  async play(): Promise<void> {
    if (this.levelMatchesSelection()) {
      this.switchTo('main');
      this.notifyListeners();
      return;
    }
    await this.startLevel();
  }

  /** Make the level of the selected variant and difficulty and put it in hand. */
  async startLevel(): Promise<void> {
    if (this.loading) return;
    const { variant, difficulty } = this.data;
    const level = this.levelFor(variant, difficulty);
    this.loading = true;
    this.notifyListeners();
    const generation = this.dataGeneration;
    try {
      const puzzle = await this.dependencies.source.request(difficulty, this.dependencies.seed ? this.dependencies.seed() : null, variant);
      if (generation !== this.dataGeneration) return;
      this.levelSession = Session.create(this.definition, puzzle, { mode: 'level', level, date: null });
      this.switchTo('main');
      this.viewState = emptyViewState();
      this.save();
    } finally {
      this.loading = false;
      this.notifyListeners();
    }
    this.dependencies.source.prefetch?.(difficulty, variant);
  }

  /** Start a level from a given seed (used by the tests). */
  async startSeeded(difficulty: Difficulty, seed: number, variant: string): Promise<void> {
    this.data.difficulty = difficulty;
    this.data.variant = variant;
    this.loading = true;
    this.notifyListeners();
    try {
      const puzzle = await this.dependencies.source.request(difficulty, seed, variant);
      this.levelSession = Session.create(this.definition, puzzle, { mode: 'level', level: this.levelFor(variant, difficulty), date: null });
      this.switchTo('main');
      this.save();
    } finally {
      this.loading = false;
      this.notifyListeners();
    }
  }

  /** Look at the level in hand (after a daily was on screen). */
  showLevel(): void {
    if (this.activeSlot === 'main') return;
    this.switchTo('main');
    this.notifyListeners();
  }

  private switchTo(slot: 'main' | 'daily'): void {
    this.stopClocks();
    this.activeSlot = slot;
    this.viewState = emptyViewState();
    if (this.game) this.refreshAutoMarks(this.game);
    if (this.clockWanted) this.resumeClock();
  }

  /** Is the game's Auto-X style switch on? */
  autoMarksOn(): boolean {
    const autoMarks = this.definition.autoMarks;
    return !!autoMarks && this.setting(autoMarks.setting, false);
  }

  /** Redraw the automatic marks of a session (never a step of history). */
  refreshAutoMarks(session: Session<TPuzzle, TBoard>): boolean {
    return session.refreshAutoMarks(this.autoMarksOn());
  }

  /* ----------------------------------------------------------------- dailies */

  /** Daily puzzles use the empty variant for the game's first variant, so the hub can count them. */
  dailyVariantKey(variant: string): string {
    return variant === (this.definition.variants[0]?.id ?? '') ? '' : variant;
  }

  private dailyKeyFor(date: string, difficulty: string, variant: string): string {
    return dailyKey(date, difficulty, this.dailyVariantKey(variant));
  }

  dailyRecord(difficulty: Difficulty, date: string = this.today(), variant: string = this.definition.variants[0]?.id ?? ''): DailyRecord | undefined {
    return this.data.dailies[this.dailyKeyFor(date, difficulty, variant)];
  }

  /** How many of the four daily puzzles of a day (in a variant) are solved. */
  dailiesDone(date: string = this.today(), variant: string = this.definition.variants[0]?.id ?? ''): number {
    return DAILY_DIFFICULTIES.filter((difficulty) => this.dailyRecord(difficulty, date, variant)?.status === 'done').length;
  }

  /** How many dailies a day holds in all: four per variant (a game with two inks has eight). */
  dailyTotal(): number {
    return DAILY_DIFFICULTIES.length * Math.max(1, this.definition.variants.length);
  }

  /** How many of the day's dailies are solved, counting every variant. */
  dailiesDoneAll(date: string = this.today()): number {
    return this.definition.variants.reduce((sum, variant) => sum + this.dailiesDone(date, variant.id), 0);
  }

  /** Days in a row (up to today or yesterday) with every daily solved. */
  streak(): number {
    return liveStreak(this.data.streak, this.today());
  }

  bestStreak(): number {
    return this.data.streak.best;
  }

  /** Remember that the tutorial was opened, so it does not open by itself again. */
  markTutorialSeen(): void {
    if (this.data.tutorialSeen) return;
    this.data.tutorialSeen = true;
    this.save();
  }

  /** Is this the daily puzzle that is open on screen? */
  isOpenDaily(difficulty: Difficulty, date: string, variant: string): boolean {
    const session = this.dailySession;
    return !!session && session.date === date && session.puzzle.difficulty === difficulty && session.puzzle.variant === variant;
  }

  /** Open a daily puzzle: the saved board if there is one, otherwise a fresh one from the day's seed. */
  async openDaily(difficulty: Difficulty, date: string = this.today(), variant: string = this.definition.variants[0]?.id ?? ''): Promise<void> {
    const key = this.dailyKeyFor(date, difficulty, variant);
    if (this.isOpenDaily(difficulty, date, variant)) {
      this.switchTo('daily');
      this.notifyListeners();
      return;
    }
    const pending = this.dailyLoadsInProgress.get(key);
    if (pending) return pending;
    const job = this.loadDaily(key, difficulty, date, variant).finally(() => this.dailyLoadsInProgress.delete(key));
    this.dailyLoadsInProgress.set(key, job);
    return job;
  }

  private async loadDaily(key: string, difficulty: Difficulty, date: string, variant: string): Promise<void> {
    const existing = this.data.dailies[key];
    this.loading = true;
    this.notifyListeners();
    const generation = this.dataGeneration;
    try {
      let session: Session<TPuzzle, TBoard> | null = null;
      if (existing?.status === 'playing' && existing.save) session = Session.restore(this.definition, existing.save);
      if (!session) {
        const seed = dailySeed(this.definition.id, difficulty, date, this.dailyVariantKey(variant));
        const puzzle = await this.dependencies.source.request(difficulty, seed, variant);
        if (generation !== this.dataGeneration) return;
        session = Session.create(this.definition, puzzle, { mode: 'daily', level: 0, date });
        if (existing?.status === 'done') {
          // a solved day is shown solved, read only, with the time it took
          session.board = this.definition.solution(puzzle);
          session.solved = true;
          session.usedHelp = !existing.noHints;
          session.clock.reset(existing.elapsedMs);
        } else if (existing) {
          session.clock.reset(existing.elapsedMs);
        }
      }
      this.dailySession = session;
      if (!existing) {
        this.data.dailies[key] = { date, difficulty, variant: this.dailyVariantKey(variant), status: 'playing', elapsedMs: 0, noHints: false, save: null };
      }
      this.switchTo('daily');
      this.save();
    } finally {
      this.loading = false;
      this.notifyListeners();
    }
  }

  /* ---------------------------------------------------------------- playing */

  /** The window the board view uses to change the game. */
  boardHost(): BoardHost<TPuzzle, TBoard> {
    return {
      puzzle: () => (this.game as Session<TPuzzle, TBoard>).puzzle,
      board: () => (this.game as Session<TPuzzle, TBoard>).board,
      commit: (board) => this.commit(board),
      beginStroke: () => this.beginStroke(),
      setBoard: (board) => this.setBoard(board),
      endStroke: () => this.endStroke(),
      setting: (key, fallback) => (key === 'assist' ? (this.data.settings.autoAssist as typeof fallback) : this.setting(key, fallback)),
      notice: (text) => this.showNotice(text, 'info'),
    };
  }

  showNotice(text: string, tone: Notice['tone'] = 'info'): void {
    this.viewState.notice = { text, tone };
    this.viewState.actionCount++;
    this.notifyListeners();
  }

  dismissHint(): void {
    const session = this.game;
    if (!session?.hint && !this.viewState.notice) return;
    if (session) session.hint = null;
    this.viewState.notice = null;
    this.viewState.actionCount++;
    this.notifyListeners();
  }

  /** Dismiss the finished-puzzle card (Home and Next do this). */
  closeCompletion(): void {
    this.viewState.completion = null;
  }

  commit(board: TBoard): void {
    this.beginStroke();
    this.setBoard(board);
    this.endStroke();
  }

  beginStroke(): void {
    this.game?.beginStroke();
  }

  setBoard(board: TBoard): void {
    const session = this.game;
    if (!session) return;
    if (session.setBoard(board)) {
      this.viewState.notice = null;
      this.viewState.actionCount++;
      this.notifyListeners();
    }
  }

  endStroke(): void {
    const session = this.game;
    if (!session) return;
    if (session.endStroke()) {
      this.viewState.actionCount++;
      this.afterBoardChange(session);
    }
  }

  private afterBoardChange(session: Session<TPuzzle, TBoard>): void {
    this.refreshAutoMarks(session);
    // a hint that has been acted on is no longer needed
    if (this.data.settings.warnWrong && session.wrongCells().length > 0) session.usedHelp = true;
    if (session.checkSolved()) this.recordCompletion(session);
    this.save();
    this.notifyListeners();
  }

  undo(): void {
    const session = this.game;
    if (session?.undo()) {
      this.viewState.notice = null;
      this.viewState.actionCount++;
      this.afterBoardChange(session);
    }
  }

  redo(): void {
    const session = this.game;
    if (session?.redo()) {
      this.viewState.notice = null;
      this.viewState.actionCount++;
      this.afterBoardChange(session);
    }
  }

  restart(): void {
    const session = this.game;
    if (!session || session.solved) return;
    session.restart();
    this.refreshAutoMarks(session);
    this.viewState.notice = null;
    this.viewState.actionCount++;
    this.save();
    this.notifyListeners();
  }

  useHint(): HintInfo | null {
    const session = this.game;
    if (!session || session.solved) return null;
    const hint = this.definition.hint(session.puzzle, session.board);
    this.viewState.actionCount++;
    if (!hint) {
      this.viewState.notice = { text: 'There is nothing to suggest right now.', tone: 'info' };
      this.notifyListeners();
      return null;
    }
    session.usedHelp = true;
    session.hint = hint;
    this.viewState.notice = null;
    this.save();
    this.notifyListeners();
    return hint;
  }

  useReveal(): void {
    const session = this.game;
    if (!session || session.solved) return;
    const step = this.definition.reveal(session.puzzle, session.board);
    this.viewState.actionCount++;
    if (!step) {
      this.viewState.notice = { text: 'Nothing left to reveal.', tone: 'info' };
      this.notifyListeners();
      return;
    }
    session.usedHelp = true;
    session.commit(step.board);
    session.revealedCells = step.cells;
    this.viewState.notice = null;
    this.afterBoardChange(session);
  }

  /** Live information the screens draw: broken rules, and wrong cells when the player asked for warnings. */
  conflicts(): number[] {
    return this.game?.conflicts() ?? [];
  }

  wrongCells(): number[] {
    return this.data.settings.warnWrong ? (this.game?.wrongCells() ?? []) : [];
  }

  /* -------------------------------------------------------------- completion */

  private recordCompletion(session: Session<TPuzzle, TBoard>): void {
    const noHints = !session.usedHelp;
    const elapsedMs = Math.round(session.clock.elapsedMs());
    if (session.mode === 'daily' && session.date) {
      const key = this.dailyKeyFor(session.date, session.puzzle.difficulty, session.puzzle.variant);
      const record = this.data.dailies[key];
      if (record) {
        record.status = 'done';
        record.elapsedMs = elapsedMs;
        record.noHints = noHints;
        record.save = null;
      }
      if (this.dailiesDoneAll(session.date) === this.dailyTotal()) recordFullDay(this.data.streak, session.date, this.today());
    } else {
      const stat = this.statsFor(session.puzzle.variant, session.puzzle.difficulty);
      stat.completed++;
      if (noHints) stat.noHints++;
      if (stat.bestMs === null || elapsedMs < stat.bestMs) stat.bestMs = elapsedMs;
    }
    this.viewState.completion = { mode: session.mode, level: session.level, noHints, elapsedMs };
    this.dependencies.onSolved?.(session);
  }

  /** The next level after one was solved (or a replacement when the player asks for a new one). */
  async nextLevel(): Promise<void> {
    this.viewState.completion = null;
    this.showLevel();
    await this.startLevel();
  }

  /* ------------------------------------------------------------ erase it all */

  async deleteAllData(): Promise<void> {
    this.dataGeneration++;
    this.pauseClock();
    this.levelSession = null;
    this.dailySession = null;
    this.activeSlot = 'main';
    this.dailyLoadsInProgress.clear();
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.hasUnsavedChanges = false;
    this.data = {
      ...this.data,
      v: this.data.v,
      settings: { hintEnabled: true, revealEnabled: true, warnWrong: false, autoAssist: false, extra: {} },
      variant: this.definition.variants[0]?.id ?? '',
      difficulty: 'easy',
      stats: Object.fromEntries(this.definition.variants.map((variantInfo) => [variantInfo.id, emptyStats()])),
      main: null,
      dailies: {},
      streak: emptyStreak(),
      tutorialSeen: false,
      extra: this.dependencies.parseExtra ? this.dependencies.parseExtra(undefined) : {},
    };
    this.viewState = emptyViewState();
    this.pendingWrite = this.pendingWrite.then(() => this.dependencies.storage.remove(this.definition.storageKey)).catch(() => undefined);
    await this.pendingWrite;
    this.notifyListeners();
  }
}
