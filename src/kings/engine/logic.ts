/**
 * The human-style logic solver ("technique ladder").
 *
 * This single ladder is used for three things:
 *   1. grading generated puzzles (hardest technique needed => difficulty tier),
 *   2. proving that a puzzle can be solved without guessing,
 *   3. producing the logical hints, so every hint is a real, checkable deduction.
 *
 * Model: every row, column and region is a "unit" that still needs exactly one king until a
 * king has been placed in it. A cell is "open" while a king could still go there. Placing a
 * king closes its row, column, region and the 8 touching cells (level 0, free propagation).
 *
 * Technique levels (a deduction is always found at the lowest level that makes progress):
 *   1  single        a unit has exactly one open cell left -> a king goes there
 *   2  basic         region confined to one line, line confined to one region, or
 *                    "a king here would leave some unit with no open cell"
 *   3  set (k = 2)   two regions confined to two lines / two lines confined to two regions
 *   4  set (k = 3)   same with three units
 *   5  contradiction assume a king here; singles and basic eliminations then empty a unit
 *   6  set (k = 4)   same with four units
 *   7  contradiction as 5, but the consequences may also use 2-unit sets
 *
 * The pieces live in their own modules: unitGeometry.ts (the layout), logicState.ts (a
 * position), deduction.ts (what one step looks like) and techniques.ts (the finders).
 */
import { LEVEL, MAX_LEVEL, type Deduction } from './deduction';
import type { LogicState } from './logicState';
import { findBasic, findContradictions, findSets, findSingles } from './techniques';

export interface Rung {
  level: number;
  find: (state: LogicState, firstOnly: boolean) => Deduction[];
}

/** The ladder, easiest rung first. */
export const LADDER: readonly Rung[] = [
  { level: LEVEL.single, find: (state, firstOnly) => findSingles(state, firstOnly) },
  { level: LEVEL.basic, find: (state, firstOnly) => findBasic(state, firstOnly) },
  { level: LEVEL.set2, find: (state, firstOnly) => findSets(state, 2, firstOnly) },
  { level: LEVEL.set3, find: (state, firstOnly) => findSets(state, 3, firstOnly) },
  { level: LEVEL.contra1, find: (state, firstOnly) => findContradictions(state, LEVEL.basic, firstOnly) },
  { level: LEVEL.set4, find: (state, firstOnly) => findSets(state, 4, firstOnly) },
  { level: LEVEL.contra2, find: (state, firstOnly) => findContradictions(state, LEVEL.set2, firstOnly) },
];

/** First deduction at the lowest level that makes progress, or null when the ladder is stuck. */
export function nextDeduction(state: LogicState, maxLevel = MAX_LEVEL): Deduction | null {
  for (const rung of LADDER) {
    if (rung.level > maxLevel) break;
    const found = rung.find(state, true);
    if (found.length) return found[0] as Deduction;
  }
  return null;
}
