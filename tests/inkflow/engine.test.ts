import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../../src/common/gameKit/gameDefinition';
import { generateInkPuzzle } from '../../src/inkflow/engine/generator';
import { boardGeometry, groupsAround, RUNS } from '../../src/inkflow/engine/geometry';
import { grade } from '../../src/inkflow/engine/grader';
import { assistDots, inkHint, inkReveal } from '../../src/inkflow/engine/hints';
import { initialState, propagate, RULES_WITH_PAIR } from '../../src/inkflow/engine/rules';
import { portRow } from '../../src/inkflow/engine/ribbon';
import { solve, solvePuzzle } from '../../src/inkflow/engine/solver';
import { BLANK, DOT, FIXED_EMPTY, FREE, GIVEN_A, GIVEN_B, INK_A, INK_B, RIBBON_SIZE, SIZES, type InkBoard, type InkPuzzle } from '../../src/inkflow/engine/types';
import { countComponents, findConflicts, findWrongCells, isSolved, satisfiesRules } from '../../src/inkflow/engine/validate';
import { inkflowDefinition, newInkBoard, parseInkBoard, parseInkPuzzle } from '../../src/inkflow/gameDefinition';

/** A puzzle written out by hand: rows of '.', digits (numbers), 'a' / 'b' (given inks). */
function hand(rows: string[], inks: 1 | 2 = 1): { n: number; inks: 1 | 2; clues: number[]; fixed: number[] } {
  const size = rows.length;
  const clues: number[] = [];
  const fixed: number[] = [];
  for (const row of rows) {
    for (const symbol of row) {
      clues.push(/\d/.test(symbol) ? Number(symbol) : -1);
      fixed.push(symbol === 'a' ? GIVEN_A : symbol === 'b' ? GIVEN_B : symbol === 'x' ? FIXED_EMPTY : FREE);
    }
  }
  return { n: size, inks, clues, fixed };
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
    const geometry = boardGeometry(4);
    expect(geometry.ring[0]).toEqual([-1, -1, 1, 5, 4, -1, -1, -1]);
    expect(geometry.blocks).toHaveLength(9);
    expect(groupsAround(geometry, 5, () => false)).toBe(0);
  });
});

describe('rules of the game', () => {
  it('accepts a correct drawing and rejects each way of breaking a rule', () => {
    const puzzle = hand(['.1...', '.....', '.....', '.....', '.....']);
    // a vertical bar down column 0 touches the 1 at (0,1) as one group
    const good = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0];
    expect(satisfiesRules(puzzle, good)).toBe(true);
    // a number cell may not be inked
    const onClue = good.slice();
    onClue[1] = 1;
    expect(satisfiesRules(puzzle, onClue)).toBe(false);
    // a 2x2 block
    const block = good.slice();
    block[5] = 1;
    block[6] = 1;
    block[10] = 1;
    block[11] = 1;
    expect(satisfiesRules(puzzle, block)).toBe(false);
    // two separate shapes with one ink
    const split = good.slice();
    split[2 * 5 + 0] = 0;
    expect(satisfiesRules(puzzle, split)).toBe(false);
    // wrong count around the number
    const none = new Array<number>(25).fill(0);
    none[24] = 1;
    expect(satisfiesRules(puzzle, none)).toBe(false);
  });

  it('keeps two inks apart and each in one piece', () => {
    const puzzle = hand(['a...b', '.....', '.....', '.....', '.....'], 2);
    const ok = new Array<number>(25).fill(0);
    ok[0] = 1;
    ok[5] = 1;
    ok[4] = 2;
    ok[9] = 2;
    expect(satisfiesRules(puzzle, ok)).toBe(true);
    const touching = ok.slice();
    touching[3] = 1; // ink A next to ink B at column 4
    expect(satisfiesRules(puzzle, touching)).toBe(false);
    const split = ok.slice();
    split[20] = 2; // a second piece of B
    expect(satisfiesRules(puzzle, split)).toBe(false);
  });

  it('counts components', () => {
    const cells = [1, 1, 0, 0, 1, 0, 1, 0, 0];
    expect(countComponents(3, (i) => cells[i] === 1)).toBe(2);
  });
});

describe('solver against brute force', () => {
  /** Every assignment of a 4 x 4 board with one ink, filtered by the rules. */
  function brute(puzzle: { n: number; inks: 1 | 2; clues: number[]; fixed: number[] }): number {
    const size = puzzle.n * puzzle.n;
    let count = 0;
    for (let mask = 0; mask < 1 << size; mask++) {
      const cells = Array.from({ length: size }, (_, i) => (mask >> i) & 1);
      if (satisfiesRules(puzzle, cells)) count++;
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
      const puzzle = hand(rows);
      const want = brute(puzzle);
      const got = solve(initialState(puzzle), puzzle, 1000).solutions.length;
      expect(got, rows.join('/')).toBe(want);
    }
  });

  it('finds exactly the solutions brute force finds (two inks, 3 x 3)', () => {
    const puzzle = hand(['a1.', '...', '.2b'], 2);
    let want = 0;
    for (let assignment = 0; assignment < 3 ** 9; assignment++) {
      const cells: number[] = [];
      let x = assignment;
      for (let i = 0; i < 9; i++) {
        cells.push(x % 3);
        x = Math.floor(x / 3);
      }
      if (satisfiesRules(puzzle, cells)) want++;
    }
    expect(solve(initialState(puzzle), puzzle, 1000).solutions.length).toBe(want);
  });
});

describe('propagation is sound', () => {
  it('never removes the real solution from any cell (one and two inks)', () => {
    for (const variant of ['one', 'two']) {
      for (const difficulty of DIFFICULTIES) {
        const puzzle = generateInkPuzzle(difficulty, 4242, variant);
        const state = initialState(puzzle);
        expect(propagate(state, RULES_WITH_PAIR)).toBe(true);
        for (let i = 0; i < puzzle.solution.length; i++) {
          const bit = puzzle.solution[i] === 0 ? 1 : puzzle.solution[i] === 1 ? 2 : 4;
          expect((state.domains[i] as number) & bit, `${variant} ${difficulty} cell ${i}`).not.toBe(0);
        }
      }
    }
  });
});

describe('generated puzzles are certified', () => {
  const sampleSeeds = [11, 222, 3333];

  for (const variant of ['one', 'two']) {
    it(`${variant} ink: unique, graded to the difficulty asked, the right size`, () => {
      for (const difficulty of DIFFICULTIES) {
        for (const seed of sampleSeeds) {
          const puzzle = generateInkPuzzle(difficulty, seed, variant);
          const label = `${variant} ${difficulty} ${seed}`;
          expect(puzzle.n, label).toBe(SIZES[difficulty]);
          expect(puzzle.variant).toBe(variant);
          expect(puzzle.inks).toBe(variant === 'two' ? 2 : 1);
          const result = solvePuzzle(puzzle, 2);
          expect(result.solutions.length, label).toBe(1);
          expect(result.solutions[0], label).toEqual(puzzle.solution);
          expect(satisfiesRules(puzzle, puzzle.solution), label).toBe(true);
          const grading = grade(puzzle, 3);
          expect(grading.solved, label).toBe(true);
          if (difficulty === 'easy') expect(grading.stage, label).toBe(0);
          if (difficulty === 'medium') expect(grading.stage, label).toBe(1);
          if (difficulty === 'hard') expect(grading.stage, label).toBe(2);
          if (difficulty === 'expert') expect(grading.stage, label).toBeGreaterThanOrEqual(2);
          // numbers sit only on empty cells and say what is really around them
          const geo = boardGeometry(puzzle.n);
          for (let i = 0; i < puzzle.clues.length; i++) {
            if (puzzle.clues[i]! < 0) continue;
            expect(puzzle.solution[i]).toBe(0);
            expect(groupsAround(geo, i, (cell) => puzzle.solution[cell] !== 0)).toBe(puzzle.clues[i]);
          }
        }
      }
    });
  }

  it('is deterministic for a seed and differs between seeds', () => {
    const first = generateInkPuzzle('medium', 77, 'one');
    const again = generateInkPuzzle('medium', 77, 'one');
    const otherSeed = generateInkPuzzle('medium', 78, 'one');
    expect(again).toEqual(first);
    expect(otherSeed.solution).not.toEqual(first.solution);
    expect(generateInkPuzzle('medium', 77, 'two').solution).not.toEqual(first.solution);
  });

  it('two inks use both inks, each in one piece and apart', () => {
    for (const seed of [5, 6, 7]) {
      const puzzle = generateInkPuzzle('hard', seed, 'two');
      expect(puzzle.solution.includes(1)).toBe(true);
      expect(puzzle.solution.includes(2)).toBe(true);
      // one given ink is enough to tell the two inks apart (otherwise swapping them is a second solution)
      expect(puzzle.fixed.some((fixedValue) => fixedValue === GIVEN_A || fixedValue === GIVEN_B)).toBe(true);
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
      const boards = [0, 1, 2, 3].map((boardIndex) => generateInkPuzzle('medium', seed, `${variant}#${boardIndex}`));
      for (const ribbonBoard of boards) {
        expect(ribbonBoard.n).toBe(RIBBON_SIZE);
        expect(ribbonBoard.variant).toBe(variant);
        expect(solvePuzzle(ribbonBoard, 2).solutions).toHaveLength(1);
        expect(grade(ribbonBoard, 3).solved).toBe(true);
      }
      const size = RIBBON_SIZE;
      for (let boardIndex = 0; boardIndex + 1 < boards.length; boardIndex++) {
        const bottom = (boards[boardIndex] as InkPuzzle).solution.slice((size - 1) * size);
        const top = (boards[boardIndex + 1] as InkPuzzle).solution.slice(0, size);
        expect(top).toEqual(bottom);
        expect(bottom).toEqual(portRow(seed, boardIndex, variant === 'two' ? 2 : 1, size));
        // and the next board shows that row as fixed cells
        const fixedTop = (boards[boardIndex + 1] as InkPuzzle).fixed.slice(0, size);
        expect(fixedTop.every((fixedValue) => fixedValue !== FREE)).toBe(true);
      }
    }
  });

  it('can make any board without the ones before it', () => {
    const direct = generateInkPuzzle('easy', 99, 'one#9');
    const again = generateInkPuzzle('easy', 99, 'one#9');
    expect(again).toEqual(direct);
    expect(direct.fixed.slice(0, 6).every((fixedValue) => fixedValue !== FREE)).toBe(true);
  });
});

describe('boards, conflicts and hints', () => {
  const puzzle = generateInkPuzzle('medium', 321, 'one');
  const full = (): InkBoard => ({ cells: puzzle.solution.map((value) => (value === 1 ? INK_A : DOT)) });

  it('starts with the fixed cells in place and nothing else', () => {
    const board = newInkBoard(puzzle);
    for (let i = 0; i < board.cells.length; i++) {
      if (puzzle.clues[i]! >= 0) expect(board.cells[i]).toBe(DOT);
      else if (puzzle.fixed[i] === GIVEN_A) expect(board.cells[i]).toBe(INK_A);
      else expect(board.cells[i]).toBe(BLANK);
    }
    expect(inkflowDefinition.hasProgress(puzzle, board)).toBe(false);
    expect(isSolved(puzzle, board)).toBe(false);
  });

  it('recognises the solution and the cells that are wrong', () => {
    const board = full();
    expect(isSolved(puzzle, board)).toBe(true);
    expect(findWrongCells(puzzle, board)).toEqual([]);
    expect(findConflicts(puzzle, board)).toEqual([]);
    const wrong: InkBoard = { cells: board.cells.slice() };
    const empty = puzzle.solution.findIndex((value, i) => value === 0 && puzzle.clues[i]! < 0);
    wrong.cells[empty] = INK_A;
    expect(findWrongCells(puzzle, wrong)).toContain(empty);
    expect(isSolved(puzzle, wrong)).toBe(false);
  });

  it('shows a 2 x 2 block of ink as a conflict at once', () => {
    const free = [...Array(puzzle.n * puzzle.n).keys()].filter((i) => puzzle.clues[i]! < 0 && puzzle.fixed[i] === FREE);
    const cells = newInkBoard(puzzle).cells.slice();
    const geometry = boardGeometry(puzzle.n);
    const block = geometry.blocks.find((block) => block.every((cell) => free.includes(cell))) as number[];
    for (const cell of block) cells[cell] = INK_A;
    expect(findConflicts(puzzle, { cells })).toEqual(expect.arrayContaining(block));
  });

  it('validates saved data', () => {
    expect(parseInkPuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
    expect(parseInkPuzzle({ ...puzzle, n: 3 })).toBeNull();
    expect(parseInkPuzzle({ ...puzzle, solution: puzzle.solution.map(() => 0) })).toBeNull();
    expect(parseInkPuzzle(null)).toBeNull();
    const board = newInkBoard(puzzle);
    expect(parseInkBoard(puzzle, JSON.parse(JSON.stringify(board)))).toEqual(board);
    expect(parseInkBoard(puzzle, { cells: [1, 2, 3] })).toBeNull();
    // the second ink does not exist in a one-ink puzzle
    expect(parseInkBoard(puzzle, { cells: board.cells.map(() => INK_B) })).toBeNull();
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
      const value = puzzle.solution[cell] as number;
      cells[cell] = value === 1 ? INK_A : value === 2 ? INK_B : DOT;
      board = { cells };
    }
    return { steps, solved: isSolved(puzzle, board), hintKinds: kinds };
  }

  it('hints lead to the solution from an empty board, and every hint is true', () => {
    for (const variant of ['one', 'two']) {
      for (const difficulty of DIFFICULTIES) {
        const puzzle = generateInkPuzzle(difficulty, 1000 + DIFFICULTIES.indexOf(difficulty), variant);
        const result = playByHints(puzzle);
        expect(result.solved, `${variant} ${difficulty}`).toBe(true);
      }
    }
  });

  it('warns about a wrong mark before anything else', () => {
    const puzzle = generateInkPuzzle('easy', 5, 'one');
    const board = newInkBoard(puzzle);
    const empty = puzzle.solution.findIndex((value, i) => value === 0 && puzzle.clues[i]! < 0 && puzzle.fixed[i] === FREE);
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
    let played = board;
    for (let i = 0; i < 100 && !isSolved(puzzle, played); i++) {
      const next = inkReveal(puzzle, played);
      expect(next).not.toBeNull();
      played = (next as { board: InkBoard }).board;
    }
    expect(isSolved(puzzle, played)).toBe(true);
    // a wrong mark is the first thing reveal puts right
    const wrongBoard = newInkBoard(puzzle);
    const bad = puzzle.solution.findIndex((value, i) => value === 0 && puzzle.clues[i]! < 0 && puzzle.fixed[i] === FREE);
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
      const inks = puzzle.solution.map((value, i) => (value !== 0 && puzzle.fixed[i] === FREE ? i : -1)).filter((i) => i >= 0);
      for (const i of inks) {
        const cells = board.cells.slice();
        cells[i] = INK_A;
        board = { cells };
        for (const dot of assistDots(puzzle, board)) expect(puzzle.solution[dot], `seed ${seed}`).toBe(0);
      }
    }
  });
});

describe('every difficulty makes puzzles quickly', () => {
  it('makes five of each in a few seconds', () => {
    const startedAt = Date.now();
    for (const difficulty of DIFFICULTIES as readonly Difficulty[]) {
      for (let seedOffset = 0; seedOffset < 5; seedOffset++) generateInkPuzzle(difficulty, 900 + seedOffset, seedOffset % 2 ? 'two' : 'one');
    }
    expect(Date.now() - startedAt).toBeLessThan(20_000);
  });
});
