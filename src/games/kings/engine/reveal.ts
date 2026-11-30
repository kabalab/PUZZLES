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
import { applyDeduction, Geometry, LEVEL, LogicState, nextDeduction } from './logic';
import type { Rng } from '../../../shared/rng';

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

function easyClosure(s: LogicState): void {
  for (;;) {
    if (s.isSolved() || s.deadUnit() >= 0) return;
    const d = nextDeduction(s, LEVEL.basic);
    if (!d) return;
    applyDeduction(s, d);
  }
}

const openCount = (s: LogicState): number => {
  let c = 0;
  for (let i = 0; i < s.open.length; i++) c += s.open[i] as number;
  return c;
};

export function chooseReveal(input: RevealInput, rng?: Rng): RevealChoice | null {
  const { n, regions, solution, kings } = input;
  const onBoard = new Set(kings);
  const candidates = solutionCells(n, solution).filter((cell) => !onBoard.has(cell));
  if (candidates.length === 0) return null;

  const g = new Geometry(n, regions);
  const isRight = (k: number): boolean => solution[rowOf(n, k)] === colOf(n, k);
  const wrongKings = kings.filter((k) => !isRight(k));
  const base = LogicState.fromKings(g, kings.filter(isRight)) as LogicState;
  const baseClosure = base.clone();
  easyClosure(baseClosure);
  const baseKings = baseClosure.kings.length;
  const baseOpen = openCount(base);

  const scored = candidates.map((cell) => {
    const remove = wrongKings.filter(
      (w) =>
        rowOf(n, w) === rowOf(n, cell) ||
        colOf(n, w) === colOf(n, cell) ||
        regions[w] === regions[cell] ||
        touching(n, w, cell),
    );
    const placed = base.clone();
    placed.place(cell);
    const closed = baseOpen - openCount(placed);
    easyClosure(placed);
    return { cell, remove, gain: placed.kings.length - baseKings, closed, tie: rng ? rng.float() : cell };
  });

  scored.sort(
    (a, b) => a.remove.length - b.remove.length || b.gain - a.gain || b.closed - a.closed || a.tie - b.tie,
  );
  const best = scored[0] as (typeof scored)[number];
  return { cell: best.cell, remove: best.remove, gain: best.gain };
}
