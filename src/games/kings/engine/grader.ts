import type { Difficulty, GradeSummary } from './types';
import {
  applyDeduction,
  Geometry,
  LEVEL,
  LEVEL_WEIGHT,
  LogicState,
  MAX_LEVEL,
  nextDeduction,
  type Deduction,
} from './logic';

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
  g: Geometry,
  options: { maxLevel?: number; keepTrace?: boolean } = {},
): LadderResult {
  const s = LogicState.empty(g);
  const counts = new Array<number>(MAX_LEVEL + 1).fill(0);
  const trace: Deduction[] | undefined = options.keepTrace ? [] : undefined;
  const limit = options.maxLevel ?? MAX_LEVEL;
  let maxLevel = 0;
  let score = 0;
  let steps = 0;
  while (!s.isSolved() && s.deadUnit() < 0) {
    const d = nextDeduction(s, limit);
    if (!d) break;
    counts[d.level] = (counts[d.level] as number) + 1;
    if (d.level > maxLevel) maxLevel = d.level;
    score += LEVEL_WEIGHT[d.level] as number;
    // a longer chain of consequences is harder to hold in your head than a short one
    if (d.tech === 'contradiction') score += CHAIN_STEP_WEIGHT * (d.steps ?? 0);
    if (d.level >= LEVEL.basic) steps++;
    trace?.push(d);
    applyDeduction(s, d);
  }
  return { solved: s.isSolved(), kings: s.kings.slice(), counts, maxLevel, score, steps, trace };
}

/** Extra score per consequence step inside an assumption chain. */
export const CHAIN_STEP_WEIGHT = 0.25;

/**
 * Tier boundaries. Calibrated against measured distributions of certified boards
 * (research/kings.md, "Measured results"); change them only together with a re-run of
 * `npm run bench`.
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
  const m = result.maxLevel;
  if (m <= LEVEL.basic) return 'easy';
  if (m === LEVEL.set2) return result.score < TIER_RULES.mediumMaxScore ? 'medium' : 'hard';
  return result.score < TIER_RULES.hardMaxScore ? 'hard' : 'expert';
}

export function summarize(result: LadderResult): GradeSummary {
  return { maxLevel: result.maxLevel, score: Math.round(result.score * 100) / 100, steps: result.steps };
}
