import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../../src/kit/def';
import { generateInkPuzzle } from '../../src/games/inkflow/engine/generator';
import { geometry, groupsAround, RUNS } from '../../src/games/inkflow/engine/geometry';
import { grade } from '../../src/games/inkflow/engine/grader';
import { assistDots, inkHint, inkReveal } from '../../src/games/inkflow/engine/hints';
import { initialState, propagate, WITH_PAIR } from '../../src/games/inkflow/engine/rules';
import { portRow } from '../../src/games/inkflow/engine/ribbon';
import { solve, solvePuzzle } from '../../src/games/inkflow/engine/solver';
import { BLANK, DOT, FIXED_EMPTY, FREE, GIVEN_A, GIVEN_B, INK_A, INK_B, RIBBON_SIZE, SIZES, type InkBoard, type InkPuzzle } from '../../src/games/inkflow/engine/types';
import { countComponents, findConflicts, findWrong, isSolved, satisfiesRules } from '../../src/games/inkflow/engine/validate';
import { inkflowDef, newInkBoard, parseInkBoard, parseInkPuzzle } from '../../src/games/inkflow/game';

/** A puzzle written out by hand: rows of '.', digits (numbers), 'a' / 'b' (given inks). */
function hand(rows: string[], inks: 1 | 2 = 1): { n: number; inks: 1 | 2; clues: number[]; fixed: number[] } {
  const n = rows.length;
  const clues: number[] = [];
  const fixed: number[] = [];
  for (const row of rows) {
    for (const ch of row) {
      clues.push(/\d/.test(ch) ? Number(ch) : -1);
      fixed.push(ch === 'a' ? GIVEN_A : ch === 'b' ? GIVEN_B : ch === 'x' ? FIXED_EMPTY : FREE);
    }
  }
  return { n, inks, clues, fixed };
}

describe('geometry', () => {
  it('counts the groups of a ring as runs around a circle', () => {
    expect(RUNS[0]).toBe(0);
    expect(RUNS[0b11111111]).toBe(1);
    expect(RUNS[0b00000001]).toBe(1);
    expect(RUNS[0b00000011]).toBe(1);
    // N and E with the corner between them empty are two groups
    expect(RUNS[0b00000101]).toBe(2);
    // wrap-around: position 7 and 0 are neighbours
    expect(RUNS[0b10000001]).toBe(1);
    expect(RUNS[0b01010101]).toBe(4);
    expect(RUNS[0b10101010]).toBe(4);
  });

  it('puts out-of-grid neighbours outside the ring', () => {
    const g = geometry(4);
    expect(g.ring[0]).toEqual([-1, -1, 1, 5, 4, -1, -1, -1]);
    expect(g.blocks).toHaveLength(9);
    expect(groupsAround(g, 5, () => false)).toBe(0);
  });
});

describe('rules of the game', () => {
  it('accepts a correct drawing and rejects each way of breaking a rule', () => {
    const p = hand(['.1...', '.....', '.....', '.....', '.....']);
    // a vertical bar down column 0 touches the 1 at (0,1) as one group
    const good = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0];
    expect(satisfiesRules(p, good)).toBe(true);
    // a number cell may not be inked
    const onClue = good.slice();
    onClue[1] = 1;
    expect(satisfiesRules(p, onClue)).toBe(false);
    // a 2x2 block
    const block = good.slice();
    block[5] = 1;
    block[6] = 1;
    block[10] = 1;
    block[11] = 1;
    expect(satisfiesRules(p, block)).toBe(false);
    // two separate shapes with one ink
    const split = good.slice();
    split[2 * 5 + 0] = 0;
    expect(satisfiesRules(p, split)).toBe(false);
    // wrong count around the number
    const none = new Array<number>(25).fill(0);
    none[24] = 1;
    expect(satisfiesRules(p, none)).toBe(false);
  });

  it('keeps two inks apart and each in one piece', () => {
    const p = hand(['a...b', '.....', '.....', '.....', '.....'], 2);
    const ok = new Array<number>(25).fill(0);
    ok[0] = 1;
    ok[5] = 1;
    ok[4] = 2;
    ok[9] = 2;
    expect(satisfiesRules(p, ok)).toBe(true);
    const touching = ok.slice();
    touching[3] = 1; // ink A next to ink B at column 4
    expect(satisfiesRules(p, touching)).toBe(false);
    const split = ok.slice();
    split[20] = 2; // a second piece of B
    expect(satisfiesRules(p, split)).toBe(false);
  });

  it('counts components', () => {
    const cells = [1, 1, 0, 0, 1, 0, 1, 0, 0];
    expect(countComponents(3, (i) => cells[i] === 1)).toBe(2);
  });
});

describe('solver against brute force', () => {
  /** Every assignment of a 4 x 4 board with one ink, filtered by the rules. */
  function brute(p: { n: number; inks: 1 | 2; clues: number[]; fixed: number[] }): number {
    const size = p.n * p.n;
    let count = 0;
    for (let mask = 0; mask < 1 << size; mask++) {
      const cells = Array.from({ length: size }, (_, i) => (mask >> i) & 1);
      if (satisfiesRules(p, cells)) count++;
    }
    return count;
  }

  it('finds exactly the solutions brute force finds (one ink, 4 x 4)', () => {
    const cases = [
      ['0...', '....', '....', '...1'],
      ['.1..', '....', '..2.', '....'],
      ['....', '.2..', '....', '....'],
      ['a...', '....', '.2..', '....'],
      ['1...', '.0..', '...1', '....'],
    ];
    for (const rows of cases) {
      const p = hand(rows);
      const want = brute(p);
      const got = solve(initialState(p), p, 1000).solutions.length;
      expect(got, rows.join('/')).toBe(want);
    }
  });

  it('finds exactly the solutions brute force finds (two inks, 3 x 3)', () => {
    const p = hand(['a1.', '...', '.2b'], 2);
    let want = 0;
    for (let k = 0; k < 3 ** 9; k++) {
      const cells: number[] = [];
      let x = k;
      for (let i = 0; i < 9; i++) {
        cells.push(x % 3);
        x = Math.floor(x / 3);
      }
      if (satisfiesRules(p, cells)) want++;
    }
    expect(solve(initialState(p), p, 1000).solutions.length).toBe(want);
  });
});

describe('propagation is sound', () => {
  it('never removes the real solution from any cell (one and two inks)', () => {
    for (const variant of ['one', 'two']) {
      for (const d of DIFFICULTIES) {
        const p = generateInkPuzzle(d, 4242, variant);
        const s = initialState(p);
        expect(propagate(s, WITH_PAIR)).toBe(true);
        for (let i = 0; i < p.solution.length; i++) {
          const bit = p.solution[i] === 0 ? 1 : p.solution[i] === 1 ? 2 : 4;
          expect((s.dom[i] as number) & bit, `${variant} ${d} cell ${i}`).not.toBe(0);
        }
      }
    }
  });
});

describe('generated puzzles are certified', () => {
  const sampleSeeds = [11, 222, 3333];

  for (const variant of ['one', 'two']) {
    it(`${variant} ink: unique, graded to the difficulty asked, the right size`, () => {
      for (const d of DIFFICULTIES) {
        for (const seed of sampleSeeds) {
          const p = generateInkPuzzle(d, seed, variant);
          const label = `${variant} ${d} ${seed}`;
          expect(p.n, label).toBe(SIZES[d]);
          expect(p.variant).toBe(variant);
          expect(p.inks).toBe(variant === 'two' ? 2 : 1);
          const r = solvePuzzle(p, 2);
          expect(r.solutions.length, label).toBe(1);
          expect(r.solutions[0], label).toEqual(p.solution);
          expect(satisfiesRules(p, p.solution), label).toBe(true);
          const g = grade(p, 3);
          expect(g.solved, label).toBe(true);
          if (d === 'easy') expect(g.stage, label).toBe(0);
          if (d === 'medium') expect(g.stage, label).toBe(1);
          if (d === 'hard') expect(g.stage, label).toBe(2);
          if (d === 'expert') expect(g.stage, label).toBeGreaterThanOrEqual(2);
          // numbers sit only on empty cells and say what is really around them
          const geo = geometry(p.n);
          for (let i = 0; i < p.clues.length; i++) {
            if (p.clues[i]! < 0) continue;
            expect(p.solution[i]).toBe(0);
            expect(groupsAround(geo, i, (c) => p.solution[c] !== 0)).toBe(p.clues[i]);
          }
        }
      }
    });
  }

  it('is deterministic for a seed and differs between seeds', () => {
    const a = generateInkPuzzle('medium', 77, 'one');
    const b = generateInkPuzzle('medium', 77, 'one');
    const c = generateInkPuzzle('medium', 78, 'one');
    expect(b).toEqual(a);
    expect(c.solution).not.toEqual(a.solution);
    expect(generateInkPuzzle('medium', 77, 'two').solution).not.toEqual(a.solution);
  });

  it('two inks use both inks, each in one piece and apart', () => {
    for (const seed of [5, 6, 7]) {
      const p = generateInkPuzzle('hard', seed, 'two');
      expect(p.solution.includes(1)).toBe(true);
      expect(p.solution.includes(2)).toBe(true);
      // one given ink is enough to tell the two inks apart (otherwise swapping them is a second solution)
      expect(p.fixed.some((f) => f === GIVEN_A || f === GIVEN_B)).toBe(true);
    }
  });

  it('every difficulty is a different amount of thinking (hard needs "what if", easy does not)', () => {
    const easy = grade(generateInkPuzzle('easy', 9, 'one'), 3);
    const hard = grade(generateInkPuzzle('hard', 9, 'one'), 3);
    expect(hard.score).toBeGreaterThan(easy.score);
  });
});

describe('ribbon boards', () => {
  it('link: the bottom row of one board is the top row of the next', () => {
    for (const variant of ['one', 'two']) {
      const seed = 31337;
      const boards = [0, 1, 2, 3].map((k) => generateInkPuzzle('medium', seed, `${variant}#${k}`));
      for (const b of boards) {
        expect(b.n).toBe(RIBBON_SIZE);
        expect(b.variant).toBe(variant);
        expect(solvePuzzle(b, 2).solutions).toHaveLength(1);
        expect(grade(b, 3).solved).toBe(true);
      }
      const n = RIBBON_SIZE;
      for (let k = 0; k + 1 < boards.length; k++) {
        const bottom = (boards[k] as InkPuzzle).solution.slice((n - 1) * n);
        const top = (boards[k + 1] as InkPuzzle).solution.slice(0, n);
        expect(top).toEqual(bottom);
        expect(bottom).toEqual(portRow(seed, k, variant === 'two' ? 2 : 1, n));
        // and the next board shows that row as fixed cells
        const fixedTop = (boards[k + 1] as InkPuzzle).fixed.slice(0, n);
        expect(fixedTop.every((f) => f !== FREE)).toBe(true);
      }
    }
  });

  it('can make any board without the ones before it', () => {
    const direct = generateInkPuzzle('easy', 99, 'one#9');
    const again = generateInkPuzzle('easy', 99, 'one#9');
    expect(again).toEqual(direct);
    expect(direct.fixed.slice(0, 6).every((f) => f !== FREE)).toBe(true);
  });
});

describe('boards, conflicts and hints', () => {
  const p = generateInkPuzzle('medium', 321, 'one');
  const full = (): InkBoard => ({ cells: p.solution.map((v) => (v === 1 ? INK_A : DOT)) });

  it('starts with the fixed cells in place and nothing else', () => {
    const b = newInkBoard(p);
    for (let i = 0; i < b.cells.length; i++) {
      if (p.clues[i]! >= 0) expect(b.cells[i]).toBe(DOT);
      else if (p.fixed[i] === GIVEN_A) expect(b.cells[i]).toBe(INK_A);
      else expect(b.cells[i]).toBe(BLANK);
    }
    expect(inkflowDef.hasProgress(p, b)).toBe(false);
    expect(isSolved(p, b)).toBe(false);
  });

  it('recognises the solution and the cells that are wrong', () => {
    const b = full();
    expect(isSolved(p, b)).toBe(true);
    expect(findWrong(p, b)).toEqual([]);
    expect(findConflicts(p, b)).toEqual([]);
    const wrong: InkBoard = { cells: b.cells.slice() };
    const empty = p.solution.findIndex((v, i) => v === 0 && p.clues[i]! < 0);
    wrong.cells[empty] = INK_A;
    expect(findWrong(p, wrong)).toContain(empty);
    expect(isSolved(p, wrong)).toBe(false);
  });

  it('shows a 2 x 2 block of ink as a conflict at once', () => {
    const free = [...Array(p.n * p.n).keys()].filter((i) => p.clues[i]! < 0 && p.fixed[i] === FREE);
    const cells = newInkBoard(p).cells.slice();
    const g = geometry(p.n);
    const block = g.blocks.find((b) => b.every((c) => free.includes(c))) as number[];
    for (const c of block) cells[c] = INK_A;
    expect(findConflicts(p, { cells })).toEqual(expect.arrayContaining(block));
  });

  it('validates saved data', () => {
    expect(parseInkPuzzle(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseInkPuzzle({ ...p, n: 3 })).toBeNull();
    expect(parseInkPuzzle({ ...p, solution: p.solution.map(() => 0) })).toBeNull();
    expect(parseInkPuzzle(null)).toBeNull();
    const b = newInkBoard(p);
    expect(parseInkBoard(p, JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(parseInkBoard(p, { cells: [1, 2, 3] })).toBeNull();
    // the second ink does not exist in a one-ink puzzle
    expect(parseInkBoard(p, { cells: b.cells.map(() => INK_B) })).toBeNull();
  });

  /** Follow the hints from an empty board, writing in the answer each one gives, until solved. */
  function playByHints(puzzle: InkPuzzle, limit = 200): { steps: number; solved: boolean; hintKinds: Set<string> } {
    let board = newInkBoard(puzzle);
    const kinds = new Set<string>();
    let steps = 0;
    for (; steps < limit && !isSolved(puzzle, board); steps++) {
      const hint = inkHint(puzzle, board);
      expect(hint, `step ${steps}`).not.toBeNull();
      if (!hint) break;
      expect(hint.tone).toBe('info');
      expect(hint.targets).toHaveLength(1);
      const cell = hint.targets[0] as number;
      expect(board.cells[cell]).toBe(BLANK);
      if (hint.answer) {
        // the hint is true: it agrees with the one solution
        const want = puzzle.solution[cell] === 0 ? 'empty' : 'ink';
        expect(hint.answer.value, hint.text).toBe(want);
        expect(hint.answer.cell).toBe(cell);
      }
      kinds.add(hint.text.split(' ')[0] as string);
      const cells = board.cells.slice();
      const v = puzzle.solution[cell] as number;
      cells[cell] = v === 1 ? INK_A : v === 2 ? INK_B : DOT;
      board = { cells };
    }
    return { steps, solved: isSolved(puzzle, board), hintKinds: kinds };
  }

  it('hints lead to the solution from an empty board, and every hint is true', () => {
    for (const variant of ['one', 'two']) {
      for (const d of DIFFICULTIES) {
        const puzzle = generateInkPuzzle(d, 1000 + DIFFICULTIES.indexOf(d), variant);
        const r = playByHints(puzzle);
        expect(r.solved, `${variant} ${d}`).toBe(true);
      }
    }
  });

  it('warns about a wrong mark before anything else', () => {
    const puzzle = generateInkPuzzle('easy', 5, 'one');
    const board = newInkBoard(puzzle);
    const empty = puzzle.solution.findIndex((v, i) => v === 0 && puzzle.clues[i]! < 0 && puzzle.fixed[i] === FREE);
    board.cells[empty] = INK_A;
    const hint = inkHint(puzzle, board);
    expect(hint?.tone).toBe('warn');
  });

  it('reveal fixes one cell correctly, wrong marks first', () => {
    const puzzle = generateInkPuzzle('medium', 6, 'one');
    const board = newInkBoard(puzzle);
    const step = inkReveal(puzzle, board) as { board: InkBoard; cells: number[] };
    expect(step.cells).toHaveLength(1);
    const cell = step.cells[0] as number;
    const want = puzzle.solution[cell] as number;
    expect(step.board.cells[cell]).toBe(want === 0 ? DOT : INK_A);
    // revealing again and again finishes the puzzle
    let b = board;
    for (let i = 0; i < 100 && !isSolved(puzzle, b); i++) {
      const next = inkReveal(puzzle, b);
      expect(next).not.toBeNull();
      b = (next as { board: InkBoard }).board;
    }
    expect(isSolved(puzzle, b)).toBe(true);
    // a wrong mark is the first thing reveal puts right
    const wrongBoard = newInkBoard(puzzle);
    const bad = puzzle.solution.findIndex((v, i) => v === 0 && puzzle.clues[i]! < 0 && puzzle.fixed[i] === FREE);
    wrongBoard.cells[bad] = INK_A;
    const fixed = inkReveal(puzzle, wrongBoard) as { board: InkBoard; cells: number[] };
    expect(fixed.cells).toEqual([bad]);
    expect(fixed.board.cells[bad]).toBe(DOT);
  });

  it('assist marks only cells that really are empty', () => {
    for (const seed of [1, 2, 3, 4]) {
      const puzzle = generateInkPuzzle('medium', seed, 'one');
      // ink the solution's cells one by one; the assist may only ever mark cells that are empty in it
      let board = newInkBoard(puzzle);
      const inks = puzzle.solution.map((v, i) => (v !== 0 && puzzle.fixed[i] === FREE ? i : -1)).filter((i) => i >= 0);
      for (const i of inks) {
        const cells = board.cells.slice();
        cells[i] = INK_A;
        board = { cells };
        for (const d of assistDots(puzzle, board)) expect(puzzle.solution[d], `seed ${seed}`).toBe(0);
      }
    }
  });
});

describe('every difficulty makes puzzles quickly', () => {
  it('makes five of each in a few seconds', () => {
    const t = Date.now();
    for (const d of DIFFICULTIES as readonly Difficulty[]) {
      for (let s = 0; s < 5; s++) generateInkPuzzle(d, 900 + s, s % 2 ? 'two' : 'one');
    }
    expect(Date.now() - t).toBeLessThan(20_000);
  });
});
