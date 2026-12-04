var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { e as emptyStreak, i as isPlainObject, p as parseStreak, c as dateKey, a as isIntegerInRange, s as shiftDate, b as isDateKey, d as dailyKey, D as DAILY_DIFFICULTIES, l as liveStreak, f as dailySeed, r as recordFullDay, h as createElement, I as ICONS, m as formatDate, k as capitalize, j as createSegmentedControl, n as guardTapThrough, o as confirmSheet, q as openSheet, t as applyTheme, u as siteTheme } from "./index-BmjzfWkG.js";
import { r as randomSeed, a as Stopwatch, c as createStreakBanner, b as createDailyList, f as formatDuration, g as createToggleRow, e as buildSettingsScreen, i as createTutorialScreen, w as webStorage } from "./tutorialScreen-Bhuley7U.js";
const MAX_WORKERS = 3;
const MAIN_FALLBACK_DELAY_MS = 350;
const WORKER_DEAD_MS = 2e3;
class WorkerPuzzleSource {
  constructor(spawnWorker, generate, parsePuzzle, mainFallbackDelayMs = MAIN_FALLBACK_DELAY_MS, workerDeadMs = WORKER_DEAD_MS) {
    __publicField(this, "spawnWorker");
    __publicField(this, "generate");
    __publicField(this, "parsePuzzle");
    __publicField(this, "mainFallbackDelayMs");
    __publicField(this, "workerDeadMs");
    __publicField(this, "workerPool", []);
    __publicField(this, "nextId", 1);
    __publicField(this, "prefetched", /* @__PURE__ */ new Map());
    __publicField(this, "disposed", false);
    __publicField(this, "workerBroken", false);
    /** True after at least one worker reply succeeded — skip the main-thread race. */
    __publicField(this, "workerProven", false);
    this.spawnWorker = spawnWorker;
    this.generate = generate;
    this.parsePuzzle = parsePuzzle;
    this.mainFallbackDelayMs = mainFallbackDelayMs;
    this.workerDeadMs = workerDeadMs;
  }
  request(difficulty, seed, variant) {
    if (seed === null) {
      const key = `${variant}|${difficulty}`;
      const cached = this.prefetched.get(key);
      if (cached) {
        this.prefetched.delete(key);
        return cached;
      }
      return this.makePuzzle(difficulty, randomSeed(), variant);
    }
    return this.makePuzzle(difficulty, seed, variant);
  }
  prefetch(difficulty, variant) {
    if (this.disposed || this.workerBroken || !this.workerProven) return;
    const key = `${variant}|${difficulty}`;
    if (this.prefetched.has(key)) return;
    const job = this.makePuzzle(difficulty, randomSeed(), variant);
    job.catch(() => this.prefetched.delete(key));
    this.prefetched.set(key, job);
  }
  dispose() {
    this.disposed = true;
    this.markWorkersBroken();
    this.prefetched.clear();
  }
  makePuzzle(difficulty, seed, variant) {
    if (this.workerBroken) return this.makeOnMainThread(difficulty, seed, variant);
    const slot = this.acquireIdleWorker();
    if (!slot) return this.makeOnMainThread(difficulty, seed, variant);
    if (this.workerProven) return this.workerOnly(slot, difficulty, seed, variant);
    return this.raceWorkerAndMain(slot, difficulty, seed, variant);
  }
  workerOnly(slot, difficulty, seed, variant) {
    return new Promise((resolve, reject) => {
      this.runWorkerJob(slot, difficulty, seed, variant, (puzzle) => {
        if (puzzle) resolve(puzzle);
        else this.makeOnMainThread(difficulty, seed, variant).then(resolve, reject);
      });
    });
  }
  raceWorkerAndMain(slot, difficulty, seed, variant) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const win = (puzzle) => {
        if (settled || this.disposed) return;
        settled = true;
        resolve(puzzle);
      };
      const lose = (error) => {
        if (settled || this.disposed) return;
        settled = true;
        reject(error);
      };
      this.runWorkerJob(slot, difficulty, seed, variant, (puzzle) => {
        if (puzzle) {
          this.workerProven = true;
          win(puzzle);
        }
      });
      const startMain = () => {
        if (settled || this.disposed) return;
        this.makeOnMainThread(difficulty, seed, variant).then(win, lose);
      };
      if (this.mainFallbackDelayMs <= 0) startMain();
      else setTimeout(startMain, this.mainFallbackDelayMs);
    });
  }
  /**
   * Post one job to `slot`. `onDone(puzzle)` gets a parsed puzzle, or null when the worker
   * failed / timed out (callers fall back to the main thread).
   */
  runWorkerJob(slot, difficulty, seed, variant, onDone) {
    const id = this.nextId++;
    slot.busy = true;
    slot.id = id;
    const finish = (reply) => {
      if (slot.timer !== null) {
        clearTimeout(slot.timer);
        slot.timer = null;
      }
      if (slot.id !== id) return;
      slot.busy = false;
      slot.resolve = null;
      if ("puzzle" in reply) {
        const puzzle = this.parsePuzzle(reply.puzzle);
        if (puzzle) {
          onDone(puzzle);
          return;
        }
      }
      onDone(null);
    };
    slot.resolve = finish;
    slot.timer = setTimeout(() => {
      if (slot.id !== id || !slot.resolve) return;
      this.markWorkersBroken();
    }, this.workerDeadMs);
    try {
      slot.worker.postMessage({ id, difficulty, seed, variant });
    } catch {
      this.workerBroken = true;
      finish({ id, error: "postMessage failed" });
    }
  }
  makeOnMainThread(difficulty, seed, variant) {
    return new Promise(
      (resolve, reject) => setTimeout(() => {
        try {
          resolve(this.generate(difficulty, seed, variant));
        } catch (error) {
          reject(error);
        }
      }, 0)
    );
  }
  /** Drop every worker and fail their in-flight jobs so callers fall back to the main thread. */
  markWorkersBroken() {
    this.workerBroken = true;
    this.workerProven = false;
    const pending = this.workerPool.splice(0);
    for (const pooled of pending) {
      if (pooled.timer !== null) clearTimeout(pooled.timer);
      pooled.timer = null;
      const reply = pooled.resolve;
      pooled.resolve = null;
      pooled.busy = false;
      try {
        pooled.worker.terminate();
      } catch {
      }
      reply?.({ id: pooled.id, error: "worker failed" });
    }
  }
  acquireIdleWorker() {
    if (this.disposed || this.workerBroken) return null;
    const idle = this.workerPool.find((pooled2) => !pooled2.busy);
    if (idle) return idle;
    if (this.workerPool.length >= MAX_WORKERS) return null;
    let worker = null;
    try {
      worker = this.spawnWorker();
    } catch {
      worker = null;
    }
    if (!worker) {
      this.workerBroken = true;
      return null;
    }
    const pooled = { worker, busy: false, resolve: null, id: 0, timer: null };
    worker.onmessage = (event) => pooled.resolve?.(event.data);
    worker.onerror = () => this.markWorkersBroken();
    this.workerPool.push(pooled);
    return pooled;
  }
}
const DIFFICULTIES = ["easy", "medium", "hard", "expert"];
const isDifficulty = (value) => typeof value === "string" && DIFFICULTIES.includes(value);
const SCHEMA_VERSION = 1;
const emptyStats = () => ({
  easy: { completed: 0, noHints: 0, bestMs: null },
  medium: { completed: 0, noHints: 0, bestMs: null },
  hard: { completed: 0, noHints: 0, bestMs: null },
  expert: { completed: 0, noHints: 0, bestMs: null }
});
function defaultSettings() {
  return { hintEnabled: true, revealEnabled: true, warnWrong: false, autoAssist: false, extra: {} };
}
function defaultSaveData(definition) {
  const stats = {};
  for (const variant of definition.variants) stats[variant.id] = emptyStats();
  return {
    v: SCHEMA_VERSION,
    settings: defaultSettings(),
    variant: definition.variants[0]?.id ?? "",
    difficulty: "easy",
    stats,
    main: null,
    dailies: {},
    streak: emptyStreak(),
    tutorialSeen: false,
    extra: {}
  };
}
function parseDifficultyStat(raw) {
  const fields = isPlainObject(raw) ? raw : {};
  const completed = isIntegerInRange(fields.completed, 0, 1e9) ? fields.completed : 0;
  const noHints = isIntegerInRange(fields.noHints, 0, completed) ? fields.noHints : 0;
  const bestMs = typeof fields.bestMs === "number" && Number.isFinite(fields.bestMs) && fields.bestMs >= 0 ? Math.round(fields.bestMs) : null;
  return { completed, noHints, bestMs };
}
function parseSettings(raw) {
  const defaults = defaultSettings();
  if (!isPlainObject(raw)) return defaults;
  const readBoolean = (value, fallback) => typeof value === "boolean" ? value : fallback;
  const extra = {};
  if (isPlainObject(raw.extra)) {
    for (const [key, value] of Object.entries(raw.extra)) {
      if (typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) extra[key] = value;
    }
  }
  return {
    hintEnabled: readBoolean(raw.hintEnabled, defaults.hintEnabled),
    revealEnabled: readBoolean(raw.revealEnabled, defaults.revealEnabled),
    warnWrong: readBoolean(raw.warnWrong, defaults.warnWrong),
    autoAssist: readBoolean(raw.autoAssist, defaults.autoAssist),
    extra
  };
}
function isValidSavedSession(definition, raw) {
  if (!isPlainObject(raw)) return false;
  const puzzle = definition.parsePuzzle(raw.puzzle);
  return !!puzzle && definition.parseBoard(puzzle, raw.board) !== null;
}
function parseDailies(definition, raw, today) {
  const records = {};
  if (!isPlainObject(raw)) return records;
  const oldestRecordDate = shiftDate(today, -400);
  const oldestBoardDate = shiftDate(today, -3);
  for (const value of Object.values(raw)) {
    if (!isPlainObject(value)) continue;
    const date = value.date;
    if (!isDateKey(date) || date < oldestRecordDate) continue;
    if (!isDifficulty(value.difficulty)) continue;
    const variant = typeof value.variant === "string" ? value.variant : "";
    if (variant !== "" && !definition.variants.some((knownVariant) => knownVariant.id === variant)) continue;
    const status = value.status === "done" ? "done" : value.status === "playing" ? "playing" : null;
    if (!status) continue;
    const elapsedMs = typeof value.elapsedMs === "number" && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 ? Math.round(value.elapsedMs) : 0;
    let save = null;
    if (status === "playing" && date >= oldestBoardDate && isValidSavedSession(definition, value.save)) save = value.save;
    if (status === "playing" && !save) continue;
    const key = variant ? `${date}|${value.difficulty}|${variant}` : `${date}|${value.difficulty}`;
    records[key] = { date, difficulty: value.difficulty, variant, status, elapsedMs, noHints: value.noHints === true, save };
  }
  return records;
}
function parseSaveData(definition, raw, parseExtra, today = dateKey()) {
  const defaults = defaultSaveData(definition);
  if (!isPlainObject(raw)) return defaults;
  const stats = {};
  const rawStats = isPlainObject(raw.stats) ? raw.stats : {};
  for (const variantInfo of definition.variants) {
    const savedVariantStats = isPlainObject(rawStats[variantInfo.id]) ? rawStats[variantInfo.id] : {};
    const variantStats = emptyStats();
    for (const difficulty2 of DIFFICULTIES) variantStats[difficulty2] = parseDifficultyStat(savedVariantStats[difficulty2]);
    stats[variantInfo.id] = variantStats;
  }
  const variant = typeof raw.variant === "string" && definition.variants.some((knownVariant) => knownVariant.id === raw.variant) ? raw.variant : defaults.variant;
  const difficulty = isDifficulty(raw.difficulty) ? raw.difficulty : defaults.difficulty;
  let main = null;
  if (isValidSavedSession(definition, raw.main) && raw.main.mode === "level" && !raw.main.solved) main = raw.main;
  return {
    v: SCHEMA_VERSION,
    settings: parseSettings(raw.settings),
    variant,
    difficulty,
    stats,
    main,
    dailies: parseDailies(definition, raw.dailies, today),
    streak: parseStreak(raw.streak),
    tutorialSeen: raw.tutorialSeen === true,
    extra: parseExtra ? parseExtra(raw.extra) : isPlainObject(raw.extra) ? { ...raw.extra } : {}
  };
}
async function loadSaveData(definition, storage, parseExtra, today) {
  const text = await storage.get(definition.storageKey);
  if (!text) return defaultSaveData(definition);
  try {
    return parseSaveData(definition, JSON.parse(text), parseExtra, today);
  } catch {
    return defaultSaveData(definition);
  }
}
const HISTORY_LIMIT = 400;
class Session {
  constructor(definition, puzzle, board, meta) {
    __publicField(this, "definition");
    __publicField(this, "puzzle");
    __publicField(this, "board");
    __publicField(this, "meta");
    __publicField(this, "clock");
    __publicField(this, "undoStack", []);
    __publicField(this, "redoStack", []);
    __publicField(this, "strokeBase", null);
    __publicField(this, "strokeChanged", false);
    /** Bumped by every board change, so a view can skip redraws that change nothing. */
    __publicField(this, "editCount", 0);
    __publicField(this, "usedHelp");
    __publicField(this, "solved");
    __publicField(this, "hint", null);
    /** Cells given by Reveal a moment ago (for a short flash). */
    __publicField(this, "revealedCells", []);
    this.definition = definition;
    this.puzzle = puzzle;
    this.board = board;
    this.meta = meta;
    this.clock = new Stopwatch(meta.elapsedMs ?? 0);
    this.usedHelp = meta.usedHelp ?? false;
    this.solved = meta.solved ?? false;
  }
  get mode() {
    return this.meta.mode;
  }
  get level() {
    return this.meta.level;
  }
  get date() {
    return this.meta.date;
  }
  get canUndo() {
    return this.undoStack.length > 0 && !this.solved;
  }
  get canRedo() {
    return this.redoStack.length > 0 && !this.solved;
  }
  static create(definition, puzzle, meta) {
    return new Session(definition, puzzle, definition.newBoard(puzzle), meta);
  }
  /** Rebuild a session from storage; null if anything in it does not hold up. */
  static restore(definition, raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const saved = raw;
    if (saved.mode !== "level" && saved.mode !== "daily") return null;
    const puzzle = definition.parsePuzzle(saved.puzzle);
    if (!puzzle) return null;
    const board = definition.parseBoard(puzzle, saved.board);
    if (!board) return null;
    const level = typeof saved.level === "number" && Number.isInteger(saved.level) && saved.level >= 0 ? saved.level : 0;
    const date = typeof saved.date === "string" ? saved.date : null;
    const elapsedMs = typeof saved.elapsedMs === "number" && Number.isFinite(saved.elapsedMs) && saved.elapsedMs >= 0 ? saved.elapsedMs : 0;
    const solved = saved.solved === true && definition.isSolved(puzzle, board);
    return new Session(definition, puzzle, board, { mode: saved.mode, level, date, usedHelp: saved.usedHelp === true, elapsedMs, solved });
  }
  serialize() {
    return {
      puzzle: this.puzzle,
      board: this.board,
      mode: this.meta.mode,
      level: this.meta.level,
      date: this.meta.date,
      usedHelp: this.usedHelp,
      elapsedMs: Math.round(this.clock.elapsedMs()),
      solved: this.solved
    };
  }
  /* --------------------------------------------------------------- editing */
  beginStroke() {
    if (this.solved) return;
    this.strokeBase = this.board;
    this.strokeChanged = false;
  }
  /** Show a new board without making it a step of its own (see endStroke). Returns whether it differs. */
  setBoard(board) {
    if (this.solved || this.definition.boardsEqual(this.board, board)) return false;
    this.board = board;
    this.strokeChanged = true;
    this.editCount++;
    this.hint = null;
    this.revealedCells = [];
    return true;
  }
  /** Close a stroke. Returns true when it changed the board (one step of history). */
  endStroke() {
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
  commit(board) {
    this.beginStroke();
    this.setBoard(board);
    return this.endStroke();
  }
  undo() {
    const previous = this.undoStack.pop();
    if (previous === void 0 || this.solved) return false;
    this.redoStack.push(this.board);
    this.board = previous;
    this.editCount++;
    this.hint = null;
    this.revealedCells = [];
    return true;
  }
  redo() {
    const next = this.redoStack.pop();
    if (next === void 0 || this.solved) return false;
    this.undoStack.push(this.board);
    this.board = next;
    this.editCount++;
    this.hint = null;
    this.revealedCells = [];
    return true;
  }
  /** Redraw the game's automatic marks in place (not a step of history). Returns whether anything changed. */
  refreshAutoMarks(enabled) {
    const autoMarks = this.definition.autoMarks;
    if (!autoMarks || this.solved) return false;
    const next = autoMarks.apply(this.puzzle, this.board, enabled);
    if (this.definition.boardsEqual(this.board, next)) return false;
    this.board = next;
    this.editCount++;
    return true;
  }
  /** Clear the board (help already used still counts). */
  restart() {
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
  checkSolved() {
    if (!this.solved && this.definition.isSolved(this.puzzle, this.board)) {
      this.solved = true;
      this.hint = null;
      this.clock.pause();
    }
    return this.solved;
  }
  get hasProgress() {
    return this.definition.hasProgress(this.puzzle, this.board);
  }
  conflicts() {
    return this.solved ? [] : this.definition.conflicts(this.puzzle, this.board);
  }
  wrongCells() {
    return this.solved ? [] : this.definition.wrongCells(this.puzzle, this.board);
  }
}
const emptyViewState = () => ({ notice: null, completion: null, actionCount: 0 });
class GameStore {
  constructor(dependencies, data) {
    __publicField(this, "dependencies");
    __publicField(this, "data");
    __publicField(this, "definition");
    __publicField(this, "viewState", emptyViewState());
    __publicField(this, "loading", false);
    /** The level in hand. */
    __publicField(this, "levelSession", null);
    /** The daily puzzle in hand. It never replaces the level. */
    __publicField(this, "dailySession", null);
    __publicField(this, "activeSlot", "main");
    __publicField(this, "listeners", /* @__PURE__ */ new Set());
    __publicField(this, "pauseListeners", /* @__PURE__ */ new Set());
    __publicField(this, "pendingWrite", Promise.resolve());
    __publicField(this, "saveTimer", null);
    __publicField(this, "hasUnsavedChanges", false);
    /** Bumped when everything is deleted, so a puzzle still being made is thrown away. */
    __publicField(this, "dataGeneration", 0);
    __publicField(this, "dailyLoadsInProgress", /* @__PURE__ */ new Map());
    /** The game screen is showing, so a puzzle put in hand starts its stopwatch at once. */
    __publicField(this, "clockWanted", false);
    this.dependencies = dependencies;
    this.definition = dependencies.definition;
    this.data = data;
  }
  static async create(dependencies) {
    const today = (dependencies.today ?? dateKey)();
    const data = await loadSaveData(dependencies.definition, dependencies.storage, dependencies.parseExtra, today);
    const store = new GameStore(dependencies, data);
    if (data.main) {
      const session = Session.restore(dependencies.definition, data.main);
      if (session) {
        store.levelSession = session;
        data.variant = session.puzzle.variant;
        data.difficulty = session.puzzle.difficulty;
      } else data.main = null;
    }
    return store;
  }
  warmUp() {
    this.dependencies.source.prefetch?.(this.data.difficulty, this.data.variant);
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  /** Tell the screens something changed. */
  notifyListeners() {
    for (const listener of Array.from(this.listeners)) listener();
  }
  today() {
    return (this.dependencies.today ?? dateKey)();
  }
  /* ------------------------------------------------------------ persistence */
  /** Wait until everything queued for storage has been written. */
  flush() {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.hasUnsavedChanges) this.writeNow();
    return this.pendingWrite;
  }
  /** Save soon (changes in quick succession are written once). Games call this after touching `data.extra`. */
  save() {
    this.hasUnsavedChanges = true;
    const delay = this.dependencies.saveDelayMs ?? 150;
    if (delay <= 0) {
      this.writeNow();
      return;
    }
    if (this.saveTimer === null) this.saveTimer = setTimeout(() => this.onSaveTimer(), delay);
  }
  onSaveTimer() {
    this.saveTimer = null;
    if (this.hasUnsavedChanges) this.writeNow();
  }
  writeNow() {
    this.hasUnsavedChanges = false;
    this.copySessionsIntoSaveData();
    const json = JSON.stringify(this.data);
    this.pendingWrite = this.pendingWrite.then(() => this.dependencies.storage.set(this.definition.storageKey, json)).catch(() => void 0);
  }
  /** Copy the boards in hand into the save document. */
  copySessionsIntoSaveData() {
    this.data.main = this.levelSession && !this.levelSession.solved ? this.levelSession.serialize() : null;
    const daily = this.dailySession;
    if (daily?.date) {
      const record = this.data.dailies[this.dailyKeyFor(daily.date, daily.puzzle.difficulty, daily.puzzle.variant)];
      if (record) {
        record.save = daily.solved ? null : daily.serialize();
        if (record.status === "playing") record.elapsedMs = Math.round(daily.clock.elapsedMs());
      }
    }
  }
  /* ---------------------------------------------------------------- derived */
  get game() {
    return this.activeSlot === "daily" ? this.dailySession : this.levelSession;
  }
  get variant() {
    return this.data.variant;
  }
  get difficulty() {
    return this.data.difficulty;
  }
  get settings() {
    return this.data.settings;
  }
  statsFor(variant, difficulty) {
    var _a;
    return ((_a = this.data.stats)[variant] ?? (_a[variant] = emptyStats()))[difficulty];
  }
  get currentStats() {
    return this.statsFor(this.data.variant, this.data.difficulty);
  }
  /** The level of a difficulty is the number completed, plus one. */
  levelFor(variant, difficulty) {
    return this.statsFor(variant, difficulty).completed + 1;
  }
  get level() {
    return this.levelFor(this.data.variant, this.data.difficulty);
  }
  /** Is there an unfinished level (or daily, when `mode` is given)? */
  hasGameInProgress(mode = "level") {
    const session = mode === "daily" ? this.dailySession : this.levelSession;
    return !!session && !session.solved;
  }
  /** ...with something done on it, so that replacing it would lose work? */
  hasUnsavedProgress(mode = "level") {
    const session = mode === "daily" ? this.dailySession : this.levelSession;
    return !!session && !session.solved && session.hasProgress;
  }
  /** The level in hand matches what Home has selected. */
  levelMatchesSelection() {
    const session = this.levelSession;
    return !!session && !session.solved && session.puzzle.variant === this.data.variant && session.puzzle.difficulty === this.data.difficulty;
  }
  setting(key, fallback) {
    const value = this.data.settings.extra[key];
    return typeof value === typeof fallback ? value : fallback;
  }
  setSetting(key, value) {
    this.data.settings.extra[key] = value;
    if (key === this.definition.autoMarks?.setting && this.game) this.refreshAutoMarks(this.game);
    this.save();
    this.notifyListeners();
  }
  setFlag(key, value) {
    this.data.settings[key] = value;
    this.save();
    this.notifyListeners();
  }
  /* --------------------------------------------------------------- the clock */
  /** Time on the game being looked at. */
  elapsedMs() {
    return this.game ? this.game.clock.elapsedMs() : 0;
  }
  get clockRunning() {
    return !!this.game && this.game.clock.running;
  }
  /** Something else with a clock (a ribbon) asks to be told when the clocks stop. */
  onPause(listener) {
    this.pauseListeners.add(listener);
  }
  pauseClock() {
    this.clockWanted = false;
    this.stopClocks();
    for (const listener of this.pauseListeners) listener();
  }
  stopClocks() {
    this.levelSession?.clock.pause();
    this.dailySession?.clock.pause();
  }
  /** Start the stopwatch of the game on screen (only while the game screen is the visible one). */
  resumeClock() {
    this.clockWanted = true;
    const session = this.game;
    if (session && !session.solved) session.clock.start();
  }
  /** Save the elapsed time of the game on screen. */
  checkpoint() {
    this.save();
  }
  /* ------------------------------------------------------------- selections */
  setVariant(variant) {
    if (!this.definition.variants.some((knownVariant) => knownVariant.id === variant) || variant === this.data.variant) return;
    this.data.variant = variant;
    this.save();
    this.notifyListeners();
    this.warmUp();
  }
  setDifficulty(difficulty) {
    if (difficulty === this.data.difficulty) return;
    this.data.difficulty = difficulty;
    this.save();
    this.notifyListeners();
    this.warmUp();
  }
  /* ----------------------------------------------------------------- levels */
  /** Play: continue the level in hand if it matches the selection, otherwise start the selected one. */
  async play() {
    if (this.levelMatchesSelection()) {
      this.switchTo("main");
      this.notifyListeners();
      return;
    }
    await this.startLevel();
  }
  /** Make the level of the selected variant and difficulty and put it in hand. */
  async startLevel() {
    if (this.loading) return;
    const { variant, difficulty } = this.data;
    const level = this.levelFor(variant, difficulty);
    this.loading = true;
    this.notifyListeners();
    const generation = this.dataGeneration;
    try {
      const puzzle = await this.dependencies.source.request(difficulty, this.dependencies.seed ? this.dependencies.seed() : null, variant);
      if (generation !== this.dataGeneration) return;
      this.levelSession = Session.create(this.definition, puzzle, { mode: "level", level, date: null });
      this.switchTo("main");
      this.viewState = emptyViewState();
      this.save();
    } finally {
      this.loading = false;
      this.notifyListeners();
    }
    this.dependencies.source.prefetch?.(difficulty, variant);
  }
  /** Start a level from a given seed (used by the tests). */
  async startSeeded(difficulty, seed, variant) {
    this.data.difficulty = difficulty;
    this.data.variant = variant;
    this.loading = true;
    this.notifyListeners();
    try {
      const puzzle = await this.dependencies.source.request(difficulty, seed, variant);
      this.levelSession = Session.create(this.definition, puzzle, { mode: "level", level: this.levelFor(variant, difficulty), date: null });
      this.switchTo("main");
      this.save();
    } finally {
      this.loading = false;
      this.notifyListeners();
    }
  }
  /** Look at the level in hand (after a daily was on screen). */
  showLevel() {
    if (this.activeSlot === "main") return;
    this.switchTo("main");
    this.notifyListeners();
  }
  switchTo(slot) {
    this.stopClocks();
    this.activeSlot = slot;
    this.viewState = emptyViewState();
    if (this.game) this.refreshAutoMarks(this.game);
    if (this.clockWanted) this.resumeClock();
  }
  /** Is the game's Auto-X style switch on? */
  autoMarksOn() {
    const autoMarks = this.definition.autoMarks;
    return !!autoMarks && this.setting(autoMarks.setting, false);
  }
  /** Redraw the automatic marks of a session (never a step of history). */
  refreshAutoMarks(session) {
    return session.refreshAutoMarks(this.autoMarksOn());
  }
  /* ----------------------------------------------------------------- dailies */
  /** Daily puzzles use the empty variant for the game's first variant, so the hub can count them. */
  dailyVariantKey(variant) {
    return variant === (this.definition.variants[0]?.id ?? "") ? "" : variant;
  }
  dailyKeyFor(date, difficulty, variant) {
    return dailyKey(date, difficulty, this.dailyVariantKey(variant));
  }
  dailyRecord(difficulty, date = this.today(), variant = this.definition.variants[0]?.id ?? "") {
    return this.data.dailies[this.dailyKeyFor(date, difficulty, variant)];
  }
  /** How many of the four daily puzzles of a day (in a variant) are solved. */
  dailiesDone(date = this.today(), variant = this.definition.variants[0]?.id ?? "") {
    return DAILY_DIFFICULTIES.filter((difficulty) => this.dailyRecord(difficulty, date, variant)?.status === "done").length;
  }
  /** How many dailies a day holds in all: four per variant (a game with two inks has eight). */
  dailyTotal() {
    return DAILY_DIFFICULTIES.length * Math.max(1, this.definition.variants.length);
  }
  /** How many of the day's dailies are solved, counting every variant. */
  dailiesDoneAll(date = this.today()) {
    return this.definition.variants.reduce((sum, variant) => sum + this.dailiesDone(date, variant.id), 0);
  }
  /** Days in a row (up to today or yesterday) with every daily solved. */
  streak() {
    return liveStreak(this.data.streak, this.today());
  }
  bestStreak() {
    return this.data.streak.best;
  }
  /** Remember that the tutorial was opened, so it does not open by itself again. */
  markTutorialSeen() {
    if (this.data.tutorialSeen) return;
    this.data.tutorialSeen = true;
    this.save();
  }
  /** Is this the daily puzzle that is open on screen? */
  isOpenDaily(difficulty, date, variant) {
    const session = this.dailySession;
    return !!session && session.date === date && session.puzzle.difficulty === difficulty && session.puzzle.variant === variant;
  }
  /** Open a daily puzzle: the saved board if there is one, otherwise a fresh one from the day's seed. */
  async openDaily(difficulty, date = this.today(), variant = this.definition.variants[0]?.id ?? "") {
    const key = this.dailyKeyFor(date, difficulty, variant);
    if (this.isOpenDaily(difficulty, date, variant)) {
      this.switchTo("daily");
      this.notifyListeners();
      return;
    }
    const pending = this.dailyLoadsInProgress.get(key);
    if (pending) return pending;
    const job = this.loadDaily(key, difficulty, date, variant).finally(() => this.dailyLoadsInProgress.delete(key));
    this.dailyLoadsInProgress.set(key, job);
    return job;
  }
  async loadDaily(key, difficulty, date, variant) {
    const existing = this.data.dailies[key];
    this.loading = true;
    this.notifyListeners();
    const generation = this.dataGeneration;
    try {
      let session = null;
      if (existing?.status === "playing" && existing.save) session = Session.restore(this.definition, existing.save);
      if (!session) {
        const seed = dailySeed(this.definition.id, difficulty, date, this.dailyVariantKey(variant));
        const puzzle = await this.dependencies.source.request(difficulty, seed, variant);
        if (generation !== this.dataGeneration) return;
        session = Session.create(this.definition, puzzle, { mode: "daily", level: 0, date });
        if (existing?.status === "done") {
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
        this.data.dailies[key] = { date, difficulty, variant: this.dailyVariantKey(variant), status: "playing", elapsedMs: 0, noHints: false, save: null };
      }
      this.switchTo("daily");
      this.save();
    } finally {
      this.loading = false;
      this.notifyListeners();
    }
  }
  /* ---------------------------------------------------------------- playing */
  /** The window the board view uses to change the game. */
  boardHost() {
    return {
      puzzle: () => this.game.puzzle,
      board: () => this.game.board,
      commit: (board) => this.commit(board),
      beginStroke: () => this.beginStroke(),
      setBoard: (board) => this.setBoard(board),
      endStroke: () => this.endStroke(),
      setting: (key, fallback) => key === "assist" ? this.data.settings.autoAssist : this.setting(key, fallback),
      notice: (text) => this.showNotice(text, "info")
    };
  }
  showNotice(text, tone = "info") {
    this.viewState.notice = { text, tone };
    this.viewState.actionCount++;
    this.notifyListeners();
  }
  dismissHint() {
    const session = this.game;
    if (!session?.hint && !this.viewState.notice) return;
    if (session) session.hint = null;
    this.viewState.notice = null;
    this.viewState.actionCount++;
    this.notifyListeners();
  }
  /** Dismiss the finished-puzzle card (Home and Next do this). */
  closeCompletion() {
    this.viewState.completion = null;
  }
  commit(board) {
    this.beginStroke();
    this.setBoard(board);
    this.endStroke();
  }
  beginStroke() {
    this.game?.beginStroke();
  }
  setBoard(board) {
    const session = this.game;
    if (!session) return;
    if (session.setBoard(board)) {
      this.viewState.notice = null;
      this.viewState.actionCount++;
      this.notifyListeners();
    }
  }
  endStroke() {
    const session = this.game;
    if (!session) return;
    if (session.endStroke()) {
      this.viewState.actionCount++;
      this.afterBoardChange(session);
    }
  }
  afterBoardChange(session) {
    this.refreshAutoMarks(session);
    if (this.data.settings.warnWrong && session.wrongCells().length > 0) session.usedHelp = true;
    if (session.checkSolved()) this.recordCompletion(session);
    this.save();
    this.notifyListeners();
  }
  undo() {
    const session = this.game;
    if (session?.undo()) {
      this.viewState.notice = null;
      this.viewState.actionCount++;
      this.afterBoardChange(session);
    }
  }
  redo() {
    const session = this.game;
    if (session?.redo()) {
      this.viewState.notice = null;
      this.viewState.actionCount++;
      this.afterBoardChange(session);
    }
  }
  restart() {
    const session = this.game;
    if (!session || session.solved) return;
    session.restart();
    this.refreshAutoMarks(session);
    this.viewState.notice = null;
    this.viewState.actionCount++;
    this.save();
    this.notifyListeners();
  }
  useHint() {
    const session = this.game;
    if (!session || session.solved) return null;
    const hint = this.definition.hint(session.puzzle, session.board);
    this.viewState.actionCount++;
    if (!hint) {
      this.viewState.notice = { text: "There is nothing to suggest right now.", tone: "info" };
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
  useReveal() {
    const session = this.game;
    if (!session || session.solved) return;
    const step = this.definition.reveal(session.puzzle, session.board);
    this.viewState.actionCount++;
    if (!step) {
      this.viewState.notice = { text: "Nothing left to reveal.", tone: "info" };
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
  conflicts() {
    return this.game?.conflicts() ?? [];
  }
  wrongCells() {
    return this.data.settings.warnWrong ? this.game?.wrongCells() ?? [] : [];
  }
  /* -------------------------------------------------------------- completion */
  recordCompletion(session) {
    const noHints = !session.usedHelp;
    const elapsedMs = Math.round(session.clock.elapsedMs());
    if (session.mode === "daily" && session.date) {
      const key = this.dailyKeyFor(session.date, session.puzzle.difficulty, session.puzzle.variant);
      const record = this.data.dailies[key];
      if (record) {
        record.status = "done";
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
  async nextLevel() {
    this.viewState.completion = null;
    this.showLevel();
    await this.startLevel();
  }
  /* ------------------------------------------------------------ erase it all */
  async deleteAllData() {
    this.dataGeneration++;
    this.pauseClock();
    this.levelSession = null;
    this.dailySession = null;
    this.activeSlot = "main";
    this.dailyLoadsInProgress.clear();
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.hasUnsavedChanges = false;
    this.data = {
      ...this.data,
      v: this.data.v,
      settings: { hintEnabled: true, revealEnabled: true, warnWrong: false, autoAssist: false, extra: {} },
      variant: this.definition.variants[0]?.id ?? "",
      difficulty: "easy",
      stats: Object.fromEntries(this.definition.variants.map((variantInfo) => [variantInfo.id, emptyStats()])),
      main: null,
      dailies: {},
      streak: emptyStreak(),
      tutorialSeen: false,
      extra: this.dependencies.parseExtra ? this.dependencies.parseExtra(void 0) : {}
    };
    this.viewState = emptyViewState();
    this.pendingWrite = this.pendingWrite.then(() => this.dependencies.storage.remove(this.definition.storageKey)).catch(() => void 0);
    await this.pendingWrite;
    this.notifyListeners();
  }
}
function createDailyScreen(context) {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;
  const dateLine = createElement("p", { class: "daily-date" });
  const streakBanner = createStreakBanner();
  let openingKey = null;
  const sets = definition.variants.map((variantInfo) => {
    const list = createDailyList(async (difficulty) => {
      if (store.loading || openingKey) return;
      openingKey = `${variantInfo.id}|${difficulty}`;
      context.update();
      try {
        await store.openDaily(difficulty, store.today(), variantInfo.id);
        if (store.game?.mode === "daily") context.navigate("game");
      } finally {
        openingKey = null;
        context.update();
      }
    });
    return { variant: variantInfo.id, list, heading: hasVariants ? createElement("h2", { class: "daily-set" }, variantInfo.label) : null };
  });
  const element = createElement(
    "section",
    { class: "daily", "aria-label": "Daily puzzles" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close daily puzzles", html: ICONS.close, onClick: () => context.navigate("home") }),
      createElement("span")
    ),
    createElement(
      "div",
      { class: "page" },
      createElement("h1", null, "Daily puzzles"),
      dateLine,
      streakBanner.element,
      ...sets.flatMap((set) => [set.heading, set.list.element]),
      createElement(
        "p",
        { class: "fine" },
        `Everyone gets the same ${hasVariants ? `${DAILY_DIFFICULTIES.length * definition.variants.length} puzzles` : "four puzzles"} each day${hasVariants ? `: ${DAILY_DIFFICULTIES.length} for each ${definition.variantTitle.toLowerCase()} choice` : ""}. Your time is kept while the puzzle is open, even if you close the browser, and each puzzle is saved on this device. A new set arrives at midnight.`
      )
    )
  );
  return {
    element,
    update() {
      const today = dateKey();
      const total = store.dailyTotal();
      const done = store.dailiesDoneAll(today);
      dateLine.textContent = `${formatDate(today)} · ${done} of ${total} solved`;
      streakBanner.update(store.streak(), store.bestStreak(), done, total);
      for (const set of sets) {
        set.list.update(
          DAILY_DIFFICULTIES.map((difficulty) => {
            const record = store.dailyRecord(difficulty, today, set.variant);
            const isOpen = store.isOpenDaily(difficulty, today, set.variant);
            return {
              difficulty,
              label: capitalize(difficulty),
              status: record ? record.status : "none",
              elapsedMs: isOpen ? store.elapsedMs() : record?.elapsedMs ?? 0,
              noHints: record?.noHints ?? false,
              detail: ui.dailyDetail?.(difficulty),
              opening: openingKey === `${set.variant}|${difficulty}`
            };
          })
        );
      }
    }
  };
}
const DIFFICULTY_OPTIONS = DIFFICULTIES.map((difficulty) => ({ value: difficulty, label: capitalize(difficulty) }));
function entryButton(label, icon, onClick, chip, feature = false) {
  return createElement(
    "button",
    { type: "button", class: feature ? "entry entry-feature" : "entry", "aria-label": label, onClick },
    createElement("span", { class: "ico", html: icon }),
    createElement("span", { class: "name" }, label),
    chip,
    createElement("span", { class: "chev", html: ICONS.chevron })
  );
}
function createHomeScreen(context) {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;
  const levelText = createElement("span");
  const progressChip = createElement("span", { class: "chip", hidden: true }, "In progress");
  const playButton = createElement("button", { type: "button", class: "btn-primary", "aria-label": "Play" }, "Play");
  const variantControl = createSegmentedControl(definition.variantTitle, definition.variants.map((variantInfo) => ({ value: variantInfo.id, label: variantInfo.label })), store.variant, (to) => store.setVariant(to));
  const difficultyControl = createSegmentedControl("Difficulty", DIFFICULTY_OPTIONS, store.difficulty, (to) => store.setDifficulty(to));
  const completedValue = createElement("div", { class: "value", "data-stat": "completed" }, "0");
  const noHintsValue = createElement("div", { class: "value", "data-stat": "no-hints" }, "0");
  const bestTimeValue = createElement("div", { class: "value", "data-stat": "best" }, "–");
  const statCard = createElement(
    "button",
    { type: "button", class: "stat-card", "aria-label": "Statistics", onClick: () => context.navigate("stats") },
    createElement("div", null, completedValue, createElement("div", { class: "label" }, "Completed")),
    createElement("div", null, noHintsValue, createElement("div", { class: "label" }, "No hints")),
    createElement("div", null, bestTimeValue, createElement("div", { class: "label" }, "Best time"))
  );
  statCard.style.setProperty("--cols", "3");
  const dailyChip = createElement("span", { class: "chip chip-accent", "data-stat": "daily-done" }, "0/4");
  const streakCount = createElement("span", { "data-stat": "streak" }, "0");
  const streakChip = createElement("span", { class: "chip chip-streak", title: "Daily streak: days in a row with every daily solved" }, createElement("span", { html: ICONS.flame }), streakCount);
  const dailyButton = entryButton("Daily puzzles", ICONS.calendar, () => context.navigate("daily"), createElement("span", { class: "chips" }, streakChip, dailyChip), true);
  const rulesButton = entryButton("How to play", ICONS.rules, () => context.navigate("rules"));
  const tutorialButton = ui.tutorial ? entryButton("Tutorial", ICONS.tutorial, () => context.navigate("tutorial")) : null;
  playButton.addEventListener("click", async () => {
    if (store.loading) return;
    if (!store.levelMatchesSelection() && store.hasUnsavedProgress("level")) {
      const ok = await context.confirm({
        title: "Start a new puzzle?",
        body: "Your unfinished puzzle will be replaced by the one you chose. Puzzles you have completed are not affected.",
        confirmLabel: "Start new puzzle",
        danger: true
      });
      if (!ok) return;
    }
    const spinnerTimer = setTimeout(() => playButton.classList.add("busy"), 160);
    try {
      await store.play();
    } finally {
      clearTimeout(spinnerTimer);
      playButton.classList.remove("busy");
    }
    if (store.game) context.navigate("game");
  });
  const element = createElement(
    "section",
    { class: "home", "aria-label": "Home" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "All puzzles", html: ICONS.back, onClick: () => context.exit() }),
      createElement(
        "div",
        { class: "topbar-end" },
        createElement("button", { type: "button", class: "icon-btn", "aria-label": "Statistics", html: ICONS.stats, onClick: () => context.navigate("stats") }),
        createElement("button", { type: "button", class: "icon-btn", "aria-label": "Settings", html: ICONS.settings, onClick: () => context.navigate("settings") })
      )
    ),
    createElement(
      "main",
      { class: "home-main" },
      createElement(
        "div",
        { class: "logo" },
        createElement("div", { class: "logo-tile", html: ui.logo }),
        createElement("h1", null, definition.name.toUpperCase()),
        createElement("p", null, ui.tagline)
      ),
      createElement("div", { class: "play-block" }, createElement("div", { class: "level-line" }, levelText, progressChip), playButton),
      hasVariants ? variantControl.element : null,
      difficultyControl.element,
      statCard,
      createElement("div", { class: "home-links" }, dailyButton, ...ui.homeEntries?.(context) ?? [], tutorialButton, rulesButton)
    )
  );
  return {
    element,
    update() {
      const label = hasVariants ? `${definition.variants.find((variantInfo) => variantInfo.id === store.variant)?.label ?? ""} · ` : "";
      levelText.textContent = `Level ${store.level} · ${label}${capitalize(store.difficulty)}`;
      progressChip.hidden = !store.levelMatchesSelection();
      dailyChip.textContent = `${store.dailiesDoneAll(store.today())}/${store.dailyTotal()}`;
      const streak = store.streak();
      streakCount.textContent = String(streak);
      streakChip.classList.toggle("lit", streak > 0);
      streakChip.setAttribute("aria-label", `${streak}-day daily streak`);
      variantControl.setValue(store.variant);
      difficultyControl.setValue(store.difficulty);
      const stats = store.currentStats;
      completedValue.textContent = String(stats.completed);
      noHintsValue.textContent = String(stats.noHints);
      bestTimeValue.textContent = stats.bestMs === null ? "–" : formatDuration(stats.bestMs);
    }
  };
}
const TOAST_DURATION_MS = 4500;
const COMPLETION_DELAY_MS = 1e3;
function actionButton(kind, label, icon, onClick) {
  return createElement("button", { type: "button", class: `action ${kind}`, "aria-label": label, onClick }, createElement("span", { html: icon }), createElement("span", null, label));
}
function createGameScreen(context) {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;
  const boardView = ui.createBoardView(store.boardHost());
  const levelLabel = createElement("div", { class: "level" }, "Level 1");
  const subtitle = createElement("div", { class: "sub" }, "");
  const boardArea = createElement("div", { class: "board-area" }, boardView.element);
  const hintCard = createElement("div", { class: "hint-card", role: "status", "aria-live": "polite", hidden: true });
  hintCard.addEventListener("click", () => store.dismissHint());
  const toast = createElement("div", { class: "toast", role: "status", "aria-live": "polite", hidden: true });
  const undoButton = actionButton("undo", "Undo", ICONS.undo, () => store.undo());
  const redoButton = actionButton("redo", "Redo", ICONS.redo, () => store.redo());
  const hintButton = actionButton("hint", "Hint", ICONS.hint, () => store.useHint());
  const revealButton = actionButton("reveal", "Reveal", ICONS.reveal, () => store.useReveal());
  const restartButton = actionButton("restart", "Restart", ICONS.restart, async () => {
    if (store.hasUnsavedProgress(store.game?.mode === "daily" ? "daily" : "level")) {
      const ok = await context.confirm({
        title: "Restart this puzzle?",
        body: "Your board will be cleared. If you have used a hint on it, that still counts.",
        confirmLabel: "Restart",
        danger: true
      });
      if (!ok) return;
    }
    store.restart();
  });
  function openMenu() {
    if (store.game?.mode === "daily") {
      const sheet2 = context.sheet([
        createElement("h2", null, "Daily puzzle"),
        createElement(
          "div",
          { class: "stack" },
          createElement(
            "button",
            {
              type: "button",
              class: "btn-quiet",
              onClick: () => {
                sheet2.close();
                context.navigate("daily");
              }
            },
            "All daily puzzles"
          )
        )
      ]);
      return;
    }
    let pendingDifficulty = store.difficulty;
    let pendingVariant = store.variant;
    const difficultyControl = createSegmentedControl("Difficulty", DIFFICULTY_OPTIONS, pendingDifficulty, (to) => {
      pendingDifficulty = to;
    });
    const variantControl = createSegmentedControl(
      definition.variantTitle,
      definition.variants.map((variantInfo) => ({ value: variantInfo.id, label: variantInfo.label })),
      pendingVariant,
      (to) => {
        pendingVariant = to;
      }
    );
    const sheet = context.sheet([
      createElement("h2", null, "New puzzle"),
      ...hasVariants ? [createElement("div", { class: "field-label" }, definition.variantTitle), variantControl.element] : [],
      createElement("div", { class: "field-label" }, "Difficulty"),
      difficultyControl.element,
      createElement(
        "div",
        { class: "stack" },
        createElement(
          "button",
          {
            type: "button",
            class: "btn-primary",
            "aria-label": "Start puzzle",
            onClick: async () => {
              sheet.close();
              if (store.hasUnsavedProgress("level")) {
                const ok = await context.confirm({
                  title: "Start a new puzzle?",
                  body: "Your unfinished puzzle will be replaced. It will not count as completed.",
                  confirmLabel: "New puzzle",
                  danger: true
                });
                if (!ok) return;
              }
              if (pendingVariant !== store.variant) store.setVariant(pendingVariant);
              if (pendingDifficulty !== store.difficulty) store.setDifficulty(pendingDifficulty);
              store.showLevel();
              await store.startLevel();
            }
          },
          "Start puzzle"
        )
      )
    ]);
  }
  const playArea = createElement(
    "div",
    { class: "play-area" },
    boardArea,
    createElement("nav", { class: "actions", "aria-label": "Actions" }, undoButton, redoButton, hintButton, revealButton, restartButton)
  );
  const element = createElement(
    "section",
    { class: "game", "aria-label": "Puzzle" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Back to home", html: ICONS.back, onClick: () => context.navigate("home") }),
      createElement("div", { class: "title" }, levelLabel, subtitle),
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Puzzle menu", html: ICONS.menu, onClick: openMenu })
    ),
    playArea,
    hintCard,
    toast
  );
  const fitBoard = () => {
    const style = getComputedStyle(boardArea);
    const width = boardArea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = boardArea.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (width > 0 && height > 0) boardView.resize(width, height);
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fitBoard).observe(boardArea);
  window.addEventListener("resize", fitBoard);
  const visualViewport = window.visualViewport;
  if (visualViewport) {
    visualViewport.addEventListener("resize", fitBoard);
    visualViewport.addEventListener("scroll", fitBoard);
  }
  let shownHintKey = "";
  let hintHideTimer;
  function renderHint() {
    const hint = store.game?.hint ?? null;
    const hintKey = hint ? `${hint.text}|${store.viewState.actionCount}` : "";
    if (hintKey === shownHintKey) return;
    shownHintKey = hintKey;
    clearTimeout(hintHideTimer);
    if (hint) {
      hintCard.dataset.tone = hint.tone === "warn" ? "warn" : "info";
      hintCard.replaceChildren(
        createElement("span", { html: hint.tone === "warn" ? ICONS.warn : ICONS.hint }),
        createElement("p", null, hint.text),
        createElement("button", {
          type: "button",
          class: "hint-close",
          "aria-label": "Dismiss hint",
          html: ICONS.close,
          onClick: (event) => {
            event.stopPropagation();
            store.dismissHint();
          }
        })
      );
      hintCard.scrollTop = 0;
      hintCard.hidden = false;
      void hintCard.offsetWidth;
      hintCard.classList.add("show");
    } else {
      hintCard.classList.remove("show");
      hintHideTimer = setTimeout(() => {
        hintCard.hidden = true;
        hintCard.replaceChildren();
      }, 340);
    }
  }
  let shownToastKey = "";
  let toastHideTimer;
  let toastDismissTimer;
  function renderToast() {
    const notice = store.viewState.notice;
    const toastKey = notice ? `${notice.tone}|${notice.text}|${store.viewState.actionCount}` : "";
    if (toastKey === shownToastKey) return;
    shownToastKey = toastKey;
    clearTimeout(toastHideTimer);
    clearTimeout(toastDismissTimer);
    if (notice) {
      toast.textContent = notice.text;
      toast.dataset.tone = notice.tone;
      toast.hidden = false;
      void toast.offsetWidth;
      toast.classList.add("show");
      toastDismissTimer = setTimeout(() => store.dismissHint(), TOAST_DURATION_MS);
    } else {
      toast.classList.remove("show");
      toastHideTimer = setTimeout(() => {
        toast.hidden = true;
      }, 340);
    }
  }
  let completionCard = null;
  let completionTimer;
  function renderCompletion() {
    const completion = store.viewState.completion;
    if (completion && !completionCard && completionTimer === void 0) {
      completionTimer = setTimeout(() => {
        completionTimer = void 0;
        if (store.viewState.completion === completion) showCompletionCard(completion);
      }, COMPLETION_DELAY_MS);
    } else if (!completion) {
      clearTimeout(completionTimer);
      completionTimer = void 0;
      if (completionCard) {
        completionCard.remove();
        completionCard = null;
      }
    }
  }
  function showCompletionCard(completion) {
    const isDaily = completion.mode === "daily";
    const nextLabel = isDaily ? "Daily puzzles" : "Next puzzle";
    const nextButton = createElement("button", { type: "button", class: "btn-primary", "aria-label": nextLabel }, nextLabel);
    nextButton.addEventListener("click", async () => {
      if (isDaily) {
        store.closeCompletion();
        context.navigate("daily");
        return;
      }
      if (store.loading) return;
      const spinnerTimer = setTimeout(() => nextButton.classList.add("busy"), 160);
      try {
        await store.nextLevel();
      } finally {
        clearTimeout(spinnerTimer);
        nextButton.classList.remove("busy");
      }
    });
    const title = isDaily ? "Daily complete" : `Level ${completion.level} complete`;
    const summary = `${formatDuration(completion.elapsedMs)}${completion.noHints ? " · no hints used" : " · solved with a little help"}`;
    const streak = store.streak();
    const streakLine = isDaily && streak > 0 ? createElement("p", { class: "streak-line" }, createElement("span", { html: ICONS.flame }), `${streak}-day streak`) : null;
    completionCard = createElement(
      "div",
      { class: "modal docked", role: "dialog", "aria-modal": "true", "aria-label": title },
      createElement(
        "div",
        { class: "card" },
        createElement("h2", null, title),
        createElement("p", { class: completion.noHints ? "sub good" : "sub" }, summary),
        streakLine,
        createElement(
          "div",
          { class: "stack" },
          nextButton,
          createElement(
            "button",
            {
              type: "button",
              class: "btn-quiet",
              onClick: () => {
                store.closeCompletion();
                context.navigate("home");
              }
            },
            "Home"
          )
        )
      )
    );
    guardTapThrough(completionCard);
    element.append(completionCard);
  }
  function renderSubtitle() {
    const session = store.game;
    if (!session) return;
    const variantPrefix = hasVariants ? `${definition.variants.find((variantInfo) => variantInfo.id === session.puzzle.variant)?.label ?? ""} · ` : "";
    const details = `${variantPrefix}${capitalize(session.puzzle.difficulty)} · ${definition.sizeLabel(session.puzzle)}`;
    subtitle.textContent = session.mode === "daily" && session.date ? `${formatDate(session.date)} · ${details} · ${formatDuration(store.elapsedMs())}` : `${details} · ${formatDuration(store.elapsedMs())}`;
  }
  let secondsTicked = 0;
  const clockTimer = setInterval(() => {
    if (!element.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!store.clockRunning) return;
    renderSubtitle();
    if (++secondsTicked % 10 === 0) store.checkpoint();
  }, 1e3);
  let fittedPuzzleKey = "";
  return {
    element,
    onShow() {
      requestAnimationFrame(fitBoard);
    },
    update() {
      const session = store.game;
      boardView.element.hidden = !session;
      if (session) {
        const key = `${session.puzzle.seed}:${definition.sizeLabel(session.puzzle)}:${session.puzzle.variant}`;
        if (key !== fittedPuzzleKey) {
          fittedPuzzleKey = key;
          requestAnimationFrame(fitBoard);
        }
        levelLabel.textContent = session.mode === "daily" ? "Daily" : `Level ${session.level}`;
        renderSubtitle();
        const wrong = store.wrongCells();
        boardView.render({
          puzzle: session.puzzle,
          board: session.board,
          hint: session.hint,
          conflicts: store.conflicts(),
          wrong,
          solved: session.solved,
          revealedCells: session.revealedCells
        });
        undoButton.disabled = !session.canUndo;
        redoButton.disabled = !session.canRedo;
        hintButton.disabled = session.solved;
        revealButton.disabled = session.solved;
        restartButton.disabled = session.solved;
      } else {
        levelLabel.textContent = `Level ${store.level}`;
        subtitle.textContent = capitalize(store.difficulty);
      }
      hintButton.hidden = !store.settings.hintEnabled;
      revealButton.hidden = !store.settings.revealEnabled;
      renderHint();
      renderToast();
      renderCompletion();
    }
  };
}
function createRulesScreen(context) {
  const { ui } = context;
  const element = createElement(
    "section",
    { class: "rules", "aria-label": "How to play" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close how to play", html: ICONS.close, onClick: () => context.back() }),
      createElement("span")
    ),
    createElement(
      "div",
      { class: "page" },
      createElement("h1", null, "How to play"),
      createElement("div", { class: "group rules-list" }, ...ui.rules.map((rule) => createElement("div", { class: "rule" }, createElement("h2", null, rule.title), createElement("p", null, rule.body))))
    )
  );
  return { element, update() {
  } };
}
function createSettingsScreen(context) {
  const { store, ui } = context;
  const groups = [...ui.settingsGroups(store)];
  groups.push({
    label: "Hints",
    rows: [
      createToggleRow("Hint button", ui.hintDescription ?? "Show the Hint button. A hint explains a real deduction.", () => store.settings.hintEnabled, (on) => store.setFlag("hintEnabled", on)),
      createToggleRow("Reveal button", ui.revealDescription ?? "Show the Reveal button, which fills in one correct cell.", () => store.settings.revealEnabled, (on) => store.setFlag("revealEnabled", on)),
      createToggleRow(
        "Warn wrong moves",
        "Mark a move that disagrees with the one solution as soon as you make it. This counts as a hint.",
        () => store.settings.warnWrong,
        (on) => store.setFlag("warnWrong", on)
      )
    ]
  });
  const playing = [];
  if (ui.assist) playing.push(createToggleRow(ui.assist.name, ui.assist.description, () => store.settings.autoAssist, (on) => store.setFlag("autoAssist", on)));
  const autoMarks = ui.definition.autoMarks;
  if (autoMarks) playing.push(createToggleRow(autoMarks.name, autoMarks.description, () => store.autoMarksOn(), (on) => store.setSetting(autoMarks.setting, on)));
  if (playing.length > 0) groups.push({ label: "Playing", rows: playing });
  const screen = buildSettingsScreen({
    gameName: ui.definition.name,
    groups,
    onClose: () => context.navigate("home"),
    onOpenRules: () => context.navigate("rules"),
    onDelete: async () => {
      await store.deleteAllData();
      context.navigate("home");
    },
    confirm: (options) => context.confirm(options),
    deleteSummary: ui.deleteSummary
  });
  return { element: screen.element, update: screen.update };
}
function createStatsScreen(context) {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;
  const statCell = (stat) => createElement("div", { class: "num", "data-stat": stat }, "0");
  const tables = definition.variants.map((variantInfo) => {
    const key = variantInfo.id || "all";
    const rows = DIFFICULTIES.map((difficulty) => ({
      difficulty,
      completed: statCell(`${key}-${difficulty}-completed`),
      noHints: statCell(`${key}-${difficulty}-no-hints`),
      best: statCell(`${key}-${difficulty}-best`)
    }));
    const total = { completed: statCell(`${key}-total-completed`), noHints: statCell(`${key}-total-no-hints`) };
    const table = createElement(
      "div",
      { class: "group stat-table wide", role: "table", "aria-label": `${variantInfo.label || definition.name} puzzles solved` },
      createElement(
        "div",
        { class: "head", role: "row" },
        createElement("span"),
        createElement("span", { role: "columnheader" }, "Solved"),
        createElement("span", { role: "columnheader" }, "No hints"),
        createElement("span", { role: "columnheader" }, "Best")
      ),
      ...rows.map(
        (row) => createElement("div", { class: "line", role: "row", "data-difficulty": row.difficulty }, createElement("span", { class: "name", role: "rowheader" }, capitalize(row.difficulty)), row.completed, row.noHints, row.best)
      ),
      createElement("div", { class: "line total", role: "row" }, createElement("span", { class: "name", role: "rowheader" }, "Total"), total.completed, total.noHints, createElement("span"))
    );
    return { variantInfo, rows, total, table };
  });
  const body = [createElement("h1", null, "Statistics")];
  for (const variantTable of tables) {
    if (hasVariants) body.push(createElement("div", { class: "group-label" }, variantTable.variantInfo.label));
    body.push(variantTable.table);
  }
  body.push(createElement("p", { class: "fine" }, ui.statsNote));
  const element = createElement(
    "section",
    { class: "stats", "aria-label": "Statistics" },
    createElement(
      "header",
      { class: "topbar" },
      createElement("button", { type: "button", class: "icon-btn", "aria-label": "Close statistics", html: ICONS.close, onClick: () => context.navigate("home") }),
      createElement("span")
    ),
    createElement("div", { class: "page" }, ...body)
  );
  return {
    element,
    update() {
      for (const variantTable of tables) {
        let completed = 0;
        let noHints = 0;
        for (const row of variantTable.rows) {
          const stat = store.statsFor(variantTable.variantInfo.id, row.difficulty);
          row.completed.textContent = String(stat.completed);
          row.noHints.textContent = String(stat.noHints);
          row.best.textContent = stat.bestMs === null ? "–" : formatDuration(stat.bestMs);
          completed += stat.completed;
          noHints += stat.noHints;
        }
        variantTable.total.completed.textContent = String(completed);
        variantTable.total.noHints.textContent = String(noHints);
      }
    }
  };
}
function createKitPlayer(context, changed) {
  const { definition } = context.ui;
  let stage = null;
  let board = null;
  const goalMet = () => {
    if (!stage || !board || stage.readOnly) return false;
    return stage.goal ? stage.goal(board, stage.puzzle) : definition.isSolved(stage.puzzle, board);
  };
  const withAutoMarks = (next) => {
    const autoMarks = definition.autoMarks;
    if (!stage || !autoMarks) return next;
    return autoMarks.apply(stage.puzzle, next, stage.settings?.[autoMarks.setting] === true);
  };
  const render = () => {
    if (!stage || !board) return;
    const met = goalMet();
    view.render({
      puzzle: stage.puzzle,
      board,
      hint: stage.highlight && !met ? { text: "", tone: "info", targets: stage.highlight, related: stage.related ?? [] } : null,
      conflicts: definition.conflicts(stage.puzzle, board),
      wrong: [],
      solved: !!stage.readOnly || met,
      revealedCells: []
    });
  };
  const set = (next) => {
    if (!stage || stage.readOnly) return;
    board = withAutoMarks(next);
    render();
    changed();
  };
  const host = {
    puzzle: () => stage.puzzle,
    board: () => board,
    commit: set,
    beginStroke() {
    },
    setBoard: set,
    endStroke() {
    },
    setting(key, fallback) {
      const own = stage?.settings?.[key];
      if (own !== void 0) return own;
      return typeof fallback === "boolean" ? fallback : context.store.setting(key, fallback);
    },
    notice() {
    }
  };
  const view = context.ui.createBoardView(host);
  return {
    element: view.element,
    load(next) {
      stage = next;
      board = withAutoMarks(next.board ?? definition.newBoard(next.puzzle));
      render();
    },
    resize: (width, height) => view.resize(width, height),
    done: () => goalMet()
  };
}
function createKitTutorialScreen(context) {
  return createTutorialScreen({
    gameName: context.ui.definition.name,
    steps: () => context.ui.tutorial?.() ?? [],
    createPlayer: (changed) => createKitPlayer(context, changed),
    onOpen: () => context.store.markTutorialSeen(),
    close: () => context.navigate("home")
  });
}
class GameApp {
  constructor(root, store, source, ui, shell) {
    __publicField(this, "root");
    __publicField(this, "store");
    __publicField(this, "source");
    __publicField(this, "ui");
    __publicField(this, "shell");
    __publicField(this, "screens", {});
    __publicField(this, "restPositions", {});
    __publicField(this, "currentScreen", "home");
    /** The screen we navigated away from, so back() can return to it. */
    __publicField(this, "previousScreen", "home");
    this.root = root;
    this.store = store;
    this.source = source;
    this.ui = ui;
    this.shell = shell;
    const addScreen = (name, screen, rest) => {
      this.screens[name] = screen;
      this.restPositions[name] = rest;
    };
    addScreen("home", createHomeScreen(this), "under");
    addScreen("game", createGameScreen(this), "right");
    addScreen("settings", createSettingsScreen(this), "below");
    addScreen("stats", createStatsScreen(this), "below");
    addScreen("rules", createRulesScreen(this), "below");
    addScreen("daily", createDailyScreen(this), "below");
    if (ui.tutorial) addScreen("tutorial", createKitTutorialScreen(this), "below");
    for (const [name, spec] of Object.entries(ui.screens?.(this) ?? {})) addScreen(name, spec.screen, spec.rest);
    for (const screen of Object.values(this.screens)) {
      screen.element.classList.add("screen");
      root.append(screen.element);
    }
    this.applyPositions();
    store.subscribe(() => this.update());
    for (const screen of Object.values(this.screens)) screen.update();
    if (ui.tutorial && !store.data.tutorialSeen) this.navigate("tutorial");
  }
  current() {
    return this.currentScreen;
  }
  navigate(to) {
    if (to === this.currentScreen || !this.screens[to]) return;
    const leaving = this.currentScreen;
    this.previousScreen = leaving;
    this.currentScreen = to;
    this.applyPositions();
    if (leaving === "game") this.store.pauseClock();
    this.screens[leaving]?.onHide?.();
    this.screens[leaving]?.update();
    this.screens[to]?.update();
    if (to === "game") this.store.resumeClock();
    this.screens[to]?.onShow?.();
  }
  back() {
    this.navigate(this.previousScreen === this.currentScreen ? "home" : this.previousScreen);
  }
  exit() {
    this.shell.exit();
  }
  dispose() {
    for (const screen of Object.values(this.screens)) screen.element.remove();
  }
  confirm(options) {
    return confirmSheet(this.root, options);
  }
  sheet(content, onClose) {
    return openSheet(this.root, content, onClose);
  }
  /** Re-render what the player can see. Hidden screens catch up when they are navigated to. */
  update() {
    this.screens[this.currentScreen]?.update();
  }
  applyPositions() {
    for (const name of Object.keys(this.screens)) {
      let position;
      if (name === this.currentScreen) position = "active";
      else position = this.restPositions[name] ?? "below";
      const element = this.screens[name].element;
      element.dataset.pos = position;
      const visible = name === this.currentScreen;
      element.toggleAttribute("inert", !visible);
      element.setAttribute("aria-hidden", visible ? "false" : "true");
    }
  }
}
async function mountGame(host, shell, options) {
  const { ui } = options;
  const { definition } = ui;
  const puzzleSource = new WorkerPuzzleSource(options.spawnWorker, definition.generate, definition.parsePuzzle);
  let storeRef = null;
  const store = await GameStore.create({
    definition,
    storage: webStorage,
    source: puzzleSource,
    parseExtra: options.parseExtra,
    onSolved: (session) => options.onSolved?.(session, storeRef)
  });
  storeRef = store;
  applyTheme(siteTheme.get());
  const app = new GameApp(host, store, puzzleSource, ui, shell);
  ui.onMount?.(app);
  store.warmUp();
  const saveNow = () => {
    store.pauseClock();
    void store.flush();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState !== "visible") return;
    if (app.current() === "game") store.resumeClock();
    else app.screens[app.current()]?.onShow?.();
  };
  document.addEventListener("puzzles:flush", saveNow);
  document.addEventListener("visibilitychange", onVisibilityChange);
  return {
    async destroy() {
      store.pauseClock();
      document.removeEventListener("puzzles:flush", saveNow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      app.dispose();
      puzzleSource.dispose();
      await store.flush();
    }
  };
}
export {
  DIFFICULTY_OPTIONS as D,
  Session as S,
  entryButton as e,
  isDifficulty as i,
  mountGame as m
};
