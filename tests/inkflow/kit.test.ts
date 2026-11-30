import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/kit/def';
import { KitStore, type PuzzleSource } from '../../src/kit/store';
import { generateInkPuzzle } from '../../src/games/inkflow/engine/generator';
import { addDrawing, defaultExtra, GALLERY_LIMIT, parseInkExtra, type InkExtra } from '../../src/games/inkflow/extra';
import { inkflowDef, inkSolution, parseInkPuzzle } from '../../src/games/inkflow/game';
import { RibbonController } from '../../src/games/inkflow/ribbon/controller';
import { portRow } from '../../src/games/inkflow/engine/ribbon';
import { BLANK, INK_A, RIBBON_SIZE, type InkBoard, type InkPuzzle } from '../../src/games/inkflow/engine/types';
import { memoryStorage } from '../../src/shared/storage';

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

async function makeStore(kv = memoryStorage(), today = '2026-11-29', src = source()) {
  const store = await KitStore.create<InkPuzzle, InkBoard>({
    def: inkflowDef,
    kv,
    source: src,
    parseExtra: parseInkExtra,
    today: () => today,
    saveDelayMs: 0,
  });
  return { store, kv, src };
}

describe('the kit with Inkflow', () => {
  it('plays a level through to completion and counts it', async () => {
    const { store } = await makeStore();
    await store.startSeeded('easy', 11, 'one');
    const g = store.game!;
    expect(g.mode).toBe('level');
    store.commit(inkSolution(g.puzzle));
    expect(g.solved).toBe(true);
    expect(store.statsFor('one', 'easy').completed).toBe(1);
    expect(store.statsFor('one', 'easy').noHints).toBe(1);
    expect(store.view.completion?.level).toBe(1);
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
    const p = store.game!.puzzle;
    const free = p.fixed.map((f, i) => (f === 0 && p.clues[i]! < 0 ? i : -1)).filter((i) => i >= 0);
    const start = store.game!.board;
    store.beginStroke();
    for (const i of free.slice(0, 3)) {
      const cells = store.game!.board.cells.slice();
      cells[i] = INK_A;
      store.setBoard({ cells });
    }
    store.endStroke();
    expect(store.game!.board.cells.filter((v) => v === INK_A).length).toBe(start.cells.filter((v) => v === INK_A).length + 3);
    store.undo();
    expect(store.game!.board.cells).toEqual(start.cells);
    store.redo();
    expect(store.game!.board.cells.filter((v) => v === INK_A).length).toBe(start.cells.filter((v) => v === INK_A).length + 3);
  });

  it('saves a level in hand and restores it', async () => {
    const kv = memoryStorage();
    const a = await makeStore(kv);
    await a.store.startSeeded('medium', 21, 'two');
    const p = a.store.game!.puzzle;
    const i = p.fixed.findIndex((f, k) => f === 0 && p.clues[k]! < 0);
    const cells = a.store.game!.board.cells.slice();
    cells[i] = INK_A;
    a.store.commit({ cells });
    await a.store.flush();
    const b = await makeStore(kv);
    expect(b.store.game?.puzzle.seed).toBe(p.seed);
    expect(b.store.game?.board.cells[i]).toBe(INK_A);
    expect(b.store.variant).toBe('two');
    expect(b.store.difficulty).toBe('medium');
  });

  it('keeps one daily per difficulty and ink, with its own board and time', async () => {
    const kv = memoryStorage();
    const a = await makeStore(kv);
    await a.store.openDaily('easy', '2026-11-29', 'one');
    const first = a.store.game!;
    expect(first.mode).toBe('daily');
    // the same day gives the same puzzle on another device
    const other = await makeStore(memoryStorage());
    await other.store.openDaily('easy', '2026-11-29', 'one');
    expect(other.store.game!.puzzle).toEqual(first.puzzle);
    // the other ink and the other difficulty are different puzzles
    await other.store.openDaily('easy', '2026-11-29', 'two');
    expect(other.store.game!.puzzle.variant).toBe('two');
    await other.store.openDaily('medium', '2026-11-29', 'one');
    expect(other.store.game!.puzzle.n).toBe(6);
    // the daily keeps its board and its time across a restart
    first.clock.start();
    const p = first.puzzle;
    const i = p.fixed.findIndex((f, k) => f === 0 && p.clues[k]! < 0);
    const cells = first.board.cells.slice();
    cells[i] = INK_A;
    a.store.commit({ cells });
    first.clock.pause();
    await a.store.flush();
    const b = await makeStore(kv);
    await b.store.openDaily('easy', '2026-11-29', 'one');
    expect(b.store.game!.board.cells[i]).toBe(INK_A);
    expect(b.store.game!.mode).toBe('daily');
  });

  it('counts a solved daily on the hub badge key and does not touch level stats', async () => {
    const kv = memoryStorage();
    const { store } = await makeStore(kv);
    await store.openDaily('hard', '2026-11-29', 'one');
    store.commit(inkSolution(store.game!.puzzle));
    expect(store.dailiesDone('2026-11-29', 'one')).toBe(1);
    expect(store.statsFor('one', 'hard').completed).toBe(0);
    await store.flush();
    const doc = JSON.parse(kv.data.get('inkflow.save.v1')!);
    const keys = Object.keys(doc.dailies);
    expect(keys.length).toBe(1);
    expect(doc.dailies[keys[0]!].status).toBe('done');
    // reopening a solved daily shows it solved
    const b = await makeStore(kv);
    await b.store.openDaily('hard', '2026-11-29', 'one');
    expect(b.store.game!.solved).toBe(true);
  });

  it('erases everything on request', async () => {
    const kv = memoryStorage();
    const { store } = await makeStore(kv);
    await store.startSeeded('easy', 5, 'one');
    store.commit(inkSolution(store.game!.puzzle));
    (store.data.extra as unknown as InkExtra).gallery = [];
    await store.deleteAllData();
    expect(store.game).toBeNull();
    expect(store.statsFor('one', 'easy').completed).toBe(0);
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
  });

  it('keeps the gallery to its limit, newest first', () => {
    const extra = defaultExtra();
    for (let k = 0; k < GALLERY_LIMIT + 5; k++) {
      addDrawing(extra, { n: 4, inks: 1, cells: new Array<number>(16).fill(0), difficulty: 'easy', kind: 'level', elapsedMs: k, at: k });
    }
    expect(extra.gallery.length).toBe(GALLERY_LIMIT);
    expect(extra.gallery[0]!.elapsedMs).toBe(GALLERY_LIMIT + 4);
    const back = parseInkExtra(JSON.parse(JSON.stringify(extra)));
    expect(back.gallery.length).toBe(GALLERY_LIMIT);
    expect(back.nextDrawingId).toBeGreaterThan(Math.max(...back.gallery.map((d) => d.id)));
  });
});

describe('the ribbon', () => {
  const setup = async () => {
    const kv = memoryStorage();
    const src = source();
    const { store } = await makeStore(kv, '2026-11-29', src);
    const controller = new RibbonController(store, src);
    return { kv, src, store, controller };
  };

  it('starts at board one and builds a board for its seed', async () => {
    const { controller, src } = await setup();
    controller.start('one', 'easy');
    await controller.open('one');
    const s = controller.active('one')!;
    expect(s.puzzle.n).toBe(RIBBON_SIZE);
    expect(src.calls[0]!.variant).toBe('one#0');
    expect(src.calls[0]!.seed).toBe(controller.save('one')!.seed);
  });

  it('moves to the next board when one is solved and records it', async () => {
    const { controller, store } = await setup();
    controller.start('two', 'medium');
    await controller.open('two');
    controller.host('two').commit(inkSolution(controller.active('two')!.puzzle));
    const r = controller.save('two')!;
    expect(r.current).toBe(1);
    expect(r.boards['0']!.solved).toBe(true);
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
    const r = controller.save('one')!;
    const a = await controller.puzzle('one', 0);
    const b = await controller.puzzle('one', 1);
    const n = RIBBON_SIZE;
    const port = portRow(r.seed, 0, 1, n);
    for (let c = 0; c < n; c++) {
      expect(a.solution[(n - 1) * n + c]).toBe(port[c]);
      expect(b.solution[c]).toBe(port[c]);
    }
  });

  it('saves the whole ribbon and rebuilds it from the save', async () => {
    const { controller, store, kv, src } = await setup();
    controller.start('one', 'easy');
    for (let k = 0; k < 3; k++) {
      await controller.open('one');
      controller.host('one').commit(inkSolution(controller.active('one')!.puzzle));
    }
    await controller.open('one');
    // some play on the fourth board
    const s = controller.active('one')!;
    const i = s.puzzle.fixed.findIndex((f, k) => f === 0 && s.puzzle.clues[k]! < 0);
    const cells = s.board.cells.slice();
    cells[i] = INK_A;
    controller.host('one').commit({ cells });
    s.clock.start();
    s.clock.reset(4000);
    controller.checkpoint('one');
    await store.flush();

    const again = await makeStore(kv, '2026-11-29', src);
    const c2 = new RibbonController(again.store, src);
    expect(c2.solvedCount('one')).toBe(3);
    await c2.open('one');
    const s2 = c2.active('one')!;
    expect(s2.board.cells[i]).toBe(INK_A);
    // every earlier board can be rebuilt from the seed
    for (let k = 0; k < 3; k++) {
      const p = await c2.puzzle('one', k);
      const saved = c2.boardCells('one', k)!;
      expect(parseInkPuzzle(p)).not.toBeNull();
      expect(saved.length).toBe(36);
      expect(saved.every((v, j) => (p.solution[j] === 0 ? v !== INK_A : v === INK_A))).toBe(true);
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
