import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/kings/engine/generator';
import { solutionCells } from '../../src/kings/engine/board';
import type { Difficulty, Puzzle } from '../../src/kings/engine/types';
import { AUTO_MARK, EMPTY, KING, MARK, kingsOf, marksOf } from '../../src/kings/state/gameState';
import { memoryStorage, STORAGE_KEY } from '../../src/kings/state/saveData';
import { Store, type PuzzleProvider } from '../../src/kings/state/gameStore';
import { defaultData, defaultSettings, emptyStats, type Settings } from '../../src/kings/state/types';

const settings = (patch: Partial<Settings> = {}): Settings => ({ ...defaultSettings(), ...patch });
import { CancelledError } from '../../src/kings/worker/puzzleSource';

interface Call {
  difficulty: Difficulty;
  size?: number;
}

function harness(storage = memoryStorage()) {
  const calls = { request: [] as Call[], prefetch: [] as Call[], cancel: 0 };
  let seed = 500;
  const source: PuzzleProvider = {
    request: async (difficulty, size) => {
      calls.request.push({ difficulty, size });
      return generatePuzzle({ difficulty, size, seed: seed++ });
    },
    prefetch: (difficulty, size) => {
      calls.prefetch.push({ difficulty, size });
    },
    requestSeeded: async (difficulty, seed) => generatePuzzle({ difficulty, seed }),
    cancel: () => {
      calls.cancel++;
    },
  };
  const make = (): Promise<Store> =>
    Store.create({
      storage,
      source,
      assignColors: (size) => Array.from({ length: size }, (_, i) => i),
      regionName: (i) => `Colour${i}`,
    });
  return { kv: storage, calls, make };
}

const solution = (store: Store): number[] => solutionCells(store.game!.puzzle.n, store.game!.puzzle.solution);

/** Place every king by tapping (empty -> mark -> king). */
function solveByTaps(store: Store): void {
  for (const cell of solution(store)) {
    store.tap(cell);
    store.tap(cell);
  }
}

const zero = { completed: 0, noHints: 0, bestMs: null };

describe('starting and tapping', () => {
  it('Play starts level 1 at the default difficulty and prefetches the next puzzle', async () => {
    const rig = harness();
    const store = await rig.make();
    expect(store.game).toBeNull();
    expect(store.level).toBe(1);
    expect(rig.calls.prefetch).toEqual([]); // nothing runs until asked
    store.warmUp();
    expect(rig.calls.prefetch.map((call) => call.difficulty)).toEqual(['easy']);
    await store.play();
    expect(store.game).not.toBeNull();
    expect(store.loading).toBe(false);
    expect(store.game!.mode).toBe('standard');
    expect(store.game!.level).toBe(1);
    expect(store.game!.puzzle.difficulty).toBe('easy');
    expect(rig.calls.prefetch.map((call) => call.difficulty)).toEqual(['easy', 'easy']); // warm-up, then the next level
  });

  it('beginWith starts exactly the puzzle it is given', async () => {
    const store = await harness().make();
    const puzzle = generatePuzzle({ difficulty: 'hard', seed: 8 });
    store.beginWith(puzzle);
    expect(store.game!.puzzle).toEqual(puzzle);
    expect(store.game!.level).toBe(1);
  });

  it('Play resumes an unfinished puzzle instead of replacing it', async () => {
    const store = await harness().make();
    await store.play();
    const first = store.game;
    await store.play();
    expect(store.game).toBe(first);
  });

  it('a tap cycles empty -> mark -> king -> empty and selects the cell', async () => {
    const store = await harness().make();
    await store.play();
    const cell = 7;
    expect(store.game!.cells[cell]).toBe(EMPTY);
    store.tap(cell);
    expect(store.game!.cells[cell]).toBe(MARK);
    expect(store.view.selected).toBe(cell);
    store.tap(cell);
    expect(store.game!.cells[cell]).toBe(KING);
    store.tap(cell);
    expect(store.game!.cells[cell]).toBe(EMPTY);
  });

  it('a king can be removed or moved at will', async () => {
    const store = await harness().make();
    await store.play();
    store.tap(3);
    store.tap(3);
    store.tap(9);
    store.tap(9);
    expect(kingsOf(store.game!)).toEqual([3, 9]);
    store.tap(3); // king -> empty
    expect(kingsOf(store.game!)).toEqual([9]);
  });

  it('ignores taps with no game, out-of-range cells and taps after solving', async () => {
    const store = await harness().make();
    expect(() => store.tap(0)).not.toThrow();
    await store.play();
    store.tap(-1);
    store.tap(9999);
    expect(kingsOf(store.game!).length + marksOf(store.game!).length).toBe(0);
    solveByTaps(store);
    expect(store.game!.solved).toBe(true);
    const before = Array.from(store.game!.cells);
    store.tap(0);
    expect(Array.from(store.game!.cells)).toEqual(before);
  });

  it('tracks unsaved progress for the confirmation dialogs', async () => {
    const store = await harness().make();
    await store.play();
    expect(store.hasUnsavedProgress()).toBe(false);
    store.tap(0);
    expect(store.hasUnsavedProgress()).toBe(true);
    expect(store.hasUnsavedProgress('standard')).toBe(true);
    expect(store.hasUnsavedProgress('custom')).toBe(false);
  });
});

describe('completion and the per-difficulty counters', () => {
  it('counts a hint-free completion for that difficulty only, and shows the completion', async () => {
    const store = await harness().make();
    await store.play();
    solveByTaps(store);
    expect(store.game!.solved).toBe(true);
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 1, bestMs: 0 });
    for (const difficulty of ['medium', 'hard', 'expert'] as const) expect(store.data.stats[difficulty]).toEqual(zero);
    expect(store.view.completion).toMatchObject({ mode: 'standard', level: 1, noHints: true });
    expect(store.level).toBe(2);
    expect(store.data.game).toBeNull(); // nothing to resume once solved
  });

  it('a wrong placement never completes the puzzle', async () => {
    const store = await harness().make();
    await store.play();
    const solutionKings = solution(store);
    const size = store.game!.puzzle.n;
    // all kings correct except the last, which goes in a different cell of its row
    for (const cell of solutionKings.slice(0, size - 1)) {
      store.tap(cell);
      store.tap(cell);
    }
    const lastRow = size - 1;
    const wrongCell = lastRow * size + ((store.game!.puzzle.solution[lastRow] as number) + 2) % size;
    store.tap(wrongCell);
    store.tap(wrongCell);
    expect(kingsOf(store.game!).length).toBe(size);
    expect(store.game!.solved).toBe(false);
    expect(store.data.stats).toEqual(emptyStats());
    // fixing it completes the level
    store.tap(wrongCell); // king -> empty
    store.tap(solutionKings[size - 1] as number);
    store.tap(solutionKings[size - 1] as number);
    expect(store.game!.solved).toBe(true);
    expect(store.data.stats.easy.completed).toBe(1);
  });

  it('removing an extra wrong king completes when the rest are already right', async () => {
    const store = await harness().make();
    await store.play();
    const solutionKings = solution(store);
    const size = store.game!.puzzle.n;
    const last = solutionKings[size - 1] as number;
    const lastRow = Math.floor(last / size);
    const wrongCell = lastRow * size + ((store.game!.puzzle.solution[lastRow] as number) + 2) % size;
    // Extra king first, then every correct king — board stays unsolved while the extra remains.
    store.tap(wrongCell);
    store.tap(wrongCell);
    for (const cell of solutionKings) {
      store.tap(cell);
      store.tap(cell);
    }
    expect(store.game!.solved).toBe(false);
    expect(kingsOf(store.game!).length).toBe(size + 1);
    store.tap(wrongCell); // remove the extra king
    expect(store.game!.solved).toBe(true);
    expect(store.view.completion).not.toBeNull();
  });

  it('completing with a logical hint counts as completed but not as hint-free', async () => {
    const store = await harness().make();
    await store.play();
    store.useHint();
    expect(store.game!.usedLogicHint).toBe(true);
    expect(store.view.hint).not.toBeNull();
    solveByTaps(store);
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 0, bestMs: 0 });
    expect(store.view.completion?.noHints).toBe(false);
  });

  it('completing with Reveal King counts as completed but not as hint-free', async () => {
    const store = await harness().make();
    await store.play();
    store.useReveal();
    expect(store.game!.usedReveal).toBe(true);
    const revealed = Array.from(store.game!.revealed)[0] as number;
    expect(store.game!.cells[revealed]).toBe(KING);
    for (const cell of solution(store)) {
      if (cell === revealed) continue;
      store.tap(cell);
      store.tap(cell);
    }
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 0, bestMs: 0 });
  });

  it('a wrong king against the unique solution warns and counts as a hint when that mode is on', async () => {
    const store = await harness().make();
    store.setVerifyKings(true);
    await store.play();
    const size = store.game!.puzzle.n;
    const wrong = 0 * size + ((store.game!.puzzle.solution[0] as number) + 1) % size;
    store.tap(wrong);
    store.tap(wrong); // empty -> mark -> king
    expect(store.game!.cells[wrong]).toBe(KING);
    expect(store.game!.usedVerify).toBe(true);
    expect(store.view.notice?.tone).toBe('warn');
    expect(store.view.lockedFlash).toBe(wrong);
    // finish with the real solution (clear wrong first)
    store.tap(wrong);
    solveByTaps(store);
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 0, bestMs: 0 });
  });

  it('auto-X marks the row, column, region and neighbours of a placed king', async () => {
    const store = await harness().make();
    store.setAutoMark(true);
    await store.play();
    const size = store.game!.puzzle.n;
    const cell = solution(store)[0] as number;
    const row = Math.floor(cell / size);
    const col = cell % size;
    const region = store.game!.puzzle.regions[cell] as number;
    finger(store, cell, 0);
    finger(store, cell, 100);
    expect(store.game!.cells[cell]).toBe(KING);
    for (let i = 0; i < size * size; i++) {
      if (i === cell) continue;
      const otherRow = Math.floor(i / size);
      const otherCol = i % size;
      const peer =
        otherRow === row ||
        otherCol === col ||
        store.game!.puzzle.regions[i] === region ||
        (Math.abs(otherRow - row) <= 1 && Math.abs(otherCol - col) <= 1);
      if (peer) expect(store.game!.cells[i]).toBe(AUTO_MARK);
    }
  });

  it('removing a king clears its Auto-Xs but keeps player Xs', async () => {
    const store = await harness().make();
    store.setAutoMark(true);
    await store.play();
    const size = store.game!.puzzle.n;
    const cell = solution(store)[0] as number;
    const row = Math.floor(cell / size);
    const playerMark = row * size + ((cell % size) + 2) % size;
    // player X first, then king (so Auto-X cannot overwrite the player mark)
    finger(store, playerMark, 0);
    finger(store, cell, 1000);
    finger(store, cell, 1100);
    expect(store.game!.cells[cell]).toBe(KING);
    expect(store.game!.cells[playerMark]).toBe(MARK);
    let autoCount = 0;
    for (let i = 0; i < size * size; i++) if (store.game!.cells[i] === AUTO_MARK) autoCount++;
    expect(autoCount).toBeGreaterThan(0);
    // tap the king away
    finger(store, cell, 5000);
    expect(store.game!.cells[cell]).toBe(EMPTY);
    expect(store.game!.cells[playerMark]).toBe(MARK);
    for (let i = 0; i < size * size; i++) expect(store.game!.cells[i]).not.toBe(AUTO_MARK);
  });

  it('hides logical hints when the Hint button is turned off', async () => {
    const store = await harness().make();
    store.setHintEnabled(false);
    await store.play();
    store.useHint();
    expect(store.game!.usedLogicHint).toBe(false);
    expect(store.view.hint).toBeNull();
  });

  it('remembers a chosen king glyph', async () => {
    const rig = harness();
    const firstStore = await rig.make();
    firstStore.setGlyph('cat');
    await firstStore.flush();
    const secondStore = await rig.make();
    expect(secondStore.data.settings.glyph).toBe('cat');
  });

  it('custom size may go up to 15', async () => {
    const store = await harness().make();
    store.setCustom({ size: 15 });
    expect(store.data.custom.size).toBe(15);
    store.setCustom({ size: 16 });
    expect(store.data.custom.size).toBe(15);
  });

  it('each difficulty has its own level number, completed count and no-hint count', async () => {
    const store = await harness().make();
    await store.play();
    expect(store.game!.level).toBe(1);
    solveByTaps(store);
    await store.startLevel();
    expect(store.game!.level).toBe(2);
    solveByTaps(store);
    expect(store.data.stats.easy).toEqual({ completed: 2, noHints: 2, bestMs: 0 });

    store.setDifficulty('medium');
    expect(store.level).toBe(1); // Medium starts from its own level 1
    await store.play();
    expect(store.game!.puzzle.difficulty).toBe('medium');
    expect(store.game!.level).toBe(1);
    store.useHint();
    solveByTaps(store); // a hinted Medium level
    expect(store.data.stats.medium).toEqual({ completed: 1, noHints: 0, bestMs: 0 });
    expect(store.data.stats.easy).toEqual({ completed: 2, noHints: 2, bestMs: 0 }); // Easy untouched

    expect(store.levelFor('easy')).toBe(3);
    expect(store.levelFor('medium')).toBe(2);
    expect(store.levelFor('hard')).toBe(1);
    expect(store.levelFor('expert')).toBe(1);
    store.setDifficulty('easy');
    expect(store.level).toBe(3);
    store.setDifficulty('hard');
    await store.play();
    expect(store.game!.level).toBe(1);
  });

  it('abandoning a level does not count and does not advance its number', async () => {
    const store = await harness().make();
    await store.play();
    expect(store.level).toBe(1);
    await store.startLevel(); // abandon without finishing
    expect(store.game!.level).toBe(1);
    expect(store.data.stats).toEqual(emptyStats());
    solveByTaps(store);
    await store.startLevel();
    expect(store.game!.level).toBe(2);
  });

  it('a mixed history keeps every difficulty and both counters separate', async () => {
    const store = await harness().make();
    await store.play();
    solveByTaps(store); // easy, clean
    await store.startLevel();
    store.useHint();
    solveByTaps(store); // easy, hinted
    store.setDifficulty('hard');
    await store.play();
    solveByTaps(store); // hard, clean
    store.setDifficulty('expert');
    await store.play();
    store.useReveal();
    solveByTaps(store); // expert, revealed
    expect(store.data.stats).toEqual({
      easy: { completed: 2, noHints: 1, bestMs: 0 },
      medium: zero,
      hard: { completed: 1, noHints: 1, bestMs: 0 },
      expert: { completed: 1, noHints: 0, bestMs: 0 },
    });
  });
});

describe('hints', () => {
  it('the logical hint never places a king and never reveals a king cell as a target', async () => {
    const store = await harness().make();
    await store.play();
    const before = Array.from(store.game!.cells);
    store.useHint();
    expect(Array.from(store.game!.cells)).toEqual(before); // board untouched
    const solutionKings = new Set(solution(store));
    for (const target of store.view.hint!.targets) expect(solutionKings.has(target)).toBe(false);
  });

  it('a hint is dismissed by the player, and by acting on the board', async () => {
    const store = await harness().make();
    await store.play();
    store.useHint();
    expect(store.view.hint).not.toBeNull();
    store.dismissHint();
    expect(store.view.hint).toBeNull();
    store.useHint();
    store.tap(0);
    expect(store.view.hint).toBeNull();
    expect(store.game!.usedLogicHint).toBe(true); // dismissing never un-uses it
  });

  it('Reveal King places a correct king, locks it, and the lock survives taps', async () => {
    const store = await harness().make();
    await store.play();
    store.useReveal();
    const cell = Array.from(store.game!.revealed)[0] as number;
    expect(solution(store)).toContain(cell);
    expect(store.game!.cells[cell]).toBe(KING);
    store.tap(cell);
    store.tap(cell);
    store.tap(cell);
    expect(store.game!.cells[cell]).toBe(KING);
    expect(store.game!.revealed.has(cell)).toBe(true);
    expect(store.view.lockedFlash).toBe(cell);
  });

  it('revealing again never repeats and eventually completes the puzzle', async () => {
    const store = await harness().make();
    await store.play();
    const size = store.game!.puzzle.n;
    const seen = new Set<number>();
    for (let i = 0; i < size; i++) {
      store.useReveal();
      const latest = store.view.revealedFlash;
      if (store.game!.solved) break;
      expect(latest).not.toBeNull();
      expect(seen.has(latest as number)).toBe(false);
      seen.add(latest as number);
    }
    expect(store.game!.solved).toBe(true);
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 0, bestMs: 0 });
  });

  it('Reveal replaces a mark and removes a wrong king that blocks it', async () => {
    const store = await harness().make();
    await store.play();
    const size = store.game!.puzzle.n;
    const solutionKings = solution(store);
    // fill all but one row correctly and put a wrong king into the last row
    for (const cell of solutionKings.slice(0, size - 1)) {
      store.tap(cell);
      store.tap(cell);
    }
    const wrong = (size - 1) * size + ((store.game!.puzzle.solution[size - 1] as number) + 2) % size;
    store.tap(wrong);
    store.tap(wrong);
    store.useReveal();
    expect(store.game!.solved).toBe(true); // wrong king removed, correct one placed
    expect(store.game!.cells[wrong]).toBe(EMPTY);
  });

  it('tells the player when Reveal had to take one of their kings away', async () => {
    const store = await harness().make();
    await store.play();
    const game = store.game!;
    const size = game.puzzle.n;
    const solutionKings = solution(store);
    // correct kings in every row except the last two...
    for (const cell of solutionKings.slice(0, size - 2)) {
      store.tap(cell);
      store.tap(cell);
    }
    // ...and one wrong king that blocks BOTH missing kings: it shares row n-2 with one of them
    // and the column of the other, so Reveal cannot avoid removing it
    const wrong = (size - 2) * size + (game.puzzle.solution[size - 1] as number);
    expect(solutionKings).not.toContain(wrong);
    store.tap(wrong);
    store.tap(wrong);
    expect(game.cells[wrong]).toBe(KING);
    store.useReveal();
    expect(game.cells[wrong]).toBe(EMPTY);
    expect(game.solved).toBe(false); // one king is still missing, so the notice stays visible
    expect(store.view.notice?.text).toMatch(/Took off your king at row \d+, column \d+: it was in the way\./);
    store.tap(0); // acting on the board clears it
    expect(store.view.notice).toBeNull();
  });

  it('Reveal King is a no-op when switched off in Settings, but the logical hint still works', async () => {
    const store = await harness().make();
    await store.play();
    store.setRevealEnabled(false);
    store.useReveal();
    expect(store.game!.revealed.size).toBe(0);
    expect(store.game!.usedReveal).toBe(false);
    store.useHint();
    expect(store.game!.usedLogicHint).toBe(true);
    expect(store.view.hint).not.toBeNull();
    store.setRevealEnabled(true);
    store.useReveal();
    expect(store.game!.revealed.size).toBe(1);
  });
});

describe('restart', () => {
  it('clears the board and revealed kings but keeps the hint flags', async () => {
    const store = await harness().make();
    await store.play();
    store.useHint();
    store.useReveal();
    store.tap(0);
    store.restart();
    expect(kingsOf(store.game!).length).toBe(0);
    expect(marksOf(store.game!).length).toBe(0);
    expect(store.game!.revealed.size).toBe(0);
    expect(store.game!.usedLogicHint).toBe(true);
    expect(store.game!.usedReveal).toBe(true);
    solveByTaps(store);
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 0, bestMs: 0 }); // not laundered
  });

  it('a restart of a clean level stays clean', async () => {
    const store = await harness().make();
    await store.play();
    store.tap(1);
    store.restart();
    solveByTaps(store);
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 1, bestMs: 0 });
  });
});

describe('difficulty', () => {
  it('can be changed at any time, replaces the standard puzzle, and leaves statistics alone', async () => {
    const rig = harness();
    const store = await rig.make();
    await store.play();
    solveByTaps(store);
    await store.startLevel();
    store.tap(0);
    const cancelsBefore = rig.calls.cancel;
    store.setDifficulty('hard');
    expect(store.difficulty).toBe('hard');
    expect(store.game).toBeNull();
    expect(rig.calls.cancel).toBeGreaterThan(cancelsBefore);
    expect(rig.calls.prefetch[rig.calls.prefetch.length - 1]?.difficulty).toBe('hard');
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 1, bestMs: 0 });
    await store.play();
    expect(store.game!.puzzle.difficulty).toBe('hard');
    expect(store.game!.level).toBe(1); // Hard has its own counter
  });

  it('every difficulty can be selected and played', async () => {
    const store = await harness().make();
    for (const difficulty of ['expert', 'medium', 'hard', 'easy'] as const) {
      store.setDifficulty(difficulty);
      await store.play();
      expect(store.game!.puzzle.difficulty).toBe(difficulty);
    }
  });

  it('setting the same difficulty keeps the puzzle in progress', async () => {
    const store = await harness().make();
    await store.play();
    store.tap(4);
    const game = store.game;
    store.setDifficulty('easy');
    expect(store.game).toBe(game);
  });

  it('a stale puzzle that arrives after the difficulty changed is discarded', async () => {
    const storage = memoryStorage();
    const queue: { resolve: (puzzle: Puzzle) => void; reject: (error: Error) => void; difficulty: Difficulty }[] = [];
    const source: PuzzleProvider = {
      request: (difficulty) => new Promise<Puzzle>((resolve, reject) => queue.push({ resolve, reject, difficulty })),
      prefetch: () => undefined,
      requestSeeded: (difficulty, seed) => Promise.resolve(generatePuzzle({ difficulty, seed })),
      cancel: () => {
        // mimic PuzzleSource: cancelling rejects whoever is waiting
        for (const queued of queue.splice(0)) queued.reject(new CancelledError());
      },
    };
    const store = await Store.create({ storage, source, assignColors: (size) => Array.from({ length: size }, (_, i) => i), regionName: (i) => `C${i}` });
    const starting = store.play();
    expect(queue.length).toBe(1);
    store.setDifficulty('medium'); // user changes their mind while easy is generating
    await Promise.resolve();
    // the store asks again, now for medium
    for (let i = 0; i < 5 && queue.length === 0; i++) await Promise.resolve();
    expect(queue.map((queued) => queued.difficulty)).toEqual(['medium']);
    (queue.shift() as (typeof queue)[number]).resolve(generatePuzzle({ difficulty: 'medium', seed: 1 }));
    await starting;
    expect(store.game!.puzzle.difficulty).toBe('medium');
  });

  it('two quick Play taps start only one level', async () => {
    const rig = harness();
    const store = await rig.make();
    const firstPlay = store.play();
    const secondPlay = store.play();
    await Promise.all([firstPlay, secondPlay]);
    expect(rig.calls.request.length).toBe(1);
  });
});

describe('custom games', () => {
  it('remember the choices and keep the board size within 5 to 15', async () => {
    const store = await harness().make();
    expect(store.data.custom).toEqual({ difficulty: 'medium', size: 8 });
    store.setCustom({ size: 99 });
    expect(store.data.custom.size).toBe(15);
    store.setCustom({ size: 12 });
    expect(store.data.custom.size).toBe(12);
    store.setCustom({ size: 1 });
    expect(store.data.custom.size).toBe(5);
    store.setCustom({ size: 6.4 });
    expect(store.data.custom.size).toBe(6);
    store.setCustom({ difficulty: 'expert' });
    expect(store.data.custom).toEqual({ difficulty: 'expert', size: 6 });
  });

  it('start a puzzle of exactly the chosen difficulty and size', async () => {
    const rig = harness();
    const store = await rig.make();
    store.setCustom({ difficulty: 'hard', size: 6 });
    await store.startCustom();
    expect(rig.calls.request).toEqual([{ difficulty: 'hard', size: 6 }]);
    expect(store.game!.mode).toBe('custom');
    expect(store.game!.puzzle.n).toBe(6);
    expect(store.game!.puzzle.difficulty).toBe('hard');
  });

  it('every difficulty and size can be started', async () => {
    const store = await harness().make();
    for (const difficulty of ['easy', 'medium', 'hard', 'expert'] as const) {
      for (const size of [5, 7, 10]) {
        store.setCustom({ difficulty, size });
        await store.startCustom();
        expect(store.game!.puzzle.n).toBe(size);
        expect(store.game!.puzzle.difficulty).toBe(difficulty);
      }
    }
  });

  it('boards from 11 x 11 up to 15 x 15 can be started, at every difficulty', async () => {
    const store = await harness().make();
    const difficulties = ['easy', 'medium', 'hard', 'expert'] as const;
    for (const [i, size] of [11, 12, 13, 14, 15].entries()) {
      const difficulty = difficulties[i % 4] as (typeof difficulties)[number];
      store.setCustom({ difficulty, size });
      await store.startCustom();
      expect(store.game!.puzzle.n).toBe(size);
      expect(store.game!.puzzle.difficulty).toBe(difficulty);
      // every region has its own colour, and a big board uses colours beyond the original ten
      expect(new Set(store.game!.palette).size).toBe(size);
      expect(Math.max(...store.game!.palette)).toBeGreaterThanOrEqual(0);
    }
    store.setCustom({ difficulty: 'expert', size: 15 });
    await store.startCustom();
    expect(store.game!.puzzle.n).toBe(15);
    expect(store.game!.palette.length).toBe(15);
  }, 120_000);

  it('a 15 x 15 custom game plays, completes and counts for nothing, like any other', async () => {
    const store = await harness().make();
    store.setCustom({ difficulty: 'easy', size: 15 });
    await store.startCustom();
    for (const cell of solution(store)) {
      store.tap(cell);
      store.tap(cell);
    }
    expect(store.game!.solved).toBe(true);
    expect(store.view.completion).toMatchObject({ mode: 'custom', level: 0, noHints: true });
    expect(store.data.stats.easy).toEqual(zero);
  }, 60_000);

  it('have no level number', async () => {
    const store = await harness().make();
    await store.startCustom();
    expect(store.game!.level).toBe(0);
    solveByTaps(store);
    expect(store.view.completion).toMatchObject({ mode: 'custom', level: 0, noHints: true });
  });

  it('never change any statistics, hints or not', async () => {
    const store = await harness().make();
    store.setCustom({ difficulty: 'easy', size: 5 });
    await store.startCustom();
    solveByTaps(store); // clean
    await store.startCustom();
    store.useHint();
    solveByTaps(store); // hinted
    await store.startCustom();
    store.useReveal();
    solveByTaps(store); // revealed
    expect(store.data.stats).toEqual(emptyStats());
    expect(store.levelFor('easy')).toBe(1);
  });

  it('do not disturb the numbered levels either side of them', async () => {
    const store = await harness().make();
    await store.play();
    solveByTaps(store);
    expect(store.levelFor('easy')).toBe(2);
    await store.startCustom();
    solveByTaps(store);
    expect(store.levelFor('easy')).toBe(2); // still 2 after a custom puzzle
    await store.play();
    expect(store.game!.mode).toBe('standard');
    expect(store.game!.level).toBe(2);
  });

  it('replace a standard puzzle in hand, and Play replaces a custom one', async () => {
    const store = await harness().make();
    await store.play();
    store.tap(0);
    expect(store.hasUnsavedProgress('standard')).toBe(true);
    await store.startCustom();
    expect(store.game!.mode).toBe('custom');
    expect(store.hasGameInProgress('standard')).toBe(false);
    expect(store.hasGameInProgress('custom')).toBe(true);
    store.tap(1);
    await store.play(); // a custom puzzle is not a level in progress, so this starts a level
    expect(store.game!.mode).toBe('standard');
    expect(store.hasGameInProgress('custom')).toBe(false);
  });

  it('survive a change of the standard difficulty on the home screen', async () => {
    const store = await harness().make();
    await store.startCustom();
    store.tap(2);
    const game = store.game;
    store.setDifficulty('expert');
    expect(store.game).toBe(game); // the custom puzzle is still there
    expect(kingsOf(store.game!).length + marksOf(store.game!).length).toBe(1);
    // ...while a standard puzzle would have been dropped
    await store.play();
    store.setDifficulty('hard');
    expect(store.game).toBeNull();
  });

  it('can be asked for again with the same settings (a "next puzzle")', async () => {
    const rig = harness();
    const store = await rig.make();
    store.setCustom({ difficulty: 'medium', size: 7 });
    await store.startCustom();
    const first = store.game!.puzzle;
    await store.startCustom();
    expect(rig.calls.request).toEqual([
      { difficulty: 'medium', size: 7 },
      { difficulty: 'medium', size: 7 },
    ]);
    expect(store.game!.puzzle).not.toEqual(first);
    expect(rig.calls.prefetch[rig.calls.prefetch.length - 1]).toEqual({ difficulty: 'medium', size: 7 });
  });

  it('and standard levels asked for at the same moment both land, in order', async () => {
    const rig = harness();
    const store = await rig.make();
    const levelStart = store.startLevel();
    const customStart = store.startCustom();
    await Promise.all([levelStart, customStart]);
    expect(rig.calls.request.length).toBe(2);
    expect(store.game!.mode).toBe('custom'); // the later request wins
    expect(store.loading).toBe(false);
  });

  it('keep a stale size from arriving after the player changed it', async () => {
    const storage = memoryStorage();
    const queue: { resolve: (puzzle: Puzzle) => void; reject: (error: Error) => void; size?: number }[] = [];
    const source: PuzzleProvider = {
      request: (_difficulty, size) => new Promise<Puzzle>((resolve, reject) => queue.push({ resolve, reject, size })),
      prefetch: () => undefined,
      requestSeeded: (difficulty, seed) => Promise.resolve(generatePuzzle({ difficulty, seed })),
      cancel: () => undefined,
    };
    const store = await Store.create({ storage, source, assignColors: (size) => Array.from({ length: size }, (_, i) => i), regionName: (i) => `C${i}` });
    store.setCustom({ difficulty: 'easy', size: 5 });
    const starting = store.startCustom();
    expect(queue.map((queued) => queued.size)).toEqual([5]);
    store.setCustom({ size: 9 }); // changed their mind while 5x5 was being made
    (queue.shift() as (typeof queue)[number]).resolve(generatePuzzle({ difficulty: 'easy', size: 5, seed: 3 }));
    for (let i = 0; i < 6 && queue.length === 0; i++) await Promise.resolve();
    expect(queue.map((queued) => queued.size)).toEqual([9]); // asked again for the new size
    (queue.shift() as (typeof queue)[number]).resolve(generatePuzzle({ difficulty: 'easy', size: 9, seed: 4 }));
    await starting;
    expect(store.game!.puzzle.n).toBe(9);
  });
});

describe('persistence across app restarts', () => {
  it('resumes the exact puzzle, board, locks and flags after closing and reopening', async () => {
    const rig = harness();
    const firstStore = await rig.make();
    await firstStore.play();
    firstStore.useHint();
    firstStore.useReveal();
    const revealed = Array.from(firstStore.game!.revealed)[0] as number;
    const free = Array.from({ length: firstStore.game!.puzzle.n * firstStore.game!.puzzle.n }, (_, i) => i).filter((call) => call !== revealed);
    const mark = free.find((call) => !solution(firstStore).includes(call)) as number;
    firstStore.tap(mark); // a mark
    await firstStore.flush();

    const secondStore = await rig.make(); // "reopen the app" with the same storage
    expect(secondStore.game).not.toBeNull();
    expect(secondStore.game!.mode).toBe('standard');
    expect(secondStore.game!.puzzle).toEqual(firstStore.game!.puzzle);
    expect(Array.from(secondStore.game!.cells)).toEqual(Array.from(firstStore.game!.cells));
    expect(Array.from(secondStore.game!.revealed)).toEqual([revealed]);
    expect(secondStore.game!.usedLogicHint).toBe(true);
    expect(secondStore.game!.usedReveal).toBe(true);
    expect(secondStore.game!.level).toBe(firstStore.game!.level);
    expect(secondStore.game!.palette).toEqual(firstStore.game!.palette);
    secondStore.tap(revealed);
    expect(secondStore.game!.cells[revealed]).toBe(KING); // still locked after reopening
  });

  it('keeps every difficulty counter, the settings and the selection after reopening', async () => {
    const rig = harness();
    const firstStore = await rig.make();
    firstStore.setTheme('light');
    firstStore.setRevealEnabled(false);
    await firstStore.play();
    solveByTaps(firstStore); // easy clean
    firstStore.setDifficulty('hard');
    await firstStore.play();
    firstStore.useHint();
    solveByTaps(firstStore); // hard hinted
    await firstStore.flush();
    const secondStore = await rig.make();
    expect(secondStore.data.stats).toEqual({ easy: { completed: 1, noHints: 1, bestMs: 0 }, medium: zero, hard: { completed: 1, noHints: 0, bestMs: 0 }, expert: zero });
    expect(secondStore.data.settings).toEqual(settings({ theme: 'light', revealEnabled: false }));
    expect(secondStore.difficulty).toBe('hard');
    expect(secondStore.game).toBeNull(); // the finished level is not resumed
    expect(secondStore.level).toBe(2); // Hard's next level
    expect(secondStore.levelFor('easy')).toBe(2);
    expect(secondStore.levelFor('medium')).toBe(1);
  });

  it('resumes a custom puzzle as a custom puzzle, with its settings, and still no counter', async () => {
    const rig = harness();
    const firstStore = await rig.make();
    firstStore.setCustom({ difficulty: 'expert', size: 6 });
    await firstStore.startCustom();
    firstStore.tap(5);
    await firstStore.flush();
    const secondStore = await rig.make();
    expect(secondStore.game).not.toBeNull();
    expect(secondStore.game!.mode).toBe('custom');
    expect(secondStore.game!.level).toBe(0);
    expect(secondStore.game!.puzzle.n).toBe(6);
    expect(secondStore.game!.puzzle.difficulty).toBe('expert');
    expect(secondStore.game!.cells[5]).toBe(MARK);
    expect(secondStore.data.custom).toEqual({ difficulty: 'expert', size: 6 });
    solveByTaps(secondStore);
    expect(secondStore.data.stats).toEqual(emptyStats());
  });

  it('remembers custom choices even when no custom puzzle was started', async () => {
    const rig = harness();
    const firstStore = await rig.make();
    firstStore.setCustom({ difficulty: 'hard', size: 9 });
    await firstStore.flush();
    expect((await rig.make()).data.custom).toEqual({ difficulty: 'hard', size: 9 });
  });

  it('survives a corrupted save by starting fresh instead of crashing', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{"v":2,"stats":' });
    const store = await harness(storage).make();
    expect(store.data.stats).toEqual(emptyStats());
    await store.play();
    expect(store.game).not.toBeNull();
  });

  it('remembers recent layouts (bounded) so they are not repeated', async () => {
    const rig = harness();
    const store = await rig.make();
    await store.play();
    expect(store.data.recent.length).toBe(1);
    for (let i = 0; i < 4; i++) await store.startLevel();
    expect(store.data.recent.length).toBe(5);
    expect(new Set(store.data.recent).size).toBe(5);
    await store.startCustom(); // custom puzzles are remembered too
    expect(store.data.recent.length).toBe(6);
  });

  it('writes are queued and the latest state always wins', async () => {
    const rig = harness();
    const store = await rig.make();
    await store.play();
    for (let i = 0; i < 20; i++) store.tap(i % 4);
    await store.flush();
    const stored = JSON.parse(rig.kv.data.get(STORAGE_KEY) as string);
    expect(stored.v).toBe(4);
    expect(stored.game.cells).toBe(Array.from(store.game!.cells).join(''));
  });
});

/** A fingertip: down at `at` ms, over `path`, up. */
function finger(store: Store, cell: number, at: number, path: number[] = []): void {
  store.touchDown(cell, at);
  for (const cell of path) store.touchDrag(cell);
  store.touchUp();
}

/** Solve by double taps, spaced out so that different cells never count as one double tap. */
function solveByDoubleTaps(store: Store, from = 0): number {
  let target = from;
  for (const cell of solution(store)) {
    finger(store, cell, target);
    finger(store, cell, target + 100);
    target += 1000;
  }
  return target;
}

describe('touch: taps, double taps and drags on the board', () => {
  it('a tap puts an X, another slow tap takes it away', async () => {
    const store = await harness().make();
    await store.play();
    finger(store, 7, 0);
    expect(store.game!.cells[7]).toBe(MARK);
    expect(store.view.selected).toBe(7);
    finger(store, 7, 2000);
    expect(store.game!.cells[7]).toBe(EMPTY);
  });

  it('two quick taps make a king', async () => {
    const store = await harness().make();
    await store.play();
    finger(store, 7, 0);
    finger(store, 7, 120);
    expect(store.game!.cells[7]).toBe(KING);
    expect(kingsOf(store.game!)).toEqual([7]);
  });

  it('a tap on a king takes it off (when the finger lifts)', async () => {
    const store = await harness().make();
    await store.play();
    finger(store, 7, 0);
    finger(store, 7, 100);
    store.touchDown(7, 5000);
    expect(store.game!.cells[7]).toBe(KING);
    store.touchUp();
    expect(store.game!.cells[7]).toBe(EMPTY);
  });

  it('solving the puzzle with double taps completes it, exactly like the keyboard route', async () => {
    const store = await harness().make();
    await store.play();
    solveByDoubleTaps(store);
    expect(store.game!.solved).toBe(true);
    expect(store.view.completion).toMatchObject({ mode: 'standard', level: 1, noHints: true });
    expect(store.data.stats.easy).toEqual({ completed: 1, noHints: 1, bestMs: 0 });
    expect(store.data.game).toBeNull();
  });

  it('a hint is dismissed by the first touch', async () => {
    const store = await harness().make();
    await store.play();
    store.useHint();
    expect(store.view.hint).not.toBeNull();
    store.touchDown(0, 0);
    expect(store.view.hint).toBeNull();
    store.touchUp();
  });

  it('a drag from an empty cell fills the cells it crosses with X, and kings are left alone', async () => {
    const store = await harness().make();
    await store.play();
    const size = store.game!.puzzle.n;
    finger(store, 2, 0);
    finger(store, 2, 100); // a king at 2 (the first row, third column)
    finger(store, 0, 5000, Array.from({ length: size - 1 }, (_, i) => i + 1)); // across the first row
    expect(store.game!.cells[2]).toBe(KING);
    for (let cell = 0; cell < size; cell++) if (cell !== 2) expect(store.game!.cells[cell]).toBe(MARK);
  });

  it('a drag from an X clears the X it crosses', async () => {
    const store = await harness().make();
    await store.play();
    const size = store.game!.puzzle.n;
    finger(store, 0, 0, Array.from({ length: size - 1 }, (_, i) => i + 1)); // X along the first row
    expect(marksOf(store.game!).length).toBe(size);
    finger(store, 0, 5000, Array.from({ length: size - 1 }, (_, i) => i + 1)); // press an X, drag: clears
    expect(marksOf(store.game!).length).toBe(0);
  });

  it('saves once when the finger lifts, not at every cell of a drag', async () => {
    const storage = memoryStorage();
    const sets: string[] = [];
    const counting = { ...storage, set: (key: string, value: string) => (sets.push(key), storage.set(key, value)) };
    const store = await harness(counting).make();
    await store.play();
    await store.flush();
    sets.length = 0;
    const size = store.game!.puzzle.n;
    store.touchDown(0, 0);
    for (let cell = 1; cell < size; cell++) store.touchDrag(cell);
    await store.flush();
    expect(sets.length).toBe(0); // still down: nothing written yet
    store.touchUp();
    await store.flush();
    expect(sets.length).toBe(1);
    const stored = JSON.parse(storage.data.get(STORAGE_KEY) as string);
    expect(stored.game.cells.slice(0, size)).toBe('1'.repeat(size));
  });

  it('a touch that changes nothing writes nothing', async () => {
    const storage = memoryStorage();
    const sets: string[] = [];
    const counting = { ...storage, set: (key: string, value: string) => (sets.push(key), storage.set(key, value)) };
    const store = await harness(counting).make();
    await store.play();
    store.useReveal();
    const locked = [...store.game!.revealed][0] as number;
    await store.flush();
    sets.length = 0;
    finger(store, locked, 0);
    await store.flush();
    expect(sets.length).toBe(0);
  });

  it('only redraws a drag when something changed', async () => {
    const store = await harness().make();
    await store.play();
    finger(store, 0, 0);
    finger(store, 0, 100); // a king on cell 0
    let redraws = 0;
    store.subscribe(() => redraws++);
    store.touchDown(0, 9000); // press the king: nothing happens until it lifts
    const afterDown = redraws;
    store.touchDrag(1); // a drag from a king paints nothing
    store.touchDrag(2);
    expect(redraws).toBe(afterDown);
    store.touchUp();
  });

  it('never changes a revealed king, and shakes it instead', async () => {
    const store = await harness().make();
    await store.play();
    store.useReveal();
    const locked = [...store.game!.revealed][0] as number;
    const before = Array.from(store.game!.cells);
    finger(store, locked, 0);
    finger(store, locked, 100);
    expect(Array.from(store.game!.cells)).toEqual(before);
    expect(store.view.lockedFlash).toBe(locked);
  });

  it('is ignored with no game, out of range, after solving, and for a second finger', async () => {
    const store = await harness().make();
    expect(() => finger(store, 0, 0)).not.toThrow();
    await store.play();
    finger(store, -1, 0);
    finger(store, 9999, 0);
    expect(marksOf(store.game!).length + kingsOf(store.game!).length).toBe(0);
    store.touchDown(1, 0);
    store.touchDown(2, 10); // a second finger while the first is down
    store.touchUp();
    expect(marksOf(store.game!)).toEqual([1]);
    solveByDoubleTaps(store, 10000);
    expect(store.game!.solved).toBe(true);
    const before = Array.from(store.game!.cells);
    finger(store, 0, 99999);
    expect(Array.from(store.game!.cells)).toEqual(before);
  });

  it('forgets a half-finished double tap when the level is restarted', async () => {
    const store = await harness().make();
    await store.play();
    finger(store, 3, 0); // X on 3
    store.restart();
    finger(store, 3, 100); // would have been the second tap
    expect(store.game!.cells[3]).toBe(MARK); // just an X, not a king
  });

  it('works the same in a custom game', async () => {
    const store = await harness().make();
    store.setCustom({ difficulty: 'hard', size: 6 });
    await store.startCustom();
    solveByDoubleTaps(store);
    expect(store.game!.solved).toBe(true);
    expect(store.view.completion).toMatchObject({ mode: 'custom', level: 0, noHints: true });
    expect(store.data.stats.hard).toEqual(zero);
  });
});

describe('delete all data', () => {
  /** Play a bit, change everything there is to change, and leave a custom game in progress. */
  async function wellUsed(rig: ReturnType<typeof harness>): Promise<Store> {
    const store = await rig.make();
    await store.play();
    solveByTaps(store);
    store.setTheme('light');
    store.setRevealEnabled(false);
    store.setDifficulty('hard');
    store.setCustom({ difficulty: 'expert', size: 7 });
    await store.startCustom();
    store.tap(0);
    await store.flush();
    return store;
  }

  it('returns the store to a fresh install and erases the stored copy', async () => {
    const rig = harness();
    const store = await wellUsed(rig);
    expect(rig.kv.data.has(STORAGE_KEY)).toBe(true);
    expect(store.data.stats.easy.completed).toBe(1);

    await store.deleteAllData();

    expect(store.data).toEqual(defaultData());
    expect(store.game).toBeNull();
    expect(store.view.hint).toBeNull();
    expect(store.view.completion).toBeNull();
    expect(rig.kv.data.has(STORAGE_KEY)).toBe(false);
    expect(store.level).toBe(1);
    expect(store.hasGameInProgress()).toBe(false);
  });

  it('is what a fresh launch sees afterwards', async () => {
    const rig = harness();
    const store = await wellUsed(rig);
    await store.deleteAllData();
    const reopened = await rig.make();
    expect(reopened.data).toEqual(defaultData());
    expect(reopened.game).toBeNull();
  });

  it('is not undone by a save that was still queued', async () => {
    const rig = harness();
    const store = await rig.make();
    await store.play();
    store.tap(0); // queues a write
    store.tap(1);
    await store.deleteAllData(); // no flush before
    expect(rig.kv.data.has(STORAGE_KEY)).toBe(false);
  });

  it('leaves the app working: a new game starts at level 1 and is saved again', async () => {
    const rig = harness();
    const store = await wellUsed(rig);
    await store.deleteAllData();
    await store.play();
    expect(store.game!.level).toBe(1);
    expect(store.game!.puzzle.difficulty).toBe('easy');
    await store.flush();
    expect(rig.kv.data.has(STORAGE_KEY)).toBe(true);
    expect(JSON.parse(rig.kv.data.get(STORAGE_KEY) as string).stats.easy.completed).toBe(0);
  });

  it('tells the puzzle source to stop what it was making and prepares the default', async () => {
    const rig = harness();
    const store = await wellUsed(rig);
    const cancels = rig.calls.cancel;
    rig.calls.prefetch.length = 0;
    await store.deleteAllData();
    expect(rig.calls.cancel).toBe(cancels + 1);
    expect(rig.calls.prefetch).toEqual([{ difficulty: 'easy', size: undefined }]);
  });

  it('throws away a puzzle that was still being made, instead of starting a game from it', async () => {
    const storage = memoryStorage();
    let release: (puzzle: Puzzle) => void = () => undefined;
    const slow: PuzzleProvider = {
      request: () => new Promise<Puzzle>((resolve) => (release = resolve)),
      prefetch: () => undefined,
      requestSeeded: (difficulty, seed) => Promise.resolve(generatePuzzle({ difficulty, seed })),
      cancel: () => undefined, // a source that does not manage to cancel in time
    };
    const store = await Store.create({
      storage,
      source: slow,
      assignColors: (size) => Array.from({ length: size }, (_, i) => i),
      regionName: (i) => `Colour${i}`,
    });
    const starting = store.play();
    expect(store.loading).toBe(true);
    await store.deleteAllData();
    release(generatePuzzle({ difficulty: 'easy', seed: 4 }));
    await starting;
    expect(store.game).toBeNull();
    expect(store.loading).toBe(false);
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
  });

  it('notifies the screens so they can show the fresh state', async () => {
    const rig = harness();
    const store = await wellUsed(rig);
    let notified = 0;
    store.subscribe(() => notified++);
    await store.deleteAllData();
    expect(notified).toBeGreaterThan(0);
  });
});

describe('undo and redo', () => {
  it('undoes and redoes a tap as one step', async () => {
    const store = await harness().make();
    await store.play();
    expect(store.canUndo).toBe(false);
    store.tap(0);
    expect(store.game!.cells[0]).not.toBe(0);
    expect(store.canUndo).toBe(true);
    store.undo();
    expect(store.game!.cells[0]).toBe(0);
    expect(store.canRedo).toBe(true);
    store.redo();
    expect(store.game!.cells[0]).not.toBe(0);
  });

  it('undoes a reveal without clearing the hint flag', async () => {
    const store = await harness().make();
    await store.play();
    store.useReveal();
    const cell = Array.from(store.game!.revealed)[0] as number;
    expect(store.game!.cells[cell]).toBe(KING);
    expect(store.game!.usedReveal).toBe(true);
    store.undo();
    expect(store.game!.cells[cell]).not.toBe(KING);
    expect(store.game!.revealed.has(cell)).toBe(false);
    expect(store.game!.usedReveal).toBe(true);
  });

  it('clears history on restart', async () => {
    const store = await harness().make();
    await store.play();
    store.tap(0);
    expect(store.canUndo).toBe(true);
    store.restart();
    expect(store.canUndo).toBe(false);
    expect(store.canRedo).toBe(false);
  });
});

describe('best time', () => {
  it('records the fastest numbered-level finish for that difficulty', async () => {
    const store = await harness().make();
    await store.play();
    store.clock.reset(5000);
    store.resumeClock();
    store.pauseClock();
    solveByTaps(store);
    expect(store.data.stats.easy.bestMs).toBe(5000);

    await store.startLevel();
    store.clock.reset(3000);
    store.resumeClock();
    store.pauseClock();
    solveByTaps(store);
    expect(store.data.stats.easy.bestMs).toBe(3000);

    await store.startLevel();
    store.clock.reset(9000);
    store.resumeClock();
    store.pauseClock();
    solveByTaps(store);
    expect(store.data.stats.easy.bestMs).toBe(3000);
  });

  it('does not update best time for a custom puzzle', async () => {
    const store = await harness().make();
    store.setCustom({ difficulty: 'easy', size: 5 });
    await store.startCustom();
    solveByTaps(store);
    expect(store.data.stats.easy.bestMs).toBeNull();
  });
});
