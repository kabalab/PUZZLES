import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/common/gameKit/gameDefinition';
import { GameStore, type PuzzleSource } from '../../src/common/gameKit/gameStore';
import { generateInkPuzzle } from '../../src/inkflow/engine/generator';
import { addDrawing, defaultExtra, GALLERY_LIMIT, parseInkExtra, type InkExtra } from '../../src/inkflow/saveData';
import { inkflowDefinition, inkSolution, parseInkPuzzle, SETTING_AUTO_X } from '../../src/inkflow/gameDefinition';
import { RibbonController } from '../../src/inkflow/ui/ribbon/ribbonController';
import { portRow } from '../../src/inkflow/engine/ribbon';
import { AUTO_MARK, BLANK, INK_A, PUZZLE_FORMAT, RIBBON_SIZE, type InkBoard, type InkPuzzle } from '../../src/inkflow/engine/types';
import { boardGeometry } from '../../src/inkflow/engine/geometry';
import { withAutoMarks } from '../../src/inkflow/engine/hints';
import { DAILY_DIFFICULTIES } from '../../src/common/utils/daily';
import { createMemoryStorage } from '../../src/common/utils/storage';

const source = (): PuzzleSource<InkPuzzle> & { calls: { difficulty: Difficulty; seed: number | null; variant: string }[] } => {
  const calls: { difficulty: Difficulty; seed: number | null; variant: string }[] = [];
  return {
    calls,
    request(difficulty, seed, variant) {
      calls.push({ difficulty, seed, variant });
      return Promise.resolve(generateInkPuzzle(difficulty, seed ?? 4242, variant));
    },
  };
};

async function makeStore(storage = createMemoryStorage(), today = '2026-11-29', puzzleSource = source()) {
  const store = await GameStore.create<InkPuzzle, InkBoard>({
    definition: inkflowDefinition,
    storage,
    source: puzzleSource,
    parseExtra: parseInkExtra,
    today: () => today,
    saveDelayMs: 0,
  });
  return { store, storage, puzzleSource };
}

describe('the kit with Inkflow', () => {
  it('plays a level through to completion and counts it', async () => {
    const { store } = await makeStore();
    await store.startSeeded('easy', 11, 'one');
    const game = store.game!;
    expect(game.mode).toBe('level');
    store.commit(inkSolution(game.puzzle));
    expect(game.solved).toBe(true);
    expect(store.statsFor('one', 'easy').completed).toBe(1);
    expect(store.statsFor('one', 'easy').noHints).toBe(1);
    expect(store.viewState.completion?.level).toBe(1);
  });

  it('counts a hint against "no hints"', async () => {
    const { store } = await makeStore();
    await store.startSeeded('easy', 12, 'one');
    expect(store.useHint()).not.toBeNull();
    store.commit(inkSolution(store.game!.puzzle));
    expect(store.statsFor('one', 'easy').completed).toBe(1);
    expect(store.statsFor('one', 'easy').noHints).toBe(0);
  });

  it('undoes and redoes a stroke as one step', async () => {
    const { store } = await makeStore();
    await store.startSeeded('easy', 13, 'one');
    const puzzle = store.game!.puzzle;
    const free = puzzle.fixed.map((fixedValue, i) => (fixedValue === 0 && puzzle.clues[i]! < 0 ? i : -1)).filter((i) => i >= 0);
    const start = store.game!.board;
    store.beginStroke();
    for (const i of free.slice(0, 3)) {
      const cells = store.game!.board.cells.slice();
      cells[i] = INK_A;
      store.setBoard({ cells });
    }
    store.endStroke();
    expect(store.game!.board.cells.filter((value) => value === INK_A).length).toBe(start.cells.filter((value) => value === INK_A).length + 3);
    store.undo();
    expect(store.game!.board.cells).toEqual(start.cells);
    store.redo();
    expect(store.game!.board.cells.filter((value) => value === INK_A).length).toBe(start.cells.filter((value) => value === INK_A).length + 3);
  });

  it('saves a level in hand and restores it', async () => {
    const storage = createMemoryStorage();
    const original = await makeStore(storage);
    await original.store.startSeeded('medium', 21, 'two');
    const puzzle = original.store.game!.puzzle;
    const i = puzzle.fixed.findIndex((fixedValue, index) => fixedValue === 0 && puzzle.clues[index]! < 0);
    const cells = original.store.game!.board.cells.slice();
    cells[i] = INK_A;
    original.store.commit({ cells });
    await original.store.flush();
    const reloaded = await makeStore(storage);
    expect(reloaded.store.game?.puzzle.seed).toBe(puzzle.seed);
    expect(reloaded.store.game?.board.cells[i]).toBe(INK_A);
    expect(reloaded.store.variant).toBe('two');
    expect(reloaded.store.difficulty).toBe('medium');
  });

  it('keeps one daily per difficulty and ink, with its own board and time', async () => {
    const storage = createMemoryStorage();
    const original = await makeStore(storage);
    await original.store.openDaily('easy', '2026-11-29', 'one');
    const first = original.store.game!;
    expect(first.mode).toBe('daily');
    // the same day gives the same puzzle on another device
    const other = await makeStore(createMemoryStorage());
    await other.store.openDaily('easy', '2026-11-29', 'one');
    expect(other.store.game!.puzzle).toEqual(first.puzzle);
    // the other ink and the other difficulty are different puzzles
    await other.store.openDaily('easy', '2026-11-29', 'two');
    expect(other.store.game!.puzzle.variant).toBe('two');
    await other.store.openDaily('medium', '2026-11-29', 'one');
    expect(other.store.game!.puzzle.n).toBe(6);
    // the daily keeps its board and its time across a restart
    first.clock.start();
    const puzzle = first.puzzle;
    const i = puzzle.fixed.findIndex((fixedValue, index) => fixedValue === 0 && puzzle.clues[index]! < 0);
    const cells = first.board.cells.slice();
    cells[i] = INK_A;
    original.store.commit({ cells });
    first.clock.pause();
    await original.store.flush();
    const reloaded = await makeStore(storage);
    await reloaded.store.openDaily('easy', '2026-11-29', 'one');
    expect(reloaded.store.game!.board.cells[i]).toBe(INK_A);
    expect(reloaded.store.game!.mode).toBe('daily');
  });

  it('counts a solved daily on the hub badge key and does not touch level stats', async () => {
    const storage = createMemoryStorage();
    const { store } = await makeStore(storage);
    await store.openDaily('hard', '2026-11-29', 'one');
    store.commit(inkSolution(store.game!.puzzle));
    expect(store.dailiesDone('2026-11-29', 'one')).toBe(1);
    expect(store.statsFor('one', 'hard').completed).toBe(0);
    await store.flush();
    const saved = JSON.parse(storage.data.get('inkflow.save.v1')!);
    const keys = Object.keys(saved.dailies);
    expect(keys.length).toBe(1);
    expect(saved.dailies[keys[0]!].status).toBe('done');
    // reopening a solved daily shows it solved
    const reloaded = await makeStore(storage);
    await reloaded.store.openDaily('hard', '2026-11-29', 'one');
    expect(reloaded.store.game!.solved).toBe(true);
  });

  it('erases everything on request', async () => {
    const storage = createMemoryStorage();
    const { store } = await makeStore(storage);
    await store.startSeeded('easy', 5, 'one');
    store.commit(inkSolution(store.game!.puzzle));
    (store.data.extra as unknown as InkExtra).gallery = [];
    await store.deleteAllData();
    expect(store.game).toBeNull();
    expect(store.statsFor('one', 'easy').completed).toBe(0);
  });
});

describe('the kit: clock, streak, Auto-X and tutorial', () => {
  it('keeps the clock running on the next level while the game is on screen', async () => {
    const { store } = await makeStore();
    await store.startSeeded('easy', 31, 'one');
    store.resumeClock();
    expect(store.clockRunning).toBe(true);
    store.commit(inkSolution(store.game!.puzzle));
    expect(store.clockRunning).toBe(false);
    await store.nextLevel();
    expect(store.game!.solved).toBe(false);
    expect(store.clockRunning).toBe(true);
    // with the game screen put away, the new level waits for it
    store.pauseClock();
    store.commit(inkSolution(store.game!.puzzle));
    await store.nextLevel();
    expect(store.clockRunning).toBe(false);
  });

  it('counts a day once all its dailies are solved, and loses the streak after a missed day', async () => {
    const storage = createMemoryStorage();
    const solveSet = async (store: GameStore<InkPuzzle, InkBoard>, date: string, variant: string): Promise<void> => {
      for (const difficulty of DAILY_DIFFICULTIES) {
        await store.openDaily(difficulty, date, variant);
        store.commit(inkSolution(store.game!.puzzle));
      }
      await store.flush();
    };
    const first = await makeStore(storage, '2026-11-27');
    expect(first.store.dailyTotal()).toBe(8);
    await first.store.openDaily('easy', '2026-11-27', 'one');
    first.store.commit(inkSolution(first.store.game!.puzzle));
    expect(first.store.streak()).toBe(0);
    // one ink's four are not a whole day: the two-ink four are part of it too
    await solveSet(first.store, '2026-11-27', 'one');
    expect(first.store.dailiesDoneAll('2026-11-27')).toBe(4);
    expect(first.store.streak()).toBe(0);
    await solveSet(first.store, '2026-11-27', 'two');
    expect(first.store.dailiesDoneAll('2026-11-27')).toBe(8);
    expect(first.store.streak()).toBe(1);
    // the next day the streak is still alive before any puzzle is solved, and grows with a full day
    const second = await makeStore(storage, '2026-11-28');
    expect(second.store.streak()).toBe(1);
    await solveSet(second.store, '2026-11-28', 'two');
    expect(second.store.streak()).toBe(1);
    await solveSet(second.store, '2026-11-28', 'one');
    expect(second.store.streak()).toBe(2);
    await second.store.flush();
    // a day with nothing solved ends it; the best is kept
    const later = await makeStore(storage, '2026-11-30');
    expect(later.store.streak()).toBe(0);
    expect(later.store.bestStreak()).toBe(2);
  });

  it('redraws Auto-X after every change, without adding steps to undo', async () => {
    const { store } = await makeStore();
    await store.startSeeded('easy', 41, 'one');
    const puzzle = store.game!.puzzle;
    store.setSetting(SETTING_AUTO_X, true);
    expect(store.game!.board).toEqual(withAutoMarks(puzzle, inkflowDefinition.newBoard(puzzle), true));
    // ink the answer around the first number: it is finished, so its other cells are crossed out
    const clue = puzzle.clues.findIndex((code) => code > 0);
    const ring = (boardGeometry(puzzle.n).ring[clue] as number[]).filter((cell) => cell >= 0);
    const cells = store.game!.board.cells.slice();
    for (const cell of ring) if (puzzle.solution[cell] !== 0 && puzzle.fixed[cell] === 0) cells[cell] = INK_A;
    store.commit({ cells });
    const board = store.game!.board;
    expect(board).toEqual(withAutoMarks(puzzle, { cells }, true));
    for (const cell of ring) if (puzzle.solution[cell] === 0 && puzzle.clues[cell]! < 0 && puzzle.fixed[cell] === 0) expect(board.cells[cell]).toBe(AUTO_MARK);
    // one undo takes back the ink, and the crosses that came with it
    store.undo();
    expect(store.game!.board).toEqual(withAutoMarks(puzzle, inkflowDefinition.newBoard(puzzle), true));
    // switching it off clears every automatic cross
    store.redo();
    store.setSetting(SETTING_AUTO_X, false);
    expect(store.game!.board.cells.includes(AUTO_MARK)).toBe(false);
  });

  it('remembers that the tutorial has been seen', async () => {
    const storage = createMemoryStorage();
    const first = await makeStore(storage);
    expect(first.store.data.tutorialSeen).toBe(false);
    first.store.markTutorialSeen();
    await first.store.flush();
    const again = await makeStore(storage);
    expect(again.store.data.tutorialSeen).toBe(true);
  });
});

describe('Inkflow extra data', () => {
  it('starts empty and survives garbage', () => {
    expect(parseInkExtra(undefined)).toEqual(defaultExtra());
    expect(parseInkExtra('no')).toEqual(defaultExtra());
    expect(parseInkExtra({ ribbons: 5, gallery: 'x', ribbonStats: [] })).toEqual(defaultExtra());
  });

  it('round-trips a ribbon and drops one with an unsolved board before the current one', () => {
    const extra = defaultExtra();
    const cells = new Array<number>(36).fill(0);
    extra.ribbons.one = {
      v: PUZZLE_FORMAT,
      seed: 99,
      difficulty: 'hard',
      current: 2,
      startedAt: 5,
      boards: {
        '0': { cells, solved: true, usedHelp: false, elapsedMs: 10 },
        '1': { cells, solved: true, usedHelp: true, elapsedMs: 20 },
        '2': { cells, solved: false, usedHelp: false, elapsedMs: 3 },
      },
    };
    const back = parseInkExtra(JSON.parse(JSON.stringify(extra)));
    expect(back.ribbons.one).toEqual(extra.ribbons.one);
    const broken = JSON.parse(JSON.stringify(extra));
    broken.ribbons.one.boards['1'].solved = false;
    expect(parseInkExtra(broken).ribbons.one).toBeUndefined();
    // a ribbon of the old puzzle format cannot be rebuilt from its seed any more
    const old = JSON.parse(JSON.stringify(extra));
    delete old.ribbons.one.v;
    expect(parseInkExtra(old).ribbons.one).toBeUndefined();
  });

  it('keeps the gallery to its limit, newest first', () => {
    const extra = defaultExtra();
    for (let drawingIndex = 0; drawingIndex < GALLERY_LIMIT + 5; drawingIndex++) {
      addDrawing(extra, { n: 4, inks: 1, cells: new Array<number>(16).fill(0), difficulty: 'easy', kind: 'level', elapsedMs: drawingIndex, at: drawingIndex });
    }
    expect(extra.gallery.length).toBe(GALLERY_LIMIT);
    expect(extra.gallery[0]!.elapsedMs).toBe(GALLERY_LIMIT + 4);
    const back = parseInkExtra(JSON.parse(JSON.stringify(extra)));
    expect(back.gallery.length).toBe(GALLERY_LIMIT);
    expect(back.nextDrawingId).toBeGreaterThan(Math.max(...back.gallery.map((drawing) => drawing.id)));
  });
});

describe('the ribbon', () => {
  const setup = async () => {
    const storage = createMemoryStorage();
    const puzzleSource = source();
    const { store } = await makeStore(storage, '2026-11-29', puzzleSource);
    const controller = new RibbonController(store, puzzleSource);
    return { storage, puzzleSource, store, controller };
  };

  it('starts at board one and builds a board for its seed', async () => {
    const { controller, puzzleSource } = await setup();
    controller.start('one', 'easy');
    await controller.open('one');
    const session = controller.active('one')!;
    expect(session.puzzle.n).toBe(RIBBON_SIZE);
    expect(puzzleSource.calls[0]!.variant).toBe('one#0');
    expect(puzzleSource.calls[0]!.seed).toBe(controller.save('one')!.seed);
  });

  it('moves to the next board when one is solved and records it', async () => {
    const { controller, store } = await setup();
    controller.start('two', 'medium');
    await controller.open('two');
    controller.host('two').commit(inkSolution(controller.active('two')!.puzzle));
    const ribbon = controller.save('two')!;
    expect(ribbon.current).toBe(1);
    expect(ribbon.boards['0']!.solved).toBe(true);
    expect(controller.isSolved('two', 0)).toBe(true);
    expect(controller.isSolved('two', 1)).toBe(false);
    const extra = store.data.extra as unknown as InkExtra;
    expect(extra.ribbonStats.two.boards).toBe(1);
    expect(extra.gallery.length).toBe(1);
    expect(extra.gallery[0]!.kind).toBe('ribbon');
    await controller.open('two');
    expect(controller.active('two')!.puzzle.variant).toBe('two');
  });

  it('links the bottom of one board to the top of the next', async () => {
    const { controller } = await setup();
    controller.start('one', 'easy');
    const ribbon = controller.save('one')!;
    const firstBoard = await controller.puzzle('one', 0);
    const secondBoard = await controller.puzzle('one', 1);
    const size = RIBBON_SIZE;
    const port = portRow(ribbon.seed, 0, 1, size);
    for (let col = 0; col < size; col++) {
      expect(firstBoard.solution[(size - 1) * size + col]).toBe(port[col]);
      expect(secondBoard.solution[col]).toBe(port[col]);
    }
  });

  it('saves the whole ribbon and rebuilds it from the save', async () => {
    const { controller, store, storage, puzzleSource } = await setup();
    controller.start('one', 'easy');
    for (let boardIndex = 0; boardIndex < 3; boardIndex++) {
      await controller.open('one');
      controller.host('one').commit(inkSolution(controller.active('one')!.puzzle));
    }
    await controller.open('one');
    // some play on the fourth board
    const session = controller.active('one')!;
    const i = session.puzzle.fixed.findIndex((fixedValue, index) => fixedValue === 0 && session.puzzle.clues[index]! < 0);
    const cells = session.board.cells.slice();
    cells[i] = INK_A;
    controller.host('one').commit({ cells });
    session.clock.start();
    session.clock.reset(4000);
    controller.checkpoint('one');
    await store.flush();

    const again = await makeStore(storage, '2026-11-29', puzzleSource);
    const reloadedController = new RibbonController(again.store, puzzleSource);
    expect(reloadedController.solvedCount('one')).toBe(3);
    await reloadedController.open('one');
    const reloadedSession = reloadedController.active('one')!;
    expect(reloadedSession.board.cells[i]).toBe(INK_A);
    // every earlier board can be rebuilt from the seed
    for (let boardIndex = 0; boardIndex < 3; boardIndex++) {
      const puzzle = await reloadedController.puzzle('one', boardIndex);
      const saved = reloadedController.boardCells('one', boardIndex)!;
      expect(parseInkPuzzle(puzzle)).not.toBeNull();
      expect(saved.length).toBe(36);
      expect(saved.every((value, j) => (puzzle.solution[j] === 0 ? value !== INK_A : value === INK_A))).toBe(true);
    }
    expect(BLANK).toBe(0);
  });

  it('keeps ribbons of the two inks apart and can discard one', async () => {
    const { controller } = await setup();
    controller.start('one', 'easy');
    controller.start('two', 'hard');
    expect(controller.save('one')!.difficulty).toBe('easy');
    expect(controller.save('two')!.difficulty).toBe('hard');
    controller.discard('one');
    expect(controller.has('one')).toBe(false);
    expect(controller.has('two')).toBe(true);
  });

  it('counts a hint on a ribbon board', async () => {
    const { controller } = await setup();
    controller.start('one', 'easy');
    await controller.open('one');
    controller.hint('one');
    expect(controller.active('one')!.usedHelp).toBe(true);
    expect(controller.active('one')!.hint).not.toBeNull();
    controller.host('one').commit(inkSolution(controller.active('one')!.puzzle));
    expect(controller.save('one')!.boards['0']!.usedHelp).toBe(true);
  });
});
