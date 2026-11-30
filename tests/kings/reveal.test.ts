import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/games/kings/engine/generator';
import { DIFFICULTIES, type Difficulty, type Puzzle } from '../../src/games/kings/engine/types';
import { chooseReveal } from '../../src/games/kings/engine/reveal';
import { findConflicts, isSolved, solutionCells } from '../../src/games/kings/engine/board';
import { applyDeduction, Geometry, LEVEL, LogicState, nextDeduction } from '../../src/games/kings/engine/logic';
import { Rng } from '../../src/shared/rng';
import { NaiveState } from './helpers/naive';

const cache = new Map<Difficulty, Puzzle[]>();
function puzzles(d: Difficulty): Puzzle[] {
  let list = cache.get(d);
  if (!list) {
    list = Array.from({ length: 6 }, (_, i) => generatePuzzle({ difficulty: d, seed: 7000 + i }));
    cache.set(d, list);
  }
  return list;
}

const reveal = (p: Puzzle, kings: number[], rng?: Rng): ReturnType<typeof chooseReveal> =>
  chooseReveal({ n: p.n, regions: p.regions, solution: p.solution, kings }, rng);

describe('Reveal King', () => {
  it('always returns a real king that is not on the board yet', () => {
    const rng = new Rng(1);
    for (const d of DIFFICULTIES) {
      for (const p of puzzles(d)) {
        const sol = solutionCells(p.n, p.solution);
        for (let t = 0; t < 8; t++) {
          const kings = rng.shuffle(sol.slice()).slice(0, rng.int(p.n));
          const choice = reveal(p, kings, rng);
          expect(choice).not.toBeNull();
          expect(sol, `${d} seed ${p.seed}`).toContain(choice!.cell);
          expect(kings).not.toContain(choice!.cell);
          expect(choice!.remove).toEqual([]); // no wrong kings on this board
        }
      }
    }
  });

  it('returns null when nothing is left to reveal', () => {
    const p = puzzles('easy')[0] as Puzzle;
    expect(reveal(p, solutionCells(p.n, p.solution))).toBeNull();
  });

  it('revealing repeatedly reaches the full solution with no duplicates and no conflicts', () => {
    for (const d of DIFFICULTIES) {
      for (const p of puzzles(d)) {
        const kings: number[] = [];
        const revealed: number[] = [];
        for (let i = 0; i < p.n; i++) {
          const choice = reveal(p, kings, new Rng(i + 1)) as NonNullable<ReturnType<typeof chooseReveal>>;
          expect(kings).not.toContain(choice.cell);
          kings.push(choice.cell);
          revealed.push(choice.cell);
          expect(findConflicts(p.n, p.regions, kings), `${d} seed ${p.seed} after ${i + 1} reveals`).toEqual([]);
        }
        expect(new Set(revealed).size).toBe(p.n);
        expect(isSolved(p.n, p.regions, kings)).toBe(true);
        expect(reveal(p, kings)).toBeNull();
      }
    }
  });

  it('is deterministic without an rng', () => {
    const p = puzzles('hard')[0] as Puzzle;
    expect(reveal(p, [])).toEqual(reveal(p, []));
  });

  it('only ever removes a wrong king that really conflicts with the revealed cell, so the board stays legal', () => {
    const rng = new Rng(9);
    for (const d of DIFFICULTIES) {
      for (const p of puzzles(d)) {
        const sol = new Set(solutionCells(p.n, p.solution));
        const rules = new NaiveState(p.n, p.regions);
        for (let t = 0; t < 12; t++) {
          const good = rng.shuffle(solutionCells(p.n, p.solution)).slice(0, rng.int(p.n - 1));
          const naive = new NaiveState(p.n, p.regions, good);
          const options = Array.from(naive.open).filter((c) => !sol.has(c));
          if (options.length === 0) continue;
          const wrong = rng.pick(options);
          const kings = [...good, wrong];
          const choice = reveal(p, kings, rng) as NonNullable<ReturnType<typeof chooseReveal>>;
          for (const r of choice.remove) {
            expect(r).toBe(wrong); // never a correct king
            expect(rules.attacks(r, choice.cell), 'removed king must actually block the cell').toBe(true);
          }
          const after = kings.filter((k) => !choice.remove.includes(k)).concat(choice.cell);
          // the revealed king never conflicts with anything left on the board
          const revealedConflicts = findConflicts(p.n, p.regions, after).filter((c) => c.cells.includes(choice.cell));
          expect(revealedConflicts).toEqual([]);
        }
      }
    }
  });

  it('prefers a king that does not disturb the player when one exists', () => {
    const rng = new Rng(13);
    let tested = 0;
    for (const d of DIFFICULTIES) {
      for (const p of puzzles(d)) {
        const sol = solutionCells(p.n, p.solution);
        const naive0 = new NaiveState(p.n, p.regions);
        for (let t = 0; t < 10; t++) {
          const wrong = rng.pick(Array.from(naive0.open).filter((c) => !sol.includes(c)));
          const blocks = (cell: number): boolean => naive0.attacks(wrong, cell);
          const free = sol.filter((c) => !blocks(c));
          const blocked = sol.filter(blocks);
          if (free.length === 0 || blocked.length === 0) continue;
          const choice = reveal(p, [wrong], rng) as NonNullable<ReturnType<typeof chooseReveal>>;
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
    const easyKings = (p: Puzzle, kings: number[]): number => {
      const s = LogicState.fromKings(new Geometry(p.n, p.regions), kings) as LogicState;
      for (;;) {
        if (s.isSolved() || s.deadUnit() >= 0) break;
        const d = nextDeduction(s, LEVEL.basic);
        if (!d) break;
        applyDeduction(s, d);
      }
      return s.kings.length;
    };
    const rng = new Rng(3);
    let strictlyBetter = 0;
    let checked = 0;
    for (const d of DIFFICULTIES) {
      for (const p of puzzles(d)) {
        const sol = solutionCells(p.n, p.solution);
        for (let t = 0; t < 6; t++) {
          const kings = rng.shuffle(sol.slice()).slice(0, rng.int(p.n - 1));
          const base = easyKings(p, kings);
          const gains = sol
            .filter((c) => !kings.includes(c))
            .map((c) => ({ cell: c, gain: easyKings(p, [...kings, c]) - base }));
          const best = Math.max(...gains.map((g) => g.gain));
          const choice = reveal(p, kings) as NonNullable<ReturnType<typeof chooseReveal>>;
          const chosen = gains.find((g) => g.cell === choice.cell) as { cell: number; gain: number };
          expect(chosen.gain, `${d} seed ${p.seed}: chosen gain`).toBe(best);
          expect(choice.gain).toBe(best);
          if (gains.some((g) => g.gain < best)) strictlyBetter++;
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
    for (const d of DIFFICULTIES) {
      for (const p of puzzles(d)) {
        const n = p.n;
        for (let row = 0; row < n; row++) {
          const sol = solutionCells(n, p.solution);
          const missing = sol[row] as number;
          const good = sol.filter((_, r) => r !== row);
          // a wrong king in the missing king's own row: it must block the reveal
          for (let col = 0; col < n; col++) {
            const wrong = row * n + col;
            if (wrong === missing) continue;
            const kings = [...good, wrong];
            const choice = reveal(p, kings) as NonNullable<ReturnType<typeof chooseReveal>>;
            expect(choice.cell).toBe(missing);
            expect(choice.remove).toEqual([wrong]);
            const after = kings.filter((k) => !choice.remove.includes(k)).concat(choice.cell);
            expect(isSolved(n, p.regions, after)).toBe(true);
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
      const p = generatePuzzle({ difficulty, size, seed: 95_000 + size });
      const kings: number[] = [];
      const sol = solutionCells(p.n, p.solution);
      const t0 = performance.now();
      for (let i = 0; i < p.n; i++) {
        const choice = reveal(p, kings, new Rng(i + 1)) as NonNullable<ReturnType<typeof chooseReveal>>;
        expect(sol, `${size}x${size} reveal ${i + 1}`).toContain(choice.cell);
        expect(kings).not.toContain(choice.cell);
        expect(choice.remove).toEqual([]);
        kings.push(choice.cell);
        expect(findConflicts(p.n, p.regions, kings)).toEqual([]);
      }
      expect(isSolved(p.n, p.regions, kings)).toBe(true);
      // a whole game of reveals, not a single one, must not make the player wait
      expect(performance.now() - t0, `${size}x${size}: all ${p.n} reveals`).toBeLessThan(5000);
    }
  }, 120_000);
});
