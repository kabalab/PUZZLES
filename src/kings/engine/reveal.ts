/**
 * Reveal King: pick one correct king that is not on the board yet.
 *
 * "Helpful" is measured, not guessed. For every candidate we ask: if this king were placed,
 * how many *additional* kings would the easy techniques (singles and basic eliminations) then
 * be able to place that they cannot place right now? A king the player could already deduce
 * with easy techniques gains nothing; a king that unlocks a cascade gains a lot. Ties go to the
 * king that closes the most cells, then to a seeded random choice.
 */
import { solutionCells, touching, colOf, rowOf } from './board';
import { applyDeduction, LEVEL } from './deduction';
import { Geometry } from './unitGeometry';
import { LogicState } from './logicState';
import { nextDeduction } from './logic';
import type { SeededRandom } from '../../common/utils/random';

export interface RevealInput {
  n: number;
  regions: readonly number[];
  solution: readonly number[];
  /** Cells currently holding a king. */
  kings: readonly number[];
}

export interface RevealChoice {
  /** The correct cell to place a king in. */
  cell: number;
  /** Wrong kings that conflict with it and must be taken off the board first. */
  remove: number[];
  /** How many extra kings the easy techniques can place after this one (0 = nothing unlocked). */
  gain: number;
}

function easyClosure(state: LogicState): void {
  for (;;) {
    if (state.isSolved() || state.deadUnit() >= 0) return;
    const deduction = nextDeduction(state, LEVEL.basic);
    if (!deduction) return;
    applyDeduction(state, deduction);
  }
}

const countOpenCells = (state: LogicState): number => {
  let count = 0;
  for (let i = 0; i < state.open.length; i++) count += state.open[i] as number;
  return count;
};

export function chooseReveal(input: RevealInput, random?: SeededRandom): RevealChoice | null {
  const { n: size, regions, solution, kings } = input;
  const onBoard = new Set(kings);
  const candidates = solutionCells(size, solution).filter((cell) => !onBoard.has(cell));
  if (candidates.length === 0) return null;

  const geometry = new Geometry(size, regions);
  const isRight = (king: number): boolean => solution[rowOf(size, king)] === colOf(size, king);
  const wrongKings = kings.filter((king) => !isRight(king));
  const base = LogicState.fromKings(geometry, kings.filter(isRight)) as LogicState;
  const baseClosure = base.clone();
  easyClosure(baseClosure);
  const baseKings = baseClosure.kings.length;
  const baseOpen = countOpenCells(base);

  const scored = candidates.map((cell) => {
    const remove = wrongKings.filter(
      (wrongKing) =>
        rowOf(size, wrongKing) === rowOf(size, cell) ||
        colOf(size, wrongKing) === colOf(size, cell) ||
        regions[wrongKing] === regions[cell] ||
        touching(size, wrongKing, cell),
    );
    const placed = base.clone();
    placed.place(cell);
    const closed = baseOpen - countOpenCells(placed);
    easyClosure(placed);
    return { cell, remove, gain: placed.kings.length - baseKings, closed, tie: random ? random.nextFloat() : cell };
  });

  scored.sort(
    (a, b) => a.remove.length - b.remove.length || b.gain - a.gain || b.closed - a.closed || a.tie - b.tie,
  );
  const best = scored[0] as (typeof scored)[number];
  return { cell: best.cell, remove: best.remove, gain: best.gain };
}
