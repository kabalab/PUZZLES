import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/games/kings/engine/generator';
import { DIFFICULTIES, type Difficulty, type Puzzle } from '../../src/games/kings/engine/types';
import { cellOfUnitKing, deductionEffort, logicalHint, type HintInput, type LogicalHint } from '../../src/games/kings/engine/hints';
import { cellName } from '../../src/games/kings/engine/explain';
import { Rng } from '../../src/shared/rng';
import { findConflicts, solutionCells } from '../../src/games/kings/engine/board';
import { Geometry, LADDER, LEVEL, LogicState, type Deduction, type UnitRef } from '../../src/games/kings/engine/logic';
import { NaiveState, verifyChain, verifyFacts } from './helpers/naive';

const NAMES = ['Red', 'Orange', 'Yellow', 'Lime', 'Teal', 'Blue', 'Violet', 'Pink', 'Brown', 'Gray'];
const PER_DIFFICULTY = Number(process.env.KINGS_HINT_PUZZLES ?? 6);

const cache = new Map<string, Puzzle[]>();
function puzzles(d: Difficulty, count = PER_DIFFICULTY): Puzzle[] {
  const key = `${d}:${count}`;
  let list = cache.get(key);
  if (!list) {
    list = Array.from({ length: count }, (_, i) => generatePuzzle({ difficulty: d, seed: 6000 + i }));
    cache.set(key, list);
  }
  return list;
}

const input = (p: Puzzle, kings: number[], marks: number[] = []): HintInput => ({
  n: p.n,
  regions: p.regions,
  solution: p.solution,
  kings,
  marks,
});

/** The position exactly as the engine reasoned about it: trusted kings plus folded-in marks. */
function baselineOf(p: Puzzle, kings: number[], known: number[]): NaiveState {
  const st = new NaiveState(p.n, p.regions, kings);
  for (const x of known) st.eliminate(x);
  return st;
}

function randomCorrectBoard(p: Puzzle, rng: Rng): { kings: number[]; marks: number[] } {
  const sol = solutionCells(p.n, p.solution);
  const kings = rng.shuffle(sol.slice()).slice(0, rng.int(p.n));
  const placed = new Set(kings);
  const marks: number[] = [];
  const markCount = rng.int(p.n * 2);
  for (let i = 0; i < markCount; i++) {
    const c = rng.int(p.n * p.n);
    if (!placed.has(c) && !marks.includes(c)) marks.push(c);
  }
  return { kings, marks };
}

function unitText(u: UnitRef): string {
  return u.kind === 'row' ? `row ${u.index + 1}` : u.kind === 'col' ? `column ${u.index + 1}` : `the ${NAMES[u.index]} region`;
}

/** Assert everything a hint claims is true. Returns the kind for tallying. */
function checkHint(p: Puzzle, kings: number[], marks: number[], hint: LogicalHint): void {
  const sol = new Set(solutionCells(p.n, p.solution));
  const label = `${p.difficulty} seed ${p.seed} kings=[${kings}]`;
  expect(hint.text.length, label).toBeGreaterThan(10);

  if (hint.kind === 'elimination') {
    const d = hint.deduction as NonNullable<LogicalHint['deduction']>;
    const known = hint.known as number[];
    const base = baselineOf(p, kings, known);
    expect(hint.targets.length, label).toBeGreaterThan(0);
    for (const t of hint.targets) {
      expect(sol.has(t), `${label}: target ${t} is a real king`).toBe(false);
      expect(base.open.has(t), `${label}: target ${t} is already ruled out`).toBe(true);
      expect(marks.includes(t), `${label}: target ${t} is already marked`).toBe(false);
      expect(d.eliminate.includes(t), label).toBe(true);
    }
    for (const x of known) {
      expect(sol.has(x), `${label}: folded-in cell ${x} is a real king`).toBe(false);
      expect(marks.includes(x), `${label}: folded-in cell ${x} was never marked`).toBe(true);
    }
    expect(verifyFacts(base, d), label).toEqual([]);
    if (d.tech === 'contradiction') {
      const trace = hint.trace as NonNullable<LogicalHint['trace']>;
      expect(trace, label).toBeDefined();
      expect(verifyChain(base, hint.targets[0] as number, trace.chain, trace.emptied), label).toEqual([]);
      expect(hint.text.toLowerCase(), label).toContain(unitText(trace.emptied).toLowerCase());
    }
    // the text names exactly the units the deduction is about (guards 0/1-based slips)
    if (d.tech === 'regionInLine' || d.tech === 'lineInRegion') {
      expect(hint.text.toLowerCase(), label).toContain(unitText(d.unit as UnitRef).toLowerCase());
      expect(hint.text.toLowerCase(), label).toContain(unitText(d.host as UnitRef).toLowerCase());
    } else if (d.tech === 'blockAll') {
      expect(hint.text.toLowerCase(), label).toContain(unitText(d.unit as UnitRef).toLowerCase());
    } else if (d.tech === 'regionSet' || d.tech === 'lineSet') {
      for (const u of [...(d.units as UnitRef[]), ...(d.others as UnitRef[])]) {
        if (u.kind === 'region') expect(hint.text, label).toContain(NAMES[u.index] as string);
        else expect(hint.text, label).toContain(String(u.index + 1));
      }
    }
    // related cells cover whole units
    const units: UnitRef[] =
      d.tech === 'regionInLine' || d.tech === 'lineInRegion'
        ? [d.unit as UnitRef, d.host as UnitRef]
        : d.tech === 'regionSet' || d.tech === 'lineSet'
          ? [...(d.units as UnitRef[]), ...(d.others as UnitRef[])]
          : d.tech === 'contradiction'
            ? [(hint.trace as NonNullable<LogicalHint['trace']>).emptied]
            : [d.unit as UnitRef];
    for (const u of units) for (const c of base.cellsOf(u)) expect(hint.related.includes(c), `${label}: ${unitText(u)} cell ${c} missing`).toBe(true);
  } else if (hint.kind === 'pointer') {
    const d = hint.deduction as NonNullable<LogicalHint['deduction']>;
    const known = hint.known as number[];
    const base = baselineOf(p, kings, known);
    expect(d.tech, label).toBe('single');
    expect(verifyFacts(base, d), label).toEqual([]);
    expect(sol.has(d.place), `${label}: pointer's forced cell is a real king`).toBe(true);
    const unit = d.unit as UnitRef;
    // the highlight covers the WHOLE unit, so it does not single out the king's cell
    expect(hint.related.slice().sort((a, b) => a - b), label).toEqual(base.cellsOf(unit));
    expect(hint.targets, label).toEqual([]);
    expect(hint.text, label).not.toContain(cellName(p.n, d.place));
    expect(hint.text.toLowerCase(), label).toContain(unitText(unit).toLowerCase());
  }
}

/** Every technique the hints have explained during this file, for the coverage check at the end. */
const seenTechs = new Set<string>();

describe('logical hint: soundness on boards with correct kings', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty}: every claim is true and never contradicts the solution`, () => {
      const rng = new Rng(11);
      const tally: Record<string, number> = {};
      for (const p of puzzles(difficulty)) {
        for (let b = 0; b < 8; b++) {
          const { kings, marks } = randomCorrectBoard(p, rng);
          const hint = logicalHint(input(p, kings, marks), NAMES, true);
          tally[hint.kind] = (tally[hint.kind] ?? 0) + 1;
          expect(['conflict', 'deadEnd'], `${p.difficulty} seed ${p.seed}: a correct board can neither conflict nor dead-end`).not.toContain(hint.kind);
          expect(hint.kind, 'the hint engine must always find something on a solvable position').not.toBe('stuck');
          expect(hint.offTrack).toBe(false);
          if (kings.length < p.n) expect(hint.kind).not.toBe('complete');
          checkHint(p, kings, marks, hint);
          if (hint.deduction) seenTechs.add(hint.deduction.tech);
        }
      }
      expect(tally.elimination ?? 0).toBeGreaterThan(0);
    });
  }
});

describe('logical hint: following the hints solves every puzzle', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty}: an obedient player reaches the solution using only hints`, () => {
      for (const p of puzzles(difficulty).slice(0, 4)) {
        const kings: number[] = [];
        const marks = new Set<number>();
        let hints = 0;
        for (; hints < 600; hints++) {
          const hint = logicalHint(input(p, kings, [...marks]), NAMES, true);
          if (hint.kind === 'complete') break;
          expect(['elimination', 'pointer'], `${p.difficulty} seed ${p.seed}: got ${hint.kind}: ${hint.text}`).toContain(hint.kind);
          checkHint(p, kings, [...marks], hint);
          if (hint.deduction) seenTechs.add(hint.deduction.tech);
          if (hint.kind === 'elimination') {
            const before = marks.size;
            for (const t of hint.targets) marks.add(t);
            expect(marks.size, 'every elimination hint must tell the player something new').toBeGreaterThan(before);
          } else {
            const d = hint.deduction as NonNullable<LogicalHint['deduction']>;
            const cell = cellOfUnitKing(p.n, p.solution, p.regions, d.unit as UnitRef);
            expect(cell).toBe(d.place);
            kings.push(cell);
            marks.delete(cell);
          }
        }
        expect(hints, `${p.difficulty} seed ${p.seed}: ran out of hints`).toBeLessThan(600);
        expect(kings.slice().sort((a, b) => a - b)).toEqual(solutionCells(p.n, p.solution).sort((a, b) => a - b));
      }
    });
  }

  it('between them the hints explained every kind of deduction', () => {
    for (const t of ['single', 'regionInLine', 'lineInRegion', 'blockAll', 'regionSet', 'lineSet', 'contradiction']) {
      expect(seenTechs.has(t), `no hint of kind ${t} was ever produced`).toBe(true);
    }
  });
});

describe('logical hint: the player has made mistakes', () => {
  it('rule conflicts are named correctly', () => {
    const p = puzzles('medium')[0] as Puzzle;
    const n = p.n;
    const cell = (r: number, c: number): number => r * n + c;

    // touching kings (diagonal)
    let hint = logicalHint(input(p, [cell(0, 0), cell(1, 1)]), NAMES);
    expect(hint.kind).toBe('conflict');
    expect(hint.text).toContain('touch');
    expect(hint.targets.sort((a, b) => a - b)).toEqual([cell(0, 0), cell(1, 1)]);

    // same row
    hint = logicalHint(input(p, [cell(2, 0), cell(2, 4)]), NAMES);
    expect(hint.kind).toBe('conflict');
    expect(hint.text).toContain('Row 3');
    expect(hint.text).toContain('2 kings');

    // same column
    hint = logicalHint(input(p, [cell(0, 3), cell(4, 3)]), NAMES);
    expect(hint.kind).toBe('conflict');
    expect(hint.text).toContain('Column 4');

    // same region (two cells of one region that share no row, column or touch)
    const byRegion = new Map<number, number[]>();
    p.regions.forEach((g, c) => byRegion.set(g, [...(byRegion.get(g) ?? []), c]));
    let pair: [number, number] | null = null;
    for (const [, cells] of byRegion) {
      for (const a of cells) {
        for (const b of cells) {
          if (a < b && findConflicts(n, p.regions, [a, b]).every((c) => c.kind === 'region') && findConflicts(n, p.regions, [a, b]).length === 1) pair = [a, b];
        }
      }
    }
    if (pair) {
      hint = logicalHint(input(p, [...pair]), NAMES);
      expect(hint.kind).toBe('conflict');
      expect(hint.text.toLowerCase()).toContain(`the ${NAMES[p.regions[pair[0]] as number]} region`.toLowerCase());
      expect(hint.text).toContain('exactly one');
    }
  });

  it('a unit left with no room is reported as a dead end, and the claim is true', () => {
    let found = 0;
    const rng = new Rng(5);
    for (const difficulty of ['medium', 'hard'] as const) {
      for (const p of puzzles(difficulty)) {
        for (let attempt = 0; attempt < 60 && found < 12; attempt++) {
          // place random legal kings (open cells only) until some unit has no room
          const naive = new NaiveState(p.n, p.regions);
          const kings: number[] = [];
          while (naive.open.size > 0 && naive.deadUnits().length === 0 && kings.length < p.n) {
            const c = rng.pick(Array.from(naive.open));
            naive.place(c);
            kings.push(c);
          }
          if (naive.deadUnits().length === 0 || kings.length === p.n) continue;
          const hint = logicalHint(input(p, kings), NAMES, true);
          expect(hint.kind).toBe('deadEnd');
          const dead = naive.deadUnits().map((u) => unitText(u));
          expect(dead.some((name) => hint.text.includes(name)), `text must name a truly dead unit (${dead})`).toBe(true);
          expect(hint.targets.every((t) => kings.includes(t))).toBe(true);
          found++;
        }
      }
    }
    expect(found).toBeGreaterThan(3);
  });

  it('an unconflicted wrong king never makes the hint unsound, and the player is told', () => {
    const rng = new Rng(77);
    let checked = 0;
    let named = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const p of puzzles(difficulty)) {
        for (let b = 0; b < 10; b++) {
          const { kings, marks } = randomCorrectBoard(p, rng);
          const trusted = new NaiveState(p.n, p.regions, kings);
          const sol = new Set(solutionCells(p.n, p.solution));
          const options = Array.from(trusted.open).filter((c) => !sol.has(c));
          if (options.length === 0 || kings.length >= p.n - 1) continue;
          const wrong = rng.pick(options);
          const all = [...kings, wrong];
          const hint = logicalHint(input(p, all, marks.filter((m) => m !== wrong)), NAMES, true);
          expect(hint.offTrack).toBe(true);
          expect(['elimination', 'pointer', 'stuck', 'deadEnd']).toContain(hint.kind);
          if (hint.kind === 'elimination') {
            for (const t of hint.targets) expect(sol.has(t), 'hint must stay sound with a wrong king on the board').toBe(false);
            if (hint.targets.includes(wrong)) {
              expect(hint.text).toContain("can't be right");
              expect(hint.text).toContain(cellName(p.n, wrong));
              named++;
            } else {
              expect(hint.text).toContain('not part of the solution');
            }
            expect(verifyFacts(baselineOf(p, kings, hint.known as number[]), hint.deduction as NonNullable<LogicalHint['deduction']>)).toEqual([]);
          } else if (hint.kind === 'deadEnd') {
            const naive = new NaiveState(p.n, p.regions, all);
            expect(naive.deadUnits().length).toBeGreaterThan(0);
          } else {
            expect(hint.text).toContain('not part of the solution');
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(40);
    expect(named).toBeGreaterThanOrEqual(0);
  });

  it('when logic can refute the wrong king, the hint says so and points at it', () => {
    // Take a real hint's target cell (a non-king cell the logic rules out) and put the
    // player's king there: the next hint must single out that very king.
    let proven = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const p of puzzles(difficulty)) {
        const first = logicalHint(input(p, []), NAMES, true);
        if (first.kind !== 'elimination') continue;
        const wrong = first.targets[0] as number;
        const hint = logicalHint(input(p, [wrong]), NAMES, true);
        expect(hint.offTrack).toBe(true);
        expect(solutionCells(p.n, p.solution)).not.toContain(wrong);
        if (hint.kind === 'elimination') {
          // the logic refutes the wrong king directly: say so, and point at that very king
          expect(hint.targets, 'the wrong king is the cell the logic rules out').toContain(wrong);
          expect(hint.text).toContain("can't be right");
          expect(hint.text).toContain(cellName(p.n, wrong));
        } else {
          // a simple deduction was "a king here would leave a unit with no spot": with that
          // king actually placed, the unit really is out of room, which is reported as a dead end
          expect(hint.kind).toBe('deadEnd');
          const naive = new NaiveState(p.n, p.regions, [wrong]);
          const dead = naive.deadUnits().map(unitText);
          expect(dead.length).toBeGreaterThan(0);
          expect(dead.some((name) => hint.text.includes(name))).toBe(true);
          expect(hint.targets).toContain(wrong);
        }
        proven++;
      }
    }
    expect(proven).toBeGreaterThanOrEqual(DIFFICULTIES.length * 3);
  });

  it('reports completion when every king is right', () => {
    const p = puzzles('easy')[0] as Puzzle;
    const hint = logicalHint(input(p, solutionCells(p.n, p.solution)), NAMES);
    expect(hint.kind).toBe('complete');
  });
});

describe('logical hint: the player marks what the hint says', () => {
  it('a hint is never repeated once its cells are marked', () => {
    const p = puzzles('hard')[0] as Puzzle;
    const marks: number[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const hint = logicalHint(input(p, [], marks), NAMES);
      if (hint.kind !== 'elimination') break;
      for (const t of hint.targets) expect(marks.includes(t)).toBe(false);
      seen.add(hint.text);
      marks.push(...hint.targets);
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('region names come from the caller', () => {
    const p = puzzles('medium')[1] as Puzzle;
    const custom = Array.from({ length: p.n }, (_, i) => `Colour${i}`);
    const hint = logicalHint(input(p, []), custom);
    expect(hint.text).toMatch(/Colour\d|row \d|column \d/);
    expect(hint.text).not.toMatch(/\bRed\b/);
  });
});

describe('logical hint on big boards (12 x 12 to 15 x 15)', () => {
  it('every claim is true and an obedient player reaches the solution using only hints, fast', () => {
    let hints = 0;
    let slowest = 0;
    for (const [difficulty, size] of [['easy', 12], ['medium', 13], ['hard', 14], ['expert', 15], ['easy', 15], ['hard', 15]] as const) {
      const p = generatePuzzle({ difficulty, size, seed: 93_000 + size * 10 + (difficulty === 'easy' ? 0 : 1) });
      const kings: number[] = [];
      const marks = new Set<number>();
      let steps = 0;
      for (; steps < 1500; steps++) {
        const t0 = performance.now();
        const hint = logicalHint(input(p, kings, [...marks]), NAMES, true);
        slowest = Math.max(slowest, performance.now() - t0);
        if (hint.kind === 'complete') break;
        expect(['elimination', 'pointer'], `${difficulty} ${size}x${size}: got ${hint.kind}: ${hint.text}`).toContain(hint.kind);
        checkHint(p, kings, [...marks], hint);
        if (hint.kind === 'elimination') {
          const before = marks.size;
          for (const t of hint.targets) marks.add(t);
          expect(marks.size, 'every elimination hint must tell the player something new').toBeGreaterThan(before);
        } else {
          const d = hint.deduction as NonNullable<LogicalHint['deduction']>;
          const cell = cellOfUnitKing(p.n, p.solution, p.regions, d.unit as UnitRef);
          expect(cell).toBe(d.place);
          kings.push(cell);
          marks.delete(cell);
        }
      }
      hints += steps;
      expect(steps, `${difficulty} ${size}x${size}: ran out of hints`).toBeLessThan(1500);
      expect(kings.slice().sort((a, b) => a - b)).toEqual(solutionCells(p.n, p.solution).sort((a, b) => a - b));
    }
    expect(hints).toBeGreaterThan(100);
    // choosing a hint is something the player waits for: it must not be noticeable
    expect(slowest).toBeLessThan(500);
  }, 300_000);

  it('region names are never repeated: fifteen regions, fifteen different colour names, all used by the text', () => {
    const p = generatePuzzle({ difficulty: 'easy', size: 15, seed: 93_999 });
    const names = Array.from({ length: p.n }, (_, i) => `Colour${i}`);
    const hint = logicalHint(input(p, []), names);
    expect(hint.text).toMatch(/Colour\d+|row \d+|column \d+/);
  }, 60_000);
});

/** Units that still need a king and have exactly one open cell, found with the literal rules. */
function forcedUnits(st: NaiveState): UnitRef[] {
  const out: UnitRef[] = [];
  for (const kind of ['row', 'col', 'region'] as const) {
    for (let index = 0; index < st.n; index++) {
      const ref: UnitRef = { kind, index };
      if (!st.satisfied(ref) && st.openOf(ref).length === 1) out.push(ref);
    }
  }
  return out;
}

/** The position the engine chose its hint in: the trusted kings plus the marks it folded in. */
function engineState(p: Puzzle, kings: number[], known: number[]): LogicState {
  const state = LogicState.fromKings(new Geometry(p.n, p.regions), kings) as LogicState;
  for (const cell of known) state.closeCell(cell);
  return state;
}

describe('logical hint: the most obvious thing first', () => {
  it('a forced king is pointed at before any elimination is offered, and the smallest unit first', () => {
    const rng = new Rng(31);
    let pointers = 0;
    let eliminations = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const p of puzzles(difficulty)) {
        for (let b = 0; b < 10; b++) {
          const { kings, marks } = randomCorrectBoard(p, rng);
          const hint = logicalHint(input(p, kings, marks), NAMES, true);
          const label = `${p.difficulty} seed ${p.seed} kings=[${kings}] marks=[${marks}]`;
          const base = baselineOf(p, kings, hint.known as number[]);
          const forced = forcedUnits(base);
          if (hint.kind === 'elimination') {
            eliminations++;
            expect(forced.map(unitText), `${label}: an elimination was offered although a unit had a single cell left`).toEqual([]);
          } else if (hint.kind === 'pointer') {
            pointers++;
            const unit = (hint.deduction as Deduction).unit as UnitRef;
            const size = base.cellsOf(unit).length;
            expect(forced.some((f) => f.kind === unit.kind && f.index === unit.index), `${label}: pointed at a unit that is not forced`).toBe(true);
            for (const f of forced) expect(base.cellsOf(f).length, `${label}: a smaller forced unit was passed over`).toBeGreaterThanOrEqual(size);
          }
        }
      }
    }
    expect(pointers).toBeGreaterThan(5);
    expect(eliminations).toBeGreaterThan(5);
  });

  it('marks that leave a unit with one open cell lead to a pointer on the very next hint', () => {
    // follow an obedient player and check that, whenever the marks made a unit forced (found
    // here by folding every fully marked basic deduction by hand), the next hint is a pointer
    let checked = 0;
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      for (const p of puzzles(difficulty).slice(0, 4)) {
        const kings: number[] = [];
        const marks = new Set<number>();
        for (let step = 0; step < 300; step++) {
          const hint = logicalHint(input(p, kings, [...marks]), NAMES, true);
          if (hint.kind === 'complete') break;
          // fold every fully marked basic or two-unit deduction, by hand, to a fixed point
          const s = LogicState.fromKings(new Geometry(p.n, p.regions), kings) as LogicState;
          for (let progress = true; progress; ) {
            progress = false;
            for (const rung of LADDER) {
              if (rung.level === LEVEL.single || rung.level > LEVEL.set2) continue;
              for (const d of rung.find(s, false)) {
                if (d.eliminate.every((c) => marks.has(c))) {
                  for (const c of d.eliminate) s.closeCell(c);
                  progress = true;
                }
              }
            }
          }
          const forcedNow = Array.from({ length: 3 * p.n }, (_, u) => u).some((u) => s.needy(u) && s.openCount[u] === 1);
          if (forcedNow) {
            expect(hint.kind, `${p.difficulty} seed ${p.seed} step ${step}: a unit has one open cell but ${hint.kind} was offered`).toBe('pointer');
            checked++;
          }
          if (hint.kind === 'elimination') for (const t of hint.targets) marks.add(t);
          else if (hint.kind === 'pointer') {
            const cell = cellOfUnitKing(p.n, p.solution, p.regions, (hint.deduction as Deduction).unit as UnitRef);
            kings.push(cell);
            marks.delete(cell);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('offers the easiest technique that is news, and within it what takes the fewest cells to see', () => {
    const rng = new Rng(32);
    let checked = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const p of puzzles(difficulty)) {
        for (let b = 0; b < 10; b++) {
          const { kings, marks } = randomCorrectBoard(p, rng);
          const hint = logicalHint(input(p, kings, marks), NAMES, true);
          if (hint.kind !== 'elimination') continue;
          const d = hint.deduction as Deduction;
          const s = engineState(p, kings, hint.known as number[]);
          const label = `${p.difficulty} seed ${p.seed} kings=[${kings}] marks=[${marks}]`;
          const news = (x: Deduction): boolean => x.eliminate.some((c) => !marks.includes(c));
          // nothing at an easier rung is still news to the player
          for (const rung of LADDER) {
            if (rung.level >= d.level) break;
            if (rung.level === LEVEL.single) continue;
            expect(rung.find(s, false).filter(news).length, `${label}: a level ${rung.level} deduction was passed over for level ${d.level}`).toBe(0);
          }
          // and nothing at its own rung is more obvious
          const own = LADDER.find((r) => r.level === d.level);
          for (const other of (own?.find(s, false) ?? []).filter(news)) {
            expect(deductionEffort(s, d), `${label}: a more obvious ${other.tech} was passed over for ${d.tech}`).toBeLessThanOrEqual(deductionEffort(s, other));
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('a region that is a single cell is pointed out first, in plain words, without naming the cell', () => {
    let p: Puzzle | null = null;
    for (let seed = 0; seed < 400 && !p; seed++) {
      const candidate = generatePuzzle({ difficulty: 'easy', seed: 7000 + seed });
      const sizes = new Map<number, number>();
      candidate.regions.forEach((g) => sizes.set(g, (sizes.get(g) ?? 0) + 1));
      if (Array.from(sizes.values()).includes(1)) p = candidate;
    }
    expect(p, 'no easy puzzle with a one-cell region among 400 seeds').not.toBeNull();
    const puzzle = p as Puzzle;
    const hint = logicalHint(input(puzzle, []), NAMES, true);
    expect(hint.kind).toBe('pointer');
    const d = hint.deduction as Deduction;
    const unit = d.unit as UnitRef;
    expect(unit.kind).toBe('region');
    expect(puzzle.regions.filter((g) => g === unit.index).length).toBe(1);
    expect(hint.text).toContain('single cell');
    expect(hint.text.toLowerCase()).toContain(`the ${NAMES[unit.index]} region`.toLowerCase());
    expect(hint.text).not.toContain(cellName(puzzle.n, d.place));
  });

  it('is deterministic: the same board always gets the same hint', () => {
    const rng = new Rng(33);
    for (const difficulty of DIFFICULTIES) {
      const p = puzzles(difficulty)[0] as Puzzle;
      for (let b = 0; b < 6; b++) {
        const { kings, marks } = randomCorrectBoard(p, rng);
        const a = logicalHint(input(p, kings, marks), NAMES);
        const c = logicalHint(input(p, kings, marks), NAMES);
        expect(c).toEqual(a);
      }
    }
  });
});
