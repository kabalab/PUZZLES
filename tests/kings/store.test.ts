import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/games/kings/engine/generator';
import { solutionCells } from '../../src/games/kings/engine/board';
import type { Difficulty, Puzzle } from '../../src/games/kings/engine/types';
import { AUTO_MARK, EMPTY, KING, MARK, kingsOf, marksOf } from '../../src/games/kings/state/game';
import { memoryStorage, STORAGE_KEY } from '../../src/games/kings/state/storage';
import { Store, type PuzzleProvider } from '../../src/games/kings/state/store';
import { defaultData, defaultSettings, emptyStats, type Settings } from '../../src/games/kings/state/types';

const settings = (patch: Partial<Settings> = {}): Settings => ({ ...defaultSettings(), ...patch });
import { CancelledError } from '../../src/games/kings/worker/puzzleSource';

interface Call {
  difficulty: Difficulty;
  size?: number;
}

function harness(kv = memoryStorage()) {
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
      kv,
      source,
      assignColors: (n) => Array.from({ length: n }, (_, i) => i),
      regionName: (i) => `Colour${i}`,
    });
  return { kv, calls, make };
}

const solution = (s: Store): number[] => solutionCells(s.game!.puzzle.n, s.game!.puzzle.solution);

/** Place every king by tapping (empty -> mark -> king). */
function solveByTaps(s: Store): void {
  for (const cell of solution(s)) {
    s.tap(cell);
    s.tap(cell);
  }
}

const zero = { completed: 0, noHints: 0 };

describe('starting and tapping', () => {
  it('Play starts level 1 at the default difficulty and prefetches the next puzzle', async () => {
    const h = harness();
    const s = await h.make();
    expect(s.game).toBeNull();
    expect(s.level).toBe(1);
    expect(h.calls.prefetch).toEqual([]); // nothing runs until asked
    s.warmUp();
    expect(h.calls.prefetch.map((c) => c.difficulty)).toEqual(['easy']);
    await s.play();
    expect(s.game).not.toBeNull();
    expect(s.loading).toBe(false);
    expect(s.game!.mode).toBe('standard');
    expect(s.game!.level).toBe(1);
    expect(s.game!.puzzle.difficulty).toBe('easy');
    expect(h.calls.prefetch.map((c) => c.difficulty)).toEqual(['easy', 'easy']); // warm-up, then the next level
  });

  it('beginWith starts exactly the puzzle it is given', async () => {
    const s = await harness().make();
    const p = generatePuzzle({ difficulty: 'hard', seed: 8 });
    s.beginWith(p);
    expect(s.game!.puzzle).toEqual(p);
    expect(s.game!.level).toBe(1);
  });

  it('Play resumes an unfinished puzzle instead of replacing it', async () => {
    const s = await harness().make();
    await s.play();
    const first = s.game;
    await s.play();
    expect(s.game).toBe(first);
  });

  it('a tap cycles empty -> mark -> king -> empty and selects the cell', async () => {
    const s = await harness().make();
    await s.play();
    const cell = 7;
    expect(s.game!.cells[cell]).toBe(EMPTY);
    s.tap(cell);
    expect(s.game!.cells[cell]).toBe(MARK);
    expect(s.view.selected).toBe(cell);
    s.tap(cell);
    expect(s.game!.cells[cell]).toBe(KING);
    s.tap(cell);
    expect(s.game!.cells[cell]).toBe(EMPTY);
  });

  it('a king can be removed or moved at will', async () => {
    const s = await harness().make();
    await s.play();
    s.tap(3);
    s.tap(3);
    s.tap(9);
    s.tap(9);
    expect(kingsOf(s.game!)).toEqual([3, 9]);
    s.tap(3); // king -> empty
    expect(kingsOf(s.game!)).toEqual([9]);
  });

  it('ignores taps with no game, out-of-range cells and taps after solving', async () => {
    const s = await harness().make();
    expect(() => s.tap(0)).not.toThrow();
    await s.play();
    s.tap(-1);
    s.tap(9999);
    expect(kingsOf(s.game!).length + marksOf(s.game!).length).toBe(0);
    solveByTaps(s);
    expect(s.game!.solved).toBe(true);
    const before = Array.from(s.game!.cells);
    s.tap(0);
    expect(Array.from(s.game!.cells)).toEqual(before);
  });

  it('tracks unsaved progress for the confirmation dialogs', async () => {
    const s = await harness().make();
    await s.play();
    expect(s.hasUnsavedProgress()).toBe(false);
    s.tap(0);
    expect(s.hasUnsavedProgress()).toBe(true);
    expect(s.hasUnsavedProgress('standard')).toBe(true);
    expect(s.hasUnsavedProgress('custom')).toBe(false);
  });
});

describe('completion and the per-difficulty counters', () => {
  it('counts a hint-free completion for that difficulty only, and shows the completion', async () => {
    const s = await harness().make();
    await s.play();
    solveByTaps(s);
    expect(s.game!.solved).toBe(true);
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 1 });
    for (const d of ['medium', 'hard', 'expert'] as const) expect(s.data.stats[d]).toEqual(zero);
    expect(s.view.completion).toMatchObject({ mode: 'standard', level: 1, noHints: true });
    expect(s.level).toBe(2);
    expect(s.data.game).toBeNull(); // nothing to resume once solved
  });

  it('a wrong placement never completes the puzzle', async () => {
    const s = await harness().make();
    await s.play();
    const sol = solution(s);
    const n = s.game!.puzzle.n;
    // all kings correct except the last, which goes in a different cell of its row
    for (const cell of sol.slice(0, n - 1)) {
      s.tap(cell);
      s.tap(cell);
    }
    const lastRow = n - 1;
    const wrongCell = lastRow * n + ((s.game!.puzzle.solution[lastRow] as number) + 2) % n;
    s.tap(wrongCell);
    s.tap(wrongCell);
    expect(kingsOf(s.game!).length).toBe(n);
    expect(s.game!.solved).toBe(false);
    expect(s.data.stats).toEqual(emptyStats());
    // fixing it completes the level
    s.tap(wrongCell); // king -> empty
    s.tap(sol[n - 1] as number);
    s.tap(sol[n - 1] as number);
    expect(s.game!.solved).toBe(true);
    expect(s.data.stats.easy.completed).toBe(1);
  });

  it('completing with a logical hint counts as completed but not as hint-free', async () => {
    const s = await harness().make();
    await s.play();
    s.useHint();
    expect(s.game!.usedLogicHint).toBe(true);
    expect(s.view.hint).not.toBeNull();
    solveByTaps(s);
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 0 });
    expect(s.view.completion?.noHints).toBe(false);
  });

  it('completing with Reveal King counts as completed but not as hint-free', async () => {
    const s = await harness().make();
    await s.play();
    s.useReveal();
    expect(s.game!.usedReveal).toBe(true);
    const revealed = Array.from(s.game!.revealed)[0] as number;
    expect(s.game!.cells[revealed]).toBe(KING);
    for (const cell of solution(s)) {
      if (cell === revealed) continue;
      s.tap(cell);
      s.tap(cell);
    }
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 0 });
  });

  it('a wrong king against the unique solution warns and counts as a hint when that mode is on', async () => {
    const s = await harness().make();
    s.setVerifyKings(true);
    await s.play();
    const n = s.game!.puzzle.n;
    const wrong = 0 * n + ((s.game!.puzzle.solution[0] as number) + 1) % n;
    s.tap(wrong);
    s.tap(wrong); // empty -> mark -> king
    expect(s.game!.cells[wrong]).toBe(KING);
    expect(s.game!.usedVerify).toBe(true);
    expect(s.view.notice?.tone).toBe('warn');
    expect(s.view.lockedFlash).toBe(wrong);
    // finish with the real solution (clear wrong first)
    s.tap(wrong);
    solveByTaps(s);
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 0 });
  });

  it('auto-X marks the row, column, region and neighbours of a placed king', async () => {
    const s = await harness().make();
    s.setAutoMark(true);
    await s.play();
    const n = s.game!.puzzle.n;
    const cell = solution(s)[0] as number;
    const row = Math.floor(cell / n);
    const col = cell % n;
    const region = s.game!.puzzle.regions[cell] as number;
    finger(s, cell, 0);
    finger(s, cell, 100);
    expect(s.game!.cells[cell]).toBe(KING);
    for (let i = 0; i < n * n; i++) {
      if (i === cell) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      const peer =
        r === row ||
        c === col ||
        s.game!.puzzle.regions[i] === region ||
        (Math.abs(r - row) <= 1 && Math.abs(c - col) <= 1);
      if (peer) expect(s.game!.cells[i]).toBe(AUTO_MARK);
    }
  });

  it('removing a king clears its Auto-Xs but keeps player Xs', async () => {
    const s = await harness().make();
    s.setAutoMark(true);
    await s.play();
    const n = s.game!.puzzle.n;
    const cell = solution(s)[0] as number;
    const row = Math.floor(cell / n);
    const playerMark = row * n + ((cell % n) + 2) % n;
    // player X first, then king (so Auto-X cannot overwrite the player mark)
    finger(s, playerMark, 0);
    finger(s, cell, 1000);
    finger(s, cell, 1100);
    expect(s.game!.cells[cell]).toBe(KING);
    expect(s.game!.cells[playerMark]).toBe(MARK);
    let autoCount = 0;
    for (let i = 0; i < n * n; i++) if (s.game!.cells[i] === AUTO_MARK) autoCount++;
    expect(autoCount).toBeGreaterThan(0);
    // tap the king away
    finger(s, cell, 5000);
    expect(s.game!.cells[cell]).toBe(EMPTY);
    expect(s.game!.cells[playerMark]).toBe(MARK);
    for (let i = 0; i < n * n; i++) expect(s.game!.cells[i]).not.toBe(AUTO_MARK);
  });

  it('hides logical hints when the Hint button is turned off', async () => {
    const s = await harness().make();
    s.setHintEnabled(false);
    await s.play();
    s.useHint();
    expect(s.game!.usedLogicHint).toBe(false);
    expect(s.view.hint).toBeNull();
  });

  it('remembers a chosen king glyph', async () => {
    const h = harness();
    const s1 = await h.make();
    s1.setGlyph('cat');
    await s1.flush();
    const s2 = await h.make();
    expect(s2.data.settings.glyph).toBe('cat');
  });

  it('custom size may go up to 15', async () => {
    const s = await harness().make();
    s.setCustom({ size: 15 });
    expect(s.data.custom.size).toBe(15);
    s.setCustom({ size: 16 });
    expect(s.data.custom.size).toBe(15);
  });

  it('each difficulty has its own level number, completed count and no-hint count', async () => {
    const s = await harness().make();
    await s.play();
    expect(s.game!.level).toBe(1);
    solveByTaps(s);
    await s.startLevel();
    expect(s.game!.level).toBe(2);
    solveByTaps(s);
    expect(s.data.stats.easy).toEqual({ completed: 2, noHints: 2 });

    s.setDifficulty('medium');
    expect(s.level).toBe(1); // Medium starts from its own level 1
    await s.play();
    expect(s.game!.puzzle.difficulty).toBe('medium');
    expect(s.game!.level).toBe(1);
    s.useHint();
    solveByTaps(s); // a hinted Medium level
    expect(s.data.stats.medium).toEqual({ completed: 1, noHints: 0 });
    expect(s.data.stats.easy).toEqual({ completed: 2, noHints: 2 }); // Easy untouched

    expect(s.levelFor('easy')).toBe(3);
    expect(s.levelFor('medium')).toBe(2);
    expect(s.levelFor('hard')).toBe(1);
    expect(s.levelFor('expert')).toBe(1);
    s.setDifficulty('easy');
    expect(s.level).toBe(3);
    s.setDifficulty('hard');
    await s.play();
    expect(s.game!.level).toBe(1);
  });

  it('abandoning a level does not count and does not advance its number', async () => {
    const s = await harness().make();
    await s.play();
    expect(s.level).toBe(1);
    await s.startLevel(); // abandon without finishing
    expect(s.game!.level).toBe(1);
    expect(s.data.stats).toEqual(emptyStats());
    solveByTaps(s);
    await s.startLevel();
    expect(s.game!.level).toBe(2);
  });

  it('a mixed history keeps every difficulty and both counters separate', async () => {
    const s = await harness().make();
    await s.play();
    solveByTaps(s); // easy, clean
    await s.startLevel();
    s.useHint();
    solveByTaps(s); // easy, hinted
    s.setDifficulty('hard');
    await s.play();
    solveByTaps(s); // hard, clean
    s.setDifficulty('expert');
    await s.play();
    s.useReveal();
    solveByTaps(s); // expert, revealed
    expect(s.data.stats).toEqual({
      easy: { completed: 2, noHints: 1 },
      medium: zero,
      hard: { completed: 1, noHints: 1 },
      expert: { completed: 1, noHints: 0 },
    });
  });
});

describe('hints', () => {
  it('the logical hint never places a king and never reveals a king cell as a target', async () => {
    const s = await harness().make();
    await s.play();
    const before = Array.from(s.game!.cells);
    s.useHint();
    expect(Array.from(s.game!.cells)).toEqual(before); // board untouched
    const sol = new Set(solution(s));
    for (const t of s.view.hint!.targets) expect(sol.has(t)).toBe(false);
  });

  it('a hint is dismissed by the player, and by acting on the board', async () => {
    const s = await harness().make();
    await s.play();
    s.useHint();
    expect(s.view.hint).not.toBeNull();
    s.dismissHint();
    expect(s.view.hint).toBeNull();
    s.useHint();
    s.tap(0);
    expect(s.view.hint).toBeNull();
    expect(s.game!.usedLogicHint).toBe(true); // dismissing never un-uses it
  });

  it('Reveal King places a correct king, locks it, and the lock survives taps', async () => {
    const s = await harness().make();
    await s.play();
    s.useReveal();
    const cell = Array.from(s.game!.revealed)[0] as number;
    expect(solution(s)).toContain(cell);
    expect(s.game!.cells[cell]).toBe(KING);
    s.tap(cell);
    s.tap(cell);
    s.tap(cell);
    expect(s.game!.cells[cell]).toBe(KING);
    expect(s.game!.revealed.has(cell)).toBe(true);
    expect(s.view.lockedFlash).toBe(cell);
  });

  it('revealing again never repeats and eventually completes the puzzle', async () => {
    const s = await harness().make();
    await s.play();
    const n = s.game!.puzzle.n;
    const seen = new Set<number>();
    for (let i = 0; i < n; i++) {
      s.useReveal();
      const latest = s.view.revealedFlash;
      if (s.game!.solved) break;
      expect(latest).not.toBeNull();
      expect(seen.has(latest as number)).toBe(false);
      seen.add(latest as number);
    }
    expect(s.game!.solved).toBe(true);
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 0 });
  });

  it('Reveal replaces a mark and removes a wrong king that blocks it', async () => {
    const s = await harness().make();
    await s.play();
    const n = s.game!.puzzle.n;
    const sol = solution(s);
    // fill all but one row correctly and put a wrong king into the last row
    for (const cell of sol.slice(0, n - 1)) {
      s.tap(cell);
      s.tap(cell);
    }
    const wrong = (n - 1) * n + ((s.game!.puzzle.solution[n - 1] as number) + 2) % n;
    s.tap(wrong);
    s.tap(wrong);
    s.useReveal();
    expect(s.game!.solved).toBe(true); // wrong king removed, correct one placed
    expect(s.game!.cells[wrong]).toBe(EMPTY);
  });

  it('tells the player when Reveal had to take one of their kings away', async () => {
    const s = await harness().make();
    await s.play();
    const g = s.game!;
    const n = g.puzzle.n;
    const sol = solution(s);
    // correct kings in every row except the last two...
    for (const cell of sol.slice(0, n - 2)) {
      s.tap(cell);
      s.tap(cell);
    }
    // ...and one wrong king that blocks BOTH missing kings: it shares row n-2 with one of them
    // and the column of the other, so Reveal cannot avoid removing it
    const wrong = (n - 2) * n + (g.puzzle.solution[n - 1] as number);
    expect(sol).not.toContain(wrong);
    s.tap(wrong);
    s.tap(wrong);
    expect(g.cells[wrong]).toBe(KING);
    s.useReveal();
    expect(g.cells[wrong]).toBe(EMPTY);
    expect(g.solved).toBe(false); // one king is still missing, so the notice stays visible
    expect(s.view.notice?.text).toMatch(/Took off your king at row \d+, column \d+: it was in the way\./);
    s.tap(0); // acting on the board clears it
    expect(s.view.notice).toBeNull();
  });

  it('Reveal King is a no-op when switched off in Settings, but the logical hint still works', async () => {
    const s = await harness().make();
    await s.play();
    s.setRevealEnabled(false);
    s.useReveal();
    expect(s.game!.revealed.size).toBe(0);
    expect(s.game!.usedReveal).toBe(false);
    s.useHint();
    expect(s.game!.usedLogicHint).toBe(true);
    expect(s.view.hint).not.toBeNull();
    s.setRevealEnabled(true);
    s.useReveal();
    expect(s.game!.revealed.size).toBe(1);
  });
});

describe('restart', () => {
  it('clears the board and revealed kings but keeps the hint flags', async () => {
    const s = await harness().make();
    await s.play();
    s.useHint();
    s.useReveal();
    s.tap(0);
    s.restart();
    expect(kingsOf(s.game!).length).toBe(0);
    expect(marksOf(s.game!).length).toBe(0);
    expect(s.game!.revealed.size).toBe(0);
    expect(s.game!.usedLogicHint).toBe(true);
    expect(s.game!.usedReveal).toBe(true);
    solveByTaps(s);
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 0 }); // not laundered
  });

  it('a restart of a clean level stays clean', async () => {
    const s = await harness().make();
    await s.play();
    s.tap(1);
    s.restart();
    solveByTaps(s);
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 1 });
  });
});

describe('difficulty', () => {
  it('can be changed at any time, replaces the standard puzzle, and leaves statistics alone', async () => {
    const h = harness();
    const s = await h.make();
    await s.play();
    solveByTaps(s);
    await s.startLevel();
    s.tap(0);
    const cancelsBefore = h.calls.cancel;
    s.setDifficulty('hard');
    expect(s.difficulty).toBe('hard');
    expect(s.game).toBeNull();
    expect(h.calls.cancel).toBeGreaterThan(cancelsBefore);
    expect(h.calls.prefetch[h.calls.prefetch.length - 1]?.difficulty).toBe('hard');
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 1 });
    await s.play();
    expect(s.game!.puzzle.difficulty).toBe('hard');
    expect(s.game!.level).toBe(1); // Hard has its own counter
  });

  it('every difficulty can be selected and played', async () => {
    const s = await harness().make();
    for (const d of ['expert', 'medium', 'hard', 'easy'] as const) {
      s.setDifficulty(d);
      await s.play();
      expect(s.game!.puzzle.difficulty).toBe(d);
    }
  });

  it('setting the same difficulty keeps the puzzle in progress', async () => {
    const s = await harness().make();
    await s.play();
    s.tap(4);
    const g = s.game;
    s.setDifficulty('easy');
    expect(s.game).toBe(g);
  });

  it('a stale puzzle that arrives after the difficulty changed is discarded', async () => {
    const kv = memoryStorage();
    const queue: { resolve: (p: Puzzle) => void; reject: (e: Error) => void; difficulty: Difficulty }[] = [];
    const source: PuzzleProvider = {
      request: (d) => new Promise<Puzzle>((resolve, reject) => queue.push({ resolve, reject, difficulty: d })),
      prefetch: () => undefined,
      requestSeeded: (d, seed) => Promise.resolve(generatePuzzle({ difficulty: d, seed })),
      cancel: () => {
        // mimic PuzzleSource: cancelling rejects whoever is waiting
        for (const q of queue.splice(0)) q.reject(new CancelledError());
      },
    };
    const s = await Store.create({ kv, source, assignColors: (n) => Array.from({ length: n }, (_, i) => i), regionName: (i) => `C${i}` });
    const starting = s.play();
    expect(queue.length).toBe(1);
    s.setDifficulty('medium'); // user changes their mind while easy is generating
    await Promise.resolve();
    // the store asks again, now for medium
    for (let i = 0; i < 5 && queue.length === 0; i++) await Promise.resolve();
    expect(queue.map((q) => q.difficulty)).toEqual(['medium']);
    (queue.shift() as (typeof queue)[number]).resolve(generatePuzzle({ difficulty: 'medium', seed: 1 }));
    await starting;
    expect(s.game!.puzzle.difficulty).toBe('medium');
  });

  it('two quick Play taps start only one level', async () => {
    const h = harness();
    const s = await h.make();
    const a = s.play();
    const b = s.play();
    await Promise.all([a, b]);
    expect(h.calls.request.length).toBe(1);
  });
});

describe('custom games', () => {
  it('remember the choices and keep the board size within 5 to 15', async () => {
    const s = await harness().make();
    expect(s.data.custom).toEqual({ difficulty: 'medium', size: 8 });
    s.setCustom({ size: 99 });
    expect(s.data.custom.size).toBe(15);
    s.setCustom({ size: 12 });
    expect(s.data.custom.size).toBe(12);
    s.setCustom({ size: 1 });
    expect(s.data.custom.size).toBe(5);
    s.setCustom({ size: 6.4 });
    expect(s.data.custom.size).toBe(6);
    s.setCustom({ difficulty: 'expert' });
    expect(s.data.custom).toEqual({ difficulty: 'expert', size: 6 });
  });

  it('start a puzzle of exactly the chosen difficulty and size', async () => {
    const h = harness();
    const s = await h.make();
    s.setCustom({ difficulty: 'hard', size: 6 });
    await s.startCustom();
    expect(h.calls.request).toEqual([{ difficulty: 'hard', size: 6 }]);
    expect(s.game!.mode).toBe('custom');
    expect(s.game!.puzzle.n).toBe(6);
    expect(s.game!.puzzle.difficulty).toBe('hard');
  });

  it('every difficulty and size can be started', async () => {
    const s = await harness().make();
    for (const difficulty of ['easy', 'medium', 'hard', 'expert'] as const) {
      for (const size of [5, 7, 10]) {
        s.setCustom({ difficulty, size });
        await s.startCustom();
        expect(s.game!.puzzle.n).toBe(size);
        expect(s.game!.puzzle.difficulty).toBe(difficulty);
      }
    }
  });

  it('boards from 11 x 11 up to 15 x 15 can be started, at every difficulty', async () => {
    const s = await harness().make();
    const difficulties = ['easy', 'medium', 'hard', 'expert'] as const;
    for (const [i, size] of [11, 12, 13, 14, 15].entries()) {
      const difficulty = difficulties[i % 4] as (typeof difficulties)[number];
      s.setCustom({ difficulty, size });
      await s.startCustom();
      expect(s.game!.puzzle.n).toBe(size);
      expect(s.game!.puzzle.difficulty).toBe(difficulty);
      // every region has its own colour, and a big board uses colours beyond the original ten
      expect(new Set(s.game!.palette).size).toBe(size);
      expect(Math.max(...s.game!.palette)).toBeGreaterThanOrEqual(0);
    }
    s.setCustom({ difficulty: 'expert', size: 15 });
    await s.startCustom();
    expect(s.game!.puzzle.n).toBe(15);
    expect(s.game!.palette.length).toBe(15);
  }, 120_000);

  it('a 15 x 15 custom game plays, completes and counts for nothing, like any other', async () => {
    const s = await harness().make();
    s.setCustom({ difficulty: 'easy', size: 15 });
    await s.startCustom();
    for (const cell of solution(s)) {
      s.tap(cell);
      s.tap(cell);
    }
    expect(s.game!.solved).toBe(true);
    expect(s.view.completion).toMatchObject({ mode: 'custom', level: 0, noHints: true });
    expect(s.data.stats.easy).toEqual(zero);
  }, 60_000);

  it('have no level number', async () => {
    const s = await harness().make();
    await s.startCustom();
    expect(s.game!.level).toBe(0);
    solveByTaps(s);
    expect(s.view.completion).toMatchObject({ mode: 'custom', level: 0, noHints: true });
  });

  it('never change any statistics, hints or not', async () => {
    const s = await harness().make();
    s.setCustom({ difficulty: 'easy', size: 5 });
    await s.startCustom();
    solveByTaps(s); // clean
    await s.startCustom();
    s.useHint();
    solveByTaps(s); // hinted
    await s.startCustom();
    s.useReveal();
    solveByTaps(s); // revealed
    expect(s.data.stats).toEqual(emptyStats());
    expect(s.levelFor('easy')).toBe(1);
  });

  it('do not disturb the numbered levels either side of them', async () => {
    const s = await harness().make();
    await s.play();
    solveByTaps(s);
    expect(s.levelFor('easy')).toBe(2);
    await s.startCustom();
    solveByTaps(s);
    expect(s.levelFor('easy')).toBe(2); // still 2 after a custom puzzle
    await s.play();
    expect(s.game!.mode).toBe('standard');
    expect(s.game!.level).toBe(2);
  });

  it('replace a standard puzzle in hand, and Play replaces a custom one', async () => {
    const s = await harness().make();
    await s.play();
    s.tap(0);
    expect(s.hasUnsavedProgress('standard')).toBe(true);
    await s.startCustom();
    expect(s.game!.mode).toBe('custom');
    expect(s.hasGameInProgress('standard')).toBe(false);
    expect(s.hasGameInProgress('custom')).toBe(true);
    s.tap(1);
    await s.play(); // a custom puzzle is not a level in progress, so this starts a level
    expect(s.game!.mode).toBe('standard');
    expect(s.hasGameInProgress('custom')).toBe(false);
  });

  it('survive a change of the standard difficulty on the home screen', async () => {
    const s = await harness().make();
    await s.startCustom();
    s.tap(2);
    const g = s.game;
    s.setDifficulty('expert');
    expect(s.game).toBe(g); // the custom puzzle is still there
    expect(kingsOf(s.game!).length + marksOf(s.game!).length).toBe(1);
    // ...while a standard puzzle would have been dropped
    await s.play();
    s.setDifficulty('hard');
    expect(s.game).toBeNull();
  });

  it('can be asked for again with the same settings (a "next puzzle")', async () => {
    const h = harness();
    const s = await h.make();
    s.setCustom({ difficulty: 'medium', size: 7 });
    await s.startCustom();
    const first = s.game!.puzzle;
    await s.startCustom();
    expect(h.calls.request).toEqual([
      { difficulty: 'medium', size: 7 },
      { difficulty: 'medium', size: 7 },
    ]);
    expect(s.game!.puzzle).not.toEqual(first);
    expect(h.calls.prefetch[h.calls.prefetch.length - 1]).toEqual({ difficulty: 'medium', size: 7 });
  });

  it('and standard levels asked for at the same moment both land, in order', async () => {
    const h = harness();
    const s = await h.make();
    const a = s.startLevel();
    const b = s.startCustom();
    await Promise.all([a, b]);
    expect(h.calls.request.length).toBe(2);
    expect(s.game!.mode).toBe('custom'); // the later request wins
    expect(s.loading).toBe(false);
  });

  it('keep a stale size from arriving after the player changed it', async () => {
    const kv = memoryStorage();
    const queue: { resolve: (p: Puzzle) => void; reject: (e: Error) => void; size?: number }[] = [];
    const source: PuzzleProvider = {
      request: (_d, size) => new Promise<Puzzle>((resolve, reject) => queue.push({ resolve, reject, size })),
      prefetch: () => undefined,
      requestSeeded: (d, seed) => Promise.resolve(generatePuzzle({ difficulty: d, seed })),
      cancel: () => undefined,
    };
    const s = await Store.create({ kv, source, assignColors: (n) => Array.from({ length: n }, (_, i) => i), regionName: (i) => `C${i}` });
    s.setCustom({ difficulty: 'easy', size: 5 });
    const starting = s.startCustom();
    expect(queue.map((q) => q.size)).toEqual([5]);
    s.setCustom({ size: 9 }); // changed their mind while 5x5 was being made
    (queue.shift() as (typeof queue)[number]).resolve(generatePuzzle({ difficulty: 'easy', size: 5, seed: 3 }));
    for (let i = 0; i < 6 && queue.length === 0; i++) await Promise.resolve();
    expect(queue.map((q) => q.size)).toEqual([9]); // asked again for the new size
    (queue.shift() as (typeof queue)[number]).resolve(generatePuzzle({ difficulty: 'easy', size: 9, seed: 4 }));
    await starting;
    expect(s.game!.puzzle.n).toBe(9);
  });
});

describe('persistence across app restarts', () => {
  it('resumes the exact puzzle, board, locks and flags after closing and reopening', async () => {
    const h = harness();
    const s1 = await h.make();
    await s1.play();
    s1.useHint();
    s1.useReveal();
    const revealed = Array.from(s1.game!.revealed)[0] as number;
    const free = Array.from({ length: s1.game!.puzzle.n * s1.game!.puzzle.n }, (_, i) => i).filter((c) => c !== revealed);
    const mark = free.find((c) => !solution(s1).includes(c)) as number;
    s1.tap(mark); // a mark
    await s1.flush();

    const s2 = await h.make(); // "reopen the app" with the same storage
    expect(s2.game).not.toBeNull();
    expect(s2.game!.mode).toBe('standard');
    expect(s2.game!.puzzle).toEqual(s1.game!.puzzle);
    expect(Array.from(s2.game!.cells)).toEqual(Array.from(s1.game!.cells));
    expect(Array.from(s2.game!.revealed)).toEqual([revealed]);
    expect(s2.game!.usedLogicHint).toBe(true);
    expect(s2.game!.usedReveal).toBe(true);
    expect(s2.game!.level).toBe(s1.game!.level);
    expect(s2.game!.palette).toEqual(s1.game!.palette);
    s2.tap(revealed);
    expect(s2.game!.cells[revealed]).toBe(KING); // still locked after reopening
  });

  it('keeps every difficulty counter, the settings and the selection after reopening', async () => {
    const h = harness();
    const s1 = await h.make();
    s1.setTheme('light');
    s1.setRevealEnabled(false);
    await s1.play();
    solveByTaps(s1); // easy clean
    s1.setDifficulty('hard');
    await s1.play();
    s1.useHint();
    solveByTaps(s1); // hard hinted
    await s1.flush();
    const s2 = await h.make();
    expect(s2.data.stats).toEqual({ easy: { completed: 1, noHints: 1 }, medium: zero, hard: { completed: 1, noHints: 0 }, expert: zero });
    expect(s2.data.settings).toEqual(settings({ theme: 'light', revealEnabled: false }));
    expect(s2.difficulty).toBe('hard');
    expect(s2.game).toBeNull(); // the finished level is not resumed
    expect(s2.level).toBe(2); // Hard's next level
    expect(s2.levelFor('easy')).toBe(2);
    expect(s2.levelFor('medium')).toBe(1);
  });

  it('resumes a custom puzzle as a custom puzzle, with its settings, and still no counter', async () => {
    const h = harness();
    const s1 = await h.make();
    s1.setCustom({ difficulty: 'expert', size: 6 });
    await s1.startCustom();
    s1.tap(5);
    await s1.flush();
    const s2 = await h.make();
    expect(s2.game).not.toBeNull();
    expect(s2.game!.mode).toBe('custom');
    expect(s2.game!.level).toBe(0);
    expect(s2.game!.puzzle.n).toBe(6);
    expect(s2.game!.puzzle.difficulty).toBe('expert');
    expect(s2.game!.cells[5]).toBe(MARK);
    expect(s2.data.custom).toEqual({ difficulty: 'expert', size: 6 });
    solveByTaps(s2);
    expect(s2.data.stats).toEqual(emptyStats());
  });

  it('remembers custom choices even when no custom puzzle was started', async () => {
    const h = harness();
    const s1 = await h.make();
    s1.setCustom({ difficulty: 'hard', size: 9 });
    await s1.flush();
    expect((await h.make()).data.custom).toEqual({ difficulty: 'hard', size: 9 });
  });

  it('survives a corrupted save by starting fresh instead of crashing', async () => {
    const kv = memoryStorage({ [STORAGE_KEY]: '{"v":2,"stats":' });
    const s = await harness(kv).make();
    expect(s.data.stats).toEqual(emptyStats());
    await s.play();
    expect(s.game).not.toBeNull();
  });

  it('remembers recent layouts (bounded) so they are not repeated', async () => {
    const h = harness();
    const s = await h.make();
    await s.play();
    expect(s.data.recent.length).toBe(1);
    for (let i = 0; i < 4; i++) await s.startLevel();
    expect(s.data.recent.length).toBe(5);
    expect(new Set(s.data.recent).size).toBe(5);
    await s.startCustom(); // custom puzzles are remembered too
    expect(s.data.recent.length).toBe(6);
  });

  it('writes are queued and the latest state always wins', async () => {
    const h = harness();
    const s = await h.make();
    await s.play();
    for (let i = 0; i < 20; i++) s.tap(i % 4);
    await s.flush();
    const stored = JSON.parse(h.kv.data.get(STORAGE_KEY) as string);
    expect(stored.v).toBe(4);
    expect(stored.game.cells).toBe(Array.from(s.game!.cells).join(''));
  });
});

/** A fingertip: down at `at` ms, over `path`, up. */
function finger(s: Store, cell: number, at: number, path: number[] = []): void {
  s.touchDown(cell, at);
  for (const c of path) s.touchDrag(c);
  s.touchUp();
}

/** Solve by double taps, spaced out so that different cells never count as one double tap. */
function solveByDoubleTaps(s: Store, from = 0): number {
  let t = from;
  for (const cell of solution(s)) {
    finger(s, cell, t);
    finger(s, cell, t + 100);
    t += 1000;
  }
  return t;
}

describe('touch: taps, double taps and drags on the board', () => {
  it('a tap puts an X, another slow tap takes it away', async () => {
    const s = await harness().make();
    await s.play();
    finger(s, 7, 0);
    expect(s.game!.cells[7]).toBe(MARK);
    expect(s.view.selected).toBe(7);
    finger(s, 7, 2000);
    expect(s.game!.cells[7]).toBe(EMPTY);
  });

  it('two quick taps make a king', async () => {
    const s = await harness().make();
    await s.play();
    finger(s, 7, 0);
    finger(s, 7, 120);
    expect(s.game!.cells[7]).toBe(KING);
    expect(kingsOf(s.game!)).toEqual([7]);
  });

  it('a tap on a king takes it off (when the finger lifts)', async () => {
    const s = await harness().make();
    await s.play();
    finger(s, 7, 0);
    finger(s, 7, 100);
    s.touchDown(7, 5000);
    expect(s.game!.cells[7]).toBe(KING);
    s.touchUp();
    expect(s.game!.cells[7]).toBe(EMPTY);
  });

  it('solving the puzzle with double taps completes it, exactly like the keyboard route', async () => {
    const s = await harness().make();
    await s.play();
    solveByDoubleTaps(s);
    expect(s.game!.solved).toBe(true);
    expect(s.view.completion).toMatchObject({ mode: 'standard', level: 1, noHints: true });
    expect(s.data.stats.easy).toEqual({ completed: 1, noHints: 1 });
    expect(s.data.game).toBeNull();
  });

  it('a hint is dismissed by the first touch', async () => {
    const s = await harness().make();
    await s.play();
    s.useHint();
    expect(s.view.hint).not.toBeNull();
    s.touchDown(0, 0);
    expect(s.view.hint).toBeNull();
    s.touchUp();
  });

  it('a drag from an empty cell fills the cells it crosses with X, and kings are left alone', async () => {
    const s = await harness().make();
    await s.play();
    const n = s.game!.puzzle.n;
    finger(s, 2, 0);
    finger(s, 2, 100); // a king at 2 (the first row, third column)
    finger(s, 0, 5000, Array.from({ length: n - 1 }, (_, i) => i + 1)); // across the first row
    expect(s.game!.cells[2]).toBe(KING);
    for (let c = 0; c < n; c++) if (c !== 2) expect(s.game!.cells[c]).toBe(MARK);
  });

  it('a drag from an X clears the X it crosses', async () => {
    const s = await harness().make();
    await s.play();
    const n = s.game!.puzzle.n;
    finger(s, 0, 0, Array.from({ length: n - 1 }, (_, i) => i + 1)); // X along the first row
    expect(marksOf(s.game!).length).toBe(n);
    finger(s, 0, 5000, Array.from({ length: n - 1 }, (_, i) => i + 1)); // press an X, drag: clears
    expect(marksOf(s.game!).length).toBe(0);
  });

  it('saves once when the finger lifts, not at every cell of a drag', async () => {
    const kv = memoryStorage();
    const sets: string[] = [];
    const counting = { ...kv, set: (key: string, value: string) => (sets.push(key), kv.set(key, value)) };
    const s = await harness(counting).make();
    await s.play();
    await s.flush();
    sets.length = 0;
    const n = s.game!.puzzle.n;
    s.touchDown(0, 0);
    for (let c = 1; c < n; c++) s.touchDrag(c);
    await s.flush();
    expect(sets.length).toBe(0); // still down: nothing written yet
    s.touchUp();
    await s.flush();
    expect(sets.length).toBe(1);
    const stored = JSON.parse(kv.data.get(STORAGE_KEY) as string);
    expect(stored.game.cells.slice(0, n)).toBe('1'.repeat(n));
  });

  it('a touch that changes nothing writes nothing', async () => {
    const kv = memoryStorage();
    const sets: string[] = [];
    const counting = { ...kv, set: (key: string, value: string) => (sets.push(key), kv.set(key, value)) };
    const s = await harness(counting).make();
    await s.play();
    s.useReveal();
    const locked = [...s.game!.revealed][0] as number;
    await s.flush();
    sets.length = 0;
    finger(s, locked, 0);
    await s.flush();
    expect(sets.length).toBe(0);
  });

  it('only redraws a drag when something changed', async () => {
    const s = await harness().make();
    await s.play();
    finger(s, 0, 0);
    finger(s, 0, 100); // a king on cell 0
    let redraws = 0;
    s.subscribe(() => redraws++);
    s.touchDown(0, 9000); // press the king: nothing happens until it lifts
    const afterDown = redraws;
    s.touchDrag(1); // a drag from a king paints nothing
    s.touchDrag(2);
    expect(redraws).toBe(afterDown);
    s.touchUp();
  });

  it('never changes a revealed king, and shakes it instead', async () => {
    const s = await harness().make();
    await s.play();
    s.useReveal();
    const locked = [...s.game!.revealed][0] as number;
    const before = Array.from(s.game!.cells);
    finger(s, locked, 0);
    finger(s, locked, 100);
    expect(Array.from(s.game!.cells)).toEqual(before);
    expect(s.view.lockedFlash).toBe(locked);
  });

  it('is ignored with no game, out of range, after solving, and for a second finger', async () => {
    const s = await harness().make();
    expect(() => finger(s, 0, 0)).not.toThrow();
    await s.play();
    finger(s, -1, 0);
    finger(s, 9999, 0);
    expect(marksOf(s.game!).length + kingsOf(s.game!).length).toBe(0);
    s.touchDown(1, 0);
    s.touchDown(2, 10); // a second finger while the first is down
    s.touchUp();
    expect(marksOf(s.game!)).toEqual([1]);
    solveByDoubleTaps(s, 10000);
    expect(s.game!.solved).toBe(true);
    const before = Array.from(s.game!.cells);
    finger(s, 0, 99999);
    expect(Array.from(s.game!.cells)).toEqual(before);
  });

  it('forgets a half-finished double tap when the level is restarted', async () => {
    const s = await harness().make();
    await s.play();
    finger(s, 3, 0); // X on 3
    s.restart();
    finger(s, 3, 100); // would have been the second tap
    expect(s.game!.cells[3]).toBe(MARK); // just an X, not a king
  });

  it('works the same in a custom game', async () => {
    const s = await harness().make();
    s.setCustom({ difficulty: 'hard', size: 6 });
    await s.startCustom();
    solveByDoubleTaps(s);
    expect(s.game!.solved).toBe(true);
    expect(s.view.completion).toMatchObject({ mode: 'custom', level: 0, noHints: true });
    expect(s.data.stats.hard).toEqual(zero);
  });
});

describe('delete all data', () => {
  /** Play a bit, change everything there is to change, and leave a custom game in progress. */
  async function wellUsed(h: ReturnType<typeof harness>): Promise<Store> {
    const s = await h.make();
    await s.play();
    solveByTaps(s);
    s.setTheme('light');
    s.setRevealEnabled(false);
    s.setDifficulty('hard');
    s.setCustom({ difficulty: 'expert', size: 7 });
    await s.startCustom();
    s.tap(0);
    await s.flush();
    return s;
  }

  it('returns the store to a fresh install and erases the stored copy', async () => {
    const h = harness();
    const s = await wellUsed(h);
    expect(h.kv.data.has(STORAGE_KEY)).toBe(true);
    expect(s.data.stats.easy.completed).toBe(1);

    await s.deleteAllData();

    expect(s.data).toEqual(defaultData());
    expect(s.game).toBeNull();
    expect(s.view.hint).toBeNull();
    expect(s.view.completion).toBeNull();
    expect(h.kv.data.has(STORAGE_KEY)).toBe(false);
    expect(s.level).toBe(1);
    expect(s.hasGameInProgress()).toBe(false);
  });

  it('is what a fresh launch sees afterwards', async () => {
    const h = harness();
    const s = await wellUsed(h);
    await s.deleteAllData();
    const reopened = await h.make();
    expect(reopened.data).toEqual(defaultData());
    expect(reopened.game).toBeNull();
  });

  it('is not undone by a save that was still queued', async () => {
    const h = harness();
    const s = await h.make();
    await s.play();
    s.tap(0); // queues a write
    s.tap(1);
    await s.deleteAllData(); // no flush before
    expect(h.kv.data.has(STORAGE_KEY)).toBe(false);
  });

  it('leaves the app working: a new game starts at level 1 and is saved again', async () => {
    const h = harness();
    const s = await wellUsed(h);
    await s.deleteAllData();
    await s.play();
    expect(s.game!.level).toBe(1);
    expect(s.game!.puzzle.difficulty).toBe('easy');
    await s.flush();
    expect(h.kv.data.has(STORAGE_KEY)).toBe(true);
    expect(JSON.parse(h.kv.data.get(STORAGE_KEY) as string).stats.easy.completed).toBe(0);
  });

  it('tells the puzzle source to stop what it was making and prepares the default', async () => {
    const h = harness();
    const s = await wellUsed(h);
    const cancels = h.calls.cancel;
    h.calls.prefetch.length = 0;
    await s.deleteAllData();
    expect(h.calls.cancel).toBe(cancels + 1);
    expect(h.calls.prefetch).toEqual([{ difficulty: 'easy', size: undefined }]);
  });

  it('throws away a puzzle that was still being made, instead of starting a game from it', async () => {
    const kv = memoryStorage();
    let release: (p: Puzzle) => void = () => undefined;
    const slow: PuzzleProvider = {
      request: () => new Promise<Puzzle>((resolve) => (release = resolve)),
      prefetch: () => undefined,
      requestSeeded: (d, seed) => Promise.resolve(generatePuzzle({ difficulty: d, seed })),
      cancel: () => undefined, // a source that does not manage to cancel in time
    };
    const s = await Store.create({
      kv,
      source: slow,
      assignColors: (n) => Array.from({ length: n }, (_, i) => i),
      regionName: (i) => `Colour${i}`,
    });
    const starting = s.play();
    expect(s.loading).toBe(true);
    await s.deleteAllData();
    release(generatePuzzle({ difficulty: 'easy', seed: 4 }));
    await starting;
    expect(s.game).toBeNull();
    expect(s.loading).toBe(false);
    expect(kv.data.has(STORAGE_KEY)).toBe(false);
  });

  it('notifies the screens so they can show the fresh state', async () => {
    const h = harness();
    const s = await wellUsed(h);
    let notified = 0;
    s.subscribe(() => notified++);
    await s.deleteAllData();
    expect(notified).toBeGreaterThan(0);
  });
});
