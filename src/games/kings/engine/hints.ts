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
 */
import { findConflicts, cellOf, colOf, rowOf, type Conflict } from './board';
import {
  cellName,
  explainDeadEnd,
  explainElimination,
  explainPointer,
  explainTooMany,
  explainTouch,
  type NameContext,
} from './explain';
import {
  applyDeduction,
  findSingles,
  Geometry,
  LADDER,
  LEVEL,
  LogicState,
  traceAssumption,
  type Deduction,
  type UnitRef,
} from './logic';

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
  trace?: { chain: Deduction[]; emptied: UnitRef };
  /** Cells the player had already marked that were folded in as proven facts. Debug only. */
  known?: number[];
}

function cellsOf(g: Geometry, refs: readonly UnitRef[]): number[] {
  const out = new Set<number>();
  for (const ref of refs) for (const c of g.unitCells[g.unitId(ref)] as number[]) out.add(c);
  return Array.from(out).sort((a, b) => a - b);
}

function relatedUnits(d: Deduction): UnitRef[] {
  switch (d.tech) {
    case 'regionInLine':
    case 'lineInRegion':
      return [d.unit as UnitRef, d.host as UnitRef];
    case 'regionSet':
    case 'lineSet':
      return [...(d.units as UnitRef[]), ...(d.others as UnitRef[])];
    case 'contradiction':
      return [d.emptied as UnitRef];
    default:
      return d.unit ? [d.unit] : [];
  }
}

interface Candidate {
  d: Deduction;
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
const BAND = 1000;

/** Cells to look through in a unit: the open ones, plus half a cell for each closed one. */
function unitLoad(sim: LogicState, ref: UnitRef): number {
  const id = sim.g.unitId(ref);
  const total = (sim.g.unitCells[id] as number[]).length;
  const open = sim.openCount[id] as number;
  return open + 0.5 * (total - open);
}

/**
 * How much effort a deduction asks of the player, in `sim`'s position. Lower is more obvious.
 * Only meant for comparing deductions of the same rung of the ladder.
 */
export function deductionEffort(sim: LogicState, d: Deduction): number {
  let load: number;
  if (d.tech === 'regionSet' || d.tech === 'lineSet') {
    load = (d.units as UnitRef[]).reduce((sum, u) => sum + unitLoad(sim, u), 0);
  } else if (d.tech === 'contradiction') {
    load = d.steps ?? 0; // a shorter chain of consequences is easier to follow
  } else {
    load = d.unit ? unitLoad(sim, d.unit) : 0;
  }
  return (TECHNIQUE_ORDER[d.tech] ?? 0) * BAND + load;
}

function candidatesOf(sim: LogicState, found: readonly Deduction[], marked: ReadonlySet<number>): Candidate[] {
  const out: Candidate[] = [];
  for (const d of found) {
    const targets = d.eliminate.filter((cell) => !marked.has(cell));
    if (targets.length === 0) continue;
    const after = sim.clone();
    applyDeduction(after, d);
    out.push({ d, targets, effort: deductionEffort(sim, d), unlocks: findSingles(after, true).length > 0 });
  }
  return out;
}

/** Most obvious first; ties go to the one that leads to a king, then to the one that clears more. */
const byObviousness = (a: Candidate, b: Candidate): number =>
  a.effort - b.effort ||
  Number(b.unlocks) - Number(a.unlocks) ||
  b.targets.length - a.targets.length ||
  (a.targets[0] as number) - (b.targets[0] as number);

type Rung = { level: number; find: (s: LogicState, f: boolean) => Deduction[] };

/**
 * Fold in the eliminations the player has already marked. They are facts the ladder proves
 * anyway (the marks only decide whether it is news), and a mark can leave a unit with a single
 * open cell, which is exactly the kind of thing that should be pointed out next. Returns true
 * if anything was folded, because the position has changed and must be looked at again.
 */
function foldMarked(sim: LogicState, rungs: readonly Rung[], marked: ReadonlySet<number>, known: number[]): boolean {
  for (const rung of rungs) {
    let folded = false;
    for (const d of rung.find(sim, false)) {
      if (d.eliminate.every((cell) => marked.has(cell))) {
        applyDeduction(sim, d);
        known.push(...d.eliminate);
        folded = true;
      }
    }
    if (folded) return true;
  }
  return false;
}

/**
 * A unit with exactly one open cell. The smaller the unit, the less there is to look through;
 * among equals a region comes before a row and a row before a column.
 */
function forcedKing(sim: LogicState): Deduction | null {
  const g = sim.g;
  let best: { d: Deduction; size: number; rank: number } | null = null;
  for (let u = 0; u < 3 * g.n; u++) {
    if (!sim.needy(u) || sim.openCount[u] !== 1) continue;
    const size = (g.unitCells[u] as number[]).length;
    const rank = u >= 2 * g.n ? 0 : u < g.n ? 1 : 2;
    if (best && (size > best.size || (size === best.size && rank >= best.rank))) continue;
    const cell = sim.openCellsOf(u)[0] as number;
    best = { d: { tech: 'single', level: LEVEL.single, place: cell, eliminate: [], unit: g.unitRef(u) }, size, rank };
  }
  return best ? best.d : null;
}

type Step = { kind: 'elimination'; cand: Candidate } | { kind: 'pointer'; d: Deduction } | null;

/**
 * Decide what to tell the player, working on `sim`: the trusted position plus the
 * eliminations the player has already marked.
 *
 * Most obvious first:
 *   1. a mistake the logic can show (a king the player placed that is ruled out),
 *   2. a forced king: a unit with a single open cell left,
 *   3. the easiest basic elimination (a region inside one line, ...), then two-unit sets,
 *   4. only then the harder techniques, again easiest rung first.
 * Inside a rung the deduction involving the fewest cells comes first.
 */
function chooseStep(sim: LogicState, marked: ReadonlySet<number>, wrong: ReadonlySet<number>, known: number[]): Step {
  const rungs = LADDER.filter((r) => r.level !== LEVEL.single);
  const easy = rungs.filter((r) => r.level <= LEVEL.set2);
  const hard = rungs.filter((r) => r.level > LEVEL.set2);
  const hitsWrong = (c: Candidate): boolean => c.targets.some((cell) => wrong.has(cell));

  for (let guard = 0; guard < 5000; guard++) {
    if (foldMarked(sim, easy, marked, known)) continue;
    const easyNews = easy.map((rung) => candidatesOf(sim, rung.find(sim, false), marked));

    for (const cands of easyNews) {
      const bad = cands.filter(hitsWrong).sort(byObviousness);
      if (bad.length > 0) return { kind: 'elimination', cand: bad[0] as Candidate };
    }

    const forced = forcedKing(sim);
    if (forced) return { kind: 'pointer', d: forced };

    for (const cands of easyNews) {
      if (cands.length > 0) return { kind: 'elimination', cand: cands.sort(byObviousness)[0] as Candidate };
    }

    let folded = false;
    for (const rung of hard) {
      const found = rung.find(sim, false);
      if (found.length === 0) continue;
      for (const d of found) {
        if (d.eliminate.every((cell) => marked.has(cell))) {
          applyDeduction(sim, d);
          known.push(...d.eliminate);
          folded = true;
        }
      }
      if (folded) break;
      const cands = candidatesOf(sim, found, marked);
      const bad = cands.filter(hitsWrong);
      return { kind: 'elimination', cand: (bad.length > 0 ? bad : cands).sort(byObviousness)[0] as Candidate };
    }
    if (!folded) return null;
  }
  return null;
}

function conflictHint(input: HintInput, conflicts: Conflict[], g: Geometry, ctx: NameContext): LogicalHint {
  const order: Record<string, number> = { touch: 0, region: 1, row: 2, col: 3 };
  const first = conflicts.slice().sort((a, b) => (order[a.kind] as number) - (order[b.kind] as number))[0] as Conflict;
  const n = input.n;
  if (first.kind === 'touch') {
    const [a, b] = first.cells as [number, number];
    return { kind: 'conflict', text: explainTouch(n, a, b), targets: [a, b], related: [], offTrack: true };
  }
  const ref: UnitRef = { kind: first.kind, index: first.index };
  return {
    kind: 'conflict',
    text: explainTooMany(ref, first.cells.length, ctx),
    targets: first.cells.slice(),
    related: cellsOf(g, [ref]),
    offTrack: true,
  };
}

const OFF_TRACK_NOTE = " Also, at least one king you've placed is not part of the solution.";

export function logicalHint(input: HintInput, regionNames: readonly string[], debug = false): LogicalHint {
  const { n, regions, solution } = input;
  const ctx: NameContext = { n, regionNames };
  const g = new Geometry(n, regions);

  // 1. the player's own kings break a rule
  const conflicts = findConflicts(n, regions, input.kings);
  if (conflicts.length > 0) return conflictHint(input, conflicts, g, ctx);

  // 2. everything is placed
  if (input.kings.length === n) {
    return { kind: 'complete', text: 'Every king is placed and nothing conflicts. The puzzle is solved.', targets: [], related: [], offTrack: false };
  }

  // 3. the player's kings leave some unit with no room at all
  const all = LogicState.fromKings(g, input.kings) as LogicState;
  const dead = all.deadUnit();
  if (dead >= 0) {
    const unit = g.unitRef(dead);
    const cells = g.unitCells[dead] as number[];
    const culprits = input.kings.filter((k) => cells.some((c) => c === k || g.isPeer(k, c)));
    return {
      kind: 'deadEnd',
      text: explainDeadEnd(unit, ctx),
      targets: culprits,
      related: cellsOf(g, [unit]),
      offTrack: true,
    };
  }

  // 4. explain a real deduction, built only from kings that agree with the solution
  const isRight = (k: number): boolean => solution[rowOf(n, k)] === colOf(n, k);
  const wrongKings = input.kings.filter((k) => !isRight(k));
  const wrong = new Set(wrongKings);
  const offTrack = wrongKings.length > 0;
  const state = LogicState.fromKings(g, input.kings.filter(isRight)) as LogicState;
  const marked = new Set(input.marks);

  const known: number[] = [];
  const step = chooseStep(state, marked, wrong, known);
  if (step && step.kind === 'elimination') {
    const { d, targets } = step.cand;
    let trace: { chain: Deduction[]; emptied: UnitRef } | undefined;
    if (d.tech === 'contradiction') {
      const innerMax = (d.depth as number) >= 2 ? LEVEL.set2 : LEVEL.basic;
      trace = traceAssumption(state, targets[0] as number, innerMax) ?? undefined;
    }
    const hitsWrong = targets.filter((cell) => wrong.has(cell));
    let text = explainElimination(d, targets.length, ctx, trace);
    if (hitsWrong.length > 0) {
      text = `One of the kings you placed (${cellName(n, hitsWrong[0] as number)}) can't be right. ${text}`;
    } else if (offTrack) {
      text += OFF_TRACK_NOTE;
    }
    return {
      kind: 'elimination',
      text,
      targets,
      related: cellsOf(g, relatedUnits(d)),
      offTrack,
      deduction: debug ? d : undefined,
      trace: debug ? trace : undefined,
      known: debug ? known : undefined,
    };
  }

  // 5. only forced kings remain: point at the unit, never at the cell
  if (step && step.kind === 'pointer') {
    const d = step.d;
    const unit = d.unit as UnitRef;
    const unitCells = (g.unitCells[g.unitId(unit)] as number[]).length;
    return {
      kind: 'pointer',
      text: explainPointer(unit, ctx, unitCells) + (offTrack ? OFF_TRACK_NOTE : ''),
      targets: [],
      related: cellsOf(g, [unit]),
      offTrack,
      deduction: debug ? d : undefined,
      known: debug ? known : undefined,
    };
  }

  return {
    kind: 'stuck',
    text: "I can't find a simple deduction from this position." + (offTrack ? OFF_TRACK_NOTE : ''),
    targets: [],
    related: [],
    offTrack,
  };
}

/** Convenience for the UI and tests: the cell of a forced king for a pointer hint's unit. */
export function cellOfUnitKing(n: number, solution: readonly number[], regions: readonly number[], unit: UnitRef): number {
  if (unit.kind === 'row') return cellOf(n, unit.index, solution[unit.index] as number);
  if (unit.kind === 'col') return cellOf(n, solution.indexOf(unit.index), unit.index);
  for (let r = 0; r < n; r++) {
    const cell = cellOf(n, r, solution[r] as number);
    if (regions[cell] === unit.index) return cell;
  }
  return -1;
}
