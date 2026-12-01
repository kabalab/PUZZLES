import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../../src/common/utils/random';
import { Geometry } from '../../src/kings/engine/unitGeometry';
import { LADDER, nextDeduction } from '../../src/kings/engine/logic';
import { applyDeduction, LEVEL } from '../../src/kings/engine/deduction';
import { LogicState } from '../../src/kings/engine/logicState';
import { findBasic, findSets, findSingles } from '../../src/kings/engine/techniques';
import { runLadder, tierOf } from '../../src/kings/engine/grader';
import { bruteForceSolutions } from './helpers/bruteforce';
import { randomSeededLayout } from './helpers/layouts';

const rowOf = (size: number, cell: number): number => Math.floor(cell / size);
const colOf = (size: number, cell: number): number => cell % size;

describe('LogicState', () => {
  const layout = [
    0, 0, 0, 0, 0, //
    0, 0, 1, 1, 1, //
    2, 1, 0, 1, 1, //
    2, 2, 0, 3, 4, //
    2, 2, 0, 3, 4,
  ];
  const size = 5;
  const geometry = new Geometry(size, layout);

  it('placing a king closes its row, column, region and all eight neighbours', () => {
    const state = LogicState.empty(geometry);
    const king = 2 * size + 2; // (2,2), region 0
    expect(state.place(king)).toBe(true);
    for (let cell = 0; cell < size * size; cell++) {
      const sameRow = rowOf(size, cell) === 2;
      const sameCol = colOf(size, cell) === 2;
      const sameRegion = layout[cell] === layout[king];
      const touches = Math.abs(rowOf(size, cell) - 2) <= 1 && Math.abs(colOf(size, cell) - 2) <= 1;
      const shouldBeClosed = sameRow || sameCol || sameRegion || touches;
      expect(state.open[cell] === 0, `cell ${cell}`).toBe(shouldBeClosed);
    }
    // the three units of the king are now satisfied
    expect(state.needy(2)).toBe(false);
    expect(state.needy(size + 2)).toBe(false);
    expect(state.needy(2 * size + 0)).toBe(false);
  });

  it('keeps per-unit open counts consistent with the open cells', () => {
    const state = LogicState.empty(geometry);
    state.place(0);
    state.closeCell(24);
    state.closeCell(24); // idempotent
    for (let unit = 0; unit < 3 * size; unit++) {
      const actual = (geometry.unitCells[unit] as number[]).filter((cell) => state.open[cell]).length;
      expect(state.openCountOf[unit], `unit ${unit}`).toBe(actual);
    }
  });

  it('fromKings rejects illegal placements', () => {
    expect(LogicState.fromKings(geometry, [0, 6])).toBeNull(); // touching
    expect(LogicState.fromKings(geometry, [0, 10])).toBeNull(); // same column
    expect(LogicState.fromKings(geometry, [0, 13])).not.toBeNull();
  });
});

describe('individual techniques on hand-built positions', () => {
  it('single: a region reduced to one open cell forces a king', () => {
    const layout = [0, 0, 1, 1, 1, 0, 2, 2, 1, 3, 4, 2, 2, 3, 3, 4, 4, 2, 3, 3, 4, 4, 4, 3, 3];
    const size = 5;
    const geometry = new Geometry(size, layout);
    const state = LogicState.empty(geometry);
    // close every cell of region 0 except cell 0
    for (const cell of geometry.unitCells[2 * size] as number[]) if (cell !== 0) state.closeCell(cell);
    const found = findSingles(state);
    expect(found.some((deduction) => deduction.technique === 'single' && deduction.kingCell === 0)).toBe(true);
  });

  it('regionInLine: a region inside one row clears the rest of that row', () => {
    const size = 5;
    const layout = [
      0, 0, 1, 1, 1, //
      2, 2, 2, 1, 4, //
      2, 3, 3, 4, 4, //
      2, 3, 3, 4, 4, //
      2, 3, 4, 4, 4,
    ];
    const geometry = new Geometry(size, layout);
    const state = LogicState.empty(geometry);
    const deduction = findBasic(state).find((x) => x.technique === 'regionInLine');
    expect(deduction).toBeDefined();
    expect(deduction?.unit).toEqual({ kind: 'region', index: 0 });
    expect(deduction?.host).toEqual({ kind: 'row', index: 0 });
    expect(deduction?.eliminated.slice().sort((a, b) => a - b)).toEqual([2, 3, 4]);
  });

  it('lineInRegion: a row whose cells are one region clears that region elsewhere', () => {
    const size = 5;
    const layout = [
      0, 0, 0, 0, 0, //
      0, 1, 1, 2, 2, //
      0, 1, 3, 3, 2, //
      4, 4, 3, 3, 2, //
      4, 4, 4, 3, 2,
    ];
    const geometry = new Geometry(size, layout);
    const state = LogicState.empty(geometry);
    const deduction = findBasic(state).find((x) => x.technique === 'lineInRegion' && x.unit?.kind === 'row' && x.unit.index === 0);
    expect(deduction).toBeDefined();
    expect(deduction?.host).toEqual({ kind: 'region', index: 0 });
    expect(deduction?.eliminated.slice().sort((a, b) => a - b)).toEqual([5, 10]);
  });

  it('blockAll: a cell that touches every open cell of a unit cannot hold a king', () => {
    const size = 5;
    const layout = [
      0, 0, 0, 0, 0, //
      0, 0, 1, 1, 1, //
      2, 1, 0, 1, 1, //
      2, 2, 0, 3, 4, //
      2, 2, 0, 3, 4,
    ];
    const geometry = new Geometry(size, layout);
    const state = LogicState.empty(geometry);
    for (const cell of geometry.unitCells[2 * size] as number[]) if (cell !== 6 && cell !== 12) state.closeCell(cell); // keep (1,1) and (2,2)
    const found = findBasic(state).filter((deduction) => deduction.technique === 'blockAll' && deduction.unit?.kind === 'region' && deduction.unit.index === 0);
    expect(found.length).toBe(1);
    const elim = found[0]?.eliminated ?? [];
    expect(elim).toContain(7); // (1,2) touches both
    expect(elim).toContain(11); // (2,1) touches both
    for (const x of elim) {
      expect(geometry.isPeer(x, 6) && geometry.isPeer(x, 12)).toBe(true);
      expect(layout[x]).not.toBe(0);
    }
  });

  it('regionSet: two regions confined to the same two rows claim them', () => {
    const size = 5;
    const layout = [
      0, 0, 0, 1, 1, //
      0, 1, 1, 1, 2, //
      3, 3, 2, 2, 2, //
      3, 4, 4, 2, 2, //
      3, 4, 4, 4, 2,
    ];
    const geometry = new Geometry(size, layout);
    const state = LogicState.empty(geometry);
    const found = findSets(state, 2).filter((deduction) => deduction.technique === 'regionSet');
    expect(found.length).toBeGreaterThan(0);
    const deduction = found.find(
      (x) => x.units?.map((unit) => unit.index).join() === '0,1' && x.hostUnits?.every((hostUnit) => hostUnit.kind === 'row'),
    );
    expect(deduction).toBeDefined();
    expect(deduction?.hostUnits?.map((hostUnit) => hostUnit.index)).toEqual([0, 1]);
    expect(deduction?.eliminated).toEqual([9]); // (1,4) is the only foreign open cell in rows 0-1
    expect(deduction?.level).toBe(LEVEL.set2);
  });

  it('nextDeduction returns the lowest level that makes progress', () => {
    const size = 5;
    const layout = [0, 0, 1, 1, 1, 0, 2, 2, 1, 3, 4, 2, 2, 3, 3, 4, 4, 2, 3, 3, 4, 4, 4, 3, 3];
    const geometry = new Geometry(size, layout);
    const state = LogicState.empty(geometry);
    for (const cell of geometry.unitCells[2 * size] as number[]) if (cell !== 0) state.closeCell(cell);
    const deduction = nextDeduction(state);
    expect(deduction?.level).toBe(LEVEL.single);
  });
});

describe('logic ladder soundness (against every consistent solution)', () => {
  it('no deduction at any level ever contradicts a real solution', () => {
    const random = new SeededRandom(2024);
    const seen: Record<string, number> = {};
    let states = 0;
    const failures: string[] = [];
    for (let iter = 0; iter < 700; iter++) {
      const size = 5 + (iter % 4); // 5..8
      const layout = randomSeededLayout(size, random, iter % 2 === 0);
      const all = bruteForceSolutions(size, layout);
      if (all.length === 0) continue;
      const base = random.pickOne(all);
      const placedRows = random.shuffle(Array.from({ length: size }, (_, i) => i)).slice(0, random.nextInt(size));
      const kings = placedRows.map((row) => row * size + (base[row] as number));
      const consistent = all.filter((solution) => placedRows.every((row) => solution[row] === base[row]));
      const geometry = new Geometry(size, layout);
      const state = LogicState.fromKings(geometry, kings);
      if (!state) {
        failures.push(`iter ${iter}: a subset of a real solution was rejected`);
        continue;
      }
      states++;
      for (const rung of LADDER) {
        for (const deduction of rung.find(state, false)) {
          seen[deduction.technique] = (seen[deduction.technique] ?? 0) + 1;
          if (deduction.level !== rung.level) failures.push(`iter ${iter}: ${deduction.technique} reported level ${deduction.level} on rung ${rung.level}`);
          if (deduction.kingCell >= 0) {
            const row = rowOf(size, deduction.kingCell);
            const cell = colOf(size, deduction.kingCell);
            if (!consistent.every((solution) => solution[row] === cell)) failures.push(`iter ${iter}: forced king ${deduction.kingCell} is not in every solution`);
          }
          for (const x of deduction.eliminated) {
            if (!state.open[x]) failures.push(`iter ${iter}: ${deduction.technique} eliminates a cell that is already closed`);
            const row = rowOf(size, x);
            const cell = colOf(size, x);
            if (consistent.some((solution) => solution[row] === cell)) {
              failures.push(`iter ${iter}: ${deduction.technique} (level ${deduction.level}) wrongly eliminates ${x}`);
            }
          }
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(states).toBeGreaterThan(500);
    // every technique must actually have been exercised by the sample
    for (const technique of ['single', 'regionInLine', 'lineInRegion', 'blockAll', 'regionSet', 'lineSet', 'contradiction']) {
      expect(seen[technique] ?? 0, `technique ${technique} never exercised`).toBeGreaterThan(0);
    }
  });

  it('applying a found deduction never leads to a dead unit on a consistent position', () => {
    const random = new SeededRandom(99);
    for (let iter = 0; iter < 200; iter++) {
      const size = 5 + (iter % 3);
      const layout = randomSeededLayout(size, random, true);
      const all = bruteForceSolutions(size, layout);
      if (all.length === 0) continue;
      const geometry = new Geometry(size, layout);
      const state = LogicState.empty(geometry);
      for (let step = 0; step < 60 && !state.isSolved(); step++) {
        const deduction = nextDeduction(state);
        if (!deduction) break;
        applyDeduction(state, deduction);
        expect(state.deadUnit(), `iter ${iter} step ${step}`).toBe(-1);
      }
    }
  });
});

describe('grader', () => {
  it('whenever the ladder solves a layout, the layout has exactly one solution and the ladder found it', () => {
    const random = new SeededRandom(31337);
    let solved = 0;
    let tried = 0;
    const tiers: Record<string, number> = {};
    for (let iter = 0; iter < 600; iter++) {
      const size = 5 + (iter % 4);
      const layout = randomSeededLayout(size, random, true);
      const geometry = new Geometry(size, layout);
      const result = runLadder(geometry);
      tried++;
      if (!result.solved) continue;
      solved++;
      const all = bruteForceSolutions(size, layout);
      expect(all.length, `iter ${iter}`).toBe(1);
      const cells = (all[0] as number[]).map((cell, row) => row * size + cell).sort((a, b) => a - b);
      expect(result.kings.slice().sort((a, b) => a - b)).toEqual(cells);
      const tier = tierOf(result);
      expect(tier).not.toBeNull();
      tiers[tier as string] = (tiers[tier as string] ?? 0) + 1;
    }
    expect(tried).toBe(600);
    // naive random layouts are rarely unique (the generator's repair step exists for this reason)
    expect(solved).toBeGreaterThan(20);
    expect(Object.keys(tiers).length).toBeGreaterThan(0);
  });

  it('maxLevel limits the techniques the ladder may use', () => {
    const random = new SeededRandom(5);
    let found = 0;
    for (let iter = 0; iter < 40000 && found < 4; iter++) {
      const size = 6;
      const layout = randomSeededLayout(size, random, true);
      const geometry = new Geometry(size, layout);
      const full = runLadder(geometry);
      if (!full.solved || full.maxLevel <= LEVEL.basic) continue;
      const limited = runLadder(geometry, { maxLevel: LEVEL.basic });
      expect(limited.solved).toBe(false);
      expect(limited.maxLevel).toBeLessThanOrEqual(LEVEL.basic);
      found++;
    }
    expect(found).toBeGreaterThanOrEqual(3);
  });
});
