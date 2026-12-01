import { describe, expect, it } from 'vitest';
import { dateKey, dailySeed, isDateKey, peekDailyProgress, formatDate, shiftDate } from '../../src/common/utils/daily';
import { hashString, mixSeed } from '../../src/common/utils/hash';
import { SeededRandom } from '../../src/common/utils/random';
import { formatDuration, Stopwatch } from '../../src/common/utils/stopwatch';
import { routeFromHash } from '../../src/common/hub/router';

describe('hash and seeds', () => {
  it('hash32 is stable and spreads small changes', () => {
    expect(hashString('a')).toBe(hashString('a'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(mixSeed('x', 1, 'y')).toBe(mixSeed('x', 1, 'y'));
    expect(mixSeed('x', 1, 'y')).not.toBe(mixSeed('x', 2, 'y'));
  });
  it('SeededRandom with the same seed gives the same stream', () => {
    const a = new SeededRandom(5);
    const b = new SeededRandom(5);
    expect([a.nextInt(100), a.nextInt(100), a.nextInt(100)]).toEqual([b.nextInt(100), b.nextInt(100), b.nextInt(100)]);
  });
});

describe('dates', () => {
  it('formats and validates calendar days', () => {
    expect(dateKey(new Date(2026, 10, 29))).toBe('2026-11-29');
    expect(isDateKey('2026-11-29')).toBe(true);
    expect(isDateKey('2026-02-30')).toBe(false);
    expect(isDateKey('nope')).toBe(false);
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(formatDate('2026-11-29')).toBe('Nov 29, 2026');
  });
  it('every game gets its own daily for the same day', () => {
    const seeds = ['kings', 'inkflow', 'fields', 'loopyriver'].map((g) => dailySeed(g, 'easy', '2026-11-29'));
    expect(new Set(seeds).size).toBe(4);
  });
  it('variants of one game get different dailies', () => {
    expect(dailySeed('inkflow', 'easy', '2026-11-29', 'one')).not.toBe(dailySeed('inkflow', 'easy', '2026-11-29', 'two'));
  });
});

describe('stopwatch', () => {
  it('counts only while running and restores saved time', () => {
    let now = 1000;
    const w = new Stopwatch(5000, () => now);
    expect(w.elapsedMs()).toBe(5000);
    w.start();
    now += 2500;
    expect(w.elapsedMs()).toBe(7500);
    w.pause();
    now += 10_000;
    expect(w.elapsedMs()).toBe(7500);
    w.start();
    now += 500;
    w.pause();
    expect(w.elapsedMs()).toBe(8000);
    w.reset(0);
    expect(w.elapsedMs()).toBe(0);
  });
  it('formats times', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(83_000)).toBe('1:23');
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });
});

describe('routing and the hub badge', () => {
  it('reads the game from the hash', () => {
    expect(routeFromHash('')).toBe('');
    expect(routeFromHash('#/')).toBe('');
    expect(routeFromHash('#/kings')).toBe('kings');
    expect(routeFromHash('#/inkflow?x=1')).toBe('inkflow');
  });
  it('peekDailies reads a game save without loading the game', () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
    };
    try {
      expect(peekDailyProgress('missing', '2026-11-29')).toEqual({ done: 0, playing: 0, total: 4 });
      store.set(
        'g',
        JSON.stringify({
          dailies: {
            a: { date: '2026-11-29', status: 'done' },
            b: { date: '2026-11-29', status: 'playing' },
            c: { date: '2026-11-28', status: 'done' },
          },
        }),
      );
      expect(peekDailyProgress('g', '2026-11-29')).toEqual({ done: 1, playing: 1, total: 4 });
      store.set('bad', '{nope');
      expect(peekDailyProgress('bad', '2026-11-29')).toEqual({ done: 0, playing: 0, total: 4 });
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
