import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../../src/common/gameKit/gameDefinition';
import { GameStore, type PuzzleSource } from '../../src/common/gameKit/gameStore';
import { generateLoopyPuzzle } from '../../src/loopyRiver/engine/generator';
import { boardGeometry } from '../../src/loopyRiver/engine/geometry';
import { grade } from '../../src/loopyRiver/engine/grader';
import { assistCrosses, loopyHint, loopyReveal } from '../../src/loopyRiver/engine/hints';
import { solvePuzzle } from '../../src/loopyRiver/engine/solver';
import { BLANK, CROSS, LINE, SIZES, edgeCount, type LoopyBoard, type LoopyPuzzle } from '../../src/loopyRiver/engine/types';
import { findConflicts, findWrongMarks, isSolved } from '../../src/loopyRiver/engine/validate';
import { loopyDefinition, loopySolution, newLoopyBoard, nextMark, parseLoopyBoard, parseLoopyPuzzle, withAssist } from '../../src/loopyRiver/gameDefinition';
import { createMemoryStorage } from '../../src/common/utils/storage';

const SEEDS = [3, 1001, 77777];

describe('Loopy River generation', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`makes valid, unique ${difficulty} puzzles of the right size and difficulty`, () => {
      for (const seed of SEEDS) {
        const puzzle = generateLoopyPuzzle(difficulty, seed);
        expect(puzzle.n).toBe(SIZES[difficulty]);
        expect(puzzle.difficulty).toBe(difficulty);
        expect(puzzle.solution.length).toBe(edgeCount(puzzle.n));
        expect(parseLoopyPuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
        const result = solvePuzzle(puzzle, 2, 200_000);
        expect(result.gaveUp).toBe(false);
        expect(result.solutions.length).toBe(1);
        expect(result.solutions[0]).toEqual(puzzle.solution);
        const geometry = grade(puzzle, 3);
        expect(geometry.solved).toBe(true);
        if (difficulty === 'easy') expect(geometry.stage).toBe(0);
        else expect(geometry.stage).toBeGreaterThanOrEqual(1);
        // walls never stand next to blocked cells; some walls exist
        const geo = boardGeometry(puzzle.n);
        for (let edge = 0; edge < geo.edgeCount; edge++) if (puzzle.walls[edge]) expect(puzzle.blocked[geo.firstCellOf[edge]!] === 0 && puzzle.blocked[geo.secondCellOf[edge]!] === 0).toBe(true);
        expect(puzzle.walls.reduce((total, wall) => total + wall, 0)).toBeGreaterThanOrEqual(puzzle.n);
        // the loop covers every open cell exactly twice over its edges
        const degree = new Array<number>(geo.cellCount).fill(0);
        puzzle.solution.forEach((value, edge) => {
          if (value === 1) {
            degree[geo.firstCellOf[edge]!]!++;
            degree[geo.secondCellOf[edge]!]!++;
          }
        });
        degree.forEach((cellDegree, i) => expect(cellDegree).toBe(puzzle.blocked[i] ? 0 : 2));
      }
    }, 60_000);
  }

  it('is deterministic: the same seed gives the same puzzle, another seed another puzzle', () => {
    const first = generateLoopyPuzzle('medium', 424242);
    const same = generateLoopyPuzzle('medium', 424242);
    const differentSeed = generateLoopyPuzzle('medium', 424243);
    expect(same).toEqual(first);
    expect(differentSeed.solution).not.toEqual(first.solution);
  });

  it('rejects damaged puzzles and boards', () => {
    const puzzle = generateLoopyPuzzle('easy', 9);
    expect(parseLoopyPuzzle(null)).toBeNull();
    expect(parseLoopyPuzzle({ ...puzzle, v: 2 })).toBeNull();
    expect(parseLoopyPuzzle({ ...puzzle, variant: 'x' })).toBeNull();
    expect(parseLoopyPuzzle({ ...puzzle, walls: puzzle.walls.slice(1) })).toBeNull();
    const broken = puzzle.solution.slice();
    broken[broken.indexOf(1)] = 0;
    expect(parseLoopyPuzzle({ ...puzzle, solution: broken })).toBeNull();
    expect(parseLoopyBoard(puzzle, { edges: [1, 2] })).toBeNull();
    // marks on edges the loop can never use are dropped
    const wall = puzzle.walls.findIndex((value) => value === 1);
    const edges = new Array<number>(edgeCount(puzzle.n)).fill(BLANK);
    edges[wall] = LINE;
    expect(parseLoopyBoard(puzzle, { edges })!.edges[wall]).toBe(BLANK);
  });
});

describe('Loopy River board rules', () => {
  const puzzle = generateLoopyPuzzle('easy', 5);

  it('starts empty and knows when it is solved', () => {
    const board = newLoopyBoard(puzzle);
    expect(board.edges.every((value) => value === BLANK)).toBe(true);
    expect(isSolved(puzzle, board)).toBe(false);
    expect(isSolved(puzzle, loopySolution(puzzle))).toBe(true);
    expect(loopyDefinition.hasProgress(puzzle, board)).toBe(false);
    // crosses on the empty edges do not stop it being solved
    const crossed = loopySolution(puzzle);
    const edges = crossed.edges.map((value, edge) => (value === BLANK && puzzle.walls[edge] === 0 ? CROSS : value));
    expect(isSolved(puzzle, { edges })).toBe(true);
  });

  it('cycles blank, cross, blank', () => {
    expect(nextMark(BLANK)).toBe(CROSS);
    expect(nextMark(CROSS)).toBe(BLANK);
  });

  it('flags three lines at a cell, a small closed loop, and a wrong mark', () => {
    const geometry = boardGeometry(puzzle.n);
    const open = Array.from({ length: geometry.cellCount }, (_, i) => i).filter((i) => !puzzle.blocked[i]);
    // a cell with three open sides, all drawn
    const hub = open.find((i) => (geometry.edgesAround[i] as number[]).filter((edge) => !puzzle.walls[edge] && !puzzle.blocked[geometry.firstCellOf[edge]!] && !puzzle.blocked[geometry.secondCellOf[edge]!]).length >= 3)!;
    const edges = new Array<number>(geometry.edgeCount).fill(BLANK);
    const usable = (geometry.edgesAround[hub] as number[]).filter((edge) => !puzzle.walls[edge] && !puzzle.blocked[geometry.firstCellOf[edge]!] && !puzzle.blocked[geometry.secondCellOf[edge]!]);
    for (const edge of usable.slice(0, 3)) edges[edge] = LINE;
    expect(findConflicts(puzzle, { edges })).toContain(hub);
    // a wrong line and a wrong cross
    const solution = loopySolution(puzzle).edges;
    const off = solution.findIndex((value, edge) => value === BLANK && puzzle.walls[edge] === 0 && !puzzle.blocked[geometry.firstCellOf[edge]!] && !puzzle.blocked[geometry.secondCellOf[edge]!]);
    const bad = solution.slice();
    bad[off] = LINE;
    expect(findWrongMarks(puzzle, { edges: bad })).toEqual([puzzle.n * puzzle.n + off]);
    const on = solution.indexOf(LINE);
    const bad2 = solution.slice();
    bad2[on] = CROSS;
    expect(findWrongMarks(puzzle, { edges: bad2 })).toEqual([puzzle.n * puzzle.n + on]);
  });
});

/** Solve a puzzle with nothing but hints, checking each against the solution. */
function solveByHints(puzzle: LoopyPuzzle): number {
  let board: LoopyBoard = newLoopyBoard(puzzle);
  const base = puzzle.n * puzzle.n;
  for (let steps = 0; steps < edgeCount(puzzle.n) * 2; steps++) {
    if (isSolved(puzzle, board)) return steps;
    const hint = loopyHint(puzzle, board);
    expect(hint, 'a hint exists while unsolved').not.toBeNull();
    expect(hint!.tone).toBe('info');
    expect(hint!.targets.length).toBe(1);
    expect(hint!.text.length).toBeGreaterThan(20);
    const answer = hint!.answer!;
    expect(answer, 'every information hint settles its edge').toBeDefined();
    const edge = answer.cell - base;
    expect(edge).toBeGreaterThanOrEqual(0);
    expect(answer.value === 'ink' ? 1 : 0).toBe(puzzle.solution[edge]);
    expect(board.edges[edge]).toBe(BLANK);
    const edges = board.edges.slice();
    edges[edge] = answer.value === 'ink' ? LINE : CROSS;
    board = { edges };
  }
  throw new Error('hints did not finish the puzzle');
}

describe('Loopy River hints', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`solve a ${difficulty} puzzle on their own, every one agreeing with the solution`, () => {
      for (const seed of [11, 12]) solveByHints(generateLoopyPuzzle(difficulty, seed));
    }, 120_000);
  }

  it('warn about a wrong mark before anything else, and reveal fixes it first', () => {
    const puzzle = generateLoopyPuzzle('medium', 31);
    const geometry = boardGeometry(puzzle.n);
    const solution = loopySolution(puzzle).edges;
    const off = solution.findIndex((value, edge) => value === BLANK && puzzle.walls[edge] === 0 && !puzzle.blocked[geometry.firstCellOf[edge]!] && !puzzle.blocked[geometry.secondCellOf[edge]!]);
    const edges = new Array<number>(geometry.edgeCount).fill(BLANK);
    edges[off] = LINE;
    const hint = loopyHint(puzzle, { edges })!;
    expect(hint.tone).toBe('warn');
    expect(hint.targets).toContain(puzzle.n * puzzle.n + off);
    const result = loopyReveal(puzzle, { edges })!;
    expect(result.cells).toEqual([puzzle.n * puzzle.n + off]);
    expect(result.board.edges[off]).toBe(CROSS);
  });

  it('name the problem when a cell has three pipes', () => {
    const puzzle = generateLoopyPuzzle('medium', 32);
    const geometry = boardGeometry(puzzle.n);
    const usableAround = (cell: number): number[] =>
      (geometry.edgesAround[cell] as number[]).filter((edge) => !puzzle.walls[edge] && !puzzle.blocked[geometry.firstCellOf[edge]!] && !puzzle.blocked[geometry.secondCellOf[edge]!]);
    const hub = Array.from({ length: geometry.cellCount }, (_, i) => i).find((i) => !puzzle.blocked[i] && usableAround(i).length >= 3)!;
    const edges = new Array<number>(geometry.edgeCount).fill(BLANK);
    for (const edge of usableAround(hub).slice(0, 3)) edges[edge] = LINE;
    const hint = loopyHint(puzzle, { edges })!;
    expect(hint.tone).toBe('warn');
    expect(hint.targets).toContain(hub);
    expect(hint.text).toMatch(/three/);
    expect(hint.text).toMatch(/exactly two pipes/);
  });

  it('prefer telling where a pipe goes over where it does not', () => {
    let pipes = 0;
    let crosses = 0;
    for (const seed of [21, 22, 23]) {
      const puzzle = generateLoopyPuzzle('easy', seed);
      const first = loopyHint(puzzle, newLoopyBoard(puzzle))!;
      expect(first.answer?.value, `seed ${seed}`).toBe('ink');
      expect(first.text).toMatch(/pipe/);
      let board = newLoopyBoard(puzzle);
      const base = puzzle.n * puzzle.n;
      for (let steps = 0; steps < 400 && !isSolved(puzzle, board); steps++) {
        const answer = loopyHint(puzzle, board)!.answer!;
        if (answer.value === 'ink') pipes++;
        else crosses++;
        const edges = board.edges.slice();
        edges[answer.cell - base] = answer.value === 'ink' ? LINE : CROSS;
        board = { edges };
      }
    }
    expect(pipes).toBeGreaterThan(crosses * 3);
  });

  it('reveal always sets one correct edge on a blank board', () => {
    const puzzle = generateLoopyPuzzle('hard', 8);
    const result = loopyReveal(puzzle, newLoopyBoard(puzzle))!;
    expect(result.cells.length).toBe(1);
    const edge = result.cells[0]! - puzzle.n * puzzle.n;
    expect(result.board.edges[edge]).toBe(puzzle.solution[edge] === 1 ? LINE : CROSS);
  });

  it('give nothing on a solved board', () => {
    const puzzle = generateLoopyPuzzle('easy', 2);
    expect(loopyHint(puzzle, loopySolution(puzzle))).toBeNull();
    expect(loopyReveal(puzzle, loopySolution(puzzle))).toBeNull();
  });
});

describe('Loopy River assist', () => {
  it('crosses the other sides of a finished cell and nothing else', () => {
    for (let seed = 1; seed < 30; seed++) {
      const puzzle = generateLoopyPuzzle('medium', seed);
      const geometry = boardGeometry(puzzle.n);
      // draw the loop edges around one cell that has an unused open side
      const cell = Array.from({ length: geometry.cellCount }, (_, i) => i).find((i) => !puzzle.blocked[i] && (geometry.edgesAround[i] as number[]).some((edge) => !puzzle.walls[edge] && !puzzle.solution[edge] && !puzzle.blocked[geometry.firstCellOf[edge]!] && !puzzle.blocked[geometry.secondCellOf[edge]!]));
      if (cell === undefined) continue;
      const edges = new Array<number>(geometry.edgeCount).fill(BLANK);
      for (const edge of geometry.edgesAround[cell] as number[]) if (puzzle.solution[edge] === 1) edges[edge] = LINE;
      const board = { edges };
      const fill = assistCrosses(puzzle, board);
      expect(fill.length).toBeGreaterThan(0);
      for (const edge of fill) {
        expect(puzzle.solution[edge]).toBe(0);
        expect(board.edges[edge]).toBe(BLANK);
      }
      const after = withAssist(puzzle, board);
      expect(after).not.toBe(board);
      expect(findWrongMarks(puzzle, after)).toEqual([]);
      return;
    }
    throw new Error('no assist case found');
  });
});

describe('the kit with Loopy River', () => {
  const source = (): PuzzleSource<LoopyPuzzle> => ({
    request: (difficulty: Difficulty, seed: number | null, variant: string) => Promise.resolve(generateLoopyPuzzle(difficulty, seed ?? 4242, variant)),
  });
  async function makeStore(storage = createMemoryStorage(), today = '2026-11-29') {
    return GameStore.create<LoopyPuzzle, LoopyBoard>({ definition: loopyDefinition, storage, source: source(), today: () => today, saveDelayMs: 0 });
  }

  it('plays a level to completion and counts it, with and without hints', async () => {
    const store = await makeStore();
    await store.startSeeded('easy', 11, 'classic');
    store.commit(loopySolution(store.game!.puzzle));
    expect(store.game!.solved).toBe(true);
    expect(store.statsFor('classic', 'easy').completed).toBe(1);
    expect(store.statsFor('classic', 'easy').noHints).toBe(1);
    await store.startSeeded('easy', 12, 'classic');
    expect(store.useHint()).not.toBeNull();
    store.commit(loopySolution(store.game!.puzzle));
    expect(store.statsFor('classic', 'easy').noHints).toBe(1);
  });

  it('undoes and redoes a stroke as one step', async () => {
    const store = await makeStore();
    await store.startSeeded('easy', 13, 'classic');
    const solution = store.game!.puzzle.solution;
    const lines = solution.map((value, edge) => (value === 1 ? edge : -1)).filter((edge) => edge >= 0).slice(0, 3);
    store.beginStroke();
    for (const edge of lines) {
      const edges = store.game!.board.edges.slice();
      edges[edge] = LINE;
      store.setBoard({ edges });
    }
    store.endStroke();
    expect(store.game!.board.edges.filter((value) => value === LINE).length).toBe(3);
    store.undo();
    expect(store.game!.board.edges.filter((value) => value === LINE).length).toBe(0);
    store.redo();
    expect(store.game!.board.edges.filter((value) => value === LINE).length).toBe(3);
  });

  it('saves a level in hand and restores it', async () => {
    const storage = createMemoryStorage();
    const original = await makeStore(storage);
    await original.startSeeded('medium', 21, 'classic');
    const puzzle = original.game!.puzzle;
    const edge = puzzle.solution.indexOf(1);
    const edges = original.game!.board.edges.slice();
    edges[edge] = LINE;
    original.commit({ edges });
    await original.flush();
    const reloaded = await makeStore(storage);
    expect(reloaded.game?.puzzle.seed).toBe(puzzle.seed);
    expect(reloaded.game?.board.edges[edge]).toBe(LINE);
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
    first.clock.start();
    const edge = first.puzzle.solution.indexOf(1);
    const edges = first.board.edges.slice();
    edges[edge] = LINE;
    original.commit({ edges });
    first.clock.pause();
    await original.flush();
    const reloaded = await makeStore(storage);
    await reloaded.openDaily('easy', '2026-11-29', 'classic');
    expect(reloaded.game!.board.edges[edge]).toBe(LINE);
  });

  it('counts a solved daily and shows it solved again', async () => {
    const storage = createMemoryStorage();
    const store = await makeStore(storage);
    await store.openDaily('hard', '2026-11-29', 'classic');
    store.commit(loopySolution(store.game!.puzzle));
    expect(store.dailiesDone('2026-11-29', 'classic')).toBe(1);
    expect(store.statsFor('classic', 'hard').completed).toBe(0);
    await store.flush();
    const reloaded = await makeStore(storage);
    await reloaded.openDaily('hard', '2026-11-29', 'classic');
    expect(reloaded.game!.solved).toBe(true);
  });
});
