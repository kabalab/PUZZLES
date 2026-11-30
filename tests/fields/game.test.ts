import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../../src/kit/def';
import { KitStore, type PuzzleSource } from '../../src/kit/store';
import { generateFieldsPuzzle } from '../../src/games/fields/engine/generator';
import { grade } from '../../src/games/fields/engine/grader';
import { assistFill, fieldsHint, fieldsReveal } from '../../src/games/fields/engine/hints';
import { solvePuzzle } from '../../src/games/fields/engine/solver';
import { BLANK, LIGHT, SHADOW, SIZES, type FieldsBoard, type FieldsPuzzle } from '../../src/games/fields/engine/types';
import { fieldsOf, findConflicts, findWrong, isSolved, satisfiesRules } from '../../src/games/fields/engine/validate';
import { fieldsDef, fieldsSolution, newFieldsBoard, nextValue, parseFieldsBoard, parseFieldsPuzzle, withAssist } from '../../src/games/fields/game';
import { memoryStorage } from '../../src/shared/storage';

const SEEDS = [3, 1001, 77777];

describe('Fields generation', () => {
  for (const d of DIFFICULTIES) {
    it(`makes valid, unique ${d} puzzles of the right size and difficulty`, () => {
      for (const seed of SEEDS) {
        const p = generateFieldsPuzzle(d, seed);
        expect(p.n).toBe(SIZES[d]);
        expect(p.difficulty).toBe(d);
        expect(parseFieldsPuzzle(JSON.parse(JSON.stringify(p)))).toEqual(p);
        expect(satisfiesRules(p, p.solution)).toBe(true);
        const r = solvePuzzle(p, 2);
        expect(r.gaveUp).toBe(false);
        expect(r.solutions.length).toBe(1);
        expect(r.solutions[0]).toEqual(p.solution);
        const g = grade(p, 3);
        expect(g.solved).toBe(true);
        if (d === 'easy') expect(g.stage).toBe(0);
        if (d === 'medium') expect(g.stage).toBe(1);
        if (d === 'hard' || d === 'expert') expect(g.stage).toBeGreaterThanOrEqual(2);
        // every field has exactly one number, and numbered cells are coloured
        for (const f of fieldsOf(p.n, p.solution, p.clues)) expect(f.clues.length).toBe(1);
        p.clues.forEach((c, i) => {
          if (c >= 0) expect(p.given[i]).toBe(p.solution[i]);
        });
      }
    }, 60_000);
  }

  it('is deterministic: the same seed gives the same puzzle, another seed another puzzle', () => {
    const a = generateFieldsPuzzle('medium', 424242);
    const b = generateFieldsPuzzle('medium', 424242);
    const c = generateFieldsPuzzle('medium', 424243);
    expect(b).toEqual(a);
    expect(c.solution).not.toEqual(a.solution);
  });

  it('rejects damaged puzzles and boards', () => {
    const p = generateFieldsPuzzle('easy', 9);
    expect(parseFieldsPuzzle(null)).toBeNull();
    expect(parseFieldsPuzzle({ ...p, v: 2 })).toBeNull();
    expect(parseFieldsPuzzle({ ...p, variant: 'x' })).toBeNull();
    expect(parseFieldsPuzzle({ ...p, clues: p.clues.slice(1) })).toBeNull();
    const broken = p.solution.slice();
    broken[0] = broken[0] === LIGHT ? SHADOW : LIGHT;
    expect(parseFieldsPuzzle({ ...p, solution: broken })).toBeNull();
    expect(parseFieldsBoard(p, { cells: [1, 2] })).toBeNull();
    // given cells are forced back to their colour
    const first = p.given.findIndex((v) => v !== 0);
    const cells = new Array<number>(p.n * p.n).fill(BLANK);
    cells[first] = p.given[first] === LIGHT ? SHADOW : LIGHT;
    expect(parseFieldsBoard(p, { cells })!.cells[first]).toBe(p.given[first]);
  });
});

describe('Fields board rules', () => {
  const p = generateFieldsPuzzle('easy', 5);

  it('starts with the coloured cells and knows when it is solved', () => {
    const b = newFieldsBoard(p);
    expect(b.cells.filter((v) => v !== BLANK).length).toBe(p.given.filter((v) => v !== 0).length);
    expect(isSolved(p, b)).toBe(false);
    expect(isSolved(p, fieldsSolution(p))).toBe(true);
    expect(fieldsDef.hasProgress(p, b)).toBe(false);
  });

  it('cycles blank, light, shadow, blank', () => {
    expect(nextValue(BLANK)).toBe(LIGHT);
    expect(nextValue(LIGHT)).toBe(SHADOW);
    expect(nextValue(SHADOW)).toBe(BLANK);
  });

  it('flags a field that is too big and a wrong colour', () => {
    const solution = fieldsSolution(p);
    const wrong = solution.cells.slice();
    const free = p.given.findIndex((g) => g === 0);
    wrong[free] = wrong[free] === LIGHT ? SHADOW : LIGHT;
    expect(findWrong(p, { cells: wrong })).toEqual([free]);
    // all light is one huge field with several numbers
    const lights = new Array<number>(p.n * p.n).fill(LIGHT);
    const given = p.given.map((g, i) => (g !== 0 ? g : lights[i]!));
    expect(findConflicts(p, { cells: given }).length).toBeGreaterThan(0);
  });
});

/** Solve a puzzle with nothing but hints, checking each against the solution. */
function solveByHints(p: FieldsPuzzle): { steps: number; kinds: Set<string> } {
  let board: FieldsBoard = newFieldsBoard(p);
  const kinds = new Set<string>();
  for (let steps = 0; steps < p.n * p.n * 2; steps++) {
    if (isSolved(p, board)) return { steps, kinds };
    const hint = fieldsHint(p, board);
    expect(hint, 'a hint exists while unsolved').not.toBeNull();
    expect(hint!.tone).toBe('info');
    expect(hint!.targets.length).toBe(1);
    expect(hint!.text.length).toBeGreaterThan(20);
    const a = hint!.answer!;
    expect(a, 'every information hint settles its cell').toBeDefined();
    expect(a.value === 'light' ? LIGHT : SHADOW).toBe(p.solution[a.cell]);
    expect(board.cells[a.cell]).toBe(BLANK);
    kinds.add(hint!.text.split(' ').slice(0, 2).join(' '));
    const cells = board.cells.slice();
    cells[a.cell] = p.solution[a.cell] as number;
    board = { cells };
  }
  throw new Error('hints did not finish the puzzle');
}

describe('Fields hints', () => {
  for (const d of DIFFICULTIES) {
    it(`solve a ${d} puzzle on their own, every one agreeing with the solution`, () => {
      for (const seed of [11, 12]) solveByHints(generateFieldsPuzzle(d, seed));
    }, 120_000);
  }

  it('warn about a wrong colour before anything else, and reveal fixes it first', () => {
    const p = generateFieldsPuzzle('medium', 31);
    const solution = fieldsSolution(p);
    const cells = newFieldsBoard(p).cells;
    const free = p.given.map((g, i) => (g === 0 ? i : -1)).filter((i) => i >= 0);
    const bad = free[2] as number;
    cells[bad] = solution.cells[bad] === LIGHT ? SHADOW : LIGHT;
    const hint = fieldsHint(p, { cells })!;
    expect(hint.tone).toBe('warn');
    expect(hint.targets.length).toBeGreaterThan(0);
    // a wrong colour is either named, or shows up as a field that already breaks a rule
    expect(hint.targets.includes(bad) || findConflicts(p, { cells }).length > 0).toBe(true);
    const r = fieldsReveal(p, { cells })!;
    expect(r.cells).toEqual([bad]);
    expect(r.board.cells[bad]).toBe(solution.cells[bad]);
  });

  it('reveal always puts a correct colour on a blank cell', () => {
    const p = generateFieldsPuzzle('hard', 8);
    const r = fieldsReveal(p, newFieldsBoard(p))!;
    expect(r.cells.length).toBe(1);
    expect(r.board.cells[r.cells[0]!]).toBe(p.solution[r.cells[0]!]);
    expect(newFieldsBoard(p).cells[r.cells[0]!]).toBe(BLANK);
  });

  it('give nothing on a solved board', () => {
    const p = generateFieldsPuzzle('easy', 2);
    expect(fieldsHint(p, fieldsSolution(p))).toBeNull();
    expect(fieldsReveal(p, fieldsSolution(p))).toBeNull();
  });
});

describe('Fields assist', () => {
  it('colours around a finished field and nothing else', () => {
    // find a puzzle and a board where some field is complete with blanks around it
    for (let seed = 1; seed < 40; seed++) {
      const p = generateFieldsPuzzle('easy', seed);
      const cells = newFieldsBoard(p).cells;
      // complete the biggest field of the solution
      const fields = fieldsOf(p.n, p.solution, p.clues).sort((a, b) => b.cells.length - a.cells.length);
      const f = fields[0]!;
      for (const c of f.cells) cells[c] = p.solution[c] as number;
      const board = { cells };
      const fill = assistFill(p, board);
      if (fill.length === 0) continue;
      for (const { cell, colour } of fill) {
        expect(board.cells[cell]).toBe(BLANK);
        expect(colour).toBe(p.solution[cell]);
      }
      const after = withAssist(p, board);
      expect(after).not.toBe(board);
      expect(findWrong(p, after)).toEqual([]);
      return;
    }
    throw new Error('no assist case found');
  });
});

describe('the kit with Fields', () => {
  const source = (): PuzzleSource<FieldsPuzzle> => ({
    request: (difficulty: Difficulty, seed: number | null, variant: string) => Promise.resolve(generateFieldsPuzzle(difficulty, seed ?? 4242, variant)),
  });
  async function makeStore(kv = memoryStorage(), today = '2026-11-29') {
    return KitStore.create<FieldsPuzzle, FieldsBoard>({ def: fieldsDef, kv, source: source(), today: () => today, saveDelayMs: 0 });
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
    const kv = memoryStorage();
    const a = await makeStore(kv);
    await a.startSeeded('medium', 21, 'classic');
    const p = a.game!.puzzle;
    const i = p.given.findIndex((g) => g === 0);
    const cells = a.game!.board.cells.slice();
    cells[i] = SHADOW;
    a.commit({ cells });
    await a.flush();
    const b = await makeStore(kv);
    expect(b.game?.puzzle.seed).toBe(p.seed);
    expect(b.game?.board.cells[i]).toBe(SHADOW);
    expect(b.difficulty).toBe('medium');
  });

  it('keeps one daily per difficulty with its own board and time', async () => {
    const kv = memoryStorage();
    const a = await makeStore(kv);
    await a.openDaily('easy', '2026-11-29', 'classic');
    const first = a.game!;
    expect(first.mode).toBe('daily');
    const other = await makeStore(memoryStorage());
    await other.openDaily('easy', '2026-11-29', 'classic');
    expect(other.game!.puzzle).toEqual(first.puzzle);
    await other.openDaily('expert', '2026-11-29', 'classic');
    expect(other.game!.puzzle.n).toBe(SIZES.expert);
    // the board and clock survive a restart
    first.clock.start();
    const i = first.puzzle.given.findIndex((g) => g === 0);
    const cells = first.board.cells.slice();
    cells[i] = LIGHT;
    a.commit({ cells });
    first.clock.pause();
    await a.flush();
    const b = await makeStore(kv);
    await b.openDaily('easy', '2026-11-29', 'classic');
    expect(b.game!.board.cells[i]).toBe(LIGHT);
  });

  it('counts a solved daily and shows it solved again', async () => {
    const kv = memoryStorage();
    const store = await makeStore(kv);
    await store.openDaily('hard', '2026-11-29', 'classic');
    store.commit(fieldsSolution(store.game!.puzzle));
    expect(store.dailiesDone('2026-11-29', 'classic')).toBe(1);
    expect(store.statsFor('classic', 'hard').completed).toBe(0);
    await store.flush();
    const b = await makeStore(kv);
    await b.openDaily('hard', '2026-11-29', 'classic');
    expect(b.game!.solved).toBe(true);
  });
});
