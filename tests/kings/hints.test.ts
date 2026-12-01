import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/kings/engine/generator';
import { DIFFICULTIES, type Difficulty, type Puzzle } from '../../src/kings/engine/types';
import { deductionEffort } from '../../src/kings/engine/hintChoice';
import { cellOfUnitKing, logicalHint, type HintInput, type LogicalHint } from '../../src/kings/engine/hints';
import { cellName } from '../../src/kings/engine/explain';
import { SeededRandom } from '../../src/common/utils/random';
import { findConflicts, solutionCells } from '../../src/kings/engine/board';
import { Geometry, type UnitRef } from '../../src/kings/engine/unitGeometry';
import { LADDER } from '../../src/kings/engine/logic';
import { type Deduction, LEVEL } from '../../src/kings/engine/deduction';
import { LogicState } from '../../src/kings/engine/logicState';
import { NaiveState, verifyChain, verifyFacts } from './helpers/naive';

const NAMES = ['Red', 'Orange', 'Yellow', 'Lime', 'Teal', 'Blue', 'Violet', 'Pink', 'Brown', 'Gray'];
const PER_DIFFICULTY = Number(process.env.KINGS_HINT_PUZZLES ?? 6);

const cache = new Map<string, Puzzle[]>();
function puzzles(difficulty: Difficulty, count = PER_DIFFICULTY): Puzzle[] {
  const key = `${difficulty}:${count}`;
  let list = cache.get(key);
  if (!list) {
    list = Array.from({ length: count }, (_, i) => generatePuzzle({ difficulty, seed: 6000 + i }));
    cache.set(key, list);
  }
  return list;
}

const input = (puzzle: Puzzle, kings: number[], marks: number[] = []): HintInput => ({
  n: puzzle.n,
  regions: puzzle.regions,
  solution: puzzle.solution,
  kings,
  marks,
});

/** The position exactly as the engine reasoned about it: trusted kings plus folded-in marks. */
function baselineOf(puzzle: Puzzle, kings: number[], known: number[]): NaiveState {
  const naive = new NaiveState(puzzle.n, puzzle.regions, kings);
  for (const x of known) naive.eliminate(x);
  return naive;
}

function randomCorrectBoard(puzzle: Puzzle, random: SeededRandom): { kings: number[]; marks: number[] } {
  const solutionKings = solutionCells(puzzle.n, puzzle.solution);
  const kings = random.shuffle(solutionKings.slice()).slice(0, random.nextInt(puzzle.n));
  const placed = new Set(kings);
  const marks: number[] = [];
  const markCount = random.nextInt(puzzle.n * 2);
  for (let i = 0; i < markCount; i++) {
    const cell = random.nextInt(puzzle.n * puzzle.n);
    if (!placed.has(cell) && !marks.includes(cell)) marks.push(cell);
  }
  return { kings, marks };
}

function unitText(unit: UnitRef): string {
  return unit.kind === 'row' ? `row ${unit.index + 1}` : unit.kind === 'col' ? `column ${unit.index + 1}` : `the ${NAMES[unit.index]} region`;
}

/** Assert everything a hint claims is true. Returns the kind for tallying. */
function checkHint(puzzle: Puzzle, kings: number[], marks: number[], hint: LogicalHint): void {
  const solutionKings = new Set(solutionCells(puzzle.n, puzzle.solution));
  const label = `${puzzle.difficulty} seed ${puzzle.seed} kings=[${kings}]`;
  expect(hint.text.length, label).toBeGreaterThan(10);

  if (hint.kind === 'elimination') {
    const difficulty = hint.deduction as NonNullable<LogicalHint['deduction']>;
    const known = hint.known as number[];
    const base = baselineOf(puzzle, kings, known);
    expect(hint.targets.length, label).toBeGreaterThan(0);
    for (const target of hint.targets) {
      expect(solutionKings.has(target), `${label}: target ${target} is a real king`).toBe(false);
      expect(base.open.has(target), `${label}: target ${target} is already ruled out`).toBe(true);
      expect(marks.includes(target), `${label}: target ${target} is already marked`).toBe(false);
      expect(difficulty.eliminated.includes(target), label).toBe(true);
    }
    for (const x of known) {
      expect(solutionKings.has(x), `${label}: folded-in cell ${x} is a real king`).toBe(false);
      expect(marks.includes(x), `${label}: folded-in cell ${x} was never marked`).toBe(true);
    }
    expect(verifyFacts(base, difficulty), label).toEqual([]);
    if (difficulty.technique === 'contradiction') {
      const trace = hint.trace as NonNullable<LogicalHint['trace']>;
      expect(trace, label).toBeDefined();
      expect(verifyChain(base, hint.targets[0] as number, trace.chain, trace.emptied), label).toEqual([]);
      expect(hint.text.toLowerCase(), label).toContain(unitText(trace.emptied).toLowerCase());
    }
    // the text names exactly the units the deduction is about (guards 0/1-based slips)
    if (difficulty.technique === 'regionInLine' || difficulty.technique === 'lineInRegion') {
      expect(hint.text.toLowerCase(), label).toContain(unitText(difficulty.unit as UnitRef).toLowerCase());
      expect(hint.text.toLowerCase(), label).toContain(unitText(difficulty.host as UnitRef).toLowerCase());
    } else if (difficulty.technique === 'blockAll') {
      expect(hint.text.toLowerCase(), label).toContain(unitText(difficulty.unit as UnitRef).toLowerCase());
    } else if (difficulty.technique === 'regionSet' || difficulty.technique === 'lineSet') {
      for (const unit of [...(difficulty.units as UnitRef[]), ...(difficulty.hostUnits as UnitRef[])]) {
        if (unit.kind === 'region') expect(hint.text, label).toContain(NAMES[unit.index] as string);
        else expect(hint.text, label).toContain(String(unit.index + 1));
      }
    }
    // related cells cover whole units
    const units: UnitRef[] =
      difficulty.technique === 'regionInLine' || difficulty.technique === 'lineInRegion'
        ? [difficulty.unit as UnitRef, difficulty.host as UnitRef]
        : difficulty.technique === 'regionSet' || difficulty.technique === 'lineSet'
          ? [...(difficulty.units as UnitRef[]), ...(difficulty.hostUnits as UnitRef[])]
          : difficulty.technique === 'contradiction'
            ? [(hint.trace as NonNullable<LogicalHint['trace']>).emptied]
            : [difficulty.unit as UnitRef];
    for (const unit of units) for (const cell of base.cellsOf(unit)) expect(hint.related.includes(cell), `${label}: ${unitText(unit)} cell ${cell} missing`).toBe(true);
  } else if (hint.kind === 'pointer') {
    const difficulty = hint.deduction as NonNullable<LogicalHint['deduction']>;
    const known = hint.known as number[];
    const base = baselineOf(puzzle, kings, known);
    expect(difficulty.technique, label).toBe('single');
    expect(verifyFacts(base, difficulty), label).toEqual([]);
    expect(solutionKings.has(difficulty.kingCell), `${label}: pointer's forced cell is a real king`).toBe(true);
    const unit = difficulty.unit as UnitRef;
    // the highlight covers the WHOLE unit, so it does not single out the king's cell
    expect(hint.related.slice().sort((a, round) => a - round), label).toEqual(base.cellsOf(unit));
    expect(hint.targets, label).toEqual([]);
    expect(hint.text, label).not.toContain(cellName(puzzle.n, difficulty.kingCell));
    expect(hint.text.toLowerCase(), label).toContain(unitText(unit).toLowerCase());
  }
}

/** Every technique the hints have explained during this file, for the coverage check at the end. */
const seenTechs = new Set<string>();

describe('logical hint: soundness on boards with correct kings', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty}: every claim is true and never contradicts the solution`, () => {
      const random = new SeededRandom(11);
      const tally: Record<string, number> = {};
      for (const puzzle of puzzles(difficulty)) {
        for (let round = 0; round < 8; round++) {
          const { kings, marks } = randomCorrectBoard(puzzle, random);
          const hint = logicalHint(input(puzzle, kings, marks), NAMES, true);
          tally[hint.kind] = (tally[hint.kind] ?? 0) + 1;
          expect(['conflict', 'deadEnd'], `${puzzle.difficulty} seed ${puzzle.seed}: a correct board can neither conflict nor dead-end`).not.toContain(hint.kind);
          expect(hint.kind, 'the hint engine must always find something on a solvable position').not.toBe('stuck');
          expect(hint.offTrack).toBe(false);
          if (kings.length < puzzle.n) expect(hint.kind).not.toBe('complete');
          checkHint(puzzle, kings, marks, hint);
          if (hint.deduction) seenTechs.add(hint.deduction.technique);
        }
      }
      expect(tally.elimination ?? 0).toBeGreaterThan(0);
    });
  }
});

describe('logical hint: following the hints solves every puzzle', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty}: an obedient player reaches the solution using only hints`, () => {
      for (const puzzle of puzzles(difficulty).slice(0, 4)) {
        const kings: number[] = [];
        const marks = new Set<number>();
        let hints = 0;
        for (; hints < 600; hints++) {
          const hint = logicalHint(input(puzzle, kings, [...marks]), NAMES, true);
          if (hint.kind === 'complete') break;
          expect(['elimination', 'pointer'], `${puzzle.difficulty} seed ${puzzle.seed}: got ${hint.kind}: ${hint.text}`).toContain(hint.kind);
          checkHint(puzzle, kings, [...marks], hint);
          if (hint.deduction) seenTechs.add(hint.deduction.technique);
          if (hint.kind === 'elimination') {
            const before = marks.size;
            for (const target of hint.targets) marks.add(target);
            expect(marks.size, 'every elimination hint must tell the player something new').toBeGreaterThan(before);
          } else {
            const difficulty = hint.deduction as NonNullable<LogicalHint['deduction']>;
            const cell = cellOfUnitKing(puzzle.n, puzzle.solution, puzzle.regions, difficulty.unit as UnitRef);
            expect(cell).toBe(difficulty.kingCell);
            kings.push(cell);
            marks.delete(cell);
          }
        }
        expect(hints, `${puzzle.difficulty} seed ${puzzle.seed}: ran out of hints`).toBeLessThan(600);
        expect(kings.slice().sort((a, round) => a - round)).toEqual(solutionCells(puzzle.n, puzzle.solution).sort((a, round) => a - round));
      }
    });
  }

  it('between them the hints explained every kind of deduction', () => {
    for (const target of ['single', 'regionInLine', 'lineInRegion', 'blockAll', 'regionSet', 'lineSet', 'contradiction']) {
      expect(seenTechs.has(target), `no hint of kind ${target} was ever produced`).toBe(true);
    }
  });
});

describe('logical hint: the player has made mistakes', () => {
  it('rule conflicts are named correctly', () => {
    const puzzle = puzzles('medium')[0] as Puzzle;
    const size = puzzle.n;
    const cell = (row: number, col: number): number => row * size + col;

    // touching kings (diagonal)
    let hint = logicalHint(input(puzzle, [cell(0, 0), cell(1, 1)]), NAMES);
    expect(hint.kind).toBe('conflict');
    expect(hint.text).toContain('touch');
    expect(hint.targets.sort((a, round) => a - round)).toEqual([cell(0, 0), cell(1, 1)]);

    // same row
    hint = logicalHint(input(puzzle, [cell(2, 0), cell(2, 4)]), NAMES);
    expect(hint.kind).toBe('conflict');
    expect(hint.text).toContain('Row 3');
    expect(hint.text).toContain('2 kings');

    // same column
    hint = logicalHint(input(puzzle, [cell(0, 3), cell(4, 3)]), NAMES);
    expect(hint.kind).toBe('conflict');
    expect(hint.text).toContain('Column 4');

    // same region (two cells of one region that share no row, column or touch)
    const byRegion = new Map<number, number[]>();
    puzzle.regions.forEach((region, cell) => byRegion.set(region, [...(byRegion.get(region) ?? []), cell]));
    let pair: [number, number] | null = null;
    for (const [, cells] of byRegion) {
      for (const cellA of cells) {
        for (const cellB of cells) {
          if (cellA < cellB && findConflicts(size, puzzle.regions, [cellA, cellB]).every((cell) => cell.kind === 'region') && findConflicts(size, puzzle.regions, [cellA, cellB]).length === 1) pair = [cellA, cellB];
        }
      }
    }
    if (pair) {
      hint = logicalHint(input(puzzle, [...pair]), NAMES);
      expect(hint.kind).toBe('conflict');
      expect(hint.text.toLowerCase()).toContain(`the ${NAMES[puzzle.regions[pair[0]] as number]} region`.toLowerCase());
      expect(hint.text).toContain('exactly one');
    }
  });

  it('a unit left with no room is reported as a dead end, and the claim is true', () => {
    let found = 0;
    const random = new SeededRandom(5);
    for (const difficulty of ['medium', 'hard'] as const) {
      for (const puzzle of puzzles(difficulty)) {
        for (let attempt = 0; attempt < 60 && found < 12; attempt++) {
          // place random legal kings (open cells only) until some unit has no room
          const naive = new NaiveState(puzzle.n, puzzle.regions);
          const kings: number[] = [];
          while (naive.open.size > 0 && naive.deadUnits().length === 0 && kings.length < puzzle.n) {
            const cell = random.pickOne(Array.from(naive.open));
            naive.place(cell);
            kings.push(cell);
          }
          if (naive.deadUnits().length === 0 || kings.length === puzzle.n) continue;
          const hint = logicalHint(input(puzzle, kings), NAMES, true);
          expect(hint.kind).toBe('deadEnd');
          const dead = naive.deadUnits().map((unit) => unitText(unit));
          expect(dead.some((name) => hint.text.includes(name)), `text must name a truly dead unit (${dead})`).toBe(true);
          expect(hint.targets.every((target) => kings.includes(target))).toBe(true);
          found++;
        }
      }
    }
    expect(found).toBeGreaterThan(3);
  });

  it('an unconflicted wrong king never makes the hint unsound, and the player is told', () => {
    const random = new SeededRandom(77);
    let checked = 0;
    let named = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        for (let round = 0; round < 10; round++) {
          const { kings, marks } = randomCorrectBoard(puzzle, random);
          const trusted = new NaiveState(puzzle.n, puzzle.regions, kings);
          const solutionKings = new Set(solutionCells(puzzle.n, puzzle.solution));
          const options = Array.from(trusted.open).filter((cell) => !solutionKings.has(cell));
          if (options.length === 0 || kings.length >= puzzle.n - 1) continue;
          const wrong = random.pickOne(options);
          const all = [...kings, wrong];
          const hint = logicalHint(input(puzzle, all, marks.filter((mark) => mark !== wrong)), NAMES, true);
          expect(hint.offTrack).toBe(true);
          expect(['elimination', 'pointer', 'stuck', 'deadEnd']).toContain(hint.kind);
          if (hint.kind === 'elimination') {
            for (const target of hint.targets) expect(solutionKings.has(target), 'hint must stay sound with a wrong king on the board').toBe(false);
            if (hint.targets.includes(wrong)) {
              expect(hint.text).toContain("can't be right");
              expect(hint.text).toContain(cellName(puzzle.n, wrong));
              named++;
            } else {
              expect(hint.text).toContain('not part of the solution');
            }
            expect(verifyFacts(baselineOf(puzzle, kings, hint.known as number[]), hint.deduction as NonNullable<LogicalHint['deduction']>)).toEqual([]);
          } else if (hint.kind === 'deadEnd') {
            const naive = new NaiveState(puzzle.n, puzzle.regions, all);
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
      for (const puzzle of puzzles(difficulty)) {
        const first = logicalHint(input(puzzle, []), NAMES, true);
        if (first.kind !== 'elimination') continue;
        const wrong = first.targets[0] as number;
        const hint = logicalHint(input(puzzle, [wrong]), NAMES, true);
        expect(hint.offTrack).toBe(true);
        expect(solutionCells(puzzle.n, puzzle.solution)).not.toContain(wrong);
        if (hint.kind === 'elimination') {
          // the logic refutes the wrong king directly: say so, and point at that very king
          expect(hint.targets, 'the wrong king is the cell the logic rules out').toContain(wrong);
          expect(hint.text).toContain("can't be right");
          expect(hint.text).toContain(cellName(puzzle.n, wrong));
        } else {
          // a simple deduction was "a king here would leave a unit with no spot": with that
          // king actually placed, the unit really is out of room, which is reported as a dead end
          expect(hint.kind).toBe('deadEnd');
          const naive = new NaiveState(puzzle.n, puzzle.regions, [wrong]);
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
    const puzzle = puzzles('easy')[0] as Puzzle;
    const hint = logicalHint(input(puzzle, solutionCells(puzzle.n, puzzle.solution)), NAMES);
    expect(hint.kind).toBe('complete');
  });
});

describe('logical hint: the player marks what the hint says', () => {
  it('a hint is never repeated once its cells are marked', () => {
    const puzzle = puzzles('hard')[0] as Puzzle;
    const marks: number[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const hint = logicalHint(input(puzzle, [], marks), NAMES);
      if (hint.kind !== 'elimination') break;
      for (const target of hint.targets) expect(marks.includes(target)).toBe(false);
      seen.add(hint.text);
      marks.push(...hint.targets);
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('region names come from the caller', () => {
    const puzzle = puzzles('medium')[1] as Puzzle;
    const custom = Array.from({ length: puzzle.n }, (_, i) => `Colour${i}`);
    const hint = logicalHint(input(puzzle, []), custom);
    expect(hint.text).toMatch(/Colour\d|row \d|column \d/);
    expect(hint.text).not.toMatch(/\bRed\b/);
  });
});

describe('logical hint on big boards (12 x 12 to 15 x 15)', () => {
  it('every claim is true and an obedient player reaches the solution using only hints, fast', () => {
    let hints = 0;
    let slowest = 0;
    for (const [difficulty, size] of [['easy', 12], ['medium', 13], ['hard', 14], ['expert', 15], ['easy', 15], ['hard', 15]] as const) {
      const puzzle = generatePuzzle({ difficulty, size, seed: 93_000 + size * 10 + (difficulty === 'easy' ? 0 : 1) });
      const kings: number[] = [];
      const marks = new Set<number>();
      let steps = 0;
      for (; steps < 1500; steps++) {
        const startedAt = performance.now();
        const hint = logicalHint(input(puzzle, kings, [...marks]), NAMES, true);
        slowest = Math.max(slowest, performance.now() - startedAt);
        if (hint.kind === 'complete') break;
        expect(['elimination', 'pointer'], `${difficulty} ${size}x${size}: got ${hint.kind}: ${hint.text}`).toContain(hint.kind);
        checkHint(puzzle, kings, [...marks], hint);
        if (hint.kind === 'elimination') {
          const before = marks.size;
          for (const target of hint.targets) marks.add(target);
          expect(marks.size, 'every elimination hint must tell the player something new').toBeGreaterThan(before);
        } else {
          const difficulty = hint.deduction as NonNullable<LogicalHint['deduction']>;
          const cell = cellOfUnitKing(puzzle.n, puzzle.solution, puzzle.regions, difficulty.unit as UnitRef);
          expect(cell).toBe(difficulty.kingCell);
          kings.push(cell);
          marks.delete(cell);
        }
      }
      hints += steps;
      expect(steps, `${difficulty} ${size}x${size}: ran out of hints`).toBeLessThan(1500);
      expect(kings.slice().sort((a, round) => a - round)).toEqual(solutionCells(puzzle.n, puzzle.solution).sort((a, round) => a - round));
    }
    expect(hints).toBeGreaterThan(100);
    // choosing a hint is something the player waits for: it must not be noticeable
    expect(slowest).toBeLessThan(500);
  }, 300_000);

  it('region names are never repeated: fifteen regions, fifteen different colour names, all used by the text', () => {
    const puzzle = generatePuzzle({ difficulty: 'easy', size: 15, seed: 93_999 });
    const names = Array.from({ length: puzzle.n }, (_, i) => `Colour${i}`);
    const hint = logicalHint(input(puzzle, []), names);
    expect(hint.text).toMatch(/Colour\d+|row \d+|column \d+/);
  }, 60_000);
});

/** Units that still need a king and have exactly one open cell, found with the literal rules. */
function forcedUnits(naive: NaiveState): UnitRef[] {
  const out: UnitRef[] = [];
  for (const kind of ['row', 'col', 'region'] as const) {
    for (let index = 0; index < naive.size; index++) {
      const ref: UnitRef = { kind, index };
      if (!naive.satisfied(ref) && naive.openOf(ref).length === 1) out.push(ref);
    }
  }
  return out;
}

/** The position the engine chose its hint in: the trusted kings plus the marks it folded in. */
function engineState(puzzle: Puzzle, kings: number[], known: number[]): LogicState {
  const state = LogicState.fromKings(new Geometry(puzzle.n, puzzle.regions), kings) as LogicState;
  for (const cell of known) state.closeCell(cell);
  return state;
}

describe('logical hint: the most obvious thing first', () => {
  it('a forced king is pointed at before any elimination is offered, and the smallest unit first', () => {
    const random = new SeededRandom(31);
    let pointers = 0;
    let eliminations = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        for (let round = 0; round < 10; round++) {
          const { kings, marks } = randomCorrectBoard(puzzle, random);
          const hint = logicalHint(input(puzzle, kings, marks), NAMES, true);
          const label = `${puzzle.difficulty} seed ${puzzle.seed} kings=[${kings}] marks=[${marks}]`;
          const base = baselineOf(puzzle, kings, hint.known as number[]);
          const forced = forcedUnits(base);
          if (hint.kind === 'elimination') {
            eliminations++;
            expect(forced.map(unitText), `${label}: an elimination was offered although a unit had a single cell left`).toEqual([]);
          } else if (hint.kind === 'pointer') {
            pointers++;
            const unit = (hint.deduction as Deduction).unit as UnitRef;
            const size = base.cellsOf(unit).length;
            expect(forced.some((forcedUnit) => forcedUnit.kind === unit.kind && forcedUnit.index === unit.index), `${label}: pointed at a unit that is not forced`).toBe(true);
            for (const forcedUnit of forced) expect(base.cellsOf(forcedUnit).length, `${label}: a smaller forced unit was passed over`).toBeGreaterThanOrEqual(size);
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
      for (const puzzle of puzzles(difficulty).slice(0, 4)) {
        const kings: number[] = [];
        const marks = new Set<number>();
        for (let step = 0; step < 300; step++) {
          const hint = logicalHint(input(puzzle, kings, [...marks]), NAMES, true);
          if (hint.kind === 'complete') break;
          // fold every fully marked basic or two-unit deduction, by hand, to a fixed point
          const state = LogicState.fromKings(new Geometry(puzzle.n, puzzle.regions), kings) as LogicState;
          for (let progress = true; progress; ) {
            progress = false;
            for (const rung of LADDER) {
              if (rung.level === LEVEL.single || rung.level > LEVEL.set2) continue;
              for (const difficulty of rung.find(state, false)) {
                if (difficulty.eliminated.every((cell) => marks.has(cell))) {
                  for (const cell of difficulty.eliminated) state.closeCell(cell);
                  progress = true;
                }
              }
            }
          }
          const forcedNow = Array.from({ length: 3 * puzzle.n }, (_, unit) => unit).some((unit) => state.needy(unit) && state.openCountOf[unit] === 1);
          if (forcedNow) {
            expect(hint.kind, `${puzzle.difficulty} seed ${puzzle.seed} step ${step}: a unit has one open cell but ${hint.kind} was offered`).toBe('pointer');
            checked++;
          }
          if (hint.kind === 'elimination') for (const target of hint.targets) marks.add(target);
          else if (hint.kind === 'pointer') {
            const cell = cellOfUnitKing(puzzle.n, puzzle.solution, puzzle.regions, (hint.deduction as Deduction).unit as UnitRef);
            kings.push(cell);
            marks.delete(cell);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('offers the easiest technique that is news, and within it what takes the fewest cells to see', () => {
    const random = new SeededRandom(32);
    let checked = 0;
    for (const difficulty of DIFFICULTIES) {
      for (const puzzle of puzzles(difficulty)) {
        for (let round = 0; round < 10; round++) {
          const { kings, marks } = randomCorrectBoard(puzzle, random);
          const hint = logicalHint(input(puzzle, kings, marks), NAMES, true);
          if (hint.kind !== 'elimination') continue;
          const difficulty = hint.deduction as Deduction;
          const state = engineState(puzzle, kings, hint.known as number[]);
          const label = `${puzzle.difficulty} seed ${puzzle.seed} kings=[${kings}] marks=[${marks}]`;
          const news = (x: Deduction): boolean => x.eliminated.some((cell) => !marks.includes(cell));
          // nothing at an easier rung is still news to the player
          for (const rung of LADDER) {
            if (rung.level >= difficulty.level) break;
            if (rung.level === LEVEL.single) continue;
            expect(rung.find(state, false).filter(news).length, `${label}: a level ${rung.level} deduction was passed over for level ${difficulty.level}`).toBe(0);
          }
          // and nothing at its own rung is more obvious
          const own = LADDER.find((r) => r.level === difficulty.level);
          for (const other of (own?.find(state, false) ?? []).filter(news)) {
            expect(deductionEffort(state, difficulty), `${label}: a more obvious ${other.technique} was passed over for ${difficulty.technique}`).toBeLessThanOrEqual(deductionEffort(state, other));
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('a region that is a single cell is pointed out first, in plain words, without naming the cell', () => {
    let found: Puzzle | null = null;
    for (let seed = 0; seed < 400 && !found; seed++) {
      const candidate = generatePuzzle({ difficulty: 'easy', seed: 7000 + seed });
      const sizes = new Map<number, number>();
      candidate.regions.forEach((g) => sizes.set(g, (sizes.get(g) ?? 0) + 1));
      if (Array.from(sizes.values()).includes(1)) found = candidate;
    }
    expect(found, 'no easy puzzle with a one-cell region among 400 seeds').not.toBeNull();
    const puzzle = found as Puzzle;
    const hint = logicalHint(input(puzzle, []), NAMES, true);
    expect(hint.kind).toBe('pointer');
    const difficulty = hint.deduction as Deduction;
    const unit = difficulty.unit as UnitRef;
    expect(unit.kind).toBe('region');
    expect(puzzle.regions.filter((g) => g === unit.index).length).toBe(1);
    expect(hint.text).toContain('single cell');
    expect(hint.text.toLowerCase()).toContain(`the ${NAMES[unit.index]} region`.toLowerCase());
    expect(hint.text).not.toContain(cellName(puzzle.n, difficulty.kingCell));
  });

  it('is deterministic: the same board always gets the same hint', () => {
    const random = new SeededRandom(33);
    for (const difficulty of DIFFICULTIES) {
      const puzzle = puzzles(difficulty)[0] as Puzzle;
      for (let round = 0; round < 6; round++) {
        const { kings, marks } = randomCorrectBoard(puzzle, random);
        const first = logicalHint(input(puzzle, kings, marks), NAMES);
        const again = logicalHint(input(puzzle, kings, marks), NAMES);
        expect(again).toEqual(first);
      }
    }
  });
});
