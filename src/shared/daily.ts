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

const pad = (n: number): string => String(n).padStart(2, '0');

/** YYYY-MM-DD in the local time zone. */
export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isDateKey(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** Calendar date shifted by `days` (negative for the past). */
export function shiftDate(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return dateKey(new Date(y, m - 1, d + days));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function prettyDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]} ${d}, ${y}`;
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
export function peekDailies(storageKey: string, date: string = dateKey()): { done: number; playing: number; total: number } {
  const total = DAILY_DIFFICULTIES.length;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { done: 0, playing: 0, total };
    const doc = JSON.parse(raw) as { dailies?: Record<string, { date?: string; status?: string; variant?: string }> };
    let done = 0;
    let playing = 0;
    for (const entry of Object.values(doc.dailies ?? {})) {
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
