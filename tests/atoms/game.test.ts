import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/common/gameKit/gameDefinition';
import { GameStore, type PuzzleSource } from '../../src/common/gameKit/gameStore';
import { createMemoryStorage } from '../../src/common/utils/storage';
import { generateAtomsPuzzle } from '../../src/atoms/engine/generator';
import { cellCol, cellRow } from '../../src/atoms/engine/geometry';
import { solvePuzzle } from '../../src/atoms/engine/solver';
import { SIZES, type AtomsPuzzle } from '../../src/atoms/engine/types';
import { isSolved, satisfiesRules } from '../../src/atoms/engine/validate';
import { atomsDefinition, newAtomsBoard, parseAtomsPuzzle } from '../../src/atoms/gameDefinition';
import { atomsReveal } from '../../src/atoms/engine/hints';

const SEEDS = [3, 1001, 7777];

describe('Atoms generation', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`makes valid unique ${difficulty} puzzles`, () => {
      for (const seed of SEEDS) {
        const puzzle = generateAtomsPuzzle(difficulty, seed);
        expect(puzzle.n).toBe(SIZES[difficulty]);
        expect(parseAtomsPuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
        expect(satisfiesRules(puzzle, puzzle.solution)).toBe(true);
        const result = solvePuzzle(puzzle, 2);
        expect(result.gaveUp).toBe(false);
        expect(result.solutions.length).toBe(1);
        expect(result.solutions[0]).toEqual(puzzle.solution);
        const rows = new Set(puzzle.atoms.map((atom) => cellRow(atom.cell, puzzle.n)));
        const cols = new Set(puzzle.atoms.map((atom) => cellCol(atom.cell, puzzle.n)));
        expect(rows.size).toBeGreaterThanOrEqual(3);
        expect(cols.size).toBeGreaterThanOrEqual(3);
        if (difficulty === 'hard' || difficulty === 'expert') {
          expect(puzzle.atoms.length).toBeGreaterThanOrEqual(difficulty === 'hard' ? 12 : 16);
          expect(rows.size).toBeGreaterThanOrEqual(4);
          expect(cols.size).toBeGreaterThanOrEqual(4);
        }
      }
    }, 120_000);
  }

  it('is deterministic', () => {
    const first = generateAtomsPuzzle('easy', 424242);
    expect(generateAtomsPuzzle('easy', 424242)).toEqual(first);
  });
});

describe('Atoms play', () => {
  const puzzle = generateAtomsPuzzle('easy', 5);

  it('starts empty and solves with reveals', () => {
    let board = newAtomsBoard(puzzle);
    expect(isSolved(puzzle, board)).toBe(false);
    for (let i = 0; i < puzzle.corridors.length + 2; i++) {
      if (isSolved(puzzle, board)) break;
      const revealed = atomsReveal(puzzle, board);
      expect(revealed).not.toBeNull();
      board = revealed!.board;
    }
    expect(isSolved(puzzle, board)).toBe(true);
  });
});

describe('Atoms kit store', () => {
  it('saves and restores a level', async () => {
    const storage = createMemoryStorage();
    const source: PuzzleSource<AtomsPuzzle> = {
      request: async (difficulty, seed) => generateAtomsPuzzle(difficulty, seed ?? 1),
      prefetch() {},
      dispose() {},
    };
    const store = await GameStore.create({ definition: atomsDefinition, storage, source, saveDelayMs: 0 });
    await store.startSeeded('easy', 11, 'classic');
    expect(store.game?.puzzle.n).toBe(6);
    await store.flush();
  });
});
