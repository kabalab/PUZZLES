import { attemptStats, generateFieldsPuzzle } from '../src/games/fields/engine/generator';
import { grade } from '../src/games/fields/engine/grader';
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
      p = generateFieldsPuzzle(d, k * 7919);
    } catch (e) {
      console.log(d, k, 'FAILED', (e as Error).message, JSON.stringify(attemptStats));
      continue;
    }
    const ms = Date.now() - t0;
    total += ms;
    const g = grade(p, 3);
    const clues = p.clues.filter((c) => c >= 0).length;
    const extra = p.given.filter((v, i) => v !== 0 && p.clues[i]! < 0).length;
    console.log(d, k, `${ms}ms`, `stage ${g.stage} probes ${g.probes} deep ${g.deepProbes}`, `fields ${clues} givens ${extra}`, JSON.stringify({ shape: attemptStats.shape - before.shape, ungraded: attemptStats.ungraded - before.ungraded, wrongTier: attemptStats.wrongTier - before.wrongTier, notUnique: attemptStats.notUnique - before.notUnique }));
    if (k === 1) {
      const n = p.n;
      for (let r = 0; r < n; r++) {
        const left = [];
        const right = [];
        for (let c = 0; c < n; c++) {
          const i = r * n + c;
          const cl = p.clues[i] as number;
          const col = p.given[i] === 1 ? 'L' : p.given[i] === 2 ? 'S' : '.';
          left.push(cl >= 0 ? `${cl}${col.toLowerCase()}` : p.given[i] ? ` ${col}` : ' .');
          right.push(p.solution[i] === 1 ? 'o' : '#');
        }
        console.log(left.join(' ').padEnd(n * 3 + 2), right.join(' '));
      }
    }
  }
  console.log(d, 'avg', Math.round(total / per), 'ms');
}
