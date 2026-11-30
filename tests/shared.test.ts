import { describe, expect, it } from 'vitest';
import { dateKey, dailySeed, isDateKey, peekDailies, prettyDate, shiftDate } from '../src/shared/daily';
import { hash32, mixSeed } from '../src/shared/hash';
import { Rng } from '../src/shared/rng';
import { formatTime, Stopwatch } from '../src/shared/timer';
import { routeOf } from '../src/shell/shell';

describe('hash and seeds', () => {
  it('hash32 is stable and spreads small changes', () => {
    expect(hash32('a')).toBe(hash32('a'));
    expect(hash32('a')).not.toBe(hash32('b'));
    expect(mixSeed('x', 1, 'y')).toBe(mixSeed('x', 1, 'y'));
    expect(mixSeed('x', 1, 'y')).not.toBe(mixSeed('x', 2, 'y'));
  });
  it('Rng with the same seed gives the same stream', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    expect([a.int(100), a.int(100), a.int(100)]).toEqual([b.int(100), b.int(100), b.int(100)]);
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
    expect(prettyDate('2026-11-29')).toBe('Nov 29, 2026');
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
    expect(w.elapsed()).toBe(5000);
    w.start();
    now += 2500;
    expect(w.elapsed()).toBe(7500);
    w.pause();
    now += 10_000;
    expect(w.elapsed()).toBe(7500);
    w.start();
    now += 500;
    w.pause();
    expect(w.elapsed()).toBe(8000);
    w.reset(0);
    expect(w.elapsed()).toBe(0);
  });
  it('formats times', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(83_000)).toBe('1:23');
    expect(formatTime(3_723_000)).toBe('1:02:03');
  });
});

describe('routing and the hub badge', () => {
  it('reads the game from the hash', () => {
    expect(routeOf('')).toBe('');
    expect(routeOf('#/')).toBe('');
    expect(routeOf('#/kings')).toBe('kings');
    expect(routeOf('#/inkflow?x=1')).toBe('inkflow');
  });
  it('peekDailies reads a game save without loading the game', () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
    };
    try {
      expect(peekDailies('missing', '2026-11-29')).toEqual({ done: 0, playing: 0, total: 4 });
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
      expect(peekDailies('g', '2026-11-29')).toEqual({ done: 1, playing: 1, total: 4 });
      store.set('bad', '{nope');
      expect(peekDailies('bad', '2026-11-29')).toEqual({ done: 0, playing: 0, total: 4 });
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
