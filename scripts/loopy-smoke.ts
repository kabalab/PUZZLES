import { attemptStats, generateLoopyPuzzle } from '../src/games/loopy/engine/generator';
import { geometry } from '../src/games/loopy/engine/geometry';
import { grade } from '../src/games/loopy/engine/grader';
import type { Difficulty } from '../src/kit/def';

const per = Number(process.argv[2] ?? 3);
const only = process.argv[3] as Difficulty | undefined;
for (const d of (only ? [only] : ['easy', 'medium', 'hard', 'expert']) as Difficulty[]) {
  let total = 0;
  for (let k = 1; k <= per; k++) {
    const t0 = Date.now();
    const before = { ...attemptStats };
    let p;
    try {
      p = generateLoopyPuzzle(d, k * 7919);
    } catch (e) {
      console.log(d, k, 'FAILED', (e as Error).message, JSON.stringify(attemptStats));
      continue;
    }
    const ms = Date.now() - t0;
    total += ms;
    const g = grade(p, 3);
    const walls = p.walls.reduce((a, b) => a + b, 0);
    const blocks = p.blocked.reduce((a, b) => a + b, 0);
    const diff = Object.fromEntries(Object.entries(attemptStats).map(([key, v]) => [key, v - (before as Record<string, number>)[key]!]));
    console.log(d, k, `${ms}ms`, `stage ${g.stage} probes ${g.probes} deep ${g.deepProbes}`, `walls ${walls} blocked ${blocks}`, JSON.stringify(diff));
    if (k === 1) {
      const n = p.n;
      const gg = geometry(n);
      const rows: string[] = [];
      for (let r = 0; r < n; r++) {
        let line = '';
        let below = '';
        for (let c = 0; c < n; c++) {
          const i = r * n + c;
          line += p.blocked[i] ? '#' : 'o';
          if (c < n - 1) {
            const e = r * (n - 1) + c;
            line += p.solution[e] ? '-' : p.walls[e] ? '|' : ' ';
          }
          if (r < n - 1) {
            const e = n * (n - 1) + r * n + c;
            below += (p.solution[e] ? '|' : p.walls[e] ? '_' : ' ') + ' ';
          }
        }
        rows.push(line, below);
      }
      void gg;
      console.log(rows.join('\n'));
    }
  }
  console.log(d, 'avg', Math.round(total / per), 'ms');
}
