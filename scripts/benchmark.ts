/**
 * Calibration and timing tool.
 *
 *   npm run bench                       both reports with default sample sizes
 *   npm run bench -- dist 300           tier distribution per board size (300 accepted boards each)
 *   npm run bench -- gen 40             end-to-end generation per difficulty (40 puzzles each)
 *
 * "dist" asks: if I build a random certified board of size n, which tier does it land in?
 * That is what decides which sizes can feed which difficulty at a sane cost.
 * "gen" asks: how long does a real request for a given difficulty take, on this machine?
 */
import { Rng } from '../src/shared/rng';
import {
  attempt,
  DIFFICULTY_CONFIG,
  generatePuzzle,
  newStats,
  type GenerateStats,
} from '../src/games/kings/engine/generator';
import { DIFFICULTIES, type Difficulty } from '../src/games/kings/engine/types';

const mode = process.argv[2] ?? 'all';
const countArg = Number(process.argv[3]);

const pct = (a: number, b: number): string => (b === 0 ? '  -  ' : `${((100 * a) / b).toFixed(1).padStart(5)}%`);
const quantile = (sorted: number[], q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number;

function reportDistribution(count: number): void {
  console.log(`\n== Tier distribution of certified boards (unique + ladder-solved), ${count} boards per size ==`);
  console.log('size | ms/attempt | cert.rate | easy   medium  hard   expert | maxLevel histogram');
  for (const n of [5, 6, 7, 8, 9, 10]) {
    const rng = new Rng(9000 + n);
    const stats: GenerateStats = newStats();
    const tiers: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0, expert: 0 };
    const levels: Record<number, number> = {};
    const t0 = performance.now();
    let accepted = 0;
    const budgetMs = 120_000;
    while (accepted < count && performance.now() - t0 < budgetMs) {
      const c = attempt(n, 'any', rng.fork(), stats);
      if (!c) continue;
      accepted++;
      tiers[c.tier]++;
      levels[c.puzzle.grade.maxLevel] = (levels[c.puzzle.grade.maxLevel] ?? 0) + 1;
    }
    const ms = performance.now() - t0;
    const lv = Object.keys(levels)
      .map(Number)
      .sort((a, b) => a - b)
      .map((k) => `L${k}:${levels[k]}`)
      .join(' ');
    console.log(
      `${String(n).padStart(4)} | ${(ms / stats.attempts).toFixed(2).padStart(10)} | ${pct(accepted, stats.attempts)}    | ` +
        `${pct(tiers.easy, accepted)} ${pct(tiers.medium, accepted)} ${pct(tiers.hard, accepted)} ${pct(tiers.expert, accepted)} | ${lv}` +
        `   (attempts ${stats.attempts}: not-unique ${stats.notUnique}, unsolved ${stats.unsolved}, shape ${stats.shape})`,
    );
  }
}

function reportGeneration(count: number): void {
  console.log(`\n== End-to-end generation, ${count} puzzles per difficulty (this machine, single thread) ==`);
  for (const difficulty of DIFFICULTIES) {
    const times: number[] = [];
    const sizes: Record<number, number> = {};
    const stats = newStats();
    let steps = 0;
    let score = 0;
    let maxLevelSum = 0;
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      const p = generatePuzzle({ difficulty, seed: 70_000 + i, stats });
      times.push(performance.now() - t0);
      sizes[p.n] = (sizes[p.n] ?? 0) + 1;
      steps += p.grade.steps;
      score += p.grade.score;
      maxLevelSum += p.grade.maxLevel;
    }
    times.sort((a, b) => a - b);
    const sz = Object.keys(sizes)
      .map(Number)
      .sort((a, b) => a - b)
      .map((k) => `${k}x${k}:${sizes[k]}`)
      .join(' ');
    console.log(
      `${difficulty.padEnd(6)} sizes[${sz}] ms p50 ${quantile(times, 0.5).toFixed(0)} p95 ${quantile(times, 0.95).toFixed(0)} ` +
        `max ${times[times.length - 1]?.toFixed(0)} | attempts/puzzle ${(stats.attempts / count).toFixed(1)} ` +
        `(not-unique ${stats.notUnique}, unsolved ${stats.unsolved}, too-easy ${stats.tooEasy}, too-hard ${stats.tooHard}, shape ${stats.shape}) ` +
        `| avg steps ${(steps / count).toFixed(1)} avg score ${(score / count).toFixed(1)} avg maxLevel ${(maxLevelSum / count).toFixed(2)}`,
    );
  }
  console.log('\nconfigured sizes:', JSON.stringify(DIFFICULTY_CONFIG));
}

if (mode === 'dist' || mode === 'all') reportDistribution(Number.isFinite(countArg) && mode === 'dist' ? countArg : 150);
if (mode === 'gen' || mode === 'all') reportGeneration(Number.isFinite(countArg) && mode === 'gen' ? countArg : 20);
