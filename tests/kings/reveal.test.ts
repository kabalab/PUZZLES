import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/kings/engine/generator';
import { DIFFICULTIES, type Difficulty, type Puzzle } from '../../src/kings/engine/types';
import { chooseReveal } from '../../src/kings/engine/reveal';
import { findConflicts, isSolved, solutionCells } from '../../src/kings/engine/board';
import { applyDeduction, LEVEL } from '../../src/kings/engine/deduction';
import { Geometry } from '../../src/kings/engine/unitGeometry';
import { LogicState } from '../../src/kings/engine/logicState';
import { nextDeduction } from '../../src/kings/engine/logic';
import { SeededRandom } from '../../src/common/utils/random';
import { NaiveState } from './helpers/naive';

const cache = new Map<Difficulty, Puzzle[]>();
function puzzles(difficulty: Difficulty): Puzzle[] {
  let list = cache.get(difficulty);
  if (!list) {
    list = Array.from({ length: 6 }, (_, i) => generatePuzzle({ difficulty, seed: 7000 + i }));
    cache.set(difficulty, list);
  }
  return list;
}

const reveal = (puzzle: Puzzle, kings: number[], random?: SeededRandom): ReturnType<typeof chooseReveal> =>
  chooseReveal({ n: puzzle.n, regions: puzzle.regions, solution: puzzle.solution, kings }, random);

describe('Reveal King', () => {
  it('always returns a real king that is not on the board yet', () => {
    const random = new SeededRandom(1);
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        const solutionKings = solutionCells(puzzle.n, puzzle.solution);
        for (let trial = 0; trial < 8; trial++) {
          const kings = random.shuffle(solutionKings.slice()).slice(0, random.nextInt(puzzle.n));
          const choice = reveal(puzzle, kings, random);
          expect(choice).not.toBeNull();
          expect(solutionKings, `${difficulty} seed ${puzzle.seed}`).toContain(choice!.cell);
          expect(kings).not.toContain(choice!.cell);
          expect(choice!.remove).toEqual([]); // no wrong kings on this board
        }
      }
    }
  });

  it('returns null when nothing is left to reveal', () => {
    const puzzle = puzzles('easy')[0] as Puzzle;
    expect(reveal(puzzle, solutionCells(puzzle.n, puzzle.solution))).toBeNull();
  });

  it('revealing repeatedly reaches the full solution with no duplicates and no conflicts', () => {
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        const kings: number[] = [];
        const revealed: number[] = [];
        for (let i = 0; i < puzzle.n; i++) {
          const choice = reveal(puzzle, kings, new SeededRandom(i + 1)) as NonNullable<ReturnType<typeof chooseReveal>>;
          expect(kings).not.toContain(choice.cell);
          kings.push(choice.cell);
          revealed.push(choice.cell);
          expect(findConflicts(puzzle.n, puzzle.regions, kings), `${difficulty} seed ${puzzle.seed} after ${i + 1} reveals`).toEqual([]);
        }
        expect(new Set(revealed).size).toBe(puzzle.n);
        expect(isSolved(puzzle.n, puzzle.regions, kings)).toBe(true);
        expect(reveal(puzzle, kings)).toBeNull();
      }
    }
  });

  it('is deterministic without an rng', () => {
    const puzzle = puzzles('hard')[0] as Puzzle;
    expect(reveal(puzzle, [])).toEqual(reveal(puzzle, []));
  });

  it('only ever removes a wrong king that really conflicts with the revealed cell, so the board stays legal', () => {
    const random = new SeededRandom(9);
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        const solutionKings = new Set(solutionCells(puzzle.n, puzzle.solution));
        const rules = new NaiveState(puzzle.n, puzzle.regions);
        for (let trial = 0; trial < 12; trial++) {
          const good = random.shuffle(solutionCells(puzzle.n, puzzle.solution)).slice(0, random.nextInt(puzzle.n - 1));
          const naive = new NaiveState(puzzle.n, puzzle.regions, good);
          const options = Array.from(naive.open).filter((cell) => !solutionKings.has(cell));
          if (options.length === 0) continue;
          const wrong = random.pickOne(options);
          const kings = [...good, wrong];
          const choice = reveal(puzzle, kings, random) as NonNullable<ReturnType<typeof chooseReveal>>;
          for (const removed of choice.remove) {
            expect(removed).toBe(wrong); // never a correct king
            expect(rules.attacks(removed, choice.cell), 'removed king must actually block the cell').toBe(true);
          }
          const after = kings.filter((king) => !choice.remove.includes(king)).concat(choice.cell);
          // the revealed king never conflicts with anything left on the board
          const revealedConflicts = findConflicts(puzzle.n, puzzle.regions, after).filter((cell) => cell.cells.includes(choice.cell));
          expect(revealedConflicts).toEqual([]);
        }
      }
    }
  });

  it('prefers a king that does not disturb the player when one exists', () => {
    const random = new SeededRandom(13);
    let tested = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        const solutionKings = solutionCells(puzzle.n, puzzle.solution);
        const naive0 = new NaiveState(puzzle.n, puzzle.regions);
        for (let trial = 0; trial < 10; trial++) {
          const wrong = random.pickOne(Array.from(naive0.open).filter((cell) => !solutionKings.includes(cell)));
          const blocks = (cell: number): boolean => naive0.attacks(wrong, cell);
          const free = solutionKings.filter((cell) => !blocks(cell));
          const blocked = solutionKings.filter(blocks);
          if (free.length === 0 || blocked.length === 0) continue;
          const choice = reveal(puzzle, [wrong], random) as NonNullable<ReturnType<typeof chooseReveal>>;
          expect(choice.remove, 'should pick an undisturbed king').toEqual([]);
          expect(free).toContain(choice.cell);
          tested++;
        }
      }
    }
    expect(tested).toBeGreaterThan(10);
  });

  it('chooses the king that unlocks the most: its gain equals the maximum over all candidates', () => {
    // Recompute the unlock metric for EVERY candidate through the public ladder API, without
    // using chooseReveal's own code path, and require the choice to be an argmax.
    const easyKings = (puzzle: Puzzle, kings: number[]): number => {
      const state = LogicState.fromKings(new Geometry(puzzle.n, puzzle.regions), kings) as LogicState;
      for (;;) {
        if (state.isSolved() || state.deadUnit() >= 0) break;
        const difficulty = nextDeduction(state, LEVEL.basic);
        if (!difficulty) break;
        applyDeduction(state, difficulty);
      }
      return state.kings.length;
    };
    const random = new SeededRandom(3);
    let strictlyBetter = 0;
    let checked = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        const solutionKings = solutionCells(puzzle.n, puzzle.solution);
        for (let trial = 0; trial < 6; trial++) {
          const kings = random.shuffle(solutionKings.slice()).slice(0, random.nextInt(puzzle.n - 1));
          const base = easyKings(puzzle, kings);
          const gains = solutionKings
            .filter((cell) => !kings.includes(cell))
            .map((cell) => ({ cell, gain: easyKings(puzzle, [...kings, cell]) - base }));
          const best = Math.max(...gains.map((entry) => entry.gain));
          const choice = reveal(puzzle, kings) as NonNullable<ReturnType<typeof chooseReveal>>;
          const chosen = gains.find((entry) => entry.cell === choice.cell) as { cell: number; gain: number };
          expect(chosen.gain, `${difficulty} seed ${puzzle.seed}: chosen gain`).toBe(best);
          expect(choice.gain).toBe(best);
          if (gains.some((entry) => entry.gain < best)) strictlyBetter++;
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    // the metric must actually discriminate between candidates in a meaningful share of cases
    expect(strictlyBetter).toBeGreaterThan(10);
  });

  it('removes a wrong king that blocks the only king left, and the board then completes', () => {
    let scenarios = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        const size = puzzle.n;
        for (let row = 0; row < size; row++) {
          const solutionKings = solutionCells(size, puzzle.solution);
          const missing = solutionKings[row] as number;
          const good = solutionKings.filter((_, removed) => removed !== row);
          // a wrong king in the missing king's own row: it must block the reveal
          for (let col = 0; col < size; col++) {
            const wrong = row * size + col;
            if (wrong === missing) continue;
            const kings = [...good, wrong];
            const choice = reveal(puzzle, kings) as NonNullable<ReturnType<typeof chooseReveal>>;
            expect(choice.cell).toBe(missing);
            expect(choice.remove).toEqual([wrong]);
            const after = kings.filter((king) => !choice.remove.includes(king)).concat(choice.cell);
            expect(isSolved(size, puzzle.regions, after)).toBe(true);
            scenarios++;
            break;
          }
        }
      }
    }
    expect(scenarios).toBeGreaterThan(100);
  });
});

describe('Reveal King on big boards', () => {
  it('reveals every king of 12 x 12 to 15 x 15 boards, one at a time, with no conflicts, quickly', () => {
    for (const [difficulty, size] of [['easy', 12], ['medium', 13], ['hard', 14], ['expert', 15]] as const) {
      const puzzle = generatePuzzle({ difficulty, size, seed: 95_000 + size });
      const kings: number[] = [];
      const solutionKings = solutionCells(puzzle.n, puzzle.solution);
      const startedAt = performance.now();
      for (let i = 0; i < puzzle.n; i++) {
        const choice = reveal(puzzle, kings, new SeededRandom(i + 1)) as NonNullable<ReturnType<typeof chooseReveal>>;
        expect(solutionKings, `${size}x${size} reveal ${i + 1}`).toContain(choice.cell);
        expect(kings).not.toContain(choice.cell);
        expect(choice.remove).toEqual([]);
        kings.push(choice.cell);
        expect(findConflicts(puzzle.n, puzzle.regions, kings)).toEqual([]);
      }
      expect(isSolved(puzzle.n, puzzle.regions, kings)).toBe(true);
      // a whole game of reveals, not a single one, must not make the player wait
      expect(performance.now() - startedAt, `${size}x${size}: all ${puzzle.n} reveals`).toBeLessThan(5000);
    }
  }, 120_000);
});
