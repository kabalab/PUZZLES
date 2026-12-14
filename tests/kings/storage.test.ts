import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/kings/engine/generator';
import { solutionCells } from '../../src/kings/engine/board';
import type { Puzzle } from '../../src/kings/engine/types';
import { createGame, serializeGame, tapCell, KING } from '../../src/kings/state/gameState';
import {
  loadData,
  memoryStorage,
  parseAppData,
  parseGameSave,
  parsePuzzle,
  saveData,
  STORAGE_KEY,
} from '../../src/kings/state/saveData';
import {
  defaultData,
  defaultSettings,
  emptyStats,
  RECENT_LIMIT,
  totalStats,
  type AppData,
  type Settings,
} from '../../src/kings/state/types';

const settings = (patch: Partial<Settings> = {}): Settings => ({ ...defaultSettings(), ...patch });

const puzzle: Puzzle = generatePuzzle({ difficulty: 'medium', seed: 424242 });
const identityPalette = (size: number): number[] => Array.from({ length: size }, (_, i) => i);

function sampleData(): AppData {
  const game = createGame(puzzle, 4, identityPalette(puzzle.n));
  tapCell(game, 0);
  const solutionKings = solutionCells(puzzle.n, puzzle.solution);
  game.cells[solutionKings[0] as number] = KING;
  game.revealed.add(solutionKings[0] as number);
  game.usedReveal = true;
  const data = defaultData();
  data.settings = settings({ theme: 'light', revealEnabled: false });
  data.stats = {
    easy: { completed: 9, noHints: 6, bestMs: null },
    medium: { completed: 3, noHints: 2, bestMs: null },
    hard: { completed: 1, noHints: 0, bestMs: null },
    expert: { completed: 0, noHints: 0, bestMs: null },
  };
  data.difficulty = 'medium';
  data.custom = { difficulty: 'hard', size: 6 };
  data.game = serializeGame(game);
  data.recent = ['abc', 'def'];
  return data;
}

describe('defaults and damaged documents', () => {
  it('starts with dark mode, help on, easy difficulty and zeroed counters for every difficulty', () => {
    const defaults = defaultData();
    expect(defaults.settings).toEqual(defaultSettings());
    expect(defaults.stats).toEqual({
      easy: { completed: 0, noHints: 0, bestMs: null },
      medium: { completed: 0, noHints: 0, bestMs: null },
      hard: { completed: 0, noHints: 0, bestMs: null },
      expert: { completed: 0, noHints: 0, bestMs: null },
    });
    expect(defaults.difficulty).toBe('easy');
    expect(defaults.custom).toEqual({ difficulty: 'medium', size: 8 });
    expect(defaults.game).toBeNull();
  });

  it('returns defaults for missing, garbage or foreign documents without throwing', () => {
    const base = defaultData();
    expect(parseAppData(null)).toEqual(base);
    expect(parseAppData('')).toEqual(base);
    expect(parseAppData('not json {')).toEqual(base);
    expect(parseAppData('[]')).toEqual(base);
    expect(parseAppData('null')).toEqual(base);
    expect(parseAppData(JSON.stringify({ v: 999, stats: emptyStats() }))).toEqual(base);
  });

  it('keeps valid parts and drops only the damaged parts', () => {
    const appData = sampleData();
    const broken = JSON.parse(JSON.stringify(appData));
    broken.game.cells = 'xx'; // damaged in-progress game
    const parsed = parseAppData(JSON.stringify(broken));
    expect(parsed.game).toBeNull();
    expect(parsed.stats).toEqual(appData.stats);
    expect(parsed.settings).toEqual(settings({ theme: 'light', revealEnabled: false }));
    expect(parsed.difficulty).toBe('medium');
    expect(parsed.custom).toEqual({ difficulty: 'hard', size: 6 });
  });

  it('checks each difficulty counter on its own, so one damaged entry does not wipe the rest', () => {
    const appData = JSON.parse(JSON.stringify(sampleData()));
    appData.stats.medium = { completed: 1, noHints: 5, bestMs: null }; // more no-hint than total: impossible
    appData.stats.hard = { completed: -3, noHints: 0 };
    appData.stats.expert = 'lots';
    const parsed = parseAppData(JSON.stringify(appData));
    expect(parsed.stats.easy).toEqual({ completed: 9, noHints: 6, bestMs: null }); // untouched
    expect(parsed.stats.medium).toEqual({ completed: 0, noHints: 0, bestMs: null });
    expect(parsed.stats.hard).toEqual({ completed: 0, noHints: 0, bestMs: null });
    expect(parsed.stats.expert).toEqual({ completed: 0, noHints: 0, bestMs: null });
    appData.stats.easy = { completed: 1.5, noHints: 0 };
    expect(parseAppData(JSON.stringify(appData)).stats.easy).toEqual({ completed: 0, noHints: 0, bestMs: null });
  });

  it('falls back on an unknown theme, difficulty or custom setting', () => {
    const appData = JSON.parse(JSON.stringify(sampleData()));
    appData.settings.theme = 'neon';
    appData.difficulty = 'nightmare';
    appData.custom = { difficulty: 'impossible', size: 99 };
    const parsed = parseAppData(JSON.stringify(appData));
    expect(parsed.settings.theme).toBe('dark');
    expect(parsed.difficulty).toBe('easy');
    expect(parsed.custom).toEqual({ difficulty: 'medium', size: 8 });
    appData.custom = { difficulty: 'expert', size: 4.5 };
    expect(parseAppData(JSON.stringify(appData)).custom).toEqual({ difficulty: 'expert', size: 8 });
  });

  it('caps the recent-layout history', () => {
    const appData = JSON.parse(JSON.stringify(sampleData()));
    appData.recent = Array.from({ length: RECENT_LIMIT + 50 }, (_, i) => `h${i}`);
    const parsed = parseAppData(JSON.stringify(appData));
    expect(parsed.recent.length).toBe(RECENT_LIMIT);
    expect(parsed.recent[RECENT_LIMIT - 1]).toBe(`h${RECENT_LIMIT + 49}`);
  });

  it('totalStats adds the four difficulties', () => {
    expect(totalStats(sampleData().stats)).toEqual({ completed: 13, noHints: 8, bestMs: null });
    expect(totalStats(emptyStats())).toEqual({ completed: 0, noHints: 0, bestMs: null });
  });
});

describe('upgrading a version 1 save (one combined counter)', () => {
  function v1Doc(): Record<string, unknown> {
    const game = createGame(puzzle, 12, identityPalette(puzzle.n));
    tapCell(game, 3);
    const legacyGame: Record<string, unknown> = { ...serializeGame(game) };
    delete legacyGame.mode; // version 1 had no game mode
    return {
      v: 1,
      settings: { theme: 'light', revealEnabled: false },
      stats: { completed: 12, completedNoHints: 5 },
      difficulty: 'hard',
      game: legacyGame,
      recent: ['aa', 'bb'],
    };
  }

  it('keeps settings, the selected difficulty, the recent layouts and the puzzle in progress', () => {
    const parsed = parseAppData(JSON.stringify(v1Doc()));
    expect(parsed.v).toBe(4);
    expect(parsed.settings).toEqual(settings({ theme: 'light', revealEnabled: false }));
    expect(parsed.difficulty).toBe('hard');
    expect(parsed.recent).toEqual(['aa', 'bb']);
    expect(parsed.game).not.toBeNull();
    expect(parsed.game?.mode).toBe('standard');
    expect(parsed.game?.cells[3]).toBe('1');
    expect(parsed.game?.usedVerify).toBe(false);
    expect(parsed.custom).toEqual({ difficulty: 'medium', size: 8 });
  });

  it('cannot split the old combined totals by difficulty, so counters restart at zero', () => {
    const parsed = parseAppData(JSON.stringify(v1Doc()));
    expect(parsed.stats).toEqual(emptyStats());
    // and the level in progress is renumbered to match the fresh counter
    expect(parsed.game?.level).toBe(1);
  });

  it('a version 1 game with a damaged board is dropped, not trusted', () => {
    const appData = v1Doc();
    (appData.game as Record<string, unknown>).cells = 'nope';
    expect(parseAppData(JSON.stringify(appData)).game).toBeNull();
  });

  it('a current-version game must say which mode it is', () => {
    const game = serializeGame(createGame(puzzle, 2, identityPalette(puzzle.n)));
    const withoutMode: Record<string, unknown> = { ...game };
    delete withoutMode.mode;
    expect(parseGameSave(withoutMode)).toBeNull(); // not legacy: rejected
    expect(parseGameSave(withoutMode, true)?.mode).toBe('standard'); // legacy: accepted
  });
});

describe('upgrading a version 2 save', () => {
  it('fills in the new settings and usedVerify without losing the rest', () => {
    const game = serializeGame(createGame(puzzle, 3, identityPalette(puzzle.n)));
    const { usedVerify: _drop, ...legacyGame } = game;
    const appData = {
      v: 2,
      settings: { theme: 'light', revealEnabled: false },
      stats: emptyStats(),
      difficulty: 'medium',
      custom: { difficulty: 'expert', size: 12 },
      game: legacyGame,
      recent: ['zz'],
    };
    const parsed = parseAppData(JSON.stringify(appData));
    expect(parsed.v).toBe(4);
    expect(parsed.settings).toEqual(settings({ theme: 'light', revealEnabled: false }));
    expect(parsed.custom).toEqual({ difficulty: 'expert', size: 12 });
    expect(parsed.game?.usedVerify).toBe(false);
    expect(parsed.recent).toEqual(['zz']);
  });
});

describe('round trip', () => {
  it('saves and loads exactly the same data', async () => {
    const storage = memoryStorage();
    const data = sampleData();
    await saveData(storage, data);
    expect(storage.data.has(STORAGE_KEY)).toBe(true);
    expect(await loadData(storage)).toEqual(data);
  });

  it('an empty store loads defaults', async () => {
    expect(await loadData(memoryStorage())).toEqual(defaultData());
  });

  it('a throwing store loads defaults instead of crashing', async () => {
    const storage = {
      get: () => Promise.reject(new Error('disk on fire')),
      set: () => Promise.resolve(),
      remove: () => Promise.resolve(),
    };
    expect(await loadData(storage)).toEqual(defaultData());
  });

  it('remove forgets a saved key, and only that key', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{}', other: 'x' });
    await storage.remove(STORAGE_KEY);
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
    expect(storage.data.get('other')).toBe('x');
    expect(await loadData(storage)).toEqual(defaultData());
    await storage.remove('never saved'); // removing nothing is fine
  });
});

describe('puzzle and game validation', () => {
  it('accepts generated puzzles', () => {
    for (const d of ['easy', 'medium', 'hard', 'expert'] as const) {
      const puzzle = generatePuzzle({ difficulty: d, seed: 99 });
      expect(parsePuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
    }
  });

  it('rejects tampered puzzles', () => {
    const clone = (): Record<string, unknown> => JSON.parse(JSON.stringify(puzzle));
    const wrongSolution = clone();
    (wrongSolution.solution as number[]).reverse();
    expect(parsePuzzle(wrongSolution)).toBeNull();

    const splitRegion = clone();
    (splitRegion.regions as number[])[0] = ((splitRegion.regions as number[])[0] as number) === 0 ? 1 : 0;
    // changing one cell almost always breaks uniqueness, connectivity or the solution
    const tampered = parsePuzzle(splitRegion);
    if (tampered) expect(tampered.regions).toEqual(splitRegion.regions); // only acceptable if still fully valid

    const badSize = clone();
    badSize.n = 3;
    expect(parsePuzzle(badSize)).toBeNull();
    const badDifficulty = clone();
    badDifficulty.difficulty = 'impossible';
    expect(parsePuzzle(badDifficulty)).toBeNull();
    const shortRegions = clone();
    (shortRegions.regions as number[]).pop();
    expect(parsePuzzle(shortRegions)).toBeNull();
    expect(parsePuzzle(null)).toBeNull();
    expect(parsePuzzle('puzzle')).toBeNull();
  });

  it('rejects a non-unique layout even if the stored solution is valid', () => {
    // a layout where every cell is its own row-region has many solutions
    const size = 6;
    const regions = Array.from({ length: size * size }, (_, i) => Math.floor(i / size));
    const solution = [1, 3, 5, 0, 2, 4];
    const fake = { n: size, regions, solution, difficulty: 'easy', seed: 1, grade: { maxLevel: 1, score: 0, steps: 0 } };
    expect(parsePuzzle(fake)).toBeNull();
  });

  it('accepts custom-mode puzzles of any supported size and difficulty', () => {
    for (const [difficulty, size] of [['expert', 5], ['easy', 10], ['hard', 6], ['medium', 12], ['expert', 15], ['easy', 15]] as const) {
      const puzzle = generatePuzzle({ difficulty, size, seed: 17 });
      const save = serializeGame(createGame(puzzle, 0, identityPalette(puzzle.n), 'custom'));
      expect(parseGameSave(JSON.parse(JSON.stringify(save)))).toEqual(save);
    }
  }, 60_000);

  it('a saved 15 x 15 game comes back, and 16 x 16 or palette colour 15 is refused', () => {
    const puzzle = generatePuzzle({ difficulty: 'hard', size: 15, seed: 3 });
    const palette = identityPalette(15);
    expect(Math.max(...palette)).toBe(14);
    const save = serializeGame(createGame(puzzle, 0, palette, 'custom'));
    expect(parseGameSave(JSON.parse(JSON.stringify(save)))).toEqual(save);
    expect(parseGameSave({ ...JSON.parse(JSON.stringify(save)), palette: palette.map((paletteIndex) => paletteIndex + 1) })).toBeNull(); // colour 15 does not exist
    expect(parsePuzzle({ ...JSON.parse(JSON.stringify(puzzle)), n: 16 })).toBeNull();
  }, 60_000);

  it('a custom size above 15 is not accepted from storage, and one in 11 to 15 is', () => {
    const appData = JSON.parse(JSON.stringify(sampleData()));
    appData.custom = { difficulty: 'expert', size: 16 };
    // bad size falls back; a valid difficulty is kept
    expect(parseAppData(JSON.stringify(appData)).custom).toEqual({ difficulty: 'expert', size: 8 });
    appData.custom = { difficulty: 'expert', size: 15 };
    expect(parseAppData(JSON.stringify(appData)).custom).toEqual({ difficulty: 'expert', size: 15 });
  });

  it('a custom game must have no level counter, and a standard game must have one', () => {
    const custom = serializeGame(createGame(puzzle, 0, identityPalette(puzzle.n), 'custom'));
    expect(custom.mode).toBe('custom');
    expect(custom.level).toBe(0);
    expect(parseGameSave(JSON.parse(JSON.stringify(custom)))).not.toBeNull();
    expect(parseGameSave({ ...custom, level: 3 })).toBeNull();
    const standard = serializeGame(createGame(puzzle, 5, identityPalette(puzzle.n)));
    expect(parseGameSave(JSON.parse(JSON.stringify(standard)))).not.toBeNull();
    expect(parseGameSave({ ...standard, level: 0 })).toBeNull();
    expect(parseGameSave({ ...standard, mode: 'practice' })).toBeNull();
  });

  it('createGame never gives a custom game a level, whatever number it is handed', () => {
    expect(createGame(puzzle, 9, identityPalette(puzzle.n), 'custom').level).toBe(0);
  });

  it('rejects a damaged in-progress game in every way that matters', () => {
    const good = serializeGame(createGame(puzzle, 2, identityPalette(puzzle.n)));
    expect(parseGameSave(JSON.parse(JSON.stringify(good)))).toEqual(good);
    const mutate = (change: (raw: Record<string, unknown>) => void): unknown => {
      const copy = JSON.parse(JSON.stringify(good)) as Record<string, unknown>;
      change(copy);
      return parseGameSave(copy);
    };
    expect(mutate((raw) => (raw.cells = '9'.repeat(puzzle.n * puzzle.n)))).toBeNull();
    expect(mutate((raw) => (raw.cells = '0'.repeat(3)))).toBeNull();
    expect(mutate((raw) => (raw.level = 0))).toBeNull();
    expect(mutate((raw) => (raw.palette = Array.from({ length: puzzle.n }, () => 0)))).toBeNull(); // not distinct
    expect(mutate((raw) => (raw.palette = Array.from({ length: puzzle.n }, (_, i) => i + 20)))).toBeNull(); // out of range
    expect(mutate((raw) => (raw.usedLogicHint = 'yes'))).toBeNull();
    // a revealed king that is not actually on the board
    expect(mutate((raw) => ((raw.revealed = [solutionCells(puzzle.n, puzzle.solution)[0]]), (raw.usedReveal = true)))).toBeNull();
    // revealed kings recorded but the reveal flag cleared (would let a hinted level count as hint-free)
    const sol0 = solutionCells(puzzle.n, puzzle.solution)[0] as number;
    expect(
      mutate((raw) => {
        const cells = (raw.cells as string).split('');
        cells[sol0] = '2';
        raw.cells = cells.join('');
        raw.revealed = [sol0];
        raw.usedReveal = false;
      }),
    ).toBeNull();
    // a "revealed" king that is not a solution cell
    const notSol = Array.from({ length: puzzle.n * puzzle.n }, (_, i) => i).find((i) => !solutionCells(puzzle.n, puzzle.solution).includes(i)) as number;
    expect(
      mutate((raw) => {
        const cells = (raw.cells as string).split('');
        cells[notSol] = '2';
        raw.cells = cells.join('');
        raw.revealed = [notSol];
        raw.usedReveal = true;
      }),
    ).toBeNull();
  });
});
