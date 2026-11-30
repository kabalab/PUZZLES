/**
 * Exploration tool: searches for region colours that stay inside their colour family but are
 * as different from each other as possible, for normal vision and the three kinds of colour
 * blindness. The output is pasted into src/theme/palette.ts; scripts/check-palette.ts verifies it.
 *
 *   npm run vite-node -- scripts/optimize-palette.ts dark
 *   npm run vite-node -- scripts/optimize-palette.ts light
 */
import { Rng } from '../src/shared/rng';
import {
  contrast,
  deltaE2000Lab,
  hexToRgb,
  lab,
  oklchToHex,
  simulate,
  VISIONS,
  type RGB,
} from '../src/games/kings/theme/color';

interface Family {
  name: string;
  h: [number, number];
  L: [number, number];
  C: [number, number];
}

const theme = (process.argv[2] ?? 'dark') as 'dark' | 'light';

/** One colour per family. Hue ranges keep each colour recognisably "its" colour. */
const ALL_FAMILIES: Record<'dark' | 'light', Family[]> = {
  dark: [
    { name: 'Red', h: [18, 32], L: [0.56, 0.7], C: [0.15, 0.23] },
    { name: 'Orange', h: [50, 68], L: [0.7, 0.82], C: [0.14, 0.2] },
    { name: 'Yellow', h: [95, 108], L: [0.82, 0.9], C: [0.11, 0.155] },
    { name: 'Lime', h: [122, 142], L: [0.72, 0.84], C: [0.12, 0.2] },
    { name: 'Teal', h: [182, 205], L: [0.6, 0.76], C: [0.08, 0.14] },
    { name: 'Blue', h: [245, 268], L: [0.48, 0.66], C: [0.14, 0.23] },
    { name: 'Violet', h: [288, 312], L: [0.48, 0.66], C: [0.14, 0.25] },
    { name: 'Pink', h: [335, 355], L: [0.68, 0.8], C: [0.12, 0.22] },
    { name: 'Brown', h: [48, 72], L: [0.4, 0.52], C: [0.05, 0.09] },
    { name: 'Gray', h: [0, 360], L: [0.56, 0.72], C: [0, 0.012] },
  ],
  light: [
    { name: 'Red', h: [18, 32], L: [0.66, 0.78], C: [0.1, 0.17] },
    { name: 'Orange', h: [50, 68], L: [0.78, 0.86], C: [0.1, 0.16] },
    { name: 'Yellow', h: [95, 108], L: [0.88, 0.95], C: [0.1, 0.17] },
    { name: 'Lime', h: [122, 142], L: [0.8, 0.9], C: [0.1, 0.18] },
    { name: 'Teal', h: [182, 205], L: [0.74, 0.84], C: [0.06, 0.11] },
    { name: 'Blue', h: [245, 268], L: [0.66, 0.8], C: [0.08, 0.16] },
    { name: 'Violet', h: [288, 312], L: [0.66, 0.8], C: [0.08, 0.17] },
    { name: 'Pink', h: [335, 355], L: [0.76, 0.86], C: [0.08, 0.15] },
    { name: 'Brown', h: [48, 72], L: [0.56, 0.68], C: [0.05, 0.09] },
    { name: 'Gray', h: [0, 360], L: [0.72, 0.84], C: [0, 0.01] },
  ],
};
const FAMILIES: Family[] = ALL_FAMILIES[theme];

const BACKGROUND = hexToRgb(theme === 'dark' ? '#0E1014' : '#F4F5F8');
const MIN_BG_CONTRAST = theme === 'dark' ? 2.6 : 1.12;
const WHITE: RGB = [255, 255, 255];
const OUTLINE: RGB = hexToRgb('#10131A');

type Genome = { h: number; L: number; C: number }[];

const toHex = (g: Genome): string[] => g.map((x) => oklchToHex(x.L, x.C, x.h));

function metrics(hexes: string[]): { score: number; minNormal: number; minCvd: number; bg: number; king: number } {
  const rgbs = hexes.map(hexToRgb);
  const labs = VISIONS.map((v) => rgbs.map((c) => lab(simulate(c, v))));
  let minNormal = Infinity;
  let minCvd = Infinity;
  const worst: number[] = [];
  for (let i = 0; i < rgbs.length; i++) {
    for (let j = i + 1; j < rgbs.length; j++) {
      let pairMin = Infinity;
      for (let v = 0; v < VISIONS.length; v++) {
        const d = deltaE2000Lab((labs[v] as RGB[])[i] as RGB, (labs[v] as RGB[])[j] as RGB);
        if (v === 0) minNormal = Math.min(minNormal, d);
        else minCvd = Math.min(minCvd, d);
        pairMin = Math.min(pairMin, d);
      }
      worst.push(pairMin);
    }
  }
  worst.sort((a, b) => a - b);
  const lowTen = worst.slice(0, 10).reduce((a, b) => a + b, 0) / 10;
  const bg = Math.min(...rgbs.map((c) => contrast(c, BACKGROUND)));
  const king = Math.min(...rgbs.map((c) => Math.max(contrast(c, WHITE), contrast(c, OUTLINE))));
  let score = 1.0 * minNormal + 1.6 * minCvd + 0.6 * lowTen;
  if (bg < MIN_BG_CONTRAST) score -= 40 * (MIN_BG_CONTRAST - bg);
  if (king < 3.2) score -= 40 * (3.2 - king);
  return { score, minNormal, minCvd, bg, king };
}

const rng = new Rng(20260);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function randomGenome(): Genome {
  return FAMILIES.map((f) => ({
    h: rng.range(f.h[0], f.h[1]),
    L: rng.range(f.L[0], f.L[1]),
    C: rng.range(f.C[0], f.C[1]),
  }));
}

function mutate(g: Genome, temp: number): Genome {
  const out = g.map((x) => ({ ...x }));
  const i = rng.int(out.length);
  const f = FAMILIES[i] as Family;
  const x = out[i] as Genome[number];
  const which = rng.int(3);
  if (which === 0) x.h = clamp(x.h + rng.range(-1, 1) * (f.h[1] - f.h[0]) * temp, f.h[0], f.h[1]);
  else if (which === 1) x.L = clamp(x.L + rng.range(-1, 1) * (f.L[1] - f.L[0]) * temp, f.L[0], f.L[1]);
  else x.C = clamp(x.C + rng.range(-1, 1) * (f.C[1] - f.C[0]) * temp, f.C[0], f.C[1]);
  return out;
}

let best: Genome = randomGenome();
let bestScore = metrics(toHex(best)).score;
const RESTARTS = 24;
const STEPS = 3500;
for (let r = 0; r < RESTARTS; r++) {
  let cur = randomGenome();
  let curScore = metrics(toHex(cur)).score;
  for (let s = 0; s < STEPS; s++) {
    const temp = 0.9 * (1 - s / STEPS) + 0.04;
    const cand = mutate(cur, temp);
    const sc = metrics(toHex(cand)).score;
    if (sc >= curScore || rng.float() < Math.exp((sc - curScore) / (0.4 * temp + 0.01))) {
      cur = cand;
      curScore = sc;
    }
  }
  if (curScore > bestScore) {
    best = cur;
    bestScore = curScore;
  }
}

const hexes = toHex(best);
const m = metrics(hexes);
console.log(`theme: ${theme}`);
console.log(`score ${m.score.toFixed(2)}  min normal dE2000 ${m.minNormal.toFixed(1)}  min CVD dE2000 ${m.minCvd.toFixed(1)}  min bg contrast ${m.bg.toFixed(2)}  min king contrast ${m.king.toFixed(2)}`);
FAMILIES.forEach((f, i) => console.log(`  ${f.name.padEnd(7)} ${hexes[i]}`));
console.log(`\n['${hexes.join("', '")}']`);
