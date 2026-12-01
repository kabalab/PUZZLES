/**
 * Daily streaks. A day counts when every daily puzzle of that day is solved on that same day.
 * The streak is kept as a small record in each game's save document, so it outlives the daily
 * records that are eventually pruned, and the hub can read it without loading the game.
 */
import { dateKey, shiftDate, isDateKey } from './daily';
import { isIntegerInRange, isPlainObject } from './storage';

export interface Streak {
  /** Days in a row, ending on `lastDate`. */
  current: number;
  best: number;
  /** The last day that counted, or null. */
  lastDate: string | null;
}

export const emptyStreak = (): Streak => ({ current: 0, best: 0, lastDate: null });

export function parseStreak(raw: unknown): Streak {
  if (!isPlainObject(raw)) return emptyStreak();
  const current = isIntegerInRange(raw.current, 0, 1e6) ? raw.current : 0;
  const best = isIntegerInRange(raw.best, 0, 1e6) ? Math.max(raw.best, current) : current;
  const lastDate = isDateKey(raw.lastDate) ? raw.lastDate : null;
  return { current: lastDate ? current : 0, best, lastDate };
}

/** A day's dailies are all solved: extend the streak (only on the day itself, and only once). */
export function recordFullDay(streak: Streak, date: string, today: string = dateKey()): boolean {
  if (date !== today || streak.lastDate === date) return false;
  streak.current = streak.lastDate === shiftDate(date, -1) ? streak.current + 1 : 1;
  streak.best = Math.max(streak.best, streak.current);
  streak.lastDate = date;
  return true;
}

/** The streak still alive today: it ended today, or yesterday (today can still extend it). */
export function liveStreak(streak: Streak, today: string = dateKey()): number {
  if (!streak.lastDate) return 0;
  return streak.lastDate === today || streak.lastDate === shiftDate(today, -1) ? streak.current : 0;
}

/** Read-only peek into a game's save, for the hub. */
export function peekStreak(storageKey: string, today: string = dateKey()): number {
  try {
    const text = localStorage.getItem(storageKey);
    if (!text) return 0;
    const saved = JSON.parse(text) as { streak?: unknown };
    return liveStreak(parseStreak(saved.streak), today);
  } catch {
    return 0;
  }
}
