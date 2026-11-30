import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/shared/rng';
import {
  Geometry,
  LADDER,
  LEVEL,
  LogicState,
  applyDeduction,
  findBasic,
  findSets,
  findSingles,
  nextDeduction,
} from '../../src/games/kings/engine/logic';
import { runLadder, tierOf } from '../../src/games/kings/engine/grader';
import { bruteForceSolutions } from './helpers/bruteforce';
import { randomSeededLayout } from './helpers/layouts';

const rowOf = (n: number, cell: number): number => Math.floor(cell / n);
const colOf = (n: number, cell: number): number => cell % n;

describe('LogicState', () => {
  const layout = [
    0, 0, 0, 0, 0, //
    0, 0, 1, 1, 1, //
    2, 1, 0, 1, 1, //
    2, 2, 0, 3, 4, //
    2, 2, 0, 3, 4,
  ];
  const n = 5;
  const g = new Geometry(n, layout);

  it('placing a king closes its row, column, region and all eight neighbours', () => {
    const s = LogicState.empty(g);
    const king = 2 * n + 2; // (2,2), region 0
    expect(s.place(king)).toBe(true);
    for (let cell = 0; cell < n * n; cell++) {
      const sameRow = rowOf(n, cell) === 2;
      const sameCol = colOf(n, cell) === 2;
      const sameRegion = layout[cell] === layout[king];
      const touches = Math.abs(rowOf(n, cell) - 2) <= 1 && Math.abs(colOf(n, cell) - 2) <= 1;
      const shouldBeClosed = sameRow || sameCol || sameRegion || touches;
      expect(s.open[cell] === 0, `cell ${cell}`).toBe(shouldBeClosed);
    }
    // the three units of the king are now satisfied
    expect(s.needy(2)).toBe(false);
    expect(s.needy(n + 2)).toBe(false);
    expect(s.needy(2 * n + 0)).toBe(false);
  });

  it('keeps per-unit open counts consistent with the open cells', () => {
    const s = LogicState.empty(g);
    s.place(0);
    s.closeCell(24);
    s.closeCell(24); // idempotent
    for (let u = 0; u < 3 * n; u++) {
      const actual = (g.unitCells[u] as number[]).filter((c) => s.open[c]).length;
      expect(s.openCount[u], `unit ${u}`).toBe(actual);
    }
  });

  it('fromKings rejects illegal placements', () => {
    expect(LogicState.fromKings(g, [0, 6])).toBeNull(); // touching
    expect(LogicState.fromKings(g, [0, 10])).toBeNull(); // same column
    expect(LogicState.fromKings(g, [0, 13])).not.toBeNull();
  });
});

describe('individual techniques on hand-built positions', () => {
  it('single: a region reduced to one open cell forces a king', () => {
    const layout = [0, 0, 1, 1, 1, 0, 2, 2, 1, 3, 4, 2, 2, 3, 3, 4, 4, 2, 3, 3, 4, 4, 4, 3, 3];
    const n = 5;
    const g = new Geometry(n, layout);
    const s = LogicState.empty(g);
    // close every cell of region 0 except cell 0
    for (const c of g.unitCells[2 * n] as number[]) if (c !== 0) s.closeCell(c);
    const found = findSingles(s);
    expect(found.some((d) => d.tech === 'single' && d.place === 0)).toBe(true);
  });

  it('regionInLine: a region inside one row clears the rest of that row', () => {
    const n = 5;
    const layout = [
      0, 0, 1, 1, 1, //
      2, 2, 2, 1, 4, //
      2, 3, 3, 4, 4, //
      2, 3, 3, 4, 4, //
      2, 3, 4, 4, 4,
    ];
    const g = new Geometry(n, layout);
    const s = LogicState.empty(g);
    const d = findBasic(s).find((x) => x.tech === 'regionInLine');
    expect(d).toBeDefined();
    expect(d?.unit).toEqual({ kind: 'region', index: 0 });
    expect(d?.host).toEqual({ kind: 'row', index: 0 });
    expect(d?.eliminate.slice().sort((a, b) => a - b)).toEqual([2, 3, 4]);
  });

  it('lineInRegion: a row whose cells are one region clears that region elsewhere', () => {
    const n = 5;
    const layout = [
      0, 0, 0, 0, 0, //
      0, 1, 1, 2, 2, //
      0, 1, 3, 3, 2, //
      4, 4, 3, 3, 2, //
      4, 4, 4, 3, 2,
    ];
    const g = new Geometry(n, layout);
    const s = LogicState.empty(g);
    const d = findBasic(s).find((x) => x.tech === 'lineInRegion' && x.unit?.kind === 'row' && x.unit.index === 0);
    expect(d).toBeDefined();
    expect(d?.host).toEqual({ kind: 'region', index: 0 });
    expect(d?.eliminate.slice().sort((a, b) => a - b)).toEqual([5, 10]);
  });

  it('blockAll: a cell that touches every open cell of a unit cannot hold a king', () => {
    const n = 5;
    const layout = [
      0, 0, 0, 0, 0, //
      0, 0, 1, 1, 1, //
      2, 1, 0, 1, 1, //
      2, 2, 0, 3, 4, //
      2, 2, 0, 3, 4,
    ];
    const g = new Geometry(n, layout);
    const s = LogicState.empty(g);
    for (const c of g.unitCells[2 * n] as number[]) if (c !== 6 && c !== 12) s.closeCell(c); // keep (1,1) and (2,2)
    const found = findBasic(s).filter((d) => d.tech === 'blockAll' && d.unit?.kind === 'region' && d.unit.index === 0);
    expect(found.length).toBe(1);
    const elim = found[0]?.eliminate ?? [];
    expect(elim).toContain(7); // (1,2) touches both
    expect(elim).toContain(11); // (2,1) touches both
    for (const x of elim) {
      expect(g.isPeer(x, 6) && g.isPeer(x, 12)).toBe(true);
      expect(layout[x]).not.toBe(0);
    }
  });

  it('regionSet: two regions confined to the same two rows claim them', () => {
    const n = 5;
    const layout = [
      0, 0, 0, 1, 1, //
      0, 1, 1, 1, 2, //
      3, 3, 2, 2, 2, //
      3, 4, 4, 2, 2, //
      3, 4, 4, 4, 2,
    ];
    const g = new Geometry(n, layout);
    const s = LogicState.empty(g);
    const found = findSets(s, 2).filter((d) => d.tech === 'regionSet');
    expect(found.length).toBeGreaterThan(0);
    const d = found.find(
      (x) => x.units?.map((u) => u.index).join() === '0,1' && x.others?.every((o) => o.kind === 'row'),
    );
    expect(d).toBeDefined();
    expect(d?.others?.map((o) => o.index)).toEqual([0, 1]);
    expect(d?.eliminate).toEqual([9]); // (1,4) is the only foreign open cell in rows 0-1
    expect(d?.level).toBe(LEVEL.set2);
  });

  it('nextDeduction returns the lowest level that makes progress', () => {
    const n = 5;
    const layout = [0, 0, 1, 1, 1, 0, 2, 2, 1, 3, 4, 2, 2, 3, 3, 4, 4, 2, 3, 3, 4, 4, 4, 3, 3];
    const g = new Geometry(n, layout);
    const s = LogicState.empty(g);
    for (const c of g.unitCells[2 * n] as number[]) if (c !== 0) s.closeCell(c);
    const d = nextDeduction(s);
    expect(d?.level).toBe(LEVEL.single);
  });
});

describe('logic ladder soundness (against every consistent solution)', () => {
  it('no deduction at any level ever contradicts a real solution', () => {
    const rng = new Rng(2024);
    const seen: Record<string, number> = {};
    let states = 0;
    const failures: string[] = [];
    for (let iter = 0; iter < 700; iter++) {
      const n = 5 + (iter % 4); // 5..8
      const layout = randomSeededLayout(n, rng, iter % 2 === 0);
      const all = bruteForceSolutions(n, layout);
      if (all.length === 0) continue;
      const base = rng.pick(all);
      const placedRows = rng.shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, rng.int(n));
      const kings = placedRows.map((r) => r * n + (base[r] as number));
      const consistent = all.filter((sol) => placedRows.every((r) => sol[r] === base[r]));
      const g = new Geometry(n, layout);
      const s = LogicState.fromKings(g, kings);
      if (!s) {
        failures.push(`iter ${iter}: a subset of a real solution was rejected`);
        continue;
      }
      states++;
      for (const rung of LADDER) {
        for (const d of rung.find(s, false)) {
          seen[d.tech] = (seen[d.tech] ?? 0) + 1;
          if (d.level !== rung.level) failures.push(`iter ${iter}: ${d.tech} reported level ${d.level} on rung ${rung.level}`);
          if (d.place >= 0) {
            const r = rowOf(n, d.place);
            const c = colOf(n, d.place);
            if (!consistent.every((sol) => sol[r] === c)) failures.push(`iter ${iter}: forced king ${d.place} is not in every solution`);
          }
          for (const x of d.eliminate) {
            if (!s.open[x]) failures.push(`iter ${iter}: ${d.tech} eliminates a cell that is already closed`);
            const r = rowOf(n, x);
            const c = colOf(n, x);
            if (consistent.some((sol) => sol[r] === c)) {
              failures.push(`iter ${iter}: ${d.tech} (level ${d.level}) wrongly eliminates ${x}`);
            }
          }
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(states).toBeGreaterThan(500);
    // every technique must actually have been exercised by the sample
    for (const tech of ['single', 'regionInLine', 'lineInRegion', 'blockAll', 'regionSet', 'lineSet', 'contradiction']) {
      expect(seen[tech] ?? 0, `technique ${tech} never exercised`).toBeGreaterThan(0);
    }
  });

  it('applying a found deduction never leads to a dead unit on a consistent position', () => {
    const rng = new Rng(99);
    for (let iter = 0; iter < 200; iter++) {
      const n = 5 + (iter % 3);
      const layout = randomSeededLayout(n, rng, true);
      const all = bruteForceSolutions(n, layout);
      if (all.length === 0) continue;
      const g = new Geometry(n, layout);
      const s = LogicState.empty(g);
      for (let step = 0; step < 60 && !s.isSolved(); step++) {
        const d = nextDeduction(s);
        if (!d) break;
        applyDeduction(s, d);
        expect(s.deadUnit(), `iter ${iter} step ${step}`).toBe(-1);
      }
    }
  });
});

describe('grader', () => {
  it('whenever the ladder solves a layout, the layout has exactly one solution and the ladder found it', () => {
    const rng = new Rng(31337);
    let solved = 0;
    let tried = 0;
    const tiers: Record<string, number> = {};
    for (let iter = 0; iter < 600; iter++) {
      const n = 5 + (iter % 4);
      const layout = randomSeededLayout(n, rng, true);
      const g = new Geometry(n, layout);
      const res = runLadder(g);
      tried++;
      if (!res.solved) continue;
      solved++;
      const all = bruteForceSolutions(n, layout);
      expect(all.length, `iter ${iter}`).toBe(1);
      const cells = (all[0] as number[]).map((c, r) => r * n + c).sort((a, b) => a - b);
      expect(res.kings.slice().sort((a, b) => a - b)).toEqual(cells);
      const tier = tierOf(res);
      expect(tier).not.toBeNull();
      tiers[tier as string] = (tiers[tier as string] ?? 0) + 1;
    }
    expect(tried).toBe(600);
    // naive random layouts are rarely unique (the generator's repair step exists for this reason)
    expect(solved).toBeGreaterThan(20);
    expect(Object.keys(tiers).length).toBeGreaterThan(0);
  });

  it('maxLevel limits the techniques the ladder may use', () => {
    const rng = new Rng(5);
    let found = 0;
    for (let iter = 0; iter < 40000 && found < 4; iter++) {
      const n = 6;
      const layout = randomSeededLayout(n, rng, true);
      const g = new Geometry(n, layout);
      const full = runLadder(g);
      if (!full.solved || full.maxLevel <= LEVEL.basic) continue;
      const limited = runLadder(g, { maxLevel: LEVEL.basic });
      expect(limited.solved).toBe(false);
      expect(limited.maxLevel).toBeLessThanOrEqual(LEVEL.basic);
      found++;
    }
    expect(found).toBeGreaterThanOrEqual(3);
  });
});
