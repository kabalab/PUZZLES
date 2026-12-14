/**
 * Downloads win-celebration dance GIFs for Kings animal glyphs.
 * Geometric glyphs (king/star/heart/circle) use CSS dances of the board pieces.
 *
 * Run: node scripts/make-dance-gifs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const GIFEncoder = require('gif-encoder-2');

const root = path.resolve('.');
const outDir = path.join(root, 'public', 'glyphs', 'dance');
const mirrorDir = path.join(root, 'glyphs', 'dance');

/** Curated GIPHY stickers: celebration dances matching each animal glyph. */
const ANIMAL_SOURCES = {
  'cat-1.gif': 'https://media.giphy.com/media/If1GEB0T2JGbvBWW8t/giphy.gif',
  'cat-2.gif': 'https://media.giphy.com/media/NGUL7dC4iDIg0ozUm6/giphy.gif',
  'cat-3.gif': 'https://media.giphy.com/media/3UUnNQIq2HDX2TzIog/giphy.gif',
  'dog-1.gif': 'https://media.giphy.com/media/1ykTWhTUuSmlTAAVmH/giphy.gif',
  'dog-2.gif': 'https://media.giphy.com/media/MuAkeklmKfhL9RoPQf/giphy.gif',
  'dog-3.gif': 'https://media.giphy.com/media/lMfaEWHGZWyoJLBRTJ/giphy.gif',
  'bunny-1.gif': 'https://media.giphy.com/media/d9NqK7qa6Eo7LtzlFe/giphy.gif',
  'bunny-2.gif': 'https://media.giphy.com/media/2kGr1cpaDpTCKUiuUT/giphy.gif',
  'bunny-3.gif': 'https://media.giphy.com/media/OoGvGzknQJcnUdpt9Z/giphy.gif',
  'bird-1.gif': 'https://media.giphy.com/media/PhTDZAflmrKummFMDE/giphy.gif',
  'bird-2.gif': 'https://media.giphy.com/media/f2zEWPPDf9dkMnJYx4/giphy.gif',
  'bird-3.gif': 'https://media.giphy.com/media/YSelJdvcHT6akRPSQO/giphy.gif',
  'fox-1.gif': 'https://media.giphy.com/media/2idvJd1sMMdnuyrT5o/giphy.gif',
  'fox-2.gif': 'https://media.giphy.com/media/r3SVtaGUukD5V6UjzP/giphy.gif',
  'frog-1.gif': 'https://media.giphy.com/media/cn9wRIb3xfCDVOU6yg/giphy.gif',
  'frog-2.gif': 'https://media.giphy.com/media/EGaoMRPPTHZsTGQGnr/giphy.gif',
  'frog-3.gif': 'https://media.giphy.com/media/FvGMWtr2m5oJ9XGRiF/giphy.gif',
};

const SHAPES = {
  king:
    '<path d="M4.4 18.2 3 8.2l5.3 4.2L12 5.6l3.7 6.8L21 8.2l-1.4 10z"/>' +
    '<rect x="4.2" y="18.9" width="15.6" height="2.7" rx="1.1"/>' +
    '<circle cx="3" cy="7.3" r="1.35"/><circle cx="12" cy="4.5" r="1.55"/><circle cx="21" cy="7.3" r="1.35"/>',
  star: '<path d="M12 3.2l2.4 6.2h6.5l-5.2 3.9 2 6.3L12 16.2 6.3 19.6l2-6.3-5.2-3.9h6.5z"/>',
  heart: '<path d="M12 20.2S3.8 14.6 3.8 9.4A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 8.2 2.3c0 5.2-8.2 10.8-8.2 10.8z"/>',
  circle: '<circle cx="12" cy="12" r="7.4"/>',
};

const MOTIONS = [
  (t) => {
    const lift = Math.abs(Math.sin(t * Math.PI * 2)) * -30;
    return { x: 0, y: lift, r: 0, s: 1 + Math.abs(Math.sin(t * Math.PI * 2)) * 0.1 };
  },
  (t) => {
    const wave = Math.sin(t * Math.PI * 2);
    return { x: wave * 24, y: Math.abs(wave) * -10, r: wave * 20, s: 1 };
  },
  (t) => {
    const phase = (t * 2) % 1;
    const y = phase < 0.5 ? -Math.sin(phase * Math.PI) * 38 : 0;
    return { x: Math.sin(t * Math.PI * 2) * 12, y, r: Math.sin(t * Math.PI * 4) * 10, s: 1.06 };
  },
];

const SIZE = 256;
const FRAMES = 16;
const DELAY = 70;
/** Green key used as GIF transparent index. */
const KEY = 0x00ff00;

function writeGeometric(glyph, index, motionFn) {
  const encoder = new GIFEncoder(SIZE, SIZE);
  encoder.setDelay(DELAY);
  encoder.setRepeat(0);
  encoder.setTransparent(KEY);
  encoder.start();
  for (let f = 0; f < FRAMES; f++) {
    const { x, y, r, s } = motionFn(f / FRAMES);
    const cx = SIZE / 2 + x;
    const cy = SIZE / 2 + y;
    const svg =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
      `<rect width="100%" height="100%" fill="#00ff00"/>` +
      `<g transform="translate(${cx},${cy}) rotate(${r}) scale(${s * 7.2}) translate(-12,-12)">` +
      `<g fill="#f0c14a" stroke="#5a3d12" stroke-width="1.55" stroke-linejoin="round" paint-order="stroke fill">${SHAPES[glyph]}</g>` +
      `</g></svg>`;
    const pixels = new Resvg(svg, { fitTo: { mode: 'width', value: SIZE } }).render().pixels;
    encoder.addFrame(Buffer.from(pixels));
  }
  encoder.finish();
  const file = path.join(outDir, `${glyph}-${index}.gif`);
  fs.writeFileSync(file, encoder.out.getData());
  console.log(`wrote ${file}`);
}

/** Bounce the board face PNG for glyphs that need a third clip. */
function writeFaceDance(glyph, index, pngFile) {
  const png = fs.readFileSync(pngFile);
  const b64 = png.toString('base64');
  const href = `data:image/png;base64,${b64}`;
  const encoder = new GIFEncoder(SIZE, SIZE);
  encoder.setDelay(DELAY);
  encoder.setRepeat(0);
  encoder.setTransparent(KEY);
  encoder.start();
  for (let f = 0; f < FRAMES; f++) {
    const t = f / FRAMES;
    const wave = Math.sin(t * Math.PI * 2);
    const y = Math.abs(wave) * -26;
    const r = wave * 16;
    const s = 1 + Math.abs(wave) * 0.1;
    const svg =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">` +
      `<rect width="100%" height="100%" fill="#00ff00"/>` +
      `<g transform="translate(${SIZE / 2},${SIZE / 2 + y}) rotate(${r}) scale(${s}) translate(-96,-96)">` +
      `<image href="${href}" xlink:href="${href}" width="192" height="192"/>` +
      `</g></svg>`;
    encoder.addFrame(Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: SIZE } }).render().pixels));
  }
  encoder.finish();
  const file = path.join(outDir, `${glyph}-${index}.gif`);
  fs.writeFileSync(file, encoder.out.getData());
  console.log(`wrote ${file} (face)`);
}

fs.mkdirSync(outDir, { recursive: true });

for (const glyph of Object.keys(SHAPES)) {
  MOTIONS.forEach((fn, i) => writeGeometric(glyph, i + 1, fn));
}

for (const [name, url] of Object.entries(ANIMAL_SOURCES)) {
  try {
    const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!response.ok) throw new Error(`${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < 1000) throw new Error(`too small ${bytes.length}`);
    fs.writeFileSync(path.join(outDir, name), bytes);
    console.log(`wrote ${name} (${bytes.length} bytes)`);
  } catch (err) {
    console.warn(`skip ${name}: ${err}`);
  }
}

writeFaceDance('fox', 3, path.join(root, 'public', 'glyphs', 'fox.png'));

fs.mkdirSync(mirrorDir, { recursive: true });
for (const name of fs.readdirSync(outDir)) {
  if (!name.endsWith('.gif')) continue;
  fs.copyFileSync(path.join(outDir, name), path.join(mirrorDir, name));
}
console.log('mirrored to glyphs/dance/');
