import type { Difficulty, GradeSummary } from './types';
import { applyDeduction, type Deduction, LEVEL, LEVEL_WEIGHT, MAX_LEVEL } from './deduction';
import { Geometry } from './unitGeometry';
import { LogicState } from './logicState';
import { nextDeduction } from './logic';

export interface LadderResult {
  /** True when the ladder placed all n kings without ever guessing. */
  solved: boolean;
  /** Kings in the order the ladder placed them. */
  kings: number[];
  /** counts[level] = how many deductions of that level were used. */
  counts: number[];
  maxLevel: number;
  score: number;
  /** Number of deductions of level 2 or more. */
  steps: number;
  trace?: Deduction[];
}

/** Solve from an empty board the way a person would, always taking the easiest available step. */
export function runLadder(
  geometry: Geometry,
  options: { maxLevel?: number; keepTrace?: boolean } = {},
): LadderResult {
  const state = LogicState.empty(geometry);
  const counts = new Array<number>(MAX_LEVEL + 1).fill(0);
  const trace: Deduction[] | undefined = options.keepTrace ? [] : undefined;
  const limit = options.maxLevel ?? MAX_LEVEL;
  let maxLevel = 0;
  let score = 0;
  let steps = 0;
  while (!state.isSolved() && state.deadUnit() < 0) {
    const deduction = nextDeduction(state, limit);
    if (!deduction) break;
    counts[deduction.level] = (counts[deduction.level] as number) + 1;
    if (deduction.level > maxLevel) maxLevel = deduction.level;
    score += LEVEL_WEIGHT[deduction.level] as number;
    // a longer chain of consequences is harder to hold in your head than a short one
    if (deduction.technique === 'contradiction') score += CHAIN_STEP_WEIGHT * (deduction.steps ?? 0);
    if (deduction.level >= LEVEL.basic) steps++;
    trace?.push(deduction);
    applyDeduction(state, deduction);
  }
  return { solved: state.isSolved(), kings: state.kings.slice(), counts, maxLevel, score, steps, trace };
}

/** Extra score per consequence step inside an assumption chain. */
export const CHAIN_STEP_WEIGHT = 0.25;

/**
 * Tier boundaries. Calibrated against measured distributions of certified boards
 * (kings/research.md, "Measured results"); change them only together with a fresh measurement
 * of those distributions.
 */
export const TIER_RULES = {
  /** Medium puzzles need 2-unit sets only, and few of them (score below this). */
  mediumMaxScore: 3.5,
  /** Hard puzzles that need 3-unit sets or assumption chains stay below this score. */
  hardMaxScore: 8,
};

/**
 * Which difficulty tier a solved puzzle belongs to. Decided by the hardest technique the
 * ladder needed and how much of it was needed (score), never by board size.
 *   easy    only singles and basic eliminations
 *   medium  2-unit sets are needed, but only a few
 *   hard    many 2-unit sets, or 3-unit sets, or a short assumption chain
 *   expert  repeated or long assumption chains, several 3-unit sets, or 4-unit sets
 */
export function tierOf(result: LadderResult): Difficulty | null {
  if (!result.solved) return null;
  const hardest = result.maxLevel;
  if (hardest <= LEVEL.basic) return 'easy';
  if (hardest === LEVEL.set2) return result.score < TIER_RULES.mediumMaxScore ? 'medium' : 'hard';
  return result.score < TIER_RULES.hardMaxScore ? 'hard' : 'expert';
}

export function summarize(result: LadderResult): GradeSummary {
  return { maxLevel: result.maxLevel, score: Math.round(result.score * 100) / 100, steps: result.steps };
}
