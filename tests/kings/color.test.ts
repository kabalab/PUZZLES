import { describe, expect, it } from 'vitest';
import {
  contrast,
  deltaE2000,
  deltaE2000Lab,
  deltaEOK,
  fromLinear,
  hexToRgb,
  lab,
  luminance,
  oklab,
  oklch,
  oklchToHex,
  rgbToHex,
  simulate,
  toLinear,
} from '../../src/kings/ui/colorMath';

describe('colour conversions', () => {
  it('round-trips hex', () => {
    for (const hex of ['#000000', '#FFFFFF', '#FF8800', '#1A2B3C', '#7F7F7F']) {
      expect(rgbToHex(hexToRgb(hex))).toBe(hex);
    }
    expect(hexToRgb('#abc')).toEqual([170, 187, 204]);
  });

  it('linear <-> sRGB is a true inverse', () => {
    for (const rgb of [[0, 0, 0], [255, 255, 255], [12, 200, 77], [128, 128, 128]] as const) {
      const back = fromLinear(toLinear(rgb));
      back.forEach((value, i) => expect(value).toBeCloseTo(rgb[i] as number, 6));
    }
  });

  it('white and black land where OKLab says they should', () => {
    const white = oklab([255, 255, 255]);
    expect(white[0]).toBeCloseTo(1, 3);
    expect(Math.abs(white[1])).toBeLessThan(1e-3);
    expect(Math.abs(white[2])).toBeLessThan(1e-3);
    expect(oklab([0, 0, 0])[0]).toBeCloseTo(0, 6);
  });

  it('oklchToHex inverts oklch for in-gamut colours and clips chroma otherwise', () => {
    const hex = oklchToHex(0.7, 0.1, 200);
    const { L, C, h } = oklch(hexToRgb(hex));
    expect(L).toBeCloseTo(0.7, 1);
    expect(C).toBeCloseTo(0.1, 1);
    expect(Math.abs(h - 200)).toBeLessThan(4);
    // absurd chroma is pulled back into the sRGB gamut instead of producing garbage
    expect(oklchToHex(0.9, 0.5, 120)).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('luminance and contrast follow WCAG', () => {
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 6);
    expect(luminance([0, 0, 0])).toBeCloseTo(0, 6);
    expect(contrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 4);
    expect(contrast([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 1); // the classic #777 on white
    expect(contrast([10, 20, 30], [10, 20, 30])).toBeCloseTo(1, 6);
  });
});

describe('CIEDE2000 against the published Sharma, Wu & Dalal test data', () => {
  const cases: [[number, number, number], [number, number, number], number][] = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
    [[50, -1, 2], [50, 0, 0], 2.3669],
    // these four exercise the hue-angle wrap-around handling
    [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
    [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
    [[50, -0.001, 2.49], [50, 0.0009, -2.49], 4.8045],
    [[50, -0.001, 2.49], [50, 0.0011, -2.49], 4.7461],
    [[50, 2.5, 0], [50, 0, -2.5], 4.3065],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[63.0109, -31.0961, -5.8663], [62.8187, -29.7946, -4.0864], 1.263],
    [[61.2901, 3.7196, -5.3901], [61.4292, 2.248, -4.962], 1.8731],
  ];
  for (const [colourA, colourB, expected] of cases) {
    it(`Lab ${colourA.join(', ')} vs ${colourB.join(', ')} = ${expected}`, () => {
      expect(deltaE2000Lab(colourA, colourB)).toBeCloseTo(expected, 3);
      expect(deltaE2000Lab(colourB, colourA)).toBeCloseTo(expected, 3); // symmetric
    });
  }

  it('is zero for identical colours and large for opposite ones', () => {
    expect(deltaE2000([200, 30, 30], [200, 30, 30])).toBe(0);
    expect(deltaE2000([255, 255, 255], [0, 0, 0])).toBeGreaterThan(90);
  });

  it('lab() maps D65 white to L=100', () => {
    const white = lab([255, 255, 255]);
    expect(white[0]).toBeCloseTo(100, 1);
    expect(Math.abs(white[1])).toBeLessThan(0.1);
    expect(Math.abs(white[2])).toBeLessThan(0.2);
  });
});

describe('colour-vision-deficiency simulation', () => {
  it('leaves neutrals untouched', () => {
    for (const value of ['protan', 'deutan', 'tritan'] as const) {
      for (const grey of [0, 60, 128, 200, 255]) {
        simulate([grey, grey, grey], value).forEach((c) => expect(c).toBeCloseTo(grey, 0));
      }
    }
  });

  it('normal vision is the identity', () => {
    expect(simulate([10, 200, 90], 'normal')).toEqual([10, 200, 90]);
  });

  it('collapses the confusions each deficiency is known for', () => {
    const red: [number, number, number] = [220, 40, 40];
    const green: [number, number, number] = [60, 160, 60];
    // red and green are far apart for normal vision but much closer for red-green deficiencies
    const normal = deltaE2000(red, green);
    const prot = deltaE2000(simulate(red, 'protan'), simulate(green, 'protan'));
    const deut = deltaE2000(simulate(red, 'deutan'), simulate(green, 'deutan'));
    expect(prot).toBeLessThan(normal * 0.6);
    expect(deut).toBeLessThan(normal * 0.6);
    // blue and yellow are the tritan confusion pair
    const blue: [number, number, number] = [30, 80, 220];
    const teal: [number, number, number] = [30, 170, 170];
    expect(deltaE2000(simulate(blue, 'tritan'), simulate(teal, 'tritan'))).toBeLessThan(deltaE2000(blue, teal) * 0.7);
  });

  it('OKLab distance orders obvious cases sensibly', () => {
    expect(deltaEOK([255, 0, 0], [250, 5, 5])).toBeLessThan(deltaEOK([255, 0, 0], [0, 0, 255]));
    expect(deltaEOK([100, 100, 100], [100, 100, 100])).toBe(0);
  });
});
