import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../../src/common/gameKit/gameDefinition';
import { GameStore, type PuzzleSource } from '../../src/common/gameKit/gameStore';
import { generateFieldsPuzzle } from '../../src/fields/engine/generator';
import { grade } from '../../src/fields/engine/grader';
import { assistFill, fieldsHint, fieldsReveal } from '../../src/fields/engine/hints';
import { solvePuzzle } from '../../src/fields/engine/solver';
import { BLANK, LIGHT, SHADOW, SIZES, type FieldsBoard, type FieldsPuzzle } from '../../src/fields/engine/types';
import { fieldsOf, findConflicts, findWrongCells, isSolved, satisfiesRules } from '../../src/fields/engine/validate';
import { fieldsDefinition, fieldsSolution, newFieldsBoard, nextValue, parseFieldsBoard, parseFieldsPuzzle, withAssist } from '../../src/fields/gameDefinition';
import { createMemoryStorage } from '../../src/common/utils/storage';

const SEEDS = [3, 1001, 77777];

describe('Fields generation', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`makes valid, unique ${difficulty} puzzles of the right size and difficulty`, () => {
      for (const seed of SEEDS) {
        const puzzle = generateFieldsPuzzle(difficulty, seed);
        expect(puzzle.n).toBe(SIZES[difficulty]);
        expect(puzzle.difficulty).toBe(difficulty);
        expect(parseFieldsPuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
        expect(satisfiesRules(puzzle, puzzle.solution)).toBe(true);
        const result = solvePuzzle(puzzle, 2);
        expect(result.gaveUp).toBe(false);
        expect(result.solutions.length).toBe(1);
        expect(result.solutions[0]).toEqual(puzzle.solution);
        const gradeResult = grade(puzzle, 3);
        expect(gradeResult.solved).toBe(true);
        if (difficulty === 'easy') expect(gradeResult.stage).toBe(0);
        if (difficulty === 'medium') expect(gradeResult.stage).toBe(1);
        if (difficulty === 'hard' || difficulty === 'expert') expect(gradeResult.stage).toBeGreaterThanOrEqual(2);
        // every field has exactly one number, and numbered cells are coloured
        for (const field of fieldsOf(puzzle.n, puzzle.solution, puzzle.clues)) expect(field.clues.length).toBe(1);
        puzzle.clues.forEach((clue, i) => {
          if (clue >= 0) expect(puzzle.given[i]).toBe(puzzle.solution[i]);
        });
      }
    }, 60_000);
  }

  it('is deterministic: the same seed gives the same puzzle, another seed another puzzle', () => {
    const first = generateFieldsPuzzle('medium', 424242);
    const same = generateFieldsPuzzle('medium', 424242);
    const differentSeed = generateFieldsPuzzle('medium', 424243);
    expect(same).toEqual(first);
    expect(differentSeed.solution).not.toEqual(first.solution);
  });

  it('rejects damaged puzzles and boards', () => {
    const puzzle = generateFieldsPuzzle('easy', 9);
    expect(parseFieldsPuzzle(null)).toBeNull();
    expect(parseFieldsPuzzle({ ...puzzle, v: 2 })).toBeNull();
    expect(parseFieldsPuzzle({ ...puzzle, variant: 'x' })).toBeNull();
    expect(parseFieldsPuzzle({ ...puzzle, clues: puzzle.clues.slice(1) })).toBeNull();
    const broken = puzzle.solution.slice();
    broken[0] = broken[0] === LIGHT ? SHADOW : LIGHT;
    expect(parseFieldsPuzzle({ ...puzzle, solution: broken })).toBeNull();
    expect(parseFieldsBoard(puzzle, { cells: [1, 2] })).toBeNull();
    // given cells are forced back to their colour
    const first = puzzle.given.findIndex((value) => value !== 0);
    const cells = new Array<number>(puzzle.n * puzzle.n).fill(BLANK);
    cells[first] = puzzle.given[first] === LIGHT ? SHADOW : LIGHT;
    expect(parseFieldsBoard(puzzle, { cells })!.cells[first]).toBe(puzzle.given[first]);
  });
});

describe('Fields board rules', () => {
  const puzzle = generateFieldsPuzzle('easy', 5);

  it('starts with the coloured cells and knows when it is solved', () => {
    const board = newFieldsBoard(puzzle);
    expect(board.cells.filter((value) => value !== BLANK).length).toBe(puzzle.given.filter((value) => value !== 0).length);
    expect(isSolved(puzzle, board)).toBe(false);
    expect(isSolved(puzzle, fieldsSolution(puzzle))).toBe(true);
    expect(fieldsDefinition.hasProgress(puzzle, board)).toBe(false);
  });

  it('cycles blank, light, shadow, blank', () => {
    expect(nextValue(BLANK)).toBe(LIGHT);
    expect(nextValue(LIGHT)).toBe(SHADOW);
    expect(nextValue(SHADOW)).toBe(BLANK);
  });

  it('flags a field that is too big and a wrong colour', () => {
    const solution = fieldsSolution(puzzle);
    const wrong = solution.cells.slice();
    const free = puzzle.given.findIndex((givenColour) => givenColour === 0);
    wrong[free] = wrong[free] === LIGHT ? SHADOW : LIGHT;
    expect(findWrongCells(puzzle, { cells: wrong })).toEqual([free]);
    // all light is one huge field with several numbers
    const lights = new Array<number>(puzzle.n * puzzle.n).fill(LIGHT);
    const given = puzzle.given.map((givenColour, i) => (givenColour !== 0 ? givenColour : lights[i]!));
    expect(findConflicts(puzzle, { cells: given }).length).toBeGreaterThan(0);
  });
});

/** Solve a puzzle with nothing but hints, checking each against the solution. */
function solveByHints(puzzle: FieldsPuzzle): { steps: number; kinds: Set<string> } {
  let board: FieldsBoard = newFieldsBoard(puzzle);
  const kinds = new Set<string>();
  for (let steps = 0; steps < puzzle.n * puzzle.n * 2; steps++) {
    if (isSolved(puzzle, board)) return { steps, kinds };
    const hint = fieldsHint(puzzle, board);
    expect(hint, 'a hint exists while unsolved').not.toBeNull();
    expect(hint!.tone).toBe('info');
    expect(hint!.targets.length).toBe(1);
    expect(hint!.text.length).toBeGreaterThan(20);
    const answer = hint!.answer!;
    expect(answer, 'every information hint settles its cell').toBeDefined();
    expect(answer.value === 'light' ? LIGHT : SHADOW).toBe(puzzle.solution[answer.cell]);
    expect(board.cells[answer.cell]).toBe(BLANK);
    kinds.add(hint!.text.split(' ').slice(0, 2).join(' '));
    const cells = board.cells.slice();
    cells[answer.cell] = puzzle.solution[answer.cell] as number;
    board = { cells };
  }
  throw new Error('hints did not finish the puzzle');
}

describe('Fields hints', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`solve a ${difficulty} puzzle on their own, every one agreeing with the solution`, () => {
      for (const seed of [11, 12]) solveByHints(generateFieldsPuzzle(difficulty, seed));
    }, 120_000);
  }

  it('warn about a wrong colour before anything else, and reveal fixes it first', () => {
    const puzzle = generateFieldsPuzzle('medium', 31);
    const solution = fieldsSolution(puzzle);
    const cells = newFieldsBoard(puzzle).cells;
    const free = puzzle.given.map((givenColour, i) => (givenColour === 0 ? i : -1)).filter((i) => i >= 0);
    const bad = free[2] as number;
    cells[bad] = solution.cells[bad] === LIGHT ? SHADOW : LIGHT;
    const hint = fieldsHint(puzzle, { cells })!;
    expect(hint.tone).toBe('warn');
    expect(hint.targets.length).toBeGreaterThan(0);
    // a wrong colour is either named, or shows up as a field that already breaks a rule
    expect(hint.targets.includes(bad) || findConflicts(puzzle, { cells }).length > 0).toBe(true);
    const result = fieldsReveal(puzzle, { cells })!;
    expect(result.cells).toEqual([bad]);
    expect(result.board.cells[bad]).toBe(solution.cells[bad]);
  });

  it('say what is wrong when a field breaks a rule', () => {
    const puzzle = generateFieldsPuzzle('easy', 33);
    // everything light: one huge field holding every light number
    const cells = puzzle.given.map((givenColour) => (givenColour !== 0 ? givenColour : LIGHT));
    const hint = fieldsHint(puzzle, { cells })!;
    expect(hint.tone).toBe('warn');
    expect(hint.text).toMatch(/exactly one number|exactly as big as its number|needs a number/);
    expect(hint.text).toMatch(/row \d+, column \d+|shut in/);
  });

  it('explain the rule behind each step, not only the move', () => {
    const puzzle = generateFieldsPuzzle('medium', 34);
    const hint = fieldsHint(puzzle, newFieldsBoard(puzzle))!;
    expect(hint.tone).toBe('info');
    expect(hint.text.split('. ').length).toBeGreaterThanOrEqual(2);
  });

  it('reveal always puts a correct colour on a blank cell', () => {
    const puzzle = generateFieldsPuzzle('hard', 8);
    const result = fieldsReveal(puzzle, newFieldsBoard(puzzle))!;
    expect(result.cells.length).toBe(1);
    expect(result.board.cells[result.cells[0]!]).toBe(puzzle.solution[result.cells[0]!]);
    expect(newFieldsBoard(puzzle).cells[result.cells[0]!]).toBe(BLANK);
  });

  it('give nothing on a solved board', () => {
    const puzzle = generateFieldsPuzzle('easy', 2);
    expect(fieldsHint(puzzle, fieldsSolution(puzzle))).toBeNull();
    expect(fieldsReveal(puzzle, fieldsSolution(puzzle))).toBeNull();
  });
});

describe('Fields assist', () => {
  it('colours around a finished field and nothing else', () => {
    // find a puzzle and a board where some field is complete with blanks around it
    for (let seed = 1; seed < 40; seed++) {
      const puzzle = generateFieldsPuzzle('easy', seed);
      const cells = newFieldsBoard(puzzle).cells;
      // complete the biggest field of the solution
      const fields = fieldsOf(puzzle.n, puzzle.solution, puzzle.clues).sort((first, second) => second.cells.length - first.cells.length);
      const largest = fields[0]!;
      for (const cell of largest.cells) cells[cell] = puzzle.solution[cell] as number;
      const board = { cells };
      const fill = assistFill(puzzle, board);
      if (fill.length === 0) continue;
      for (const { cell, colour } of fill) {
        expect(board.cells[cell]).toBe(BLANK);
        expect(colour).toBe(puzzle.solution[cell]);
      }
      const after = withAssist(puzzle, board);
      expect(after).not.toBe(board);
      expect(findWrongCells(puzzle, after)).toEqual([]);
      return;
    }
    throw new Error('no assist case found');
  });
});

describe('the kit with Fields', () => {
  const source = (): PuzzleSource<FieldsPuzzle> => ({
    request: (difficulty: Difficulty, seed: number | null, variant: string) => Promise.resolve(generateFieldsPuzzle(difficulty, seed ?? 4242, variant)),
  });
  async function makeStore(storage = createMemoryStorage(), today = '2026-11-29') {
    return GameStore.create<FieldsPuzzle, FieldsBoard>({ definition: fieldsDefinition, storage, source: source(), today: () => today, saveDelayMs: 0 });
  }

  it('plays a level to completion and counts it, with and without hints', async () => {
    const store = await makeStore();
    await store.startSeeded('easy', 11, 'classic');
    store.commit(fieldsSolution(store.game!.puzzle));
    expect(store.game!.solved).toBe(true);
    expect(store.statsFor('classic', 'easy').completed).toBe(1);
    expect(store.statsFor('classic', 'easy').noHints).toBe(1);
    await store.startSeeded('easy', 12, 'classic');
    expect(store.useHint()).not.toBeNull();
    store.commit(fieldsSolution(store.game!.puzzle));
    expect(store.statsFor('classic', 'easy').noHints).toBe(1);
  });

  it('saves a level in hand and restores it', async () => {
    const storage = createMemoryStorage();
    const original = await makeStore(storage);
    await original.startSeeded('medium', 21, 'classic');
    const puzzle = original.game!.puzzle;
    const i = puzzle.given.findIndex((givenColour) => givenColour === 0);
    const cells = original.game!.board.cells.slice();
    cells[i] = SHADOW;
    original.commit({ cells });
    await original.flush();
    const reloaded = await makeStore(storage);
    expect(reloaded.game?.puzzle.seed).toBe(puzzle.seed);
    expect(reloaded.game?.board.cells[i]).toBe(SHADOW);
    expect(reloaded.difficulty).toBe('medium');
  });

  it('keeps one daily per difficulty with its own board and time', async () => {
    const storage = createMemoryStorage();
    const original = await makeStore(storage);
    await original.openDaily('easy', '2026-11-29', 'classic');
    const first = original.game!;
    expect(first.mode).toBe('daily');
    const other = await makeStore(createMemoryStorage());
    await other.openDaily('easy', '2026-11-29', 'classic');
    expect(other.game!.puzzle).toEqual(first.puzzle);
    await other.openDaily('expert', '2026-11-29', 'classic');
    expect(other.game!.puzzle.n).toBe(SIZES.expert);
    // the board and clock survive a restart
    first.clock.start();
    const i = first.puzzle.given.findIndex((givenColour) => givenColour === 0);
    const cells = first.board.cells.slice();
    cells[i] = LIGHT;
    original.commit({ cells });
    first.clock.pause();
    await original.flush();
    const reloaded = await makeStore(storage);
    await reloaded.openDaily('easy', '2026-11-29', 'classic');
    expect(reloaded.game!.board.cells[i]).toBe(LIGHT);
  });

  it('counts a solved daily and shows it solved again', async () => {
    const storage = createMemoryStorage();
    const store = await makeStore(storage);
    await store.openDaily('hard', '2026-11-29', 'classic');
    store.commit(fieldsSolution(store.game!.puzzle));
    expect(store.dailiesDone('2026-11-29', 'classic')).toBe(1);
    expect(store.statsFor('classic', 'hard').completed).toBe(0);
    await store.flush();
    const reloaded = await makeStore(storage);
    await reloaded.openDaily('hard', '2026-11-29', 'classic');
    expect(reloaded.game!.solved).toBe(true);
  });
});
