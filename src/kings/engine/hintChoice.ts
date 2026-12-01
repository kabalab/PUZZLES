/**
 * Choosing which deduction a hint explains: the most obvious one the player has not already
 * acted on. hints.ts turns the choice into text.
 */
import { applyDeduction, LEVEL, type Deduction } from './deduction';
import { LADDER, type Rung } from './logic';
import type { LogicState } from './logicState';
import { findSingles } from './techniques';
import type { UnitRef } from './unitGeometry';

export interface Candidate {
  deduction: Deduction;
  /** The cells of the deduction the player has not marked yet: what the hint will point at. */
  targets: number[];
  /** How much looking the deduction takes. Lower is more obvious; see deductionEffort(). */
  effort: number;
  /** Once its cells are marked, some unit is down to one open cell: it leads to a forced king. */
  unlocks: boolean;
}

/*
 * What makes a hint "obvious". The ladder already says which technique is easier; on top of
 * that, inside one technique the player has to look at fewer cells when the units involved are
 * small, and does less mental subtraction when none of those cells has been closed by a king.
 * Within a rung: a region lying inside one line is spotted at a glance, a line whose open
 * cells all sit in one region needs a little more thought, and "a king here would leave that
 * unit with no spot" needs the most.
 */
const TECHNIQUE_ORDER: Readonly<Record<string, number>> = {
  regionInLine: 0,
  lineInRegion: 1,
  blockAll: 2,
  regionSet: 0,
  lineSet: 1,
  contradiction: 0,
  single: 0,
};
/** Effort per step of TECHNIQUE_ORDER; bigger than any cell load, so the order always wins. */
const ORDER_BAND = 1000;

/** Cells to look through in a unit: the open ones, plus half a cell for each closed one. */
function unitLoad(position: LogicState, ref: UnitRef): number {
  const id = position.geometry.unitId(ref);
  const total = (position.geometry.unitCells[id] as number[]).length;
  const open = position.openCountOf[id] as number;
  return open + 0.5 * (total - open);
}

/**
 * How much effort a deduction asks of the player, in `position`. Lower is more obvious.
 * Only meant for comparing deductions of the same rung of the ladder.
 */
export function deductionEffort(position: LogicState, deduction: Deduction): number {
  let load: number;
  if (deduction.technique === 'regionSet' || deduction.technique === 'lineSet') {
    load = (deduction.units as UnitRef[]).reduce((sum, unit) => sum + unitLoad(position, unit), 0);
  } else if (deduction.technique === 'contradiction') {
    load = deduction.steps ?? 0; // a shorter chain of consequences is easier to follow
  } else {
    load = deduction.unit ? unitLoad(position, deduction.unit) : 0;
  }
  return (TECHNIQUE_ORDER[deduction.technique] ?? 0) * ORDER_BAND + load;
}

function candidatesOf(position: LogicState, found: readonly Deduction[], marked: ReadonlySet<number>): Candidate[] {
  const candidates: Candidate[] = [];
  for (const deduction of found) {
    const targets = deduction.eliminated.filter((cell) => !marked.has(cell));
    if (targets.length === 0) continue;
    const after = position.clone();
    applyDeduction(after, deduction);
    candidates.push({ deduction, targets, effort: deductionEffort(position, deduction), unlocks: findSingles(after, true).length > 0 });
  }
  return candidates;
}

/** Most obvious first; ties go to the one that leads to a king, then to the one that clears more. */
const byObviousness = (a: Candidate, b: Candidate): number =>
  a.effort - b.effort ||
  Number(b.unlocks) - Number(a.unlocks) ||
  b.targets.length - a.targets.length ||
  (a.targets[0] as number) - (b.targets[0] as number);

/** Apply every deduction in `found` whose cells the player has all marked. Returns true if any was applied. */
function applyMarkedDeductions(position: LogicState, found: readonly Deduction[], marked: ReadonlySet<number>, known: number[]): boolean {
  let folded = false;
  for (const deduction of found) {
    if (deduction.eliminated.every((cell) => marked.has(cell))) {
      applyDeduction(position, deduction);
      known.push(...deduction.eliminated);
      folded = true;
    }
  }
  return folded;
}

/**
 * Fold in the eliminations the player has already marked. They are facts the ladder proves
 * anyway (the marks only decide whether it is news), and a mark can leave a unit with a single
 * open cell, which is exactly the kind of thing that should be pointed out next. Returns true
 * if anything was folded, because the position has changed and must be looked at again.
 */
function foldMarked(position: LogicState, rungs: readonly Rung[], marked: ReadonlySet<number>, known: number[]): boolean {
  for (const rung of rungs) {
    if (applyMarkedDeductions(position, rung.find(position, false), marked, known)) return true;
  }
  return false;
}

/**
 * A unit with exactly one open cell. The smaller the unit, the less there is to look through;
 * among equals a region comes before a row and a row before a column.
 */
function forcedKing(position: LogicState): Deduction | null {
  const geometry = position.geometry;
  const size = geometry.size;
  let best: { deduction: Deduction; unitSize: number; rank: number } | null = null;
  for (let unit = 0; unit < 3 * size; unit++) {
    if (!position.needy(unit) || position.openCountOf[unit] !== 1) continue;
    const unitSize = (geometry.unitCells[unit] as number[]).length;
    const rank = unit >= 2 * size ? 0 : unit < size ? 1 : 2;
    if (best && (unitSize > best.unitSize || (unitSize === best.unitSize && rank >= best.rank))) continue;
    const cell = position.openCellsOf(unit)[0] as number;
    best = {
      deduction: { technique: 'single', level: LEVEL.single, kingCell: cell, eliminated: [], unit: geometry.unitRef(unit) },
      unitSize,
      rank,
    };
  }
  return best ? best.deduction : null;
}

export type HintStep = { kind: 'elimination'; candidate: Candidate } | { kind: 'pointer'; deduction: Deduction } | null;

/** Upper bound on fold-and-look-again rounds; each round folds at least one marked deduction. */
const MAX_FOLD_ROUNDS = 5000;

/**
 * Decide what to tell the player, working on `position`: the trusted position plus the
 * eliminations the player has already marked (recorded in `known`).
 *
 * Most obvious first:
 *   1. a mistake the logic can show (a king the player placed that is ruled out),
 *   2. a forced king: a unit with a single open cell left,
 *   3. the easiest basic elimination (a region inside one line, ...), then two-unit sets,
 *   4. only then the harder techniques, again easiest rung first.
 * Inside a rung the deduction involving the fewest cells comes first.
 */
export function chooseStep(position: LogicState, marked: ReadonlySet<number>, wrong: ReadonlySet<number>, known: number[]): HintStep {
  const rungs = LADDER.filter((rung) => rung.level !== LEVEL.single);
  const easyRungs = rungs.filter((rung) => rung.level <= LEVEL.set2);
  const hardRungs = rungs.filter((rung) => rung.level > LEVEL.set2);
  const hitsWrong = (candidate: Candidate): boolean => candidate.targets.some((cell) => wrong.has(cell));

  for (let round = 0; round < MAX_FOLD_ROUNDS; round++) {
    if (foldMarked(position, easyRungs, marked, known)) continue;
    const easyNews = easyRungs.map((rung) => candidatesOf(position, rung.find(position, false), marked));

    for (const candidates of easyNews) {
      const showsMistake = candidates.filter(hitsWrong).sort(byObviousness);
      if (showsMistake.length > 0) return { kind: 'elimination', candidate: showsMistake[0] as Candidate };
    }

    const forced = forcedKing(position);
    if (forced) return { kind: 'pointer', deduction: forced };

    for (const candidates of easyNews) {
      if (candidates.length > 0) return { kind: 'elimination', candidate: candidates.sort(byObviousness)[0] as Candidate };
    }

    let folded = false;
    for (const rung of hardRungs) {
      const found = rung.find(position, false);
      if (found.length === 0) continue;
      folded = applyMarkedDeductions(position, found, marked, known);
      if (folded) break;
      const candidates = candidatesOf(position, found, marked);
      const showsMistake = candidates.filter(hitsWrong);
      return { kind: 'elimination', candidate: (showsMistake.length > 0 ? showsMistake : candidates).sort(byObviousness)[0] as Candidate };
    }
    if (!folded) return null;
  }
  return null;
}
