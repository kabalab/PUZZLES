import { attemptStats, generateInkPuzzle } from '../src/games/inkflow/engine/generator';
import { grade } from '../src/games/inkflow/engine/grader';
import type { Difficulty } from '../src/kit/def';

const variant = process.argv[2] ?? 'one';
const count = Number(process.argv[3] ?? 3);
for (const d of ['easy', 'medium', 'hard', 'expert'] as Difficulty[]) {
  for (let s = 1; s <= count; s++) {
    const t = Date.now();
    try {
      const p = generateInkPuzzle(d, s * 7919, variant);
      const g = grade(p, 3);
      const clues = p.clues.filter((c) => c >= 0).length;
      const givens = p.fixed.filter((f) => f === 1 || f === 2).length;
      console.log(d, s, `${Date.now() - t}ms`, JSON.stringify(attemptStats), 'stage', g.stage, 'pairs', g.pairs, 'probes', g.probes, 'deep', g.deepProbes, 'clues', clues, 'givens', givens);
      if (s === 1) {
        for (let r = 0; r < p.n; r++) {
          console.log(
            Array.from({ length: p.n }, (_, c) => {
              const i = r * p.n + c;
              if (p.clues[i]! >= 0) return String(p.clues[i]);
              if (p.fixed[i] === 1) return 'A';
              if (p.fixed[i] === 2) return 'B';
              return '.';
            }).join(' '),
            '   ',
            Array.from({ length: p.n }, (_, c) => ['.', '#', '$'][p.solution[r * p.n + c]!]).join(' '),
          );
        }
      }
    } catch (e) {
      console.log(d, s, 'FAILED', JSON.stringify(attemptStats), (e as Error).message, `${Date.now() - t}ms`);
    }
  }
}
