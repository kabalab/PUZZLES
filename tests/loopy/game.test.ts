import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Difficulty } from '../../src/kit/def';
import { KitStore, type PuzzleSource } from '../../src/kit/store';
import { generateLoopyPuzzle } from '../../src/games/loopy/engine/generator';
import { geometry } from '../../src/games/loopy/engine/geometry';
import { grade } from '../../src/games/loopy/engine/grader';
import { assistCrosses, loopyHint, loopyReveal } from '../../src/games/loopy/engine/hints';
import { solvePuzzle } from '../../src/games/loopy/engine/solver';
import { BLANK, CROSS, LINE, SIZES, edgeCount, type LoopyBoard, type LoopyPuzzle } from '../../src/games/loopy/engine/types';
import { findConflicts, findWrong, isSolved } from '../../src/games/loopy/engine/validate';
import { loopyDef, loopySolution, newLoopyBoard, nextMark, parseLoopyBoard, parseLoopyPuzzle, withAssist } from '../../src/games/loopy/game';
import { memoryStorage } from '../../src/shared/storage';

const SEEDS = [3, 1001, 77777];

describe('Loopy River generation', () => {
  for (const d of DIFFICULTIES) {
    it(`makes valid, unique ${d} puzzles of the right size and difficulty`, () => {
      for (const seed of SEEDS) {
        const p = generateLoopyPuzzle(d, seed);
        expect(p.n).toBe(SIZES[d]);
        expect(p.difficulty).toBe(d);
        expect(p.solution.length).toBe(edgeCount(p.n));
        expect(parseLoopyPuzzle(JSON.parse(JSON.stringify(p)))).toEqual(p);
        const r = solvePuzzle(p, 2, 200_000);
        expect(r.gaveUp).toBe(false);
        expect(r.solutions.length).toBe(1);
        expect(r.solutions[0]).toEqual(p.solution);
        const g = grade(p, 3);
        expect(g.solved).toBe(true);
        if (d === 'easy') expect(g.stage).toBe(0);
        else expect(g.stage).toBeGreaterThanOrEqual(1);
        // walls never stand next to blocked cells; some walls exist
        const geo = geometry(p.n);
        for (let e = 0; e < geo.edges; e++) if (p.walls[e]) expect(p.blocked[geo.a[e]!] === 0 && p.blocked[geo.b[e]!] === 0).toBe(true);
        expect(p.walls.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(p.n);
        // the loop covers every open cell exactly twice over its edges
        const degree = new Array<number>(geo.cells).fill(0);
        p.solution.forEach((v, e) => {
          if (v === 1) {
            degree[geo.a[e]!]!++;
            degree[geo.b[e]!]!++;
          }
        });
        degree.forEach((dg, i) => expect(dg).toBe(p.blocked[i] ? 0 : 2));
      }
    }, 60_000);
  }

  it('is deterministic: the same seed gives the same puzzle, another seed another puzzle', () => {
    const a = generateLoopyPuzzle('medium', 424242);
    const b = generateLoopyPuzzle('medium', 424242);
    const c = generateLoopyPuzzle('medium', 424243);
    expect(b).toEqual(a);
    expect(c.solution).not.toEqual(a.solution);
  });

  it('rejects damaged puzzles and boards', () => {
    const p = generateLoopyPuzzle('easy', 9);
    expect(parseLoopyPuzzle(null)).toBeNull();
    expect(parseLoopyPuzzle({ ...p, v: 2 })).toBeNull();
    expect(parseLoopyPuzzle({ ...p, variant: 'x' })).toBeNull();
    expect(parseLoopyPuzzle({ ...p, walls: p.walls.slice(1) })).toBeNull();
    const broken = p.solution.slice();
    broken[broken.indexOf(1)] = 0;
    expect(parseLoopyPuzzle({ ...p, solution: broken })).toBeNull();
    expect(parseLoopyBoard(p, { edges: [1, 2] })).toBeNull();
    // marks on edges the loop can never use are dropped
    const wall = p.walls.findIndex((w) => w === 1);
    const edges = new Array<number>(edgeCount(p.n)).fill(BLANK);
    edges[wall] = LINE;
    expect(parseLoopyBoard(p, { edges })!.edges[wall]).toBe(BLANK);
  });
});

describe('Loopy River board rules', () => {
  const p = generateLoopyPuzzle('easy', 5);

  it('starts empty and knows when it is solved', () => {
    const b = newLoopyBoard(p);
    expect(b.edges.every((v) => v === BLANK)).toBe(true);
    expect(isSolved(p, b)).toBe(false);
    expect(isSolved(p, loopySolution(p))).toBe(true);
    expect(loopyDef.hasProgress(p, b)).toBe(false);
    // crosses on the empty edges do not stop it being solved
    const crossed = loopySolution(p);
    const edges = crossed.edges.map((v, e) => (v === BLANK && p.walls[e] === 0 ? CROSS : v));
    expect(isSolved(p, { edges })).toBe(true);
  });

  it('cycles blank, cross, blank', () => {
    expect(nextMark(BLANK)).toBe(CROSS);
    expect(nextMark(CROSS)).toBe(BLANK);
  });

  it('flags three lines at a cell, a small closed loop, and a wrong mark', () => {
    const g = geometry(p.n);
    const open = Array.from({ length: g.cells }, (_, i) => i).filter((i) => !p.blocked[i]);
    // a cell with three open sides, all drawn
    const hub = open.find((i) => (g.around[i] as number[]).filter((e) => !p.walls[e] && !p.blocked[g.a[e]!] && !p.blocked[g.b[e]!]).length >= 3)!;
    const edges = new Array<number>(g.edges).fill(BLANK);
    const usable = (g.around[hub] as number[]).filter((e) => !p.walls[e] && !p.blocked[g.a[e]!] && !p.blocked[g.b[e]!]);
    for (const e of usable.slice(0, 3)) edges[e] = LINE;
    expect(findConflicts(p, { edges })).toContain(hub);
    // a wrong line and a wrong cross
    const sol = loopySolution(p).edges;
    const off = sol.findIndex((v, e) => v === BLANK && p.walls[e] === 0 && !p.blocked[g.a[e]!] && !p.blocked[g.b[e]!]);
    const bad = sol.slice();
    bad[off] = LINE;
    expect(findWrong(p, { edges: bad })).toEqual([p.n * p.n + off]);
    const on = sol.indexOf(LINE);
    const bad2 = sol.slice();
    bad2[on] = CROSS;
    expect(findWrong(p, { edges: bad2 })).toEqual([p.n * p.n + on]);
  });
});

/** Solve a puzzle with nothing but hints, checking each against the solution. */
function solveByHints(p: LoopyPuzzle): number {
  let board: LoopyBoard = newLoopyBoard(p);
  const base = p.n * p.n;
  for (let steps = 0; steps < edgeCount(p.n) * 2; steps++) {
    if (isSolved(p, board)) return steps;
    const hint = loopyHint(p, board);
    expect(hint, 'a hint exists while unsolved').not.toBeNull();
    expect(hint!.tone).toBe('info');
    expect(hint!.targets.length).toBe(1);
    expect(hint!.text.length).toBeGreaterThan(20);
    const a = hint!.answer!;
    expect(a, 'every information hint settles its edge').toBeDefined();
    const e = a.cell - base;
    expect(e).toBeGreaterThanOrEqual(0);
    expect(a.value === 'ink' ? 1 : 0).toBe(p.solution[e]);
    expect(board.edges[e]).toBe(BLANK);
    const edges = board.edges.slice();
    edges[e] = a.value === 'ink' ? LINE : CROSS;
    board = { edges };
  }
  throw new Error('hints did not finish the puzzle');
}

describe('Loopy River hints', () => {
  for (const d of DIFFICULTIES) {
    it(`solve a ${d} puzzle on their own, every one agreeing with the solution`, () => {
      for (const seed of [11, 12]) solveByHints(generateLoopyPuzzle(d, seed));
    }, 120_000);
  }

  it('warn about a wrong mark before anything else, and reveal fixes it first', () => {
    const p = generateLoopyPuzzle('medium', 31);
    const g = geometry(p.n);
    const sol = loopySolution(p).edges;
    const off = sol.findIndex((v, e) => v === BLANK && p.walls[e] === 0 && !p.blocked[g.a[e]!] && !p.blocked[g.b[e]!]);
    const edges = new Array<number>(g.edges).fill(BLANK);
    edges[off] = LINE;
    const hint = loopyHint(p, { edges })!;
    expect(hint.tone).toBe('warn');
    expect(hint.targets).toContain(p.n * p.n + off);
    const r = loopyReveal(p, { edges })!;
    expect(r.cells).toEqual([p.n * p.n + off]);
    expect(r.board.edges[off]).toBe(CROSS);
  });

  it('reveal always sets one correct edge on a blank board', () => {
    const p = generateLoopyPuzzle('hard', 8);
    const r = loopyReveal(p, newLoopyBoard(p))!;
    expect(r.cells.length).toBe(1);
    const e = r.cells[0]! - p.n * p.n;
    expect(r.board.edges[e]).toBe(p.solution[e] === 1 ? LINE : CROSS);
  });

  it('give nothing on a solved board', () => {
    const p = generateLoopyPuzzle('easy', 2);
    expect(loopyHint(p, loopySolution(p))).toBeNull();
    expect(loopyReveal(p, loopySolution(p))).toBeNull();
  });
});

describe('Loopy River assist', () => {
  it('crosses the other sides of a finished cell and nothing else', () => {
    for (let seed = 1; seed < 30; seed++) {
      const p = generateLoopyPuzzle('medium', seed);
      const g = geometry(p.n);
      // draw the loop edges around one cell that has an unused open side
      const cell = Array.from({ length: g.cells }, (_, i) => i).find((i) => !p.blocked[i] && (g.around[i] as number[]).some((e) => !p.walls[e] && !p.solution[e] && !p.blocked[g.a[e]!] && !p.blocked[g.b[e]!]));
      if (cell === undefined) continue;
      const edges = new Array<number>(g.edges).fill(BLANK);
      for (const e of g.around[cell] as number[]) if (p.solution[e] === 1) edges[e] = LINE;
      const board = { edges };
      const fill = assistCrosses(p, board);
      expect(fill.length).toBeGreaterThan(0);
      for (const e of fill) {
        expect(p.solution[e]).toBe(0);
        expect(board.edges[e]).toBe(BLANK);
      }
      const after = withAssist(p, board);
      expect(after).not.toBe(board);
      expect(findWrong(p, after)).toEqual([]);
      return;
    }
    throw new Error('no assist case found');
  });
});

describe('the kit with Loopy River', () => {
  const source = (): PuzzleSource<LoopyPuzzle> => ({
    request: (difficulty: Difficulty, seed: number | null, variant: string) => Promise.resolve(generateLoopyPuzzle(difficulty, seed ?? 4242, variant)),
  });
  async function makeStore(kv = memoryStorage(), today = '2026-11-29') {
    return KitStore.create<LoopyPuzzle, LoopyBoard>({ def: loopyDef, kv, source: source(), today: () => today, saveDelayMs: 0 });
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
    const sol = store.game!.puzzle.solution;
    const lines = sol.map((v, e) => (v === 1 ? e : -1)).filter((e) => e >= 0).slice(0, 3);
    store.beginStroke();
    for (const e of lines) {
      const edges = store.game!.board.edges.slice();
      edges[e] = LINE;
      store.setBoard({ edges });
    }
    store.endStroke();
    expect(store.game!.board.edges.filter((v) => v === LINE).length).toBe(3);
    store.undo();
    expect(store.game!.board.edges.filter((v) => v === LINE).length).toBe(0);
    store.redo();
    expect(store.game!.board.edges.filter((v) => v === LINE).length).toBe(3);
  });

  it('saves a level in hand and restores it', async () => {
    const kv = memoryStorage();
    const a = await makeStore(kv);
    await a.startSeeded('medium', 21, 'classic');
    const p = a.game!.puzzle;
    const e = p.solution.indexOf(1);
    const edges = a.game!.board.edges.slice();
    edges[e] = LINE;
    a.commit({ edges });
    await a.flush();
    const b = await makeStore(kv);
    expect(b.game?.puzzle.seed).toBe(p.seed);
    expect(b.game?.board.edges[e]).toBe(LINE);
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
    first.clock.start();
    const e = first.puzzle.solution.indexOf(1);
    const edges = first.board.edges.slice();
    edges[e] = LINE;
    a.commit({ edges });
    first.clock.pause();
    await a.flush();
    const b = await makeStore(kv);
    await b.openDaily('easy', '2026-11-29', 'classic');
    expect(b.game!.board.edges[e]).toBe(LINE);
  });

  it('counts a solved daily and shows it solved again', async () => {
    const kv = memoryStorage();
    const store = await makeStore(kv);
    await store.openDaily('hard', '2026-11-29', 'classic');
    store.commit(loopySolution(store.game!.puzzle));
    expect(store.dailiesDone('2026-11-29', 'classic')).toBe(1);
    expect(store.statsFor('classic', 'hard').completed).toBe(0);
    await store.flush();
    const b = await makeStore(kv);
    await b.openDaily('hard', '2026-11-29', 'classic');
    expect(b.game!.solved).toBe(true);
  });
});
