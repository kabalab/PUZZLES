/**
 * The logical hint.
 *
 * It never places or names a king. It explains one real deduction about the current board:
 *   - a cell that cannot hold a king, and why (the same ladder that grades the puzzle),
 *   - or, if the player's own kings already break a rule or leave a unit with no room, that.
 *
 * Soundness rules:
 *   - Deductions are computed from the player's kings that agree with the solution ("trusted"
 *     kings), so an explanation is never built on a king that is actually wrong.
 *   - Player marks (X) are never trusted as input; they are only used to avoid telling the
 *     player something they have already marked.
 *   - "related" cells are whole units (every cell of a region, row or column), never just the
 *     open cells, so a hint cannot accidentally point at a forced king.
 *
 * Which deduction gets explained is decided in hintChoice.ts.
 */
import { findConflicts, cellOf, colOf, rowOf, type Conflict } from './board';
import { LEVEL, type Deduction } from './deduction';
import {
  cellName,
  explainDeadEnd,
  explainElimination,
  explainPointer,
  explainTooMany,
  explainTouch,
  type NameContext,
} from './explain';
import { chooseStep, type Candidate } from './hintChoice';
import { LogicState } from './logicState';
import { traceAssumption } from './techniques';
import { Geometry, type UnitRef } from './unitGeometry';

export type HintKind = 'conflict' | 'deadEnd' | 'elimination' | 'pointer' | 'complete' | 'stuck';

export interface HintInput {
  n: number;
  regions: readonly number[];
  solution: readonly number[];
  /** Cells holding a king (placed by the player or revealed). */
  kings: readonly number[];
  /** Cells the player has marked with X. */
  marks: readonly number[];
}

type AssumptionTrace = { chain: Deduction[]; emptied: UnitRef };

export interface LogicalHint {
  kind: HintKind;
  text: string;
  /** Cells that cannot hold a king (or kings that conflict). Highlighted strongly. */
  targets: number[];
  /** Cells that explain the deduction (whole units). Highlighted softly. */
  related: number[];
  /** True when the player has a king that is not part of the solution. */
  offTrack: boolean;
  /** The underlying deduction. Only filled in when `debug` is requested (tests); never render it. */
  deduction?: Deduction;
  /** For assumption hints: the recorded chain of consequences. Debug only, like `deduction`. */
  trace?: AssumptionTrace;
  /** Cells the player had already marked that were folded in as proven facts. Debug only. */
  known?: number[];
}

function cellsOf(geometry: Geometry, refs: readonly UnitRef[]): number[] {
  const cells = new Set<number>();
  for (const ref of refs) for (const cell of geometry.unitCells[geometry.unitId(ref)] as number[]) cells.add(cell);
  return Array.from(cells).sort((a, b) => a - b);
}

function relatedUnits(deduction: Deduction): UnitRef[] {
  switch (deduction.technique) {
    case 'regionInLine':
    case 'lineInRegion':
      return [deduction.unit as UnitRef, deduction.host as UnitRef];
    case 'regionSet':
    case 'lineSet':
      return [...(deduction.units as UnitRef[]), ...(deduction.hostUnits as UnitRef[])];
    case 'contradiction':
      return [deduction.emptied as UnitRef];
    default:
      return deduction.unit ? [deduction.unit] : [];
  }
}

const CONFLICT_ORDER: Readonly<Record<string, number>> = { touch: 0, region: 1, row: 2, col: 3 };

function conflictHint(input: HintInput, conflicts: Conflict[], geometry: Geometry, naming: NameContext): LogicalHint {
  const first = conflicts.slice().sort((a, b) => (CONFLICT_ORDER[a.kind] as number) - (CONFLICT_ORDER[b.kind] as number))[0] as Conflict;
  if (first.kind === 'touch') {
    const [kingA, kingB] = first.cells as [number, number];
    return { kind: 'conflict', text: explainTouch(input.n, kingA, kingB), targets: [kingA, kingB], related: [], offTrack: true };
  }
  const ref: UnitRef = { kind: first.kind, index: first.index };
  return {
    kind: 'conflict',
    text: explainTooMany(ref, first.cells.length, naming),
    targets: first.cells.slice(),
    related: cellsOf(geometry, [ref]),
    offTrack: true,
  };
}

/** The player's kings leave `deadUnit` with no room at all. */
function deadEndHint(input: HintInput, deadUnit: number, geometry: Geometry, naming: NameContext): LogicalHint {
  const unit = geometry.unitRef(deadUnit);
  const cells = geometry.unitCells[deadUnit] as number[];
  const culprits = input.kings.filter((king) => cells.some((cell) => cell === king || geometry.isPeer(king, cell)));
  return {
    kind: 'deadEnd',
    text: explainDeadEnd(unit, naming),
    targets: culprits,
    related: cellsOf(geometry, [unit]),
    offTrack: true,
  };
}

const OFF_TRACK_NOTE = " Also, at least one king you've placed is not part of the solution.";

interface HintContext {
  input: HintInput;
  geometry: Geometry;
  names: NameContext;
  trusted: LogicState;
  wrong: ReadonlySet<number>;
  offTrack: boolean;
  known: number[];
  debug: boolean;
}

function eliminationHint(context: HintContext, candidate: Candidate): LogicalHint {
  const { deduction, targets } = candidate;
  let trace: AssumptionTrace | undefined;
  if (deduction.technique === 'contradiction') {
    const innerMax = (deduction.depth as number) >= 2 ? LEVEL.set2 : LEVEL.basic;
    trace = traceAssumption(context.trusted, targets[0] as number, innerMax) ?? undefined;
  }
  const hitsWrong = targets.filter((cell) => context.wrong.has(cell));
  let text = explainElimination(deduction, targets.length, context.names, trace);
  if (hitsWrong.length > 0) {
    text = `One of the kings you placed (${cellName(context.input.n, hitsWrong[0] as number)}) can't be right. ${text}`;
  } else if (context.offTrack) {
    text += OFF_TRACK_NOTE;
  }
  return {
    kind: 'elimination',
    text,
    targets,
    related: cellsOf(context.geometry, relatedUnits(deduction)),
    offTrack: context.offTrack,
    deduction: context.debug ? deduction : undefined,
    trace: context.debug ? trace : undefined,
    known: context.debug ? context.known : undefined,
  };
}

/** Only forced kings remain: point at the unit, never at the cell. */
function pointerHint(context: HintContext, deduction: Deduction): LogicalHint {
  const unit = deduction.unit as UnitRef;
  const unitSize = (context.geometry.unitCells[context.geometry.unitId(unit)] as number[]).length;
  return {
    kind: 'pointer',
    text: explainPointer(unit, context.names, unitSize) + (context.offTrack ? OFF_TRACK_NOTE : ''),
    targets: [],
    related: cellsOf(context.geometry, [unit]),
    offTrack: context.offTrack,
    deduction: context.debug ? deduction : undefined,
    known: context.debug ? context.known : undefined,
  };
}

export function logicalHint(input: HintInput, regionNames: readonly string[], debug = false): LogicalHint {
  const { n: size, regions, solution } = input;
  const naming: NameContext = { size, regionNames };
  const geometry = new Geometry(size, regions);

  // 1. the player's own kings break a rule
  const conflicts = findConflicts(size, regions, input.kings);
  if (conflicts.length > 0) return conflictHint(input, conflicts, geometry, naming);

  // 2. everything is placed
  if (input.kings.length === size) {
    return { kind: 'complete', text: 'Every king is placed and nothing conflicts. The puzzle is solved.', targets: [], related: [], offTrack: false };
  }

  // 3. the player's kings leave some unit with no room at all
  const deadUnit = (LogicState.fromKings(geometry, input.kings) as LogicState).deadUnit();
  if (deadUnit >= 0) return deadEndHint(input, deadUnit, geometry, naming);

  // 4. explain a real deduction, built only from kings that agree with the solution
  const isRight = (king: number): boolean => solution[rowOf(size, king)] === colOf(size, king);
  const wrongKings = input.kings.filter((king) => !isRight(king));
  const context: HintContext = {
    input,
    geometry,
    names: naming,
    trusted: LogicState.fromKings(geometry, input.kings.filter(isRight)) as LogicState,
    wrong: new Set(wrongKings),
    offTrack: wrongKings.length > 0,
    known: [],
    debug,
  };
  const step = chooseStep(context.trusted, new Set(input.marks), context.wrong, context.known);
  if (step && step.kind === 'elimination') return eliminationHint(context, step.candidate);
  if (step && step.kind === 'pointer') return pointerHint(context, step.deduction);

  return {
    kind: 'stuck',
    text: "I can't find a simple deduction from this position." + (context.offTrack ? OFF_TRACK_NOTE : ''),
    targets: [],
    related: [],
    offTrack: context.offTrack,
  };
}

/** Convenience for the UI and tests: the cell of a forced king for a pointer hint's unit. */
export function cellOfUnitKing(size: number, solution: readonly number[], regions: readonly number[], unit: UnitRef): number {
  if (unit.kind === 'row') return cellOf(size, unit.index, solution[unit.index] as number);
  if (unit.kind === 'col') return cellOf(size, solution.indexOf(unit.index), unit.index);
  for (let row = 0; row < size; row++) {
    const cell = cellOf(size, row, solution[row] as number);
    if (regions[cell] === unit.index) return cell;
  }
  return -1;
}
