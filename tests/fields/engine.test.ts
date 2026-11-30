import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/shared/rng';
import { grade } from '../../src/games/fields/engine/grader';
import { applyRule, initialState, propagate, ruleCount, ruleCut, ruleDone, ruleExtend, ruleMerge, ruleReach, STAGE1, State, type Rule } from '../../src/games/fields/engine/rules';
import { solvePuzzle } from '../../src/games/fields/engine/solver';
import { LIGHT, SHADOW } from '../../src/games/fields/engine/types';
import { fieldsOf, satisfiesRules } from '../../src/games/fields/engine/validate';

/** Every valid colouring of a small puzzle, by brute force. */
function allSolutions(p: { n: number; clues: number[]; given: number[] }): number[][] {
  const size = p.n * p.n;
  const out: number[][] = [];
  for (let mask = 0; mask < 1 << size; mask++) {
    const cells = Array.from({ length: size }, (_, i) => ((mask >> i) & 1 ? SHADOW : LIGHT));
    if (satisfiesRules(p, cells)) out.push(cells);
  }
  return out;
}

/** A random small puzzle: a random board, one number per field, a few extra coloured cells. */
function randomPuzzle(rng: Rng, n: number) {
  const size = n * n;
  const solution = Array.from({ length: size }, () => (rng.chance(0.5) ? LIGHT : SHADOW));
  const clues = new Array<number>(size).fill(-1);
  const given = new Array<number>(size).fill(0);
  for (const f of fieldsOf(n, solution, clues)) {
    const cell = rng.pick(f.cells);
    clues[cell] = f.cells.length;
    given[cell] = f.colour;
  }
  for (let i = 0; i < size; i++) if (given[i] === 0 && rng.chance(0.15)) given[i] = solution[i] as number;
  return { n, clues, given, solution };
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
    const rng = new Rng(2024);
    let applied = 0;
    for (let k = 0; k < 20; k++) {
      const p = randomPuzzle(rng, 4);
      const solutions = allSolutions(p);
      expect(solutions.length).toBeGreaterThan(0);
      for (const sol of solutions.slice(0, 4)) {
        // knowledge: the puzzle, plus a random part of this solution
        const start = initialState(p);
        for (let i = 0; i < sol.length; i++) if (rng.chance(0.3)) start.dom[i] = sol[i] as number;
        for (const [name, rule] of RULES) {
          const s: State = start.clone();
          const changed = applyRule(s, rule);
          expect(s.fail, `${name} failed on a solvable state`).toBeNull();
          if (changed) applied++;
          for (let i = 0; i < sol.length; i++) expect((s.dom[i] as number) & (sol[i] as number), `${name} cell ${i}`).not.toBe(0);
        }
        const all = start.clone();
        expect(propagate(all, STAGE1)).toBe(true);
        for (let i = 0; i < sol.length; i++) expect((all.dom[i] as number) & (sol[i] as number)).not.toBe(0);
      }
    }
    expect(applied).toBeGreaterThan(8);
  });

  it('knowing all solutions: propagation keeps every one of them', () => {
    const rng = new Rng(77);
    for (let k = 0; k < 12; k++) {
      const p = randomPuzzle(rng, 4);
      const solutions = allSolutions(p);
      const s = initialState(p);
      expect(propagate(s, STAGE1)).toBe(true);
      for (const sol of solutions) for (let i = 0; i < sol.length; i++) expect((s.dom[i] as number) & (sol[i] as number)).not.toBe(0);
    }
  });

  it('a graded-solved puzzle has exactly one solution, and the exact solver agrees with brute force', () => {
    const rng = new Rng(5);
    let solved = 0;
    for (let k = 0; k < 30; k++) {
      const p = randomPuzzle(rng, 4);
      const brute = allSolutions(p);
      const g = grade(p, 3);
      if (g.solved) {
        solved++;
        expect(brute.length).toBe(1);
      }
      const r = solvePuzzle(p, 10);
      expect(r.gaveUp).toBe(false);
      expect(r.solutions.length).toBe(Math.min(brute.length, 10));
    }
    expect(solved).toBeGreaterThan(2);
  });

  it('holds on 5 by 5 boards too (spot checks against the exact solver)', () => {
    const rng = new Rng(31);
    for (let k = 0; k < 40; k++) {
      const p = randomPuzzle(rng, 5);
      const g = grade(p, 3);
      const r = solvePuzzle(p, 2);
      expect(r.solutions.length).toBeGreaterThan(0);
      if (g.solved) expect(r.solutions.length).toBe(1);
    }
  });
});
