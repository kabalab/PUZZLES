import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/common/gameKit/gameDefinition';
import { generateInkPuzzle } from '../../src/inkflow/engine/generator';
import { boardGeometry, clueRuns, isClueCode, MASKS_BY_CODE, RUN_CODE, runCodeAround, runLengths } from '../../src/inkflow/engine/geometry';
import { grade } from '../../src/inkflow/engine/grader';
import { assistDots, inkHint, inkReveal, withAutoMarks } from '../../src/inkflow/engine/hints';
import { EMPTY_BIT, INK_A_BIT, INK_B_BIT, initialState, propagate, RULES_WITH_PAIR } from '../../src/inkflow/engine/rules';
import { portRow } from '../../src/inkflow/engine/ribbon';
import { solve, solvePuzzle } from '../../src/inkflow/engine/solver';
import { AUTO_MARK, BLANK, DOT, FIXED_EMPTY, FREE, GIVEN_A, GIVEN_B, INK_A, INK_B, PUZZLE_FORMAT, RIBBON_SIZE, SIZES, type InkBoard, type InkPuzzle } from '../../src/inkflow/engine/types';
import { countComponents, findConflicts, findWrongCells, isSolved, satisfiesRules } from '../../src/inkflow/engine/validate';
import { inkflowDefinition, newInkBoard, parseInkBoard, parseInkPuzzle } from '../../src/inkflow/gameDefinition';

type Shape = Pick<InkPuzzle, 'n' | 'inks' | 'clues' | 'cluesB' | 'fixed'>;

/**
 * A puzzle written out by hand, one string per row of space-separated cells: '.' free, 'a' / 'b'
 * a given ink, 'x' fixed empty, and numbers such as 31. With two inks a number is written "2/1":
 * ink A's runs, then ink B's.
 */
function hand(rows: string[], inks: 1 | 2 = 1): Shape {
  const clues: number[] = [];
  const cluesB: number[] = [];
  const fixed: number[] = [];
  for (const row of rows) {
    for (const token of row.split(' ')) {
      if (/^\d+(\/\d+)?$/.test(token)) {
        const [first, second] = token.split('/');
        clues.push(Number(first));
        cluesB.push(inks === 2 ? Number(second ?? 0) : 0);
        fixed.push(FREE);
      } else {
        clues.push(-1);
        cluesB.push(-1);
        fixed.push(token === 'a' ? GIVEN_A : token === 'b' ? GIVEN_B : token === 'x' ? FIXED_EMPTY : FREE);
      }
    }
  }
  return { n: rows.length, inks, clues, cluesB, fixed };
}

/** Every assignment of a small board (0 empty, 1 ink A, 2 ink B per cell) that obeys the rules. */
function bruteSolutions(puzzle: Shape): number[][] {
  const cellCount = puzzle.n * puzzle.n;
  const base = puzzle.inks + 1;
  const out: number[][] = [];
  for (let assignment = 0; assignment < base ** cellCount; assignment++) {
    const cells: number[] = [];
    let rest = assignment;
    for (let i = 0; i < cellCount; i++) {
      cells.push(rest % base);
      rest = Math.floor(rest / base);
    }
    if (satisfiesRules(puzzle, cells)) out.push(cells);
  }
  return out;
}

/** Run lengths around a circle, worked out the slow, obvious way. */
function naiveRuns(mask: number): number[] {
  if (mask === 255) return [8];
  const runs: number[] = [];
  for (let position = 0; position < 8; position++) {
    const on = (p: number): boolean => ((mask >> ((p + 8) % 8)) & 1) === 1;
    if (!on(position) || on(position - 1)) continue;
    let length = 0;
    while (on(position + length)) length++;
    runs.push(length);
  }
  return runs.sort((a, b) => b - a);
}

describe('run clues', () => {
  it('reads the runs of a ring as a circle', () => {
    expect(RUN_CODE[0]).toBe(0);
    expect(RUN_CODE[0b11111111]).toBe(8);
    expect(RUN_CODE[0b00000001]).toBe(1);
    expect(RUN_CODE[0b00000011]).toBe(2);
    // N and E with the corner between them empty are two runs of one
    expect(RUN_CODE[0b00000101]).toBe(11);
    // positions 7 and 0 are neighbours: one run
    expect(RUN_CODE[0b10000001]).toBe(2);
    expect(RUN_CODE[0b01010101]).toBe(1111);
    // N, NE, E and, apart from them, S: "3 1"
    expect(RUN_CODE[0b00010111]).toBe(31);
  });

  it('agrees with a slow count on every ring', () => {
    for (let mask = 0; mask < 256; mask++) {
      expect(runLengths(mask), `mask ${mask}`).toEqual(naiveRuns(mask));
      expect(clueRuns(RUN_CODE[mask] as number)).toEqual(naiveRuns(mask));
    }
  });

  it('knows which numbers a ring can show', () => {
    let masks = 0;
    for (const list of MASKS_BY_CODE.values()) masks += list.length;
    expect(masks).toBe(256);
    for (const code of [0, 1, 8, 31, 33, 1111, 211]) expect(isClueCode(code), String(code)).toBe(true);
    // not largest first, too long to fit, or no gap left between runs
    for (const code of [13, 9, 44, 2222, 11111, 71]) expect(isClueCode(code), String(code)).toBe(false);
  });

  it('puts out-of-grid neighbours outside the ring', () => {
    const geometry = boardGeometry(4);
    expect(geometry.ring[0]).toEqual([-1, -1, 1, 5, 4, -1, -1, -1]);
    expect(geometry.blocks).toHaveLength(9);
    expect(runCodeAround(geometry, 5, () => false)).toBe(0);
    expect(runCodeAround(geometry, 5, () => true)).toBe(8);
    expect(runCodeAround(geometry, 0, () => true)).toBe(3);
  });
});

describe('rules of the game', () => {
  it('accepts a correct drawing and rejects each way of breaking a rule', () => {
    const puzzle = hand(['. 2 . . .', '. . . . .', '. . . . .', '. . . . .', '. . . . .']);
    // a bar down column 0 is one run of two around the 2 at (0,1): W and SW
    const good = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0];
    expect(satisfiesRules(puzzle, good)).toBe(true);
    const onClue = good.slice();
    onClue[1] = 1;
    expect(satisfiesRules(puzzle, onClue), 'ink on a number').toBe(false);
    const block = good.slice();
    block[5] = block[6] = block[10] = block[11] = 1;
    expect(satisfiesRules(puzzle, block), 'a 2x2 block').toBe(false);
    const split = good.slice();
    split[10] = 0;
    expect(satisfiesRules(puzzle, split), 'two shapes').toBe(false);
    const none = new Array<number>(25).fill(0);
    none[24] = 1;
    expect(satisfiesRules(puzzle, none), 'wrong runs around the number').toBe(false);
  });

  it('reads "3 1" as a run of three and a separate single', () => {
    const puzzle = hand(['. . . .', '. 31 . .', '. . . .', '. . . .']);
    const cells = [1, 1, 1, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1];
    expect(satisfiesRules(puzzle, cells)).toBe(true);
    // one more cell on the end of the run makes it "4 1"
    const longer = cells.slice();
    longer[4] = 1;
    expect(satisfiesRules(puzzle, longer)).toBe(false);
  });

  it('lets two inks touch, keeps each in one piece, and reads the numbers per ink', () => {
    const puzzle = hand(['a a . .', '. 2/1 . .', '. . b b', '. . . .'], 2);
    const ok = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 0, 0];
    expect(satisfiesRules(puzzle, ok)).toBe(true);
    // ink B right beside ink A is fine (the number still reads two of A and one of B)
    const beside = hand(['a a b .', '. 2/1 . .', '. . . .', '. . . .'], 2);
    expect(satisfiesRules(beside, [1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(true);
    const split = ok.slice();
    split[12] = 2;
    expect(satisfiesRules(puzzle, split), 'B in two pieces').toBe(false);
    // a number that shows only ink A means no ink B around it
    const onlyA = hand(['a a . .', '. 2/0 . .', '. . . .', '. . . .'], 2);
    expect(satisfiesRules(onlyA, ok)).toBe(false);
    const away = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2];
    expect(satisfiesRules(onlyA, away)).toBe(true);
  });

  it('counts components', () => {
    const cells = [1, 1, 0, 0, 1, 0, 1, 0, 0];
    expect(countComponents(3, (i) => cells[i] === 1)).toBe(2);
  });
});

describe('solver and rules against brute force', () => {
  const oneInk = [
    ['0 . . .', '. . . .', '. . . .', '. . . 1'],
    ['. 1 . .', '. . . .', '. . 2 .', '. . . .'],
    ['. . . .', '. 31 . .', '. . . .', '. . . .'],
    ['a . . .', '. . . .', '. 2 . .', '. . . .'],
    ['1 . . .', '. 0 . .', '. . . 1', '. . . .'],
    ['. . . .', '. 11 . .', '. . 3 .', '. . . .'],
    ['. . . .', '. 4 . .', '. . . .', '. . . 2'],
  ];
  const twoInks = [
    ['a 1/1 .', '. . .', '. . b'],
    ['a . .', '. 2/1 .', '. . .'],
    ['. 1/0 .', 'a . .', '. 0/2 .'],
  ];
  const cases = [...oneInk.map((rows) => hand(rows, 1)), ...twoInks.map((rows) => hand(rows, 2))];

  it('finds exactly the solutions brute force finds', () => {
    for (const puzzle of cases) {
      const want = bruteSolutions(puzzle);
      const got = solve(initialState(puzzle), puzzle, 5000).solutions;
      expect(got.length, JSON.stringify(puzzle.clues)).toBe(want.length);
      const key = (cells: readonly number[]): string => cells.join('');
      expect(new Set(got.map(key))).toEqual(new Set(want.map(key)));
    }
  });

  it('every rule keeps every value some solution uses', () => {
    const bits = [EMPTY_BIT, INK_A_BIT, INK_B_BIT];
    for (const puzzle of cases) {
      const solutions = bruteSolutions(puzzle);
      const state = initialState(puzzle);
      const consistent = propagate(state, RULES_WITH_PAIR);
      if (solutions.length === 0) continue;
      expect(consistent, JSON.stringify(puzzle.clues)).toBe(true);
      for (const solution of solutions) {
        solution.forEach((value, cell) => expect((state.domains[cell] as number) & (bits[value] as number), `cell ${cell}`).not.toBe(0));
      }
    }
  });

  it('propagation never removes the real solution of a generated puzzle', () => {
    for (const variant of ['one', 'two']) {
      for (const difficulty of DIFFICULTIES) {
        const puzzle = generateInkPuzzle(difficulty, 4242, variant);
        const state = initialState(puzzle);
        expect(propagate(state, RULES_WITH_PAIR)).toBe(true);
        for (let i = 0; i < puzzle.solution.length; i++) {
          const bit = [EMPTY_BIT, INK_A_BIT, INK_B_BIT][puzzle.solution[i] as number] as number;
          expect((state.domains[i] as number) & bit, `${variant} ${difficulty} cell ${i}`).not.toBe(0);
        }
      }
    }
  });
});

describe('generated puzzles are certified', () => {
  const sampleSeeds = [11, 222];

  /** Numbers sit on empty cells and say what is really around them, per ink. */
  function cluesMatch(puzzle: InkPuzzle): void {
    const geometry = boardGeometry(puzzle.n);
    for (let i = 0; i < puzzle.clues.length; i++) {
      if (puzzle.clues[i]! < 0) {
        expect(puzzle.cluesB[i]).toBe(-1);
        continue;
      }
      expect(puzzle.solution[i]).toBe(0);
      if (puzzle.inks === 1) {
        expect(runCodeAround(geometry, i, (cell) => puzzle.solution[cell] !== 0)).toBe(puzzle.clues[i]);
        expect(puzzle.cluesB[i]).toBe(0);
      } else {
        expect(runCodeAround(geometry, i, (cell) => puzzle.solution[cell] === 1)).toBe(puzzle.clues[i]);
        expect(runCodeAround(geometry, i, (cell) => puzzle.solution[cell] === 2)).toBe(puzzle.cluesB[i]);
      }
    }
  }

  for (const variant of ['one', 'two']) {
    it(`${variant} ink: unique, graded to the difficulty asked, the right size`, () => {
      for (const difficulty of DIFFICULTIES) {
        for (const seed of sampleSeeds) {
          const puzzle = generateInkPuzzle(difficulty, seed, variant);
          const label = `${variant} ${difficulty} ${seed}`;
          expect(puzzle.v).toBe(PUZZLE_FORMAT);
          expect(puzzle.n, label).toBe(SIZES[difficulty]);
          expect(puzzle.variant).toBe(variant);
          expect(puzzle.inks).toBe(variant === 'two' ? 2 : 1);
          const result = solvePuzzle(puzzle, 2);
          expect(result.solutions.length, label).toBe(1);
          expect(result.solutions[0], label).toEqual(puzzle.solution);
          const grading = grade(puzzle, 3);
          expect(grading.solved, label).toBe(true);
          if (difficulty === 'easy') expect(grading.stage, label).toBe(0);
          if (difficulty === 'medium') expect(grading.stage, label).toBe(1);
          if (difficulty === 'hard') expect(grading.stage, label).toBe(2);
          if (difficulty === 'expert') expect(grading.stage, label).toBeGreaterThanOrEqual(2);
          cluesMatch(puzzle);
          expect(parseInkPuzzle(JSON.parse(JSON.stringify(puzzle))), label).toEqual(puzzle);
        }
      }
    });
  }

  it('is deterministic for a seed and differs between seeds', () => {
    const first = generateInkPuzzle('medium', 77, 'one');
    expect(generateInkPuzzle('medium', 77, 'one')).toEqual(first);
    expect(generateInkPuzzle('medium', 78, 'one').solution).not.toEqual(first.solution);
    expect(generateInkPuzzle('medium', 77, 'two').solution).not.toEqual(first.solution);
  });

  it('two inks use both inks, each in one piece and apart', () => {
    for (const seed of [5, 6, 7]) {
      const puzzle = generateInkPuzzle('hard', seed, 'two');
      expect(puzzle.solution.includes(1)).toBe(true);
      expect(puzzle.solution.includes(2)).toBe(true);
      expect(satisfiesRules(puzzle, puzzle.solution)).toBe(true);
    }
  });

  it('harder tiers need more thinking', () => {
    const easy = grade(generateInkPuzzle('easy', 9, 'one'), 3);
    const hard = grade(generateInkPuzzle('hard', 9, 'one'), 3);
    expect(hard.score).toBeGreaterThan(easy.score);
  });
});

describe('ribbon boards', () => {
  const size = RIBBON_SIZE;
  const bottomStart = (size - 1) * size;

  /** The ribbon's promises: only the top row is fixed, the bottom row is the agreed port and holds no numbers. */
  function checkBoard(board: InkPuzzle, seed: number, boardIndex: number, inks: 1 | 2, label: string): void {
    expect(board.n, label).toBe(size);
    expect(solvePuzzle(board, 2).solutions, label).toHaveLength(1);
    expect(board.solution.slice(bottomStart), label).toEqual(portRow(seed, boardIndex, inks, size));
    for (let i = size; i < size * size; i++) expect(board.fixed[i], `${label} cell ${i}`).toBe(FREE);
    for (let i = bottomStart; i < size * size; i++) expect(board.clues[i], `${label} bottom ${i}`).toBe(-1);
    if (boardIndex === 0) expect(board.fixed.every((value) => value === FREE), label).toBe(true);
    else {
      const above = portRow(seed, boardIndex - 1, inks, size);
      expect(board.solution.slice(0, size), label).toEqual(above);
      above.forEach((value, col) => expect(board.fixed[col]).toBe(value === 1 ? GIVEN_A : value === 2 ? GIVEN_B : FIXED_EMPTY));
    }
  }

  it('link: the bottom row of one board is the top row of the next', () => {
    for (const variant of ['one', 'two'] as const) {
      const seed = 31337;
      const inks = variant === 'two' ? 2 : 1;
      const boards = [0, 1, 2, 3].map((boardIndex) => generateInkPuzzle('medium', seed, `${variant}#${boardIndex}`));
      boards.forEach((board, boardIndex) => {
        expect(board.variant).toBe(variant);
        checkBoard(board, seed, boardIndex, inks, `${variant} board ${boardIndex}`);
      });
      for (let boardIndex = 0; boardIndex + 1 < boards.length; boardIndex++) {
        expect((boards[boardIndex + 1] as InkPuzzle).solution.slice(0, size)).toEqual((boards[boardIndex] as InkPuzzle).solution.slice(bottomStart));
      }
    }
  });

  it('makes boards of every tier and both inks quickly', () => {
    const startedAt = Date.now();
    for (const variant of ['one', 'two'] as const) {
      for (const difficulty of DIFFICULTIES) {
        const board = generateInkPuzzle(difficulty, 2024, `${variant}#1`);
        checkBoard(board, 2024, 1, variant === 'two' ? 2 : 1, `${variant} ${difficulty}`);
        expect(grade(board, 3).solved).toBe(true);
      }
    }
    expect(Date.now() - startedAt).toBeLessThan(20_000);
  });

  it('can make any board without the ones before it', () => {
    const direct = generateInkPuzzle('easy', 99, 'one#9');
    expect(generateInkPuzzle('easy', 99, 'one#9')).toEqual(direct);
    checkBoard(direct, 99, 9, 1, 'board 9');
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
    const block = boardGeometry(puzzle.n).blocks.find((cellsOfBlock) => cellsOfBlock.every((cell) => free.includes(cell))) as number[];
    for (const cell of block) cells[cell] = INK_A;
    expect(findConflicts(puzzle, { cells })).toEqual(expect.arrayContaining(block));
  });

  it('validates saved data', () => {
    expect(parseInkPuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
    expect(parseInkPuzzle({ ...puzzle, n: 3 })).toBeNull();
    expect(parseInkPuzzle({ ...puzzle, solution: puzzle.solution.map(() => 0) })).toBeNull();
    // the old format (one count per cell, no second ink's numbers) is not read
    expect(parseInkPuzzle({ ...puzzle, v: 1 })).toBeNull();
    const notARing = puzzle.clues.slice();
    notARing[puzzle.clues.findIndex((clue) => clue >= 0)] = 13;
    expect(parseInkPuzzle({ ...puzzle, clues: notARing })).toBeNull();
    expect(parseInkPuzzle(null)).toBeNull();
    const board = newInkBoard(puzzle);
    expect(parseInkBoard(puzzle, JSON.parse(JSON.stringify(board)))).toEqual(board);
    expect(parseInkBoard(puzzle, { cells: [1, 2, 3] })).toBeNull();
    // the second ink does not exist in a one-ink puzzle
    expect(parseInkBoard(puzzle, { cells: board.cells.map(() => INK_B) })).toBeNull();
    // Auto-X marks are part of a saved board
    const free = board.cells.findIndex((value) => value === BLANK);
    const marked = { cells: board.cells.map((value, i) => (i === free ? AUTO_MARK : value)) };
    expect(parseInkBoard(puzzle, marked)).toEqual(marked);
  });

  /** Follow the hints from an empty board, writing in the answer each one gives, until solved. */
  function playByHints(target: InkPuzzle, limit = 300): boolean {
    let board = newInkBoard(target);
    for (let steps = 0; steps < limit && !isSolved(target, board); steps++) {
      const hint = inkHint(target, board);
      expect(hint, `step ${steps}`).not.toBeNull();
      if (!hint) return false;
      expect(hint.tone).toBe('info');
      expect(hint.targets).toHaveLength(1);
      const cell = hint.targets[0] as number;
      expect(board.cells[cell]).toBe(BLANK);
      if (hint.answer) {
        expect(hint.answer.value, hint.text).toBe(target.solution[cell] === 0 ? 'empty' : 'ink');
        expect(hint.answer.cell).toBe(cell);
      }
      const cells = board.cells.slice();
      const value = target.solution[cell] as number;
      cells[cell] = value === 1 ? INK_A : value === 2 ? INK_B : DOT;
      board = { cells };
    }
    return isSolved(target, board);
  }

  it('hints lead to the solution from an empty board, and every hint is true', () => {
    for (const variant of ['one', 'two']) {
      for (const difficulty of DIFFICULTIES) {
        const target = generateInkPuzzle(difficulty, 1000 + DIFFICULTIES.indexOf(difficulty), variant);
        expect(playByHints(target), `${variant} ${difficulty}`).toBe(true);
      }
    }
  });

  it('a number hint explains the rule as well as the move', () => {
    const target = generateInkPuzzle('easy', 3, 'one');
    const hint = inkHint(target, newInkBoard(target));
    expect(hint).not.toBeNull();
    expect(hint!.text.length).toBeGreaterThan(60);
    expect(hint!.text).toMatch(/row \d+, column \d+/);
  });

  it('warns about a wrong mark before anything else, then a 2 x 2 block before that', () => {
    const target = generateInkPuzzle('easy', 5, 'one');
    const board = newInkBoard(target);
    const empty = target.solution.findIndex((value, i) => value === 0 && target.clues[i]! < 0 && target.fixed[i] === FREE);
    board.cells[empty] = INK_A;
    expect(inkHint(target, board)?.tone).toBe('warn');
    const free = [...Array(target.n * target.n).keys()].filter((i) => target.clues[i]! < 0 && target.fixed[i] === FREE);
    const block = boardGeometry(target.n).blocks.find((cellsOfBlock) => cellsOfBlock.every((cell) => free.includes(cell))) as number[];
    const blocked = newInkBoard(target);
    for (const cell of block) blocked.cells[cell] = INK_A;
    const hint = inkHint(target, blocked);
    expect(hint?.tone).toBe('warn');
    expect(hint?.text).toMatch(/2\u00d72|2 x 2|block/);
  });

  it('reveal fixes one cell correctly, wrong marks first', () => {
    const target = generateInkPuzzle('medium', 6, 'one');
    const board = newInkBoard(target);
    const step = inkReveal(target, board) as { board: InkBoard; cells: number[] };
    expect(step.cells).toHaveLength(1);
    const cell = step.cells[0] as number;
    expect(step.board.cells[cell]).toBe(target.solution[cell] === 0 ? DOT : INK_A);
    let played = board;
    for (let i = 0; i < 100 && !isSolved(target, played); i++) {
      const next = inkReveal(target, played);
      expect(next).not.toBeNull();
      played = (next as { board: InkBoard }).board;
    }
    expect(isSolved(target, played)).toBe(true);
    const wrongBoard = newInkBoard(target);
    const bad = target.solution.findIndex((value, i) => value === 0 && target.clues[i]! < 0 && target.fixed[i] === FREE);
    wrongBoard.cells[bad] = INK_A;
    const fixed = inkReveal(target, wrongBoard) as { board: InkBoard; cells: number[] };
    expect(fixed.cells).toEqual([bad]);
    expect(fixed.board.cells[bad]).toBe(DOT);
  });

  it('assist marks only cells that really are empty', () => {
    for (const seed of [1, 2, 3, 4]) {
      const target = generateInkPuzzle('medium', seed, 'one');
      let board = newInkBoard(target);
      const inked = target.solution.map((value, i) => (value !== 0 && target.fixed[i] === FREE ? i : -1)).filter((i) => i >= 0);
      for (const i of inked) {
        const cells = board.cells.slice();
        cells[i] = INK_A;
        board = { cells };
        for (const dot of assistDots(target, board)) expect(target.solution[dot], `seed ${seed}`).toBe(0);
      }
    }
  });
});

describe('Auto-X', () => {
  /** A 4 x 4 puzzle with a 0 at the top left and a 1 in the middle, as a full InkPuzzle. */
  const shape = hand(['0 . . .', '. . . .', '. . 1 .', '. . . .']);
  const puzzle: InkPuzzle = { ...shape, v: PUZZLE_FORMAT, seed: 0, difficulty: 'easy', variant: 'one', solution: new Array<number>(16).fill(0), score: 0 };
  const marks = (board: InkBoard): number[] => board.cells.flatMap((value, i) => (value === AUTO_MARK ? [i] : []));

  it('crosses out the ring of a 0 at once, and nothing when switched off', () => {
    const board = newInkBoard(puzzle);
    expect(marks(withAutoMarks(puzzle, board, true))).toEqual([1, 4, 5]);
    expect(withAutoMarks(puzzle, board, false)).toBe(board);
  });

  it('crosses out the rest of a finished number and takes the crosses back with the ink', () => {
    const board = newInkBoard(puzzle);
    board.cells[15] = INK_A;
    const marked = withAutoMarks(puzzle, board, true);
    // the 1 at (2,2) is finished: its other seven cells are crossed (beside the 0's three)
    expect(marks(marked)).toEqual([1, 4, 5, 6, 7, 9, 11, 13, 14].sort((a, b) => a - b));
    const cleared = { cells: marked.cells.map((value, i) => (i === 15 ? BLANK : value)) };
    expect(marks(withAutoMarks(puzzle, cleared, true))).toEqual([1, 4, 5]);
    // switching off drops every automatic cross, never a player's own
    const own = { cells: marked.cells.map((value, i) => (i === 6 ? DOT : value)) };
    expect(withAutoMarks(puzzle, own, false).cells.filter((value) => value === AUTO_MARK)).toEqual([]);
    expect(withAutoMarks(puzzle, own, false).cells[6]).toBe(DOT);
  });

  it('a number with too much ink is not finished', () => {
    const board = newInkBoard(puzzle);
    board.cells[15] = INK_A;
    board.cells[6] = INK_A;
    expect(marks(withAutoMarks(puzzle, board, true))).toEqual([1, 4, 5]);
  });

  it('does not count as progress', () => {
    const board = withAutoMarks(puzzle, newInkBoard(puzzle), true);
    expect(inkflowDefinition.hasProgress(puzzle, board)).toBe(false);
  });
});
