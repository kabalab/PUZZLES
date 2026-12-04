import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/common/gameKit/gameDefinition';
import { GameStore, type PuzzleSource } from '../../src/common/gameKit/gameStore';
import { createMemoryStorage } from '../../src/common/utils/storage';
import { generateMamboPuzzle } from '../../src/mambo/engine/generator';
import { mamboHint, mamboReveal } from '../../src/mambo/engine/hints';
import { solvePuzzle } from '../../src/mambo/engine/solver';
import { BLANK, COLOUR_A, COLOUR_B, SIZES, type MamboBoard, type MamboPuzzle } from '../../src/mambo/engine/types';
import { findWrongCells, isSolved, satisfiesRules } from '../../src/mambo/engine/validate';
import { mamboDefinition, newMamboBoard, nextValue, parseMamboBoard, parseMamboPuzzle } from '../../src/mambo/gameDefinition';

const SEEDS = [3, 1001];

describe('Mambo generation', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`makes valid, unique ${difficulty} puzzles of the right size`, () => {
      const seeds = difficulty === 'easy' || difficulty === 'medium' ? SEEDS : [3];
      for (const seed of seeds) {
        const puzzle = generateMamboPuzzle(difficulty, seed);
        expect(puzzle.n).toBe(SIZES[difficulty]);
        expect(puzzle.difficulty).toBe(difficulty);
        expect(puzzle.v).toBe(2);
        expect(puzzle.edges.length).toBeGreaterThan(0);
        expect(parseMamboPuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
        expect(satisfiesRules(puzzle, puzzle.solution)).toBe(true);
        const result = solvePuzzle(puzzle, 2);
        expect(result.gaveUp).toBe(false);
        expect(result.solutions.length).toBe(1);
        expect(result.solutions[0]).toEqual(puzzle.solution);
      }
    }, 90_000);
  }

  it('is deterministic', () => {
    const first = generateMamboPuzzle('medium', 424242);
    expect(generateMamboPuzzle('medium', 424242)).toEqual(first);
    expect(generateMamboPuzzle('medium', 424243).solution).not.toEqual(first.solution);
  });

  it('rejects damaged puzzles and boards', () => {
    const puzzle = generateMamboPuzzle('easy', 9);
    expect(parseMamboPuzzle(null)).toBeNull();
    expect(parseMamboPuzzle({ ...puzzle, v: 3 })).toBeNull();
    expect(parseMamboBoard(puzzle, { cells: [1, 2] })).toBeNull();
    const first = puzzle.given.findIndex((value) => value !== 0);
    const cells = new Array<number>(puzzle.n * puzzle.n).fill(BLANK);
    cells[first] = puzzle.given[first] === COLOUR_A ? COLOUR_B : COLOUR_A;
    expect(parseMamboBoard(puzzle, { cells })!.cells[first]).toBe(puzzle.given[first]);
  });
});

describe('Mambo play', () => {
  const puzzle = generateMamboPuzzle('easy', 5);

  it('starts from givens and knows solved', () => {
    const board = newMamboBoard(puzzle);
    expect(isSolved(puzzle, board)).toBe(false);
    expect(isSolved(puzzle, { cells: puzzle.solution.slice() })).toBe(true);
  });

  it('cycles blank, A, B, blank', () => {
    expect(nextValue(BLANK)).toBe(COLOUR_A);
    expect(nextValue(COLOUR_A)).toBe(COLOUR_B);
    expect(nextValue(COLOUR_B)).toBe(BLANK);
  });

  it('can be solved with hints alone', () => {
    let board: MamboBoard = newMamboBoard(puzzle);
    for (let step = 0; step < puzzle.n * puzzle.n + 5; step++) {
      if (isSolved(puzzle, board)) break;
      const hint = mamboHint(puzzle, board);
      expect(hint).not.toBeNull();
      if (hint!.tone === 'warn') {
        const wrong = findWrongCells(puzzle, board);
        const cell = wrong[0] ?? hint!.targets[0]!;
        const cells = board.cells.slice();
        cells[cell] = BLANK;
        board = { cells };
        continue;
      }
      const revealed = mamboReveal(puzzle, board);
      expect(revealed).not.toBeNull();
      board = revealed!.board;
    }
    expect(isSolved(puzzle, board)).toBe(true);
  });
});

describe('Mambo kit store', () => {
  it('saves and restores a level', async () => {
    const storage = createMemoryStorage();
    const source: PuzzleSource<MamboPuzzle> = {
      request: async (difficulty, seed) => generateMamboPuzzle(difficulty, seed ?? 1),
      prefetch() {},
      dispose() {},
    };
    const store = await GameStore.create({ definition: mamboDefinition, storage, source, saveDelayMs: 0 });
    await store.startSeeded('easy', 11, 'classic');
    expect(store.game?.puzzle.n).toBe(6);
    await store.flush();
    const again = await GameStore.create({ definition: mamboDefinition, storage, source, saveDelayMs: 0 });
    expect(again.game?.puzzle.seed).toBe(11);
  });
});
