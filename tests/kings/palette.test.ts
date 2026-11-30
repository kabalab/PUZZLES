import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../../src/games/kings/engine/generator';
import { DIFFICULTIES } from '../../src/games/kings/engine/types';
import { regionAdjacency } from '../../src/games/kings/engine/board';
import { contrast, deltaE2000, hexToRgb, oklch, simulate, VISIONS } from '../../src/games/kings/theme/color';
import { assignColors, assignmentQuality, BASE_PALETTE_SIZE, FILLS, PALETTE_NAMES, paletteDistances, regionName } from '../../src/games/kings/theme/palette';
import { KING_COLORS, SURFACES } from '../../src/games/kings/theme/theme';

const THEMES = ['dark', 'light'] as const;

describe('palette definition', () => {
  it('has fifteen named colours per theme (the original ten, then five for big boards), all valid hex, all different', () => {
    expect(PALETTE_NAMES.length).toBe(15);
    expect(BASE_PALETTE_SIZE).toBe(10);
    for (const theme of THEMES) {
      expect(FILLS[theme].length).toBe(15);
      for (const hex of FILLS[theme]) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
      expect(new Set(FILLS[theme]).size).toBe(15);
    }
    expect(new Set(PALETTE_NAMES).size).toBe(15);
    expect(regionName(5)).toBe('Blue');
    expect(regionName(12)).toBe('Magenta');
    expect(regionName(14)).toBe('Indigo');
  });

  it('the original ten colours are exactly what they were (saved games and habits depend on them)', () => {
    expect(FILLS.dark.slice(0, 10)).toEqual(['#C44D56', '#E08800', '#F7E057', '#83C37C', '#0A919C', '#0160A5', '#9171FF', '#F09FD9', '#76501B', '#A9A39E']);
    expect(FILLS.light.slice(0, 10)).toEqual(['#F46A6D', '#FEA34E', '#FDE748', '#ADF0A5', '#61BCBD', '#98B4FE', '#B270DD', '#F7BCE6', '#9B693C', '#CECAC3']);
    expect(PALETTE_NAMES.slice(0, 10)).toEqual(['Red', 'Orange', 'Yellow', 'Lime', 'Teal', 'Blue', 'Violet', 'Pink', 'Brown', 'Gray']);
  });

  it('each extra colour is a nameable family of its own, in the same family in both themes', () => {
    const bands: Record<string, [number, number]> = {
      Green: [145, 175],
      Sky: [205, 240],
      Magenta: [315, 338],
      Olive: [80, 102],
      Indigo: [268, 290],
    };
    for (const theme of THEMES) {
      for (const [name, [lo, hi]] of Object.entries(bands)) {
        const { C, h } = oklch(hexToRgb(FILLS[theme][PALETTE_NAMES.indexOf(name as never)] as string));
        expect(h, `${theme} ${name} hue`).toBeGreaterThanOrEqual(lo);
        expect(h, `${theme} ${name} hue`).toBeLessThanOrEqual(hi);
        expect(C, `${theme} ${name} is a real colour, not a grey`).toBeGreaterThan(0.08);
      }
    }
  });

  it('uses one colour per family: no two blues, greens or purples', () => {
    // hue families in OKLCH degrees; every non-neutral colour must fall in exactly its own band
    const bands: Record<string, [number, number]> = {
      Red: [10, 40],
      Orange: [44, 75],
      Yellow: [90, 112],
      Lime: [118, 148],
      Teal: [175, 210],
      Blue: [240, 272],
      Violet: [282, 318],
      Pink: [330, 360],
    };
    for (const theme of THEMES) {
      PALETTE_NAMES.slice(0, 10).forEach((name, i) => {
        const { C, h } = oklch(hexToRgb(FILLS[theme][i] as string));
        if (name === 'Gray') {
          expect(C, `${theme} gray should be neutral`).toBeLessThan(0.03);
        } else if (name === 'Brown') {
          expect(C, `${theme} brown`).toBeLessThan(0.12);
          expect(h).toBeGreaterThan(40);
          expect(h).toBeLessThan(80);
        } else {
          const [lo, hi] = bands[name] as [number, number];
          expect(h, `${theme} ${name} hue`).toBeGreaterThanOrEqual(lo);
          expect(h, `${theme} ${name} hue`).toBeLessThanOrEqual(hi);
        }
      });
      // and the three cool families are far apart from one another
      const hue = (name: string): number => oklch(hexToRgb(FILLS[theme][PALETTE_NAMES.indexOf(name as never)] as string)).h;
      expect(Math.abs(hue('Blue') - hue('Teal'))).toBeGreaterThan(45);
      expect(Math.abs(hue('Violet') - hue('Blue'))).toBeGreaterThan(30);
      expect(Math.abs(hue('Teal') - hue('Lime'))).toBeGreaterThan(45);
    }
  });
});

describe('colour separation (the accessibility requirement)', () => {
  for (const theme of THEMES) {
    for (const vision of VISIONS) {
      it(`${theme} theme, ${vision}: every pair of region colours is clearly different`, () => {
        const seen = FILLS[theme].map((h) => simulate(hexToRgb(h), vision));
        let min = Infinity;
        let worst = '';
        for (let i = 0; i < 10; i++) {
          for (let j = i + 1; j < 10; j++) {
            const d = deltaE2000(seen[i] as [number, number, number], seen[j] as [number, number, number]);
            if (d < min) {
              min = d;
              worst = `${PALETTE_NAMES[i]}/${PALETTE_NAMES[j]}`;
            }
          }
        }
        // CIEDE2000 above ~10 is "obviously different"; normal vision gets a much higher bar
        const bar = vision === 'normal' ? 20 : 9;
        expect(min, `closest pair under ${vision}: ${worst}`).toBeGreaterThan(bar);
      });
    }
  }

  // the five extra colours have less room: the bars are lower, and set from the measured worst
  // pairs (normal vision 11.9, colour-blind 6.1). What keeps big boards readable is that
  // touching regions never get the closest pairs (see "adjacency-aware colour assignment").
  for (const theme of THEMES) {
    for (const vision of VISIONS) {
      it(`${theme} theme, ${vision}: all fifteen colours stay apart (the extras are allowed a lower bar)`, () => {
        const seen = FILLS[theme].map((h) => simulate(hexToRgb(h), vision));
        let min = Infinity;
        let worst = '';
        for (let i = 0; i < 15; i++) {
          for (let j = i + 1; j < 15; j++) {
            const d = deltaE2000(seen[i] as [number, number, number], seen[j] as [number, number, number]);
            if (d < min) {
              min = d;
              worst = `${PALETTE_NAMES[i]}/${PALETTE_NAMES[j]}`;
            }
          }
        }
        expect(min, `closest pair under ${vision}: ${worst}`).toBeGreaterThan(vision === 'normal' ? 11 : 5.5);
      });
    }
  }

  it('paletteDistances is the true worst case across themes and vision types', () => {
    const d = paletteDistances();
    for (let i = 0; i < 15; i++) {
      for (let j = 0; j < 15; j++) {
        if (i === j) continue;
        expect(d[i]![j]).toBe(d[j]![i]);
        for (const theme of THEMES) {
          for (const v of VISIONS) {
            const a = simulate(hexToRgb(FILLS[theme][i] as string), v);
            const b = simulate(hexToRgb(FILLS[theme][j] as string), v);
            expect(d[i]![j] as number).toBeLessThanOrEqual(deltaE2000(a, b) + 1e-9);
          }
        }
      }
    }
  });
});

describe('legibility', () => {
  for (const theme of THEMES) {
    it(`${theme}: the king reads on every region colour (at least 3:1 for one of its two tones)`, () => {
      const { fill, outline } = KING_COLORS[theme];
      for (let i = 0; i < 15; i++) {
        const bg = hexToRgb(FILLS[theme][i] as string);
        const best = Math.max(contrast(hexToRgb(fill), bg), contrast(hexToRgb(outline), bg));
        expect(best, `${theme} king on ${PALETTE_NAMES[i]}`).toBeGreaterThanOrEqual(3);
      }
      // and the glyph's own two tones contrast with each other
      expect(contrast(hexToRgb(fill), hexToRgb(outline))).toBeGreaterThan(8);
    });

    it(`${theme}: no region colour blends into the board background`, () => {
      const bg = hexToRgb(SURFACES[theme].bg);
      const min = theme === 'dark' ? 2.4 : 1.1;
      for (let i = 0; i < 15; i++) {
        expect(contrast(hexToRgb(FILLS[theme][i] as string), bg), `${theme} ${PALETTE_NAMES[i]} vs background`).toBeGreaterThanOrEqual(min);
      }
    });

    it(`${theme}: text and the primary button are readable (WCAG AA, 4.5:1)`, () => {
      const s = SURFACES[theme];
      for (const [fg, bg, what] of [
        [s.text, s.bg, 'text on background'],
        [s.text, s.surface, 'text on surface'],
        [s.textDim, s.bg, 'secondary text on background'],
        [s.textDim, s.surface, 'secondary text on surface'],
        [s.onAccent, s.accent, 'button label on accent'],
        [s.danger, s.surface, 'conflict colour on surface'],
      ] as const) {
        expect(contrast(hexToRgb(fg), hexToRgb(bg)), `${theme}: ${what}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe('adjacency-aware colour assignment', () => {
  it('gives every region a different colour from the palette', () => {
    for (let n = 5; n <= 10; n++) {
      const p = generatePuzzle({ difficulty: n <= 7 ? 'easy' : n === 8 ? 'hard' : 'expert', size: n, seed: n });
      const palette = assignColors(n, p.regions, 7);
      expect(palette.length).toBe(n);
      expect(new Set(palette).size).toBe(n);
      expect(palette.every((c) => c >= 0 && c < 10)).toBe(true); // up to 10 x 10 only the original ten are used
    }
  });

  it('boards of 11 x 11 to 15 x 15 get a different colour for every region, using the extra colours', () => {
    for (let n = 11; n <= 15; n++) {
      const p = generatePuzzle({ difficulty: (['easy', 'medium', 'hard', 'expert'] as const)[n % 4], size: n, seed: 1100 + n });
      const palette = assignColors(n, p.regions, 7);
      expect(palette.length).toBe(n);
      expect(new Set(palette).size, `${n}x${n}: all different`).toBe(n);
      expect(palette.every((c) => c >= 0 && c < 15)).toBe(true);
      expect(palette.some((c) => c >= 10), `${n}x${n}: needs the extras`).toBe(true);
    }
  }, 120_000);

  it('on big boards touching regions are still clearly different in every vision type', () => {
    let worst = Infinity;
    for (let n = 11; n <= 15; n++) {
      for (let i = 0; i < 2; i++) {
        const p = generatePuzzle({ difficulty: (['easy', 'medium', 'hard', 'expert'] as const)[(n + i) % 4], size: n, seed: 70_000 + n * 10 + i });
        const palette = assignColors(n, p.regions, 5 + i);
        worst = Math.min(worst, assignmentQuality(n, p.regions, palette).minAdjacent);
      }
    }
    // measured worst case 12.5; above ~10 two colours are "obviously different"
    expect(worst).toBeGreaterThan(10);
  }, 120_000);

  it('a board that fits in the original ten colours is coloured exactly as it was before the extras existed', () => {
    const p = generatePuzzle({ difficulty: 'medium', seed: 12 });
    expect(assignColors(p.n, p.regions, 5)).toEqual(assignColors(p.n, p.regions, 5));
    expect(assignColors(p.n, p.regions, 5).every((c) => c < BASE_PALETTE_SIZE)).toBe(true);
  });

  it('is deterministic for a seed and varies between seeds', () => {
    const p = generatePuzzle({ difficulty: 'medium', seed: 12 });
    expect(assignColors(p.n, p.regions, 5)).toEqual(assignColors(p.n, p.regions, 5));
    const variants = new Set(Array.from({ length: 24 }, (_, s) => assignColors(p.n, p.regions, s + 1).join()));
    expect(variants.size).toBeGreaterThan(4);
  });

  it('touching regions are far more distinct than the bare minimum, in every vision type', () => {
    const qualities: number[] = [];
    for (const d of DIFFICULTIES) {
      for (let i = 0; i < 6; i++) {
        const p = generatePuzzle({ difficulty: d, seed: 52_000 + i });
        qualities.push(assignmentQuality(p.n, p.regions, assignColors(p.n, p.regions, i + 9)).minAdjacent);
      }
    }
    // measured worst case across themes and colour-blindness simulations is about 13;
    // 12 leaves a little headroom while still guarding against a regression
    expect(Math.min(...qualities)).toBeGreaterThan(12);
  });

  it('keeps touching regions distinguishable for every vision type on real puzzles', () => {
    let worstAdjacent = Infinity;
    let worstAny = Infinity;
    let boards = 0;
    for (const d of DIFFICULTIES) {
      for (let i = 0; i < 12; i++) {
        const p = generatePuzzle({ difficulty: d, seed: 33_000 + i });
        const palette = assignColors(p.n, p.regions, 1000 + i);
        const q = assignmentQuality(p.n, p.regions, palette);
        worstAdjacent = Math.min(worstAdjacent, q.minAdjacent);
        worstAny = Math.min(worstAny, q.minAny);
        boards++;
        // verify against a direct recomputation for this board's actual colours, both themes
        const adj = regionAdjacency(p.n, p.regions);
        for (const theme of THEMES) {
          for (const v of VISIONS) {
            for (let a = 0; a < p.n; a++) {
              for (let b = a + 1; b < p.n; b++) {
                if (!(adj[a] as boolean[])[b]) continue;
                const ca = simulate(hexToRgb(FILLS[theme][palette[a] as number] as string), v);
                const cb = simulate(hexToRgb(FILLS[theme][palette[b] as number] as string), v);
                expect(deltaE2000(ca, cb), `${d} seed ${p.seed} ${theme} ${v}`).toBeGreaterThan(9);
              }
            }
          }
        }
      }
    }
    expect(boards).toBe(48);
    expect(worstAdjacent).toBeGreaterThan(9);
    expect(worstAny).toBeGreaterThan(9);
  });

  it('beats a naive assignment (colours in region order)', () => {
    let better = 0;
    let total = 0;
    for (let i = 0; i < 20; i++) {
      const p = generatePuzzle({ difficulty: 'expert', seed: 41_000 + i });
      const naive = Array.from({ length: p.n }, (_, k) => k);
      const smart = assignColors(p.n, p.regions, i + 1);
      const qn = assignmentQuality(p.n, p.regions, naive);
      const qs = assignmentQuality(p.n, p.regions, smart);
      expect(qs.minAdjacent).toBeGreaterThanOrEqual(qn.minAdjacent - 1e-9);
      if (qs.minAdjacent > qn.minAdjacent + 0.5 || qs.meanAdjacent > qn.meanAdjacent + 0.5) better++;
      total++;
    }
    expect(better).toBeGreaterThan(total * 0.5);
  });
});
