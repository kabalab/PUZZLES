/**
 * Daily puzzles. There is no server: the puzzle of a day is a pure function of (game, variant,
 * difficulty, date, generator version), so every device in the same calendar day sees the same
 * board. The date is the player's local calendar date.
 *
 * The generator version is part of the seed so an engine change never silently alters a puzzle
 * the player has already started: bump a game's version only together with a data migration.
 */
import { mixSeed } from './hash';

export const DAILY_DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const;
export type DailyDifficulty = (typeof DAILY_DIFFICULTIES)[number];

/** Current generator version of each game (part of every daily and ribbon seed). */
export const GENERATOR_VERSION: Record<string, number> = {
  kings: 1,
  inkflow: 1,
  fields: 1,
  loopyriver: 1,
};

const padTwoDigits = (value: number): string => String(value).padStart(2, '0');

/** YYYY-MM-DD in the local time zone. */
export function dateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${padTwoDigits(date.getMonth() + 1)}-${padTwoDigits(date.getDate())}`;
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/** Calendar date shifted by `days` (negative for the past). */
export function shiftDate(key: string, dayOffset: number): string {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  return dateKey(new Date(year, month - 1, day + dayOffset));
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}

/** The seed of one daily puzzle. Stable for ever for a given generator version. */
export function dailySeed(game: string, difficulty: string, date: string, variant = ''): number {
  const version = GENERATOR_VERSION[game] ?? 1;
  return mixSeed('daily', game, `v${version}`, variant, difficulty, date);
}

export const dailyKey = (date: string, difficulty: string, variant = ''): string =>
  variant ? `${date}|${difficulty}|${variant}` : `${date}|${difficulty}`;

/** One saved daily puzzle (its board lives with the game's own data). */
export interface DailyEntry {
  date: string;
  difficulty: string;
  variant: string;
  status: 'playing' | 'done';
  /** Time spent on it, in milliseconds. Kept while the puzzle is open and after it is solved. */
  elapsedMs: number;
  /** Solved without any hint? Only meaningful when status is done. */
  noHints: boolean;
}

/** Read-only peek into a game's save, for the hub (so it need not load the game's code). */
export function peekDailyProgress(storageKey: string, date: string = dateKey()): { done: number; playing: number; total: number } {
  const total = DAILY_DIFFICULTIES.length;
  try {
    const savedText = localStorage.getItem(storageKey);
    if (!savedText) return { done: 0, playing: 0, total };
    const saveDocument = JSON.parse(savedText) as { dailies?: Record<string, { date?: string; status?: string; variant?: string }> };
    let done = 0;
    let playing = 0;
    for (const entry of Object.values(saveDocument.dailies ?? {})) {
      if (!entry || entry.date !== date) continue;
      // each difficulty counts once, so a game with variants does not double-count
      if (entry.variant) continue;
      if (entry.status === 'done') done++;
      else if (entry.status === 'playing') playing++;
    }
    return { done, playing, total };
  } catch {
    return { done: 0, playing: 0, total };
  }
}
