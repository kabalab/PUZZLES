import { describe, expect, it } from 'vitest';
import { dailyKey, dailySeed, dateKey } from '../../src/common/utils/daily';
import { createMemoryStorage } from '../../src/common/utils/storage';
import { solutionCells } from '../../src/kings/engine/board';
import { generatePuzzle } from '../../src/kings/engine/generator';
import type { Difficulty } from '../../src/kings/engine/types';
import { KING } from '../../src/kings/state/gameState';
import { parseAppData, STORAGE_KEY } from '../../src/kings/state/saveData';
import { Store, type PuzzleProvider } from '../../src/kings/state/gameStore';
import { defaultData } from '../../src/kings/state/types';

/** Within the daily board-save window so solved boards are still restored on reload. */
const DAY = dateKey();

function harness(storage = createMemoryStorage()) {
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
    Store.create({ storage, source, assignColors: (size) => Array.from({ length: size }, (_, i) => i), regionName: (i) => `C${i}` });
  return { kv: storage, seeds, make };
}

const solve = (store: Store): void => {
  for (const cell of solutionCells(store.game!.puzzle.n, store.game!.puzzle.solution)) {
    for (let i = 0; i < 3 && store.game!.cells[cell] !== KING; i++) store.tap(cell);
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
    const first = generatePuzzle({ difficulty: 'medium', seed });
    const second = generatePuzzle({ difficulty: 'medium', seed });
    expect(second).toEqual(first);
  });
});

describe('daily puzzles in the store', () => {
  it('opens the puzzle of the day from the day seed and records it', async () => {
    const rig = harness();
    const store = await rig.make();
    await store.openDaily('easy', DAY);
    expect(rig.seeds).toEqual([{ difficulty: 'easy', seed: dailySeed('kings', 'easy', DAY) }]);
    expect(store.game!.mode).toBe('daily');
    expect(store.game!.date).toBe(DAY);
    expect(store.game!.level).toBe(0);
    expect(store.dailyRecord('easy', DAY)?.status).toBe('playing');
    expect(store.dailiesDone(DAY)).toBe(0);
  });

  it('never disturbs the level in hand, and Play comes back to it', async () => {
    const store = await harness().make();
    await store.play();
    const level = store.game!;
    store.tap(0);
    await store.openDaily('hard', DAY);
    expect(store.game!.mode).toBe('daily');
    expect(store.hasGameInProgress('standard')).toBe(true);
    await store.play();
    expect(store.game).toBe(level);
    expect(store.game!.mode).toBe('standard');
  });

  it('keeps its board and time across a reload, and does not generate it again', async () => {
    const rig = harness();
    const firstStore = await rig.make();
    await firstStore.openDaily('medium', DAY);
    firstStore.tap(3);
    firstStore.clock.reset(61_000);
    firstStore.checkpoint(); // not running: nothing to save
    firstStore.resumeClock();
    await new Promise((resolve) => setTimeout(resolve, 40));
    firstStore.pauseClock();
    await firstStore.flush();
    const elapsed = firstStore.game!.elapsedMs;
    expect(elapsed).toBeGreaterThanOrEqual(61_030);

    const secondStore = await rig.make();
    await secondStore.openDaily('medium', DAY);
    expect(rig.seeds).toHaveLength(1); // opened from the save
    expect(secondStore.game!.cells[3]).not.toBe(0);
    expect(secondStore.game!.elapsedMs).toBe(elapsed);
    expect(secondStore.elapsedMs()).toBe(elapsed);
  });

  it('completing a daily records the time and result without touching the level counters', async () => {
    const rig = harness();
    const store = await rig.make();
    await store.openDaily('easy', DAY);
    store.clock.reset(95_000);
    solve(store);
    expect(store.game!.solved).toBe(true);
    const rec = store.dailyRecord('easy', DAY)!;
    expect(rec.status).toBe('done');
    expect(rec.elapsedMs).toBe(95_000);
    expect(rec.noHints).toBe(true);
    expect(store.data.stats.easy).toEqual({ completed: 0, noHints: 0, bestMs: null });
    expect(store.view.completion).toMatchObject({ mode: 'daily', noHints: true, elapsedMs: 95_000 });
    expect(store.dailiesDone(DAY)).toBe(1);
    await store.flush();

    // opening it again shows the solved board, not a new puzzle
    const again = await rig.make();
    await again.openDaily('easy', DAY);
    expect(again.game!.solved).toBe(true);
    expect(again.dailyRecord('easy', DAY)?.elapsedMs).toBe(95_000);
    expect(rig.seeds).toHaveLength(1);
  });

  it('a hint turns off the no-hints mark of a daily', async () => {
    const store = await harness().make();
    await store.openDaily('easy', DAY);
    store.useHint();
    solve(store);
    expect(store.dailyRecord('easy', DAY)?.noHints).toBe(false);
  });

  it('each difficulty has its own daily', async () => {
    const rig = harness();
    const store = await rig.make();
    await store.openDaily('easy', DAY);
    await store.openDaily('hard', DAY);
    expect(rig.seeds.map((seedCall) => seedCall.difficulty)).toEqual(['easy', 'hard']);
    expect(Object.keys(store.data.dailies).sort()).toEqual([dailyKey(DAY, 'easy'), dailyKey(DAY, 'hard')].sort());
    await store.openDaily('easy', DAY);
    expect(store.game!.puzzle.difficulty).toBe('easy');
  });

  it('delete all data clears dailies too', async () => {
    const store = await harness().make();
    await store.openDaily('easy', DAY);
    await store.deleteAllData();
    expect(store.game).toBeNull();
    expect(store.data.dailies).toEqual({});
  });
});

describe('saving dailies', () => {
  it('upgrades a version 3 save by adding an empty daily record', () => {
    const version3Data = { ...defaultData(), v: 3 } as Record<string, unknown>;
    delete version3Data.dailies;
    const parsed = parseAppData(JSON.stringify(version3Data));
    expect(parsed.v).toBe(4);
    expect(parsed.dailies).toEqual({});
  });

  it('keeps the old storage key, so existing progress survives the move into the new site', () => {
    expect(STORAGE_KEY).toBe('kings.save.v1');
  });

  it('drops damaged or stale daily records but keeps good ones', async () => {
    const rig = harness();
    const store = await rig.make();
    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await store.openDaily('easy', day);
    await store.flush();
    const saved = JSON.parse(rig.kv.data.get(STORAGE_KEY)!);
    saved.dailies['2020-01-01|easy'] = { date: '2020-01-01', difficulty: 'easy', variant: '', status: 'done', elapsedMs: 5, noHints: true, save: null };
    saved.dailies.junk = { nonsense: true };
    const parsed = parseAppData(JSON.stringify(saved));
    expect(Object.keys(parsed.dailies)).toEqual([dailyKey(day, 'easy')]);
    expect(parsed.dailies[dailyKey(day, 'easy')]?.save?.mode).toBe('daily');
  });
});
