/**
 * Persistence: one small JSON document under one key, validated on every load.
 * A damaged or foreign document never crashes the app: whatever cannot be trusted is dropped
 * and replaced by defaults (a damaged in-progress game is dropped, valid statistics are kept).
 *
 * Versions: 4 is current (daily puzzles, and the time spent on a game). Version 3 upgrades by
 * adding an empty daily record. 3 added hint / verify / auto-mark / glyph settings and usedVerify.
 * Version 2 (per-difficulty stats, custom, mode) upgrades by filling in the new settings.
 * Version 1 (one combined counter) upgrades the same way; its old totals cannot be split and
 * restart at zero.
 */
import { dateKey, dailyKey, isDateKey, shiftDate } from '../../common/utils/daily';
import { parseStreak } from '../../common/utils/streak';
import { regionsConnected, solutionCells, isSolved } from '../engine/board';
import { findSolutions } from '../engine/solver';
import { DIFFICULTIES, MAX_SIZE, MIN_SIZE, type Difficulty, type Puzzle } from '../engine/types';
import {
  defaultData,
  defaultSettings,
  emptyStats,
  KING_GLYPHS,
  PALETTE_SIZE,
  RECENT_LIMIT,
  SCHEMA_VERSION,
  type AppData,
  type CustomSettings,
  type DailyRecord,
  type GameMode,
  type GameSave,
  type KingGlyph,
  type Settings,
  type Stats,
} from './types';

import { isIntegerInRange, isPlainObject, createMemoryStorage, type KeyValueStore } from '../../common/utils/storage';
export { createMemoryStorage as memoryStorage, type KeyValueStore };

export const STORAGE_KEY = 'kings.save.v1';

const isDifficulty = (value: unknown): value is Difficulty => typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value);

/** Re-verify a stored puzzle completely: shape, connected regions, valid and unique solution. */
export function parsePuzzle(raw: unknown): Puzzle | null {
  if (!isPlainObject(raw)) return null;
  const { n: size, regions, solution, difficulty, seed, grade } = raw;
  if (!isIntegerInRange(size, MIN_SIZE, MAX_SIZE)) return null;
  if (!Array.isArray(regions) || regions.length !== size * size || !regions.every((region) => isIntegerInRange(region, 0, size - 1))) return null;
  if (!Array.isArray(solution) || solution.length !== size || !solution.every((col) => isIntegerInRange(col, 0, size - 1))) return null;
  if (!isDifficulty(difficulty)) return null;
  if (typeof seed !== 'number' || !Number.isFinite(seed)) return null;
  if (!isPlainObject(grade) || typeof grade.maxLevel !== 'number' || typeof grade.score !== 'number' || typeof grade.steps !== 'number') return null;
  const reg = regions as number[];
  const expected = solution as number[];
  if (!regionsConnected(size, reg)) return null;
  if (!isSolved(size, reg, solutionCells(size, expected))) return null;
  const found = findSolutions(size, reg, 2);
  if (found.length !== 1 || found[0]?.some((col, row) => col !== expected[row])) return null;
  return {
    n: size,
    regions: reg,
    solution: expected,
    difficulty,
    seed,
    grade: { maxLevel: grade.maxLevel, score: grade.score, steps: grade.steps },
  };
}

/** `legacy` accepts a version-1 game (no `mode` field), which was always a standard game. */
export function parseGameSave(raw: unknown, legacy = false): GameSave | null {
  if (!isPlainObject(raw)) return null;
  const puzzle = parsePuzzle(raw.puzzle);
  if (!puzzle) return null;
  const total = puzzle.n * puzzle.n;
  const { cells, revealed, usedLogicHint, usedReveal, level, palette } = raw;
  const mode: GameMode | null =
    raw.mode === 'standard' || raw.mode === 'custom' || raw.mode === 'daily' ? raw.mode : legacy && raw.mode === undefined ? 'standard' : null;
  if (!mode) return null;
  if (typeof cells !== 'string' || cells.length !== total || !/^[0123]+$/.test(cells)) return null;
  if (typeof usedLogicHint !== 'boolean' || typeof usedReveal !== 'boolean') return null;
  // older saves had no usedVerify; treat a missing flag as false
  const usedVerify = typeof raw.usedVerify === 'boolean' ? raw.usedVerify : false;
  // a numbered level has a counter; a custom or daily puzzle must not
  if (mode === 'standard' ? !isIntegerInRange(level, 1, 1_000_000_000) : level !== 0) return null;
  // time spent: absent in older saves
  const elapsedMs = raw.elapsedMs === undefined ? 0 : isIntegerInRange(raw.elapsedMs, 0, 31_536_000_000) ? raw.elapsedMs : -1;
  if (elapsedMs < 0) return null;
  // a daily knows its day; nothing else does
  const date = mode === 'daily' ? raw.date : null;
  if (mode === 'daily' && !isDateKey(date)) return null;
  // only a daily is kept after being solved, and only when the board really is solved
  const solved = raw.solved === true;
  if (solved && (mode !== 'daily' || !isSolved(puzzle.n, puzzle.regions, kingCells(cells)))) return null;
  if (!Array.isArray(palette) || palette.length !== puzzle.n || !palette.every((paletteIndex) => isIntegerInRange(paletteIndex, 0, PALETTE_SIZE - 1))) return null;
  if (new Set(palette as number[]).size !== puzzle.n) return null;
  if (!Array.isArray(revealed)) return null;
  const solutionSet = new Set(solutionCells(puzzle.n, puzzle.solution));
  for (const cell of revealed) {
    // a revealed king must be a real king that is still on the board
    if (!isIntegerInRange(cell, 0, total - 1) || cells[cell] !== '2' || !solutionSet.has(cell)) return null;
  }
  if (new Set(revealed as number[]).size !== revealed.length) return null;
  if (revealed.length > 0 && !usedReveal) return null;
  return {
    mode,
    puzzle,
    cells,
    revealed: revealed as number[],
    usedLogicHint,
    usedReveal,
    usedVerify,
    level: level as number,
    palette: palette as number[],
    elapsedMs,
    date: (date as string | null) ?? null,
    solved,
  };
}

function kingCells(cells: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < cells.length; i++) if (cells[i] === '2') out.push(i);
  return out;
}

const isGlyph = (value: unknown): value is KingGlyph => typeof value === 'string' && (KING_GLYPHS as readonly string[]).includes(value);

function parseSettings(raw: unknown, fallback: Settings): Settings {
  if (!isPlainObject(raw)) return fallback;
  return {
    theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : fallback.theme,
    hintEnabled: typeof raw.hintEnabled === 'boolean' ? raw.hintEnabled : fallback.hintEnabled,
    revealEnabled: typeof raw.revealEnabled === 'boolean' ? raw.revealEnabled : fallback.revealEnabled,
    verifyKings: typeof raw.verifyKings === 'boolean' ? raw.verifyKings : fallback.verifyKings,
    autoMark: typeof raw.autoMark === 'boolean' ? raw.autoMark : fallback.autoMark,
    glyph: isGlyph(raw.glyph) ? raw.glyph : fallback.glyph,
    dancingCat: typeof raw.dancingCat === 'boolean' ? raw.dancingCat : fallback.dancingCat,
  };
}

/** Each difficulty is checked on its own, so one damaged entry does not wipe the others. */
function parseStats(raw: unknown): Stats {
  const out = emptyStats();
  if (!isPlainObject(raw)) return out;
  for (const difficulty of DIFFICULTIES) {
    const entry = raw[difficulty];
    if (
      isPlainObject(entry) &&
      isIntegerInRange(entry.completed, 0, 1_000_000_000) &&
      isIntegerInRange(entry.noHints, 0, 1_000_000_000) &&
      entry.noHints <= entry.completed
    ) {
      const bestMs =
        typeof entry.bestMs === 'number' && Number.isFinite(entry.bestMs) && entry.bestMs >= 0 ? Math.round(entry.bestMs) : null;
      out[difficulty] = { completed: entry.completed, noHints: entry.noHints, bestMs };
    }
  }
  return out;
}

function parseCustom(raw: unknown, fallback: CustomSettings): CustomSettings {
  if (!isPlainObject(raw)) return fallback;
  return {
    difficulty: isDifficulty(raw.difficulty) ? raw.difficulty : fallback.difficulty,
    size: isIntegerInRange(raw.size, MIN_SIZE, MAX_SIZE) ? raw.size : fallback.size,
  };
}

/** Boards of dailies older than this many days are dropped; their time and result are kept. */
export const DAILY_SAVE_DAYS = 3;
/** Records older than this are dropped altogether. */
export const DAILY_RECORD_DAYS = 400;

/** Each daily record is checked on its own; a damaged one is dropped, the others survive. */
export function parseDailies(raw: unknown, today: string = dateKey()): Record<string, DailyRecord> {
  const out: Record<string, DailyRecord> = {};
  if (!isPlainObject(raw)) return out;
  const keepSaves = shiftDate(today, -DAILY_SAVE_DAYS);
  const keepRecords = shiftDate(today, -DAILY_RECORD_DAYS);
  for (const value of Object.values(raw)) {
    if (!isPlainObject(value)) continue;
    const { date, difficulty, status, elapsedMs, noHints } = value;
    if (!isDateKey(date) || !isDifficulty(difficulty)) continue;
    if (status !== 'playing' && status !== 'done') continue;
    if (!isIntegerInRange(elapsedMs, 0, 31_536_000_000) || typeof noHints !== 'boolean') continue;
    if (date < keepRecords) continue;
    let save = parseGameSave(value.save);
    if (save && (save.mode !== 'daily' || save.date !== date || save.puzzle.difficulty !== difficulty)) save = null;
    // an unfinished board older than the cut-off is useless: the day is over
    if (status === 'playing' && (date < keepSaves || !save)) continue;
    if (status === 'done' && date < keepSaves) save = null;
    if (status === 'done' && save && !save.solved) save = null;
    out[dailyKey(date, difficulty)] = { date, difficulty, variant: '', status, elapsedMs, noHints, save };
  }
  return out;
}

/** Turn whatever is stored into trustworthy data. Never throws. */
export function parseAppData(raw: string | null): AppData {
  const base = defaultData();
  if (!raw) return base;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!isPlainObject(parsed) || typeof parsed.v !== 'number' || parsed.v < 1 || parsed.v > SCHEMA_VERSION) return base;
  const legacy = parsed.v === 1;
  const recent = Array.isArray(parsed.recent)
    ? (parsed.recent.filter((hash) => typeof hash === 'string' && hash.length > 0 && hash.length < 20) as string[]).slice(-RECENT_LIMIT)
    : [];
  let game = parseGameSave(parsed.game, legacy);
  // the main slot holds levels and custom games only; dailies live in their own record
  if (game && game.mode === 'daily') game = null;
  // old levels were numbered across all difficulties; the counters now start fresh
  if (legacy && game) game = { ...game, level: 1 };
  return {
    v: SCHEMA_VERSION,
    settings: parseSettings(parsed.settings, defaultSettings()),
    stats: legacy ? emptyStats() : parseStats(parsed.stats),
    difficulty: isDifficulty(parsed.difficulty) ? parsed.difficulty : base.difficulty,
    custom: parseCustom(parsed.custom, base.custom),
    game,
    dailies: parsed.v >= 4 ? parseDailies(parsed.dailies) : {},
    recent,
    streak: parseStreak(parsed.streak),
    tutorialSeen: parsed.tutorialSeen === true,
  };
}

export async function loadData(storage: KeyValueStore): Promise<AppData> {
  try {
    return parseAppData(await storage.get(STORAGE_KEY));
  } catch {
    return defaultData();
  }
}

export async function saveData(storage: KeyValueStore, data: AppData): Promise<void> {
  await storage.set(STORAGE_KEY, JSON.stringify(data));
}
