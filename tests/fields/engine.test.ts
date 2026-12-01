import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../../src/common/utils/random';
import { grade } from '../../src/fields/engine/grader';
import { applyRule, initialState, propagate, ruleCount, ruleCut, ruleDone, ruleExtend, ruleMerge, ruleReach, STAGE_1_RULES, State, type Rule } from '../../src/fields/engine/rules';
import { solvePuzzle } from '../../src/fields/engine/solver';
import { LIGHT, SHADOW } from '../../src/fields/engine/types';
import { fieldsOf, satisfiesRules } from '../../src/fields/engine/validate';

/** Every valid colouring of a small puzzle, by brute force. */
function allSolutions(puzzle: { n: number; clues: number[]; given: number[] }): number[][] {
  const cellCount = puzzle.n * puzzle.n;
  const solutions: number[][] = [];
  for (let mask = 0; mask < 1 << cellCount; mask++) {
    const cells = Array.from({ length: cellCount }, (_, i) => ((mask >> i) & 1 ? SHADOW : LIGHT));
    if (satisfiesRules(puzzle, cells)) solutions.push(cells);
  }
  return solutions;
}

/** A random small puzzle: a random board, one number per field, a few extra coloured cells. */
function randomPuzzle(random: SeededRandom, size: number) {
  const cellCount = size * size;
  const solution = Array.from({ length: cellCount }, () => (random.chance(0.5) ? LIGHT : SHADOW));
  const clues = new Array<number>(cellCount).fill(-1);
  const given = new Array<number>(cellCount).fill(0);
  for (const field of fieldsOf(size, solution, clues)) {
    const cell = random.pickOne(field.cells);
    clues[cell] = field.cells.length;
    given[cell] = field.colour;
  }
  for (let i = 0; i < cellCount; i++) if (given[i] === 0 && random.chance(0.15)) given[i] = solution[i] as number;
  return { n: size, clues, given, solution };
}

const RULES: [string, Rule][] = [
  ['done', ruleDone],
  ['merge', ruleMerge],
  ['extend', ruleExtend],
  ['reach', ruleReach],
  ['count', ruleCount],
  ['cut', ruleCut],
];

describe('fields rules are sound', () => {
  it('no rule ever removes a colour that a valid solution uses', () => {
    const random = new SeededRandom(2024);
    let applied = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      const puzzle = randomPuzzle(random, 4);
      const solutions = allSolutions(puzzle);
      expect(solutions.length).toBeGreaterThan(0);
      for (const solution of solutions.slice(0, 4)) {
        // knowledge: the puzzle, plus a random part of this solution
        const start = initialState(puzzle);
        for (let i = 0; i < solution.length; i++) if (random.chance(0.3)) start.domains[i] = solution[i] as number;
        for (const [name, rule] of RULES) {
          const state: State = start.clone();
          const changed = applyRule(state, rule);
          expect(state.failure, `${name} failed on a solvable state`).toBeNull();
          if (changed) applied++;
          for (let i = 0; i < solution.length; i++) expect((state.domains[i] as number) & (solution[i] as number), `${name} cell ${i}`).not.toBe(0);
        }
        const all = start.clone();
        expect(propagate(all, STAGE_1_RULES)).toBe(true);
        for (let i = 0; i < solution.length; i++) expect((all.domains[i] as number) & (solution[i] as number)).not.toBe(0);
      }
    }
    expect(applied).toBeGreaterThan(8);
  });

  it('knowing all solutions: propagation keeps every one of them', () => {
    const random = new SeededRandom(77);
    for (let attempt = 0; attempt < 12; attempt++) {
      const puzzle = randomPuzzle(random, 4);
      const solutions = allSolutions(puzzle);
      const state = initialState(puzzle);
      expect(propagate(state, STAGE_1_RULES)).toBe(true);
      for (const solution of solutions) for (let i = 0; i < solution.length; i++) expect((state.domains[i] as number) & (solution[i] as number)).not.toBe(0);
    }
  });

  it('a graded-solved puzzle has exactly one solution, and the exact solver agrees with brute force', () => {
    const random = new SeededRandom(5);
    let solved = 0;
    for (let attempt = 0; attempt < 30; attempt++) {
      const puzzle = randomPuzzle(random, 4);
      const brute = allSolutions(puzzle);
      const gradeResult = grade(puzzle, 3);
      if (gradeResult.solved) {
        solved++;
        expect(brute.length).toBe(1);
      }
      const result = solvePuzzle(puzzle, 10);
      expect(result.gaveUp).toBe(false);
      expect(result.solutions.length).toBe(Math.min(brute.length, 10));
    }
    expect(solved).toBeGreaterThan(2);
  });

  it('holds on 5 by 5 boards too (spot checks against the exact solver)', () => {
    const random = new SeededRandom(31);
    for (let attempt = 0; attempt < 40; attempt++) {
      const puzzle = randomPuzzle(random, 5);
      const gradeResult = grade(puzzle, 3);
      const result = solvePuzzle(puzzle, 2);
      expect(result.solutions.length).toBeGreaterThan(0);
      if (gradeResult.solved) expect(result.solutions.length).toBe(1);
    }
  });
});
