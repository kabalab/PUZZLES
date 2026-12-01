/**
 * Colour science used to choose and verify the palette:
 *   - sRGB <-> linear, OKLab / OKLCH,
 *   - CIEDE2000 colour difference (the standard measure of "how different do these look"),
 *   - colour-vision-deficiency simulation (Machado, Oliveira & Fernandes 2009, severity 1.0),
 *   - WCAG relative luminance and contrast ratio.
 * Pure functions, no DOM. Verified against published reference values in tests/kings/palette.test.ts.
 */

export type RGB = readonly [number, number, number];
export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan';
export const VISIONS: readonly Vision[] = ['normal', 'protan', 'deutan', 'tritan'];

export function hexToRgb(hex: string): [number, number, number] {
  const hexDigits = hex.replace('#', '');
  const fullHex = hexDigits.length === 3 ? hexDigits.split('').map((digit) => digit + digit).join('') : hexDigits;
  return [parseInt(fullHex.slice(0, 2), 16), parseInt(fullHex.slice(2, 4), 16), parseInt(fullHex.slice(4, 6), 16)];
}

export function rgbToHex(rgb: RGB): string {
  return `#${rgb.map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

const toLin = (channel: number): number => {
  const scaled = channel / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
};
const fromLin = (linear: number): number => {
  const x = Math.max(0, Math.min(1, linear));
  return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
};

export const toLinear = (rgb: RGB): [number, number, number] => [toLin(rgb[0]), toLin(rgb[1]), toLin(rgb[2])];
export const fromLinear = (lin: RGB): [number, number, number] => [fromLin(lin[0]), fromLin(lin[1]), fromLin(lin[2])];

/* ---- colour-vision-deficiency simulation (applied to linear RGB) ---- */

const CVD: Record<Exclude<Vision, 'normal'>, readonly number[]> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

/** How a person with the given vision sees `rgb` (returned as sRGB 0-255). */
export function simulate(rgb: RGB, vision: Vision): [number, number, number] {
  if (vision === 'normal') return [rgb[0], rgb[1], rgb[2]];
  const matrix = CVD[vision];
  const [r, g, b] = toLinear(rgb);
  return fromLinear([
    (matrix[0] as number) * r + (matrix[1] as number) * g + (matrix[2] as number) * b,
    (matrix[3] as number) * r + (matrix[4] as number) * g + (matrix[5] as number) * b,
    (matrix[6] as number) * r + (matrix[7] as number) * g + (matrix[8] as number) * b,
  ]);
}

/* ---- OKLab ---- */

export function oklab(rgb: RGB): [number, number, number] {
  const [r, g, b] = toLinear(rgb);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (lin: RGB): boolean => lin.every((v) => v >= -0.0005 && v <= 1.0005);

/** OKLCH (L 0-1, C ~0-0.4, h degrees) to a hex colour, lowering chroma until it fits sRGB. */
export function oklchToHex(L: number, C: number, hDeg: number): string {
  const hueRadians = (hDeg * Math.PI) / 180;
  let chroma = C;
  for (let i = 0; i < 60; i++) {
    const lin = oklabToLinear(L, chroma * Math.cos(hueRadians), chroma * Math.sin(hueRadians));
    if (inGamut(lin)) return rgbToHex(fromLinear(lin));
    chroma *= 0.97;
  }
  return rgbToHex(fromLinear(oklabToLinear(L, 0, 0)));
}

export function oklch(rgb: RGB): { L: number; C: number; h: number } {
  const [L, a, b] = oklab(rgb);
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

/** Euclidean distance in OKLab, scaled by 100 (roughly "JND = 2"). Cheap enough for runtime use. */
export function deltaEOK(a: RGB, b: RGB): number {
  const labA = oklab(a);
  const labB = oklab(b);
  return 100 * Math.hypot(labA[0] - labB[0], labA[1] - labB[1], labA[2] - labB[2]);
}

/* ---- CIEDE2000 ---- */

export function lab(rgb: RGB): [number, number, number] {
  const [r, g, b] = toLinear(rgb);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const labCurve = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * labCurve(y) - 16, 500 * (labCurve(x) - labCurve(y)), 200 * (labCurve(y) - labCurve(z))];
}

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
const deg = (radians: number): number => (radians * 180) / Math.PI;

/** CIEDE2000 between two CIELAB colours (Sharma, Wu & Dalal 2005). */
export function deltaE2000Lab(l1: RGB, l2: RGB): number {
  const [L1, a1, b1] = l1;
  const [L2, a2, b2] = l2;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const chromaCompensation = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = (1 + chromaCompensation) * a1;
  const a2p = (1 + chromaCompensation) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h1p = C1p === 0 ? 0 : (deg(Math.atan2(b1, a1p)) + 360) % 360;
  const h2p = C2p === 0 ? 0 : (deg(Math.atan2(b2, a2p)) + 360) % 360;
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbarp += h1p + h2p < 360 ? 360 : -360;
    hbarp /= 2;
  }
  const hueFactor =
    1 -
    0.17 * Math.cos(rad(hbarp - 30)) +
    0.24 * Math.cos(rad(2 * hbarp)) +
    0.32 * Math.cos(rad(3 * hbarp + 6)) -
    0.2 * Math.cos(rad(4 * hbarp - 63));
  const hueRotationAngle = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2));
  const chromaRotation = 2 * Math.sqrt(Cbarp ** 7 / (Cbarp ** 7 + 25 ** 7));
  const lightnessWeight = 1 + (0.015 * (Lbarp - 50) ** 2) / Math.sqrt(20 + (Lbarp - 50) ** 2);
  const chromaWeight = 1 + 0.045 * Cbarp;
  const hueWeight = 1 + 0.015 * Cbarp * hueFactor;
  const rotationTerm = -Math.sin(rad(2 * hueRotationAngle)) * chromaRotation;
  return Math.sqrt(
    (dLp / lightnessWeight) ** 2 +
      (dCp / chromaWeight) ** 2 +
      (dHp / hueWeight) ** 2 +
      rotationTerm * (dCp / chromaWeight) * (dHp / hueWeight),
  );
}

export function deltaE2000(a: RGB, b: RGB): number {
  return deltaE2000Lab(lab(a), lab(b));
}

/* ---- WCAG contrast ---- */

export function luminance(rgb: RGB): number {
  const [r, g, b] = toLinear(rgb);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: RGB, b: RGB): number {
  const luminanceA = luminance(a);
  const luminanceB = luminance(b);
  return (Math.max(luminanceA, luminanceB) + 0.05) / (Math.min(luminanceA, luminanceB) + 0.05);
}
