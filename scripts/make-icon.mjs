/**
 * Draws the web icons (apple-touch and docs screenshot), with no dependencies.
 *
 * The crown is the same geometry as src/theme/glyphs.ts (white, dark outline) on the gold
 * brand colour, rendered from signed distance fields with anti-aliasing and written as plain
 * PNG files.
 *
 *   npm run icon
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/* ------------------------------------------------------------------ PNG writer */

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
function writePng(file, size, rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolour, no alpha
  const stride = size * 3;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png);
  return png.length;
}

/* ------------------------------------------------------- crown, as distance fields */

// geometry in the glyph's own 24-unit space (identical to KING_SVG)
const BODY = [
  [4.4, 18.2],
  [3, 8.2],
  [8.3, 12.4],
  [12, 5.6],
  [15.7, 12.4],
  [21, 8.2],
  [19.6, 18.2],
];
const BAND = { x0: 4.2, x1: 19.8, y0: 18.9, y1: 21.6, r: 1.1 };
const JEWELS = [
  [3, 7.3, 1.35],
  [12, 4.5, 1.55],
  [21, 7.3, 1.35],
];

function sdPolygon(px, py, pts) {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const ex = xj - xi;
    const ey = yj - yi;
    const t = Math.max(0, Math.min(1, ((px - xi) * ex + (py - yi) * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(px - (xi + t * ex), py - (yi + t * ey)));
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside ? -d : d;
}
function sdRoundRect(px, py, { x0, x1, y0, y1, r }) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2 - r;
  const hy = (y1 - y0) / 2 - r;
  const qx = Math.abs(px - cx) - hx;
  const qy = Math.abs(py - cy) - hy;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const sdCrown = (x, y) =>
  Math.min(
    sdPolygon(x, y, BODY),
    sdRoundRect(x, y, BAND),
    ...JEWELS.map(([cx, cy, r]) => Math.hypot(x - cx, y - cy) - r),
  );

const GOLD_A = [248, 207, 100];
const GOLD_B = [224, 160, 22];
const WHITE = [255, 255, 255];
const OUTLINE = [16, 19, 26];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (edge0, edge1, x) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * Render `size` x `size`. `crownWidth` is the crown's width as a fraction of the image;
 * `background(x, y)` gives the backdrop colour at fractional coordinates.
 */
function render(size, crownWidth, background) {
  const rgb = Buffer.alloc(size * size * 3);
  const crownUnits = 20.7; // width of the crown in glyph units
  const scale = (crownWidth * size) / crownUnits; // pixels per unit
  const px2u = (v, c) => c + (v - size / 2) / scale;
  const outline = 0.95; // units
  const aa = 1.2 / scale; // one pixel, in units
  const shadowOffset = 0.55;
  const box = ((crownUnits / 2 + 4) * scale) | 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let col = background(x / size, y / size);
      if (Math.abs(x - size / 2) < box && Math.abs(y - size / 2) < box) {
        const u = px2u(x + 0.5, 12);
        const v = px2u(y + 0.5, 12.28);
        const d = sdCrown(u, v);
        // soft shadow, slightly below the crown
        const shadow = 1 - smooth(-0.2, 2.4, sdCrown(u, v - shadowOffset));
        col = mix(col, [120, 78, 8], 0.32 * shadow);
        // dark outline, then white fill, each anti-aliased
        col = mix(col, OUTLINE, 1 - smooth(outline - aa, outline + aa, d));
        col = mix(col, WHITE, 1 - smooth(-aa, aa, d));
      }
      const i = (y * size + x) * 3;
      rgb[i] = Math.round(col[0]);
      rgb[i + 1] = Math.round(col[1]);
      rgb[i + 2] = Math.round(col[2]);
    }
  }
  return rgb;
}

/* ------------------------------------------------------------------------ outputs */

const goldBg = (fx, fy) => mix(GOLD_A, GOLD_B, (fx + fy) / 2);

// Add to Home Screen / PWA touch icon
{
  const size = 180;
  const rgb = render(size, 0.6, goldBg);
  const bytes = writePng(path.resolve('public/apple-touch-icon.png'), size, rgb);
  console.log(`web touch icon    ${size}x${size}  ${(bytes / 1024).toFixed(0)} KB`);
}

// Favicon (same mark, smaller)
{
  const size = 32;
  const rgb = render(size, 0.72, goldBg);
  const bytes = writePng(path.resolve('public/favicon.png'), size, rgb);
  console.log(`favicon           ${size}x${size}  ${(bytes / 1024).toFixed(0)} KB`);
}
