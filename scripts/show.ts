/** Print generated puzzles as ASCII (regions = letters, king = the capital letter). */
import { generatePuzzle } from '../src/games/kings/engine/generator';
import { regionSizes } from '../src/games/kings/engine/board';
import { DIFFICULTIES, type Difficulty } from '../src/games/kings/engine/types';

const wanted = process.argv[2] as Difficulty | undefined;
const count = Number(process.argv[3] ?? 2);

for (const difficulty of DIFFICULTIES) {
  if (wanted && wanted !== difficulty) continue;
  for (let i = 0; i < count; i++) {
    const p = generatePuzzle({ difficulty, seed: 31337 + i });
    console.log(`\n${difficulty} ${p.n}x${p.n}  maxLevel ${p.grade.maxLevel} score ${p.grade.score} steps ${p.grade.steps}  sizes ${regionSizes(p.n, p.regions).join(',')}`);
    for (let r = 0; r < p.n; r++) {
      let line = '  ';
      for (let c = 0; c < p.n; c++) {
        const g = p.regions[r * p.n + c] as number;
        const ch = String.fromCharCode(97 + g);
        line += (p.solution[r] === c ? ch.toUpperCase() : ch) + ' ';
      }
      console.log(line);
    }
  }
}
