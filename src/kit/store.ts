/**
 * The state of one kit game: its settings, statistics, the level in hand, today's daily
 * puzzles, and everything the screens need. Screens subscribe and re-render; actions mutate and
 * save. Storage, the puzzle source and the clock are injected, so the whole thing runs in tests.
 */
import { dailyKey, dailySeed, dateKey, DAILY_DIFFICULTIES } from '../shared/daily';
import type { KeyValueStore } from '../shared/storage';
import {
  emptyStats,
  loadData,
  type DailyRecord,
  type DifficultyStat,
  type KitData,
  type KitSettings,
  type SettingValue,
} from './data';
import type { BoardHost, Difficulty, GameDef, HintInfo, PuzzleBase } from './def';
import { Session } from './session';

/** Makes puzzles, usually on a background thread. */
export interface PuzzleSource<P extends PuzzleBase> {
  /** The puzzle of a seed; with no seed, any fresh one (a prefetched puzzle is used if there is one). */
  request(difficulty: Difficulty, seed: number | null, variant: string): Promise<P>;
  /** Quietly get the next puzzle ready. */
  prefetch?(difficulty: Difficulty, variant: string): void;
  dispose?(): void;
}

export interface KitDeps<P extends PuzzleBase, B> {
  def: GameDef<P, B>;
  kv: KeyValueStore;
  source: PuzzleSource<P>;
  parseExtra?: (raw: unknown) => Record<string, unknown>;
  /** Called when a puzzle of a level or a daily has just been solved. */
  onSolved?: (session: Session<P, B>) => void;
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

export interface KitView {
  notice: Notice | null;
  completion: Completion | null;
  /** Bumped by every player action so the screen can replay one-off animations. */
  tick: number;
}

const freshView = (): KitView => ({ notice: null, completion: null, tick: 0 });

export class KitStore<P extends PuzzleBase, B> {
  data: KitData;
  readonly def: GameDef<P, B>;
  view: KitView = freshView();
  loading = false;

  /** The level in hand. */
  private main: Session<P, B> | null = null;
  /** The daily puzzle in hand. It never replaces the level. */
  private daily: Session<P, B> | null = null;
  private active: 'main' | 'daily' = 'main';
  private readonly listeners = new Set<() => void>();
  private readonly pauseHooks = new Set<() => void>();
  private saving: Promise<void> = Promise.resolve();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  /** Bumped when everything is deleted, so a puzzle still being made is thrown away. */
  private epoch = 0;
  private dailyLoads = new Map<string, Promise<void>>();

  private constructor(
    private readonly deps: KitDeps<P, B>,
    data: KitData,
  ) {
    this.def = deps.def;
    this.data = data;
  }

  static async create<P extends PuzzleBase, B>(deps: KitDeps<P, B>): Promise<KitStore<P, B>> {
    const today = (deps.today ?? dateKey)();
    const data = await loadData(deps.def, deps.kv, deps.parseExtra, today);
    const store = new KitStore(deps, data);
    if (data.main) {
      const s = Session.restore(deps.def, data.main);
      if (s) {
        store.main = s;
        // the selection on Home never disagrees with a level in hand
        data.variant = s.puzzle.variant;
        data.difficulty = s.puzzle.difficulty;
      } else data.main = null;
    }
    return store;
  }

  warmUp(): void {
    this.deps.source.prefetch?.(this.data.difficulty, this.data.variant);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Tell the screens something changed. */
  emit(): void {
    for (const fn of Array.from(this.listeners)) fn();
  }

  today(): string {
    return (this.deps.today ?? dateKey)();
  }

  /* ------------------------------------------------------------ persistence */

  /** Wait until everything queued for storage has been written. */
  flush(): Promise<void> {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.dirty) this.write();
    return this.saving;
  }

  /** Save soon (changes in quick succession are written once). Games call this after touching `data.extra`. */
  save(): void {
    this.dirty = true;
    const delay = this.deps.saveDelayMs ?? 150;
    if (delay <= 0) {
      this.write();
      return;
    }
    if (this.saveTimer === null) this.saveTimer = setTimeout(() => this.flushTimer(), delay);
  }

  private flushTimer(): void {
    this.saveTimer = null;
    if (this.dirty) this.write();
  }

  private write(): void {
    this.dirty = false;
    this.syncSessions();
    const json = JSON.stringify(this.data);
    this.saving = this.saving.then(() => this.deps.kv.set(this.def.storageKey, json)).catch(() => undefined);
  }

  /** Copy the boards in hand into the save document. */
  private syncSessions(): void {
    this.data.main = this.main && !this.main.solved ? this.main.serialize() : null;
    const d = this.daily;
    if (d?.date) {
      const rec = this.data.dailies[this.dailyKeyOf(d.date, d.puzzle.difficulty, d.puzzle.variant)];
      if (rec) {
        rec.save = d.solved ? null : d.serialize();
        if (rec.status === 'playing') rec.elapsedMs = Math.round(d.clock.elapsed());
      }
    }
  }

  /* ---------------------------------------------------------------- derived */

  get game(): Session<P, B> | null {
    return this.active === 'daily' ? this.daily : this.main;
  }

  get variant(): string {
    return this.data.variant;
  }

  get difficulty(): Difficulty {
    return this.data.difficulty;
  }

  get settings(): KitSettings {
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
    const g = mode === 'daily' ? this.daily : this.main;
    return !!g && !g.solved;
  }

  /** ...with something done on it, so that replacing it would lose work? */
  hasUnsavedProgress(mode: 'level' | 'daily' = 'level'): boolean {
    const g = mode === 'daily' ? this.daily : this.main;
    return !!g && !g.solved && g.hasProgress;
  }

  /** The level in hand matches what Home has selected. */
  levelMatchesSelection(): boolean {
    const g = this.main;
    return !!g && !g.solved && g.puzzle.variant === this.data.variant && g.puzzle.difficulty === this.data.difficulty;
  }

  setting<T extends SettingValue>(key: string, fallback: T): T {
    const v = this.data.settings.extra[key];
    return (typeof v === typeof fallback ? v : fallback) as T;
  }

  setSetting(key: string, value: SettingValue): void {
    this.data.settings.extra[key] = value;
    this.save();
    this.emit();
  }

  setFlag(key: 'hintEnabled' | 'revealEnabled' | 'warnWrong' | 'autoAssist', value: boolean): void {
    this.data.settings[key] = value;
    this.save();
    this.emit();
  }

  /* --------------------------------------------------------------- the clock */

  /** Time on the game being looked at. */
  elapsedMs(): number {
    return this.game ? this.game.clock.elapsed() : 0;
  }

  get clockRunning(): boolean {
    return !!this.game && this.game.clock.running;
  }

  /** Something else with a clock (a ribbon) asks to be told when the clocks stop. */
  onPause(fn: () => void): void {
    this.pauseHooks.add(fn);
  }

  pauseClock(): void {
    this.main?.clock.pause();
    this.daily?.clock.pause();
    for (const fn of this.pauseHooks) fn();
  }

  /** Start the stopwatch of the game on screen (only while the game screen is the visible one). */
  resumeClock(): void {
    const g = this.game;
    if (g && !g.solved) g.clock.start();
  }

  /** Save the elapsed time of the game on screen. */
  checkpoint(): void {
    this.save();
  }

  /* ------------------------------------------------------------- selections */

  setVariant(variant: string): void {
    if (!this.def.variants.some((v) => v.id === variant) || variant === this.data.variant) return;
    this.data.variant = variant;
    this.save();
    this.emit();
    this.warmUp();
  }

  setDifficulty(difficulty: Difficulty): void {
    if (difficulty === this.data.difficulty) return;
    this.data.difficulty = difficulty;
    this.save();
    this.emit();
    this.warmUp();
  }

  /* ----------------------------------------------------------------- levels */

  /** Play: continue the level in hand if it matches the selection, otherwise start the selected one. */
  async play(): Promise<void> {
    if (this.levelMatchesSelection()) {
      this.activate('main');
      this.emit();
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
    this.emit();
    const epoch = this.epoch;
    try {
      const puzzle = await this.deps.source.request(difficulty, this.deps.seed ? this.deps.seed() : null, variant);
      if (epoch !== this.epoch) return;
      this.main = Session.create(this.def, puzzle, { mode: 'level', level, date: null });
      this.activate('main');
      this.view = freshView();
      this.save();
    } finally {
      this.loading = false;
      this.emit();
    }
    this.deps.source.prefetch?.(difficulty, variant);
  }

  /** Start a level from a given seed (tests and the dev tools use this). */
  async startSeeded(difficulty: Difficulty, seed: number, variant: string): Promise<void> {
    this.data.difficulty = difficulty;
    this.data.variant = variant;
    this.loading = true;
    this.emit();
    try {
      const puzzle = await this.deps.source.request(difficulty, seed, variant);
      this.main = Session.create(this.def, puzzle, { mode: 'level', level: this.levelFor(variant, difficulty), date: null });
      this.activate('main');
      this.save();
    } finally {
      this.loading = false;
      this.emit();
    }
  }

  /** Look at the level in hand (after a daily was on screen). */
  showMain(): void {
    if (this.active === 'main') return;
    this.activate('main');
    this.emit();
  }

  private activate(slot: 'main' | 'daily'): void {
    this.pauseClock();
    this.active = slot;
    this.view = freshView();
  }

  /* ----------------------------------------------------------------- dailies */

  /** Daily puzzles use the empty variant for the game's first variant, so the hub can count them. */
  variantKeyOf(variant: string): string {
    return variant === (this.def.variants[0]?.id ?? '') ? '' : variant;
  }

  private dailyKeyOf(date: string, difficulty: string, variant: string): string {
    return dailyKey(date, difficulty, this.variantKeyOf(variant));
  }

  dailyRecord(difficulty: Difficulty, date: string = this.today(), variant: string = this.def.variants[0]?.id ?? ''): DailyRecord | undefined {
    return this.data.dailies[this.dailyKeyOf(date, difficulty, variant)];
  }

  /** How many of the four daily puzzles of a day (in a variant) are solved. */
  dailiesDone(date: string = this.today(), variant: string = this.def.variants[0]?.id ?? ''): number {
    return DAILY_DIFFICULTIES.filter((d) => this.dailyRecord(d, date, variant)?.status === 'done').length;
  }

  /** Is this the daily puzzle that is open on screen? */
  isLive(difficulty: Difficulty, date: string, variant: string): boolean {
    const g = this.daily;
    return !!g && g.date === date && g.puzzle.difficulty === difficulty && g.puzzle.variant === variant;
  }

  /** Open a daily puzzle: the saved board if there is one, otherwise a fresh one from the day's seed. */
  async openDaily(difficulty: Difficulty, date: string = this.today(), variant: string = this.def.variants[0]?.id ?? ''): Promise<void> {
    const key = this.dailyKeyOf(date, difficulty, variant);
    if (this.isLive(difficulty, date, variant)) {
      this.activate('daily');
      this.emit();
      return;
    }
    const pending = this.dailyLoads.get(key);
    if (pending) return pending;
    const job = this.loadDaily(key, difficulty, date, variant).finally(() => this.dailyLoads.delete(key));
    this.dailyLoads.set(key, job);
    return job;
  }

  private async loadDaily(key: string, difficulty: Difficulty, date: string, variant: string): Promise<void> {
    const existing = this.data.dailies[key];
    this.loading = true;
    this.emit();
    const epoch = this.epoch;
    try {
      let session: Session<P, B> | null = null;
      if (existing?.status === 'playing' && existing.save) session = Session.restore(this.def, existing.save);
      if (!session) {
        const seed = dailySeed(this.def.id, difficulty, date, this.variantKeyOf(variant));
        const puzzle = await this.deps.source.request(difficulty, seed, variant);
        if (epoch !== this.epoch) return;
        session = Session.create(this.def, puzzle, { mode: 'daily', level: 0, date });
        if (existing?.status === 'done') {
          // a solved day is shown solved, read only, with the time it took
          session.board = this.def.solution(puzzle);
          session.solved = true;
          session.usedHelp = !existing.noHints;
          session.clock.reset(existing.elapsedMs);
        } else if (existing) {
          session.clock.reset(existing.elapsedMs);
        }
      }
      this.daily = session;
      if (!existing) {
        this.data.dailies[key] = { date, difficulty, variant: this.variantKeyOf(variant), status: 'playing', elapsedMs: 0, noHints: false, save: null };
      }
      this.activate('daily');
      this.save();
    } finally {
      this.loading = false;
      this.emit();
    }
  }

  /* ---------------------------------------------------------------- playing */

  /** The window the board view uses to change the game. */
  host(): BoardHost<P, B> {
    return {
      puzzle: () => (this.game as Session<P, B>).puzzle,
      board: () => (this.game as Session<P, B>).board,
      commit: (board) => this.commit(board),
      beginStroke: () => this.beginStroke(),
      setBoard: (board) => this.setBoard(board),
      endStroke: () => this.endStroke(),
      setting: (key, fallback) => (key === 'assist' ? (this.data.settings.autoAssist as typeof fallback) : this.setting(key, fallback)),
      notice: (text) => this.notify(text, 'info'),
    };
  }

  notify(text: string, tone: Notice['tone'] = 'info'): void {
    this.view.notice = { text, tone };
    this.view.tick++;
    this.emit();
  }

  dismissHint(): void {
    const g = this.game;
    if (!g?.hint && !this.view.notice) return;
    if (g) g.hint = null;
    this.view.notice = null;
    this.view.tick++;
    this.emit();
  }

  /** Dismiss the finished-puzzle card (Home and Next do this). */
  closeCompletion(): void {
    this.view.completion = null;
  }

  commit(board: B): void {
    this.beginStroke();
    this.setBoard(board);
    this.endStroke();
  }

  beginStroke(): void {
    this.game?.beginStroke();
  }

  setBoard(board: B): void {
    const g = this.game;
    if (!g) return;
    if (g.setBoard(board)) {
      this.view.notice = null;
      this.view.tick++;
      this.emit();
    }
  }

  endStroke(): void {
    const g = this.game;
    if (!g) return;
    if (g.endStroke()) {
      this.view.tick++;
      this.afterChange(g);
    }
  }

  private afterChange(g: Session<P, B>): void {
    // a hint that has been acted on is no longer needed
    if (this.data.settings.warnWrong && g.wrong().length > 0) g.usedHelp = true;
    if (g.checkSolved()) this.complete(g);
    this.save();
    this.emit();
  }

  undo(): void {
    const g = this.game;
    if (g?.undo()) {
      this.view.notice = null;
      this.view.tick++;
      this.afterChange(g);
    }
  }

  redo(): void {
    const g = this.game;
    if (g?.redo()) {
      this.view.notice = null;
      this.view.tick++;
      this.afterChange(g);
    }
  }

  restart(): void {
    const g = this.game;
    if (!g || g.solved) return;
    g.restart();
    this.view.notice = null;
    this.view.tick++;
    this.save();
    this.emit();
  }

  useHint(): HintInfo | null {
    const g = this.game;
    if (!g || g.solved) return null;
    const hint = this.def.hint(g.puzzle, g.board);
    this.view.tick++;
    if (!hint) {
      this.view.notice = { text: 'There is nothing to suggest right now.', tone: 'info' };
      this.emit();
      return null;
    }
    g.usedHelp = true;
    g.hint = hint;
    this.view.notice = null;
    this.save();
    this.emit();
    return hint;
  }

  useReveal(): void {
    const g = this.game;
    if (!g || g.solved) return;
    const step = this.def.reveal(g.puzzle, g.board);
    this.view.tick++;
    if (!step) {
      this.view.notice = { text: 'Nothing left to reveal.', tone: 'info' };
      this.emit();
      return;
    }
    g.usedHelp = true;
    g.commit(step.board);
    g.flash = step.cells;
    this.view.notice = null;
    this.afterChange(g);
  }

  /** Live information the screens draw: broken rules, and wrong cells when the player asked for warnings. */
  conflicts(): number[] {
    return this.game?.conflicts() ?? [];
  }

  wrong(): number[] {
    return this.data.settings.warnWrong ? (this.game?.wrong() ?? []) : [];
  }

  /* -------------------------------------------------------------- completion */

  private complete(g: Session<P, B>): void {
    const noHints = !g.usedHelp;
    const elapsedMs = Math.round(g.clock.elapsed());
    if (g.mode === 'daily' && g.date) {
      const key = this.dailyKeyOf(g.date, g.puzzle.difficulty, g.puzzle.variant);
      const rec = this.data.dailies[key];
      if (rec) {
        rec.status = 'done';
        rec.elapsedMs = elapsedMs;
        rec.noHints = noHints;
        rec.save = null;
      }
    } else {
      const stat = this.statsFor(g.puzzle.variant, g.puzzle.difficulty);
      stat.completed++;
      if (noHints) stat.noHints++;
      if (stat.bestMs === null || elapsedMs < stat.bestMs) stat.bestMs = elapsedMs;
    }
    this.view.completion = { mode: g.mode, level: g.level, noHints, elapsedMs };
    this.deps.onSolved?.(g);
  }

  /** The next level after one was solved (or a replacement when the player asks for a new one). */
  async nextLevel(): Promise<void> {
    this.view.completion = null;
    this.showMain();
    await this.startLevel();
  }

  /* ------------------------------------------------------------ erase it all */

  async deleteAllData(): Promise<void> {
    this.epoch++;
    this.pauseClock();
    this.main = null;
    this.daily = null;
    this.active = 'main';
    this.dailyLoads.clear();
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirty = false;
    this.data = {
      ...this.data,
      v: this.data.v,
      settings: { hintEnabled: true, revealEnabled: true, warnWrong: false, autoAssist: false, extra: {} },
      variant: this.def.variants[0]?.id ?? '',
      difficulty: 'easy',
      stats: Object.fromEntries(this.def.variants.map((v) => [v.id, emptyStats()])),
      main: null,
      dailies: {},
      extra: this.deps.parseExtra ? this.deps.parseExtra(undefined) : {},
    };
    this.view = freshView();
    this.saving = this.saving.then(() => this.deps.kv.remove(this.def.storageKey)).catch(() => undefined);
    await this.saving;
    this.emit();
  }
}
