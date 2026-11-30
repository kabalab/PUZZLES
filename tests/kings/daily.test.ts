import { describe, expect, it } from 'vitest';
import { dailyKey, dailySeed } from '../../src/shared/daily';
import { memoryStorage } from '../../src/shared/storage';
import { solutionCells } from '../../src/games/kings/engine/board';
import { generatePuzzle } from '../../src/games/kings/engine/generator';
import type { Difficulty } from '../../src/games/kings/engine/types';
import { KING } from '../../src/games/kings/state/game';
import { parseAppData, STORAGE_KEY } from '../../src/games/kings/state/storage';
import { Store, type PuzzleProvider } from '../../src/games/kings/state/store';
import { defaultData } from '../../src/games/kings/state/types';

const DAY = '2026-11-29';

function harness(kv = memoryStorage()) {
  const seeds: { difficulty: Difficulty; seed: number }[] = [];
  const source: PuzzleProvider = {
    request: async (difficulty, size) => generatePuzzle({ difficulty, size, seed: 77 }),
    prefetch: () => undefined,
    cancel: () => undefined,
    requestSeeded: async (difficulty, seed) => {
      seeds.push({ difficulty, seed });
      return generatePuzzle({ difficulty, seed });
    },
  };
  const make = (): Promise<Store> =>
    Store.create({ kv, source, assignColors: (n) => Array.from({ length: n }, (_, i) => i), regionName: (i) => `C${i}` });
  return { kv, seeds, make };
}

const solve = (s: Store): void => {
  for (const cell of solutionCells(s.game!.puzzle.n, s.game!.puzzle.solution)) {
    for (let i = 0; i < 3 && s.game!.cells[cell] !== KING; i++) s.tap(cell);
  }
};

describe('daily seeds', () => {
  it('are stable, and differ by game, difficulty and day', () => {
    expect(dailySeed('kings', 'easy', DAY)).toBe(dailySeed('kings', 'easy', DAY));
    const all = new Set([
      dailySeed('kings', 'easy', DAY),
      dailySeed('kings', 'hard', DAY),
      dailySeed('kings', 'easy', '2026-11-30'),
      dailySeed('fields', 'easy', DAY),
    ]);
    expect(all.size).toBe(4);
  });

  it('give the same Kings puzzle every time (so every device agrees on the day)', () => {
    const seed = dailySeed('kings', 'medium', DAY);
    const a = generatePuzzle({ difficulty: 'medium', seed });
    const b = generatePuzzle({ difficulty: 'medium', seed });
    expect(b).toEqual(a);
  });
});

describe('daily puzzles in the store', () => {
  it('opens the puzzle of the day from the day seed and records it', async () => {
    const h = harness();
    const s = await h.make();
    await s.openDaily('easy', DAY);
    expect(h.seeds).toEqual([{ difficulty: 'easy', seed: dailySeed('kings', 'easy', DAY) }]);
    expect(s.game!.mode).toBe('daily');
    expect(s.game!.date).toBe(DAY);
    expect(s.game!.level).toBe(0);
    expect(s.dailyRecord('easy', DAY)?.status).toBe('playing');
    expect(s.dailiesDone(DAY)).toBe(0);
  });

  it('never disturbs the level in hand, and Play comes back to it', async () => {
    const s = await harness().make();
    await s.play();
    const level = s.game!;
    s.tap(0);
    await s.openDaily('hard', DAY);
    expect(s.game!.mode).toBe('daily');
    expect(s.hasGameInProgress('standard')).toBe(true);
    await s.play();
    expect(s.game).toBe(level);
    expect(s.game!.mode).toBe('standard');
  });

  it('keeps its board and time across a reload, and does not generate it again', async () => {
    const h = harness();
    const a = await h.make();
    await a.openDaily('medium', DAY);
    a.tap(3);
    a.clock.reset(61_000);
    a.checkpoint(); // not running: nothing to save
    a.resumeClock();
    await new Promise((r) => setTimeout(r, 40));
    a.pauseClock();
    await a.flush();
    const elapsed = a.game!.elapsedMs;
    expect(elapsed).toBeGreaterThanOrEqual(61_030);

    const b = await h.make();
    await b.openDaily('medium', DAY);
    expect(h.seeds).toHaveLength(1); // opened from the save
    expect(b.game!.cells[3]).not.toBe(0);
    expect(b.game!.elapsedMs).toBe(elapsed);
    expect(b.elapsedMs()).toBe(elapsed);
  });

  it('completing a daily records the time and result without touching the level counters', async () => {
    const h = harness();
    const s = await h.make();
    await s.openDaily('easy', DAY);
    s.clock.reset(95_000);
    solve(s);
    expect(s.game!.solved).toBe(true);
    const rec = s.dailyRecord('easy', DAY)!;
    expect(rec.status).toBe('done');
    expect(rec.elapsedMs).toBe(95_000);
    expect(rec.noHints).toBe(true);
    expect(s.data.stats.easy).toEqual({ completed: 0, noHints: 0 });
    expect(s.view.completion).toMatchObject({ mode: 'daily', noHints: true, elapsedMs: 95_000 });
    expect(s.dailiesDone(DAY)).toBe(1);
    await s.flush();

    // opening it again shows the solved board, not a new puzzle
    const again = await h.make();
    await again.openDaily('easy', DAY);
    expect(again.game!.solved).toBe(true);
    expect(again.dailyRecord('easy', DAY)?.elapsedMs).toBe(95_000);
    expect(h.seeds).toHaveLength(1);
  });

  it('a hint turns off the no-hints mark of a daily', async () => {
    const s = await harness().make();
    await s.openDaily('easy', DAY);
    s.useHint();
    solve(s);
    expect(s.dailyRecord('easy', DAY)?.noHints).toBe(false);
  });

  it('each difficulty has its own daily', async () => {
    const h = harness();
    const s = await h.make();
    await s.openDaily('easy', DAY);
    await s.openDaily('hard', DAY);
    expect(h.seeds.map((c) => c.difficulty)).toEqual(['easy', 'hard']);
    expect(Object.keys(s.data.dailies).sort()).toEqual([dailyKey(DAY, 'easy'), dailyKey(DAY, 'hard')].sort());
    await s.openDaily('easy', DAY);
    expect(s.game!.puzzle.difficulty).toBe('easy');
  });

  it('delete all data clears dailies too', async () => {
    const s = await harness().make();
    await s.openDaily('easy', DAY);
    await s.deleteAllData();
    expect(s.game).toBeNull();
    expect(s.data.dailies).toEqual({});
  });
});

describe('saving dailies', () => {
  it('upgrades a version 3 save by adding an empty daily record', () => {
    const v3 = { ...defaultData(), v: 3 } as Record<string, unknown>;
    delete v3.dailies;
    const parsed = parseAppData(JSON.stringify(v3));
    expect(parsed.v).toBe(4);
    expect(parsed.dailies).toEqual({});
  });

  it('keeps the old storage key, so existing progress survives the move into the new site', () => {
    expect(STORAGE_KEY).toBe('kings.save.v1');
  });

  it('drops damaged or stale daily records but keeps good ones', async () => {
    const h = harness();
    const s = await h.make();
    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await s.openDaily('easy', day);
    await s.flush();
    const doc = JSON.parse(h.kv.data.get(STORAGE_KEY)!);
    doc.dailies['2020-01-01|easy'] = { date: '2020-01-01', difficulty: 'easy', variant: '', status: 'done', elapsedMs: 5, noHints: true, save: null };
    doc.dailies.junk = { nonsense: true };
    const parsed = parseAppData(JSON.stringify(doc));
    expect(Object.keys(parsed.dailies)).toEqual([dailyKey(day, 'easy')]);
    expect(parsed.dailies[dailyKey(day, 'easy')]?.save?.mode).toBe('daily');
  });
});
