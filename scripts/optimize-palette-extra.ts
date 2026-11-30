/**
 * Exploration tool: finds the five EXTRA region colours (palette indices 10 to 14) that boards
 * larger than 10x10 need. The ten original colours stay exactly as they are. Each extra is a
 * nameable colour family (so a hint can say "the Green region" and be right in both themes),
 * and is tuned inside its family to be as different as possible from all the other colours, for
 * normal vision and the three kinds of colour blindness, while staying legible on the board
 * background and under the white-and-dark crown.
 * The output is pasted into src/theme/palette.ts; tests/palette.test.ts verifies it.
 *
 *   npx vite-node scripts/optimize-palette-extra.ts dark  A
 *   npx vite-node scripts/optimize-palette-extra.ts light A
 *
 * (A, B, C are candidate sets of families, compared by the numbers this prints.)
 */
import { Rng } from '../src/shared/rng';
import { FILLS } from '../src/games/kings/theme/palette';
import {
  contrast,
  deltaE2000Lab,
  hexToRgb,
  lab,
  oklch,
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
const setName = process.argv[3] ?? 'A';

const FAMILIES: Record<'dark' | 'light', Record<string, Family[]>> = {
  dark: {
    A: [
      { name: 'Green', h: [150, 170], L: [0.6, 0.76], C: [0.12, 0.19] },
      { name: 'Sky', h: [215, 235], L: [0.72, 0.86], C: [0.09, 0.15] },
      { name: 'Magenta', h: [318, 332], L: [0.5, 0.66], C: [0.17, 0.26] },
      { name: 'Olive', h: [82, 98], L: [0.55, 0.68], C: [0.09, 0.14] },
      { name: 'Mint', h: [160, 178], L: [0.84, 0.92], C: [0.05, 0.1] },
    ],
    B: [
      { name: 'Green', h: [150, 170], L: [0.6, 0.76], C: [0.12, 0.19] },
      { name: 'Sky', h: [215, 235], L: [0.72, 0.86], C: [0.09, 0.15] },
      { name: 'Magenta', h: [318, 332], L: [0.5, 0.66], C: [0.17, 0.26] },
      { name: 'Olive', h: [82, 98], L: [0.55, 0.68], C: [0.09, 0.14] },
      { name: 'Indigo', h: [272, 284], L: [0.44, 0.54], C: [0.14, 0.23] },
    ],
    C: [
      { name: 'Green', h: [150, 170], L: [0.6, 0.76], C: [0.12, 0.19] },
      { name: 'Sky', h: [215, 235], L: [0.72, 0.86], C: [0.09, 0.15] },
      { name: 'Magenta', h: [318, 332], L: [0.5, 0.66], C: [0.17, 0.26] },
      { name: 'Olive', h: [82, 98], L: [0.55, 0.68], C: [0.09, 0.14] },
      { name: 'Coral', h: [36, 46], L: [0.74, 0.84], C: [0.1, 0.15] },
    ],
  },
  light: {
    A: [
      { name: 'Green', h: [150, 170], L: [0.68, 0.8], C: [0.1, 0.17] },
      { name: 'Sky', h: [215, 235], L: [0.76, 0.88], C: [0.07, 0.13] },
      { name: 'Magenta', h: [318, 332], L: [0.62, 0.74], C: [0.14, 0.23] },
      { name: 'Olive', h: [82, 98], L: [0.62, 0.74], C: [0.09, 0.14] },
      { name: 'Mint', h: [160, 178], L: [0.88, 0.95], C: [0.04, 0.08] },
    ],
    B: [
      { name: 'Green', h: [150, 170], L: [0.68, 0.8], C: [0.1, 0.17] },
      { name: 'Sky', h: [215, 235], L: [0.76, 0.88], C: [0.07, 0.13] },
      { name: 'Magenta', h: [318, 332], L: [0.62, 0.74], C: [0.14, 0.23] },
      { name: 'Olive', h: [82, 98], L: [0.62, 0.74], C: [0.09, 0.14] },
      { name: 'Indigo', h: [272, 284], L: [0.58, 0.68], C: [0.12, 0.2] },
    ],
    C: [
      { name: 'Green', h: [150, 170], L: [0.68, 0.8], C: [0.1, 0.17] },
      { name: 'Sky', h: [215, 235], L: [0.76, 0.88], C: [0.07, 0.13] },
      { name: 'Magenta', h: [318, 332], L: [0.62, 0.74], C: [0.14, 0.23] },
      { name: 'Olive', h: [82, 98], L: [0.62, 0.74], C: [0.09, 0.14] },
      { name: 'Coral', h: [36, 46], L: [0.78, 0.86], C: [0.08, 0.13] },
    ],
  },
};
const EXTRA: Family[] = FAMILIES[theme][setName] as Family[];
const BASE = FILLS[theme].slice(0, 10);

const BACKGROUND = hexToRgb(theme === 'dark' ? '#0E1014' : '#F4F5F8');
const MIN_BG_CONTRAST = theme === 'dark' ? 2.6 : 1.12;
const WHITE: RGB = [255, 255, 255];
const OUTLINE: RGB = hexToRgb('#10131A');

type Genome = { h: number; L: number; C: number }[];

const baseLabs = VISIONS.map((v) => BASE.map((hex) => lab(simulate(hexToRgb(hex), v))));

function metrics(genes: Genome): { score: number; minNormal: number; minCvd: number; bg: number; king: number; hexes: string[] } {
  const hexes = genes.map((g) => oklchToHex(g.L, g.C, g.h));
  const rgbs = hexes.map(hexToRgb);
  const labs = VISIONS.map((v) => rgbs.map((c) => lab(simulate(c, v))));
  let minNormal = Infinity;
  let minCvd = Infinity;
  const worst: number[] = [];
  const pair = (a: (v: number) => RGB, b: (v: number) => RGB): void => {
    let pairMin = Infinity;
    for (let v = 0; v < VISIONS.length; v++) {
      const d = deltaE2000Lab(a(v), b(v));
      if (v === 0) minNormal = Math.min(minNormal, d);
      else minCvd = Math.min(minCvd, d);
      pairMin = Math.min(pairMin, d);
    }
    worst.push(pairMin);
  };
  for (let i = 0; i < EXTRA.length; i++) {
    for (let j = 0; j < BASE.length; j++) pair((v) => (labs[v] as RGB[])[i] as RGB, (v) => (baseLabs[v] as RGB[])[j] as RGB);
    for (let j = i + 1; j < EXTRA.length; j++) pair((v) => (labs[v] as RGB[])[i] as RGB, (v) => (labs[v] as RGB[])[j] as RGB);
  }
  worst.sort((a, b) => a - b);
  const lowest = worst.slice(0, 10).reduce((a, b) => a + b, 0) / 10;
  const bg = Math.min(...rgbs.map((c) => contrast(c, BACKGROUND)));
  const king = Math.min(...rgbs.map((c) => Math.max(contrast(c, WHITE), contrast(c, OUTLINE))));
  let score = 1.0 * minNormal + 1.6 * minCvd + 0.6 * lowest;
  if (bg < MIN_BG_CONTRAST) score -= 40 * (MIN_BG_CONTRAST - bg);
  if (king < 3.2) score -= 40 * (3.2 - king);
  return { score, minNormal, minCvd, bg, king, hexes };
}

const rng = new Rng(14015);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const random = (): Genome => EXTRA.map((f) => ({ h: rng.range(f.h[0], f.h[1]), L: rng.range(f.L[0], f.L[1]), C: rng.range(f.C[0], f.C[1]) }));
const mutate = (g: Genome, temp: number): Genome => {
  const out = g.map((x) => ({ ...x }));
  const i = rng.int(out.length);
  const f = EXTRA[i] as Family;
  const x = out[i] as Genome[number];
  const which = rng.int(3);
  if (which === 0) x.h = clamp(x.h + rng.range(-1, 1) * (f.h[1] - f.h[0]) * temp, f.h[0], f.h[1]);
  else if (which === 1) x.L = clamp(x.L + rng.range(-1, 1) * (f.L[1] - f.L[0]) * temp, f.L[0], f.L[1]);
  else x.C = clamp(x.C + rng.range(-1, 1) * (f.C[1] - f.C[0]) * temp, f.C[0], f.C[1]);
  return out;
};

let best = random();
let bestScore = metrics(best).score;
const RESTARTS = 14;
const STEPS = 2600;
for (let r = 0; r < RESTARTS; r++) {
  let cur = random();
  let curScore = metrics(cur).score;
  for (let s = 0; s < STEPS; s++) {
    const temp = 0.9 * (1 - s / STEPS) + 0.04;
    const cand = mutate(cur, temp);
    const sc = metrics(cand).score;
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

const m = metrics(best);
console.log(`theme: ${theme}, set ${setName} (${EXTRA.map((f) => f.name).join(', ')})`);
console.log(`score ${m.score.toFixed(2)}  min normal dE2000 ${m.minNormal.toFixed(1)}  min CVD dE2000 ${m.minCvd.toFixed(1)}  min bg contrast ${m.bg.toFixed(2)}  min king contrast ${m.king.toFixed(2)}`);
m.hexes.forEach((hex, i) => {
  const c = oklch(hexToRgb(hex));
  console.log(`  ${(EXTRA[i] as Family).name.padEnd(8)} ${hex}   L ${c.L.toFixed(2)}  C ${c.C.toFixed(3)}  hue ${c.h.toFixed(0)}`);
});
console.log(`['${m.hexes.join("', '")}']`);
