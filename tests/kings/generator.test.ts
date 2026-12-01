import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty, type Puzzle } from '../../src/kings/engine/types';
import {
  DIFFICULTY_CONFIG,
  generatePuzzle,
  generatePuzzleAsync,
  newStats,
  SEARCH_NODES_PER_ATTEMPT,
} from '../../src/kings/engine/generator';
import { DEFAULT_STYLE, growRegions, randomKingPlacement, styleFor } from '../../src/kings/engine/regionGrowth';
import { canonicalLayoutKey, hashKey, regionSizes, regionsConnected } from '../../src/kings/engine/board';
import { Geometry } from '../../src/kings/engine/unitGeometry';
import { runLadder, summarize, tierOf } from '../../src/kings/engine/grader';
import { SeededRandom } from '../../src/common/utils/random';
import { findSolutions, findSolutionsByRows } from '../../src/kings/engine/solver';
import { bruteForceSolutions, satisfiesAllRules } from './helpers/bruteforce';

/** Puzzles per difficulty. Raise for a heavy run: KINGS_MASS=1000 npx vitest run tests/generator.test.ts */
const MASS = Number(process.env.KINGS_MASS ?? 15);

/**
 * Independent certification of one puzzle. Returns the canonical key.
 * `size` is given for custom games, where the board size is the player's choice rather than
 * one of the sizes the difficulty normally draws from.
 */
function certify(puzzle: Puzzle, difficulty: Difficulty, size?: number): string {
  const { n: boardSize, regions, solution } = puzzle;
  const label = `${difficulty} seed ${puzzle.seed} n=${boardSize}`;

  // structure
  if (size === undefined) expect(DIFFICULTY_CONFIG[difficulty].sizes.map((option) => option.size), label).toContain(boardSize);
  else expect(boardSize, label).toBe(size);
  expect(regions.length, label).toBe(boardSize * boardSize);
  expect(regions.every((region) => Number.isInteger(region) && region >= 0 && region < boardSize), label).toBe(true);
  expect(new Set(regions).size, `${label}: region count`).toBe(boardSize);
  expect(regionsConnected(boardSize, regions), `${label}: connected regions`).toBe(true);
  expect(puzzle.difficulty).toBe(difficulty);

  // the stated solution obeys all four rules (literal check)
  expect(satisfiesAllRules(boardSize, regions, solution), `${label}: stated solution is valid`).toBe(true);

  // exactly one solution: fast solver AND an independent brute force agree
  const fast = findSolutions(boardSize, regions, 3);
  expect(fast.length, `${label}: solver sees exactly one solution`).toBe(1);
  expect(fast[0], label).toEqual(solution);
  const slow = bruteForceSolutions(boardSize, regions, 3);
  expect(slow.length, `${label}: brute force sees exactly one solution`).toBe(1);
  expect(slow[0], label).toEqual(solution);

  // solvable by logic alone, and graded into the requested tier
  const result = runLadder(new Geometry(boardSize, regions));
  expect(result.solved, `${label}: ladder solves it without guessing`).toBe(true);
  expect(result.kings.slice().sort((a, b) => a - b)).toEqual(solution.map((col, row) => row * boardSize + col).sort((a, b) => a - b));
  expect(tierOf(result), `${label}: tier`).toBe(difficulty);
  expect(puzzle.grade).toEqual(summarize(result));

  // shape sanity
  const sizes = regionSizes(boardSize, regions);
  expect(Math.max(...sizes), `${label}: no giant region`).toBeLessThanOrEqual(Math.floor(boardSize * boardSize * 0.4));
  expect(sizes.filter((option) => option === 1).length, `${label}: singletons`).toBeLessThanOrEqual(difficulty === 'easy' ? 1 : 0);

  return canonicalLayoutKey(boardSize, regions);
}

describe('generator building blocks', () => {
  it('randomKingPlacement is always a valid non-touching permutation', () => {
    const random = new SeededRandom(1);
    for (let i = 0; i < 300; i++) {
      const boardSize = 5 + (i % 6);
      const kingColumns = randomKingPlacement(boardSize, random);
      expect([...kingColumns].sort((a, b) => a - b)).toEqual(Array.from({ length: boardSize }, (_, index) => index));
      for (let row = 0; row + 1 < boardSize; row++) expect(Math.abs((kingColumns[row] as number) - (kingColumns[row + 1] as number))).toBeGreaterThanOrEqual(2);
    }
  });

  it('growRegions covers the board with connected regions, one seeded at every king', () => {
    const random = new SeededRandom(2);
    for (let i = 0; i < 400; i++) {
      const boardSize = 5 + (i % 6);
      const kingColumns = randomKingPlacement(boardSize, random);
      const regions = growRegions(boardSize, kingColumns, random, i % 2 === 0 ? 1 : 2);
      expect(regions.every((region) => region >= 0 && region < boardSize)).toBe(true);
      expect(regionsConnected(boardSize, regions)).toBe(true);
      kingColumns.forEach((col, row) => expect(regions[row * boardSize + col]).toBe(row)); // king r seeds region r
    }
  });

  it('minSize is a growth target that makes 1-cell regions rare (the shape filter removes the rest)', () => {
    const singletonRate = (minSize: number): number => {
      const random = new SeededRandom(3);
      let hits = 0;
      const total = 1200;
      for (let i = 0; i < total; i++) {
        const boardSize = 5 + (i % 6);
        const regions = growRegions(boardSize, randomKingPlacement(boardSize, random), random, minSize);
        if (regionSizes(boardSize, regions).some((option) => option === 1)) hits++;
      }
      return hits / total;
    };
    const lax = singletonRate(1);
    const strict = singletonRate(2);
    expect(strict).toBeLessThan(lax);
    expect(strict).toBeLessThan(0.1);
  });
});

/** Let the test runner's heartbeat through during long loops (a 3-minute synchronous test would
 *  otherwise trip Vitest's worker timeout even though nothing is wrong). */
const breathe = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('generated puzzles are certified', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`${MASS} ${difficulty} puzzles: unique, logically solvable, correctly graded`, async () => {
      const keys = new Set<string>();
      const sizes = new Set<number>();
      for (let i = 0; i < MASS; i++) {
        const puzzle = generatePuzzle({ difficulty, seed: 4000 + i });
        sizes.add(puzzle.n);
        const key = certify(puzzle, difficulty);
        expect(keys.has(key), `duplicate layout for seed ${4000 + i}`).toBe(false);
        keys.add(key);
        if (i % 20 === 19) await breathe();
      }
      if (MASS >= 40) expect(sizes.size).toBeGreaterThan(1); // sizes really vary
    });
  }

  it('difficulty rises with the technique score, not just with size', async () => {
    const mean = async (difficulty: Difficulty): Promise<{ score: number; level: number; steps: number }> => {
      let score = 0;
      let level = 0;
      let steps = 0;
      const count = Math.max(MASS, 20);
      for (let i = 0; i < count; i++) {
        const puzzle = generatePuzzle({ difficulty, seed: 9000 + i });
        score += puzzle.grade.score;
        level += puzzle.grade.maxLevel;
        steps += puzzle.grade.steps;
        if (i % 20 === 19) await breathe();
      }
      return { score: score / count, level: level / count, steps: steps / count };
    };
    const means: { score: number; level: number; steps: number }[] = [];
    for (const difficulty of DIFFICULTIES) means.push(await mean(difficulty));
    for (let i = 1; i < means.length; i++) {
      expect((means[i] as { score: number }).score, `${DIFFICULTIES[i]} should score above ${DIFFICULTIES[i - 1]}`).toBeGreaterThan(
        (means[i - 1] as { score: number }).score,
      );
      expect((means[i] as { level: number }).level).toBeGreaterThanOrEqual((means[i - 1] as { level: number }).level);
    }
  });

  it('a fixed board size can serve every tier it is able to produce', () => {
    // 8x8 appears in medium, hard and expert: difficulty is not a function of size
    for (const difficulty of ['medium', 'hard', 'expert'] as const) {
      const puzzle = generatePuzzle({ difficulty, size: 8, seed: 31 });
      expect(puzzle.n).toBe(8);
      certify(puzzle, difficulty);
    }
  });
});

describe('custom games: any difficulty at any size', () => {
  const perCombo = Math.max(2, Math.ceil(MASS / 50));
  it(`all 24 combinations of difficulty and size 5-10 give certified puzzles (${perCombo} each)`, async () => {
    for (const difficulty of DIFFICULTIES) {
      for (let size = 5; size <= 10; size++) {
        const keys = new Set<string>();
        for (let i = 0; i < perCombo; i++) {
          const puzzle = generatePuzzle({ difficulty, size, seed: 12_000 + size * 100 + i });
          expect(puzzle.n).toBe(size);
          expect(puzzle.difficulty).toBe(difficulty);
          keys.add(certify(puzzle, difficulty, size));
        }
        expect(keys.size, `${difficulty} ${size}x${size} should not repeat layouts`).toBe(perCombo);
        await breathe();
      }
    }
  });

  it('a forced size is honoured even where the difficulty rarely occurs (Expert on 5x5)', () => {
    const puzzle = generatePuzzle({ difficulty: 'expert', size: 5, seed: 71, maxAttempts: 200_000 });
    expect(puzzle.n).toBe(5);
    expect(puzzle.grade.score).toBeGreaterThanOrEqual(8); // genuinely Expert by the same grading rule
    certify(puzzle, 'expert', 5);
  });

  it('is deterministic for a seed and size', () => {
    const first = generatePuzzle({ difficulty: 'hard', size: 7, seed: 5 });
    const second = generatePuzzle({ difficulty: 'hard', size: 7, seed: 5 });
    expect(second).toEqual(first);
    expect(generatePuzzle({ difficulty: 'hard', size: 6, seed: 5 }).n).toBe(6);
  });
});

/**
 * Certification of a board too big for the brute-force oracle. Uniqueness is established by two
 * independent routes: the exact search, and the human-style ladder (if logic alone places every
 * king, no second solution can exist). Up to 13 x 13 the row search, a different algorithm,
 * confirms it as well.
 */
function certifyBig(puzzle: Puzzle, difficulty: Difficulty, size: number): string {
  const { n: boardSize, regions, solution } = puzzle;
  const label = `${difficulty} seed ${puzzle.seed} ${boardSize}x${boardSize}`;
  expect(boardSize, label).toBe(size);
  expect(regions.length, label).toBe(boardSize * boardSize);
  expect(regions.every((region) => Number.isInteger(region) && region >= 0 && region < boardSize), label).toBe(true);
  expect(new Set(regions).size, `${label}: region count`).toBe(boardSize);
  expect(regionsConnected(boardSize, regions), `${label}: connected regions`).toBe(true);
  expect(puzzle.difficulty).toBe(difficulty);
  expect(satisfiesAllRules(boardSize, regions, solution), `${label}: stated solution is valid`).toBe(true);

  const fast = findSolutions(boardSize, regions, 3);
  expect(fast.length, `${label}: the search sees exactly one solution`).toBe(1);
  expect(fast[0], label).toEqual(solution);
  if (boardSize <= 13) expect(findSolutionsByRows(boardSize, regions, 3), `${label}: the row search agrees`).toEqual([solution]);

  const result = runLadder(new Geometry(boardSize, regions));
  expect(result.solved, `${label}: logic alone solves it, so it cannot have a second solution`).toBe(true);
  expect(result.kings.slice().sort((a, b) => a - b)).toEqual(solution.map((col, row) => row * boardSize + col).sort((a, b) => a - b));
  expect(tierOf(result), `${label}: tier`).toBe(difficulty);
  expect(puzzle.grade).toEqual(summarize(result));

  const sizes = regionSizes(boardSize, regions);
  expect(Math.max(...sizes), `${label}: no giant region`).toBeLessThanOrEqual(Math.floor(boardSize * boardSize * 0.4));
  expect(sizes.filter((option) => option === 1).length, `${label}: singletons`).toBeLessThanOrEqual(difficulty === 'easy' ? 1 : 0);
  return canonicalLayoutKey(boardSize, regions);
}

describe('big boards: custom games from 11 x 11 up to 15 x 15', () => {
  const perCombo = Math.max(1, Math.ceil(MASS / 30));
  it(`all 20 combinations of difficulty and size 11-15 give certified puzzles (${perCombo} each)`, async () => {
    for (const difficulty of DIFFICULTIES) {
      for (let size = 11; size <= 15; size++) {
        const keys = new Set<string>();
        for (let i = 0; i < perCombo; i++) {
          const puzzle = generatePuzzle({ difficulty, size, seed: 61_000 + size * 100 + i });
          keys.add(certifyBig(puzzle, difficulty, size));
        }
        expect(keys.size, `${difficulty} ${size}x${size} should not repeat layouts`).toBe(perCombo);
        await breathe();
      }
    }
  }, 600_000);

  it('is deterministic for a seed, at the biggest size too', () => {
    const first = generatePuzzle({ difficulty: 'medium', size: 15, seed: 4242 });
    const second = generatePuzzle({ difficulty: 'medium', size: 15, seed: 4242 });
    expect(second).toEqual(first);
  }, 60_000);

  it('records every rejected candidate, including the ones dropped for costing too much', () => {
    const stats = newStats();
    generatePuzzle({ difficulty: 'hard', size: 14, seed: 17, stats });
    expect(stats.accepted).toBe(1);
    expect(stats.attempts).toBe(
      stats.accepted + stats.notUnique + stats.shape + stats.unsolved + stats.tooEasy + stats.tooHard + stats.duplicate,
    );
  }, 60_000);

  it('a candidate that cannot be settled within its allowance is dropped, not waited for', () => {
    const before = SEARCH_NODES_PER_ATTEMPT.value;
    try {
      SEARCH_NODES_PER_ATTEMPT.value = 1; // nothing can be settled in one step
      const stats = newStats();
      expect(() => generatePuzzle({ difficulty: 'easy', size: 13, seed: 3, maxAttempts: 40, stats })).toThrow(/attempts/);
      expect(stats.attempts).toBe(40);
      expect(stats.notUnique).toBe(40);
      expect(stats.accepted).toBe(0);
    } finally {
      SEARCH_NODES_PER_ATTEMPT.value = before;
    }
  });

  it('boards up to 10 x 10 are not affected by the allowance at all', () => {
    const before = SEARCH_NODES_PER_ATTEMPT.value;
    try {
      SEARCH_NODES_PER_ATTEMPT.value = 1;
      expect(generatePuzzle({ difficulty: 'hard', size: 10, seed: 5 }).n).toBe(10);
    } finally {
      SEARCH_NODES_PER_ATTEMPT.value = before;
    }
  });
});

describe('the growth style for a board size', () => {
  it('is the original one up to 12 x 12, so every smaller board is grown exactly as before', () => {
    for (let boardSize = 5; boardSize <= 12; boardSize++) expect(styleFor(boardSize)).toEqual(DEFAULT_STYLE);
  });

  it('fades in the unevenness from 13 x 13 and is at full strength at 15 x 15', () => {
    const spreadLow = (boardSize: number): number => styleFor(boardSize).spread[0];
    const spreadHigh = (boardSize: number): number => styleFor(boardSize).spread[1];
    for (let boardSize = 12; boardSize < 15; boardSize++) {
      expect(spreadLow(boardSize + 1)).toBeGreaterThan(spreadLow(boardSize));
      expect(spreadHigh(boardSize + 1)).toBeGreaterThan(spreadHigh(boardSize));
    }
    expect(styleFor(15).spread[0]).toBeCloseTo(1, 10);
    expect(styleFor(15).spread[1]).toBeCloseTo(1.7, 10);
    expect(styleFor(15).snake).toEqual(DEFAULT_STYLE.snake);
  });
});

/**
 * Fingerprints of puzzles made before big boards existed (recorded from the engine as it was,
 * and checked to match). If one of these changes, every saved game and every test that relies
 * on a seed is affected: only change generation on purpose.
 */
describe('seeded puzzles up to 10 x 10 are exactly what they always were', () => {
  const GOLDEN: { difficulty: Difficulty; size: number | undefined; seed: number; n: number; key: string; solution: string }[] = [
    { difficulty: 'easy', size: undefined, seed: 11, n: 6, key: 'ye0sr1', solution: '4,1,3,5,2,0' },
    { difficulty: 'medium', size: undefined, seed: 123456, n: 8, key: '13jypdk', solution: '0,3,6,2,4,1,5,7' },
    { difficulty: 'hard', size: undefined, seed: 4001, n: 9, key: '1mg7o8c', solution: '5,0,4,7,3,1,6,2,8' },
    { difficulty: 'expert', size: undefined, seed: 9001, n: 9, key: '1p3kvf7', solution: '2,5,3,7,1,4,0,6,8' },
    { difficulty: 'easy', size: 5, seed: 17, n: 5, key: 'fg7tgs', solution: '2,0,4,1,3' },
    { difficulty: 'medium', size: 7, seed: 31, n: 7, key: '14yr8vs', solution: '4,6,2,0,5,3,1' },
    { difficulty: 'hard', size: 10, seed: 5, n: 10, key: '70wpn7', solution: '4,8,1,7,0,5,3,9,6,2' },
    { difficulty: 'expert', size: 9, seed: 22, n: 9, key: '1w5405s', solution: '7,5,0,2,4,6,1,8,3' },
  ];
  for (const region of GOLDEN) {
    it(`${region.difficulty}${region.size ? ` ${region.size}x${region.size}` : ''} seed ${region.seed}`, () => {
      const puzzle = generatePuzzle({ difficulty: region.difficulty, size: region.size, seed: region.seed });
      expect(puzzle.n).toBe(region.n);
      expect(hashKey(canonicalLayoutKey(puzzle.n, puzzle.regions))).toBe(region.key);
      expect(puzzle.solution.join(',')).toBe(region.solution);
    });
  }
});

describe('generator behaviour', () => {
  it('is deterministic for a given seed', () => {
    for (const difficulty of DIFFICULTIES) {
      const first = generatePuzzle({ difficulty, seed: 123456 });
      const second = generatePuzzle({ difficulty, seed: 123456 });
      expect(second).toEqual(first);
    }
  });

  it('different seeds give different layouts', () => {
    const keys = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const puzzle = generatePuzzle({ difficulty: 'medium', seed: 800 + i });
      keys.add(canonicalLayoutKey(puzzle.n, puzzle.regions));
    }
    expect(keys.size).toBe(40);
  });

  it('honours the avoid list', () => {
    const first = generatePuzzle({ difficulty: 'medium', seed: 77, size: 7 });
    const avoid = new Set([hashKey(canonicalLayoutKey(first.n, first.regions))]);
    const again = generatePuzzle({ difficulty: 'medium', seed: 77, size: 7, avoid });
    expect(canonicalLayoutKey(again.n, again.regions)).not.toBe(canonicalLayoutKey(first.n, first.regions));
  });

  it('gives up cleanly when asked to stop', () => {
    expect(() => generatePuzzle({ difficulty: 'expert', maxAttempts: 0 })).toThrow(/attempts/);
  });

  it('records why candidates were rejected', () => {
    const stats = newStats();
    generatePuzzle({ difficulty: 'hard', seed: 5, stats });
    expect(stats.accepted).toBe(1);
    expect(stats.attempts).toBeGreaterThanOrEqual(1);
    expect(stats.attempts).toBe(
      stats.accepted + stats.notUnique + stats.shape + stats.unsolved + stats.tooEasy + stats.tooHard + stats.duplicate,
    );
  });

  it('async generation matches the sync result and can be cancelled', async () => {
    const sync = generatePuzzle({ difficulty: 'hard', seed: 2468 });
    const asyncResult = await generatePuzzleAsync({ difficulty: 'hard', seed: 2468 });
    expect(asyncResult).toEqual(sync);

    const control = { cancelled: false };
    const pending = generatePuzzleAsync({ difficulty: 'expert', seed: 1 }, control, 0);
    control.cancelled = true;
    expect(await pending).toBeNull();
  });
});
