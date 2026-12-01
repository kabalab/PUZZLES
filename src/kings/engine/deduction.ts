import type { LogicState } from './logicState';
import type { UnitRef } from './unitGeometry';

export type TechniqueName =
  | 'single'
  | 'regionInLine'
  | 'lineInRegion'
  | 'blockAll'
  | 'regionSet'
  | 'lineSet'
  | 'contradiction';

/** One step of logic: either a forced king or a list of cells that cannot hold a king. */
export interface Deduction {
  technique: TechniqueName;
  level: number;
  /** The cell a king is forced into (single only), otherwise -1. */
  kingCell: number;
  /** Open cells that cannot hold a king. Empty for a single. */
  eliminated: number[];
  /** single / blockAll / contradiction: the unit concerned. regionInLine / lineInRegion: the confined unit. */
  unit?: UnitRef;
  /** regionInLine / lineInRegion: the unit the confined unit is squeezed into. */
  host?: UnitRef;
  /** Sets: the units that are confined (regions for regionSet, lines for lineSet). */
  units?: UnitRef[];
  /** Sets: the units they are confined to (lines for regionSet, regions for lineSet). */
  hostUnits?: UnitRef[];
  /** Sets: how many units are confined (2, 3 or 4). */
  unitCount?: number;
  /** contradiction: the unit left with no open cell. */
  emptied?: UnitRef;
  /** contradiction: 1 when the consequences use basic techniques only, 2 when they may use 2-unit sets. */
  depth?: number;
  /** contradiction: how many consequences it took to empty the unit. */
  steps?: number;
}

/** Technique levels; see logic.ts for what each one means. */
export const LEVEL = { single: 1, basic: 2, set2: 3, set3: 4, contra1: 5, set4: 6, contra2: 7 } as const;
export const MAX_LEVEL = 7;
/** Weight of one deduction at each level (index = level), used to rank puzzles inside a tier. */
export const LEVEL_WEIGHT: readonly number[] = [0, 0, 0.15, 1, 2.5, 3.5, 4, 6];

export function setLevel(unitCount: number): number {
  return unitCount === 2 ? LEVEL.set2 : unitCount === 3 ? LEVEL.set3 : LEVEL.set4;
}

export function applyDeduction(state: LogicState, deduction: Deduction): void {
  if (deduction.kingCell >= 0) state.place(deduction.kingCell);
  else for (const cell of deduction.eliminated) state.closeCell(cell);
}
