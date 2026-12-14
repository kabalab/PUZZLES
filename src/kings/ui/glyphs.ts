/**
 * Inline SVG glyphs and cartoon piece images. Geometric pieces (crown, star, heart, circle)
 * are two-tone SVGs so they read on every region colour. Animal pieces are full-colour
 * cartoon face images (Meowdoku-style), imported so Vite always serves the right URL.
 */

import type { KingGlyph } from '../state/types';
import birdUrl from '../../../public/glyphs/bird.png';
import bunnyUrl from '../../../public/glyphs/bunny.png';
import catUrl from '../../../public/glyphs/cat.png';
import dogUrl from '../../../public/glyphs/dog.png';
import foxUrl from '../../../public/glyphs/fox.png';
import frogUrl from '../../../public/glyphs/frog.png';

import birdDance1 from '../../../public/glyphs/dance/bird-1.gif';
import birdDance2 from '../../../public/glyphs/dance/bird-2.gif';
import birdDance3 from '../../../public/glyphs/dance/bird-3.gif';
import bunnyDance1 from '../../../public/glyphs/dance/bunny-1.gif';
import bunnyDance2 from '../../../public/glyphs/dance/bunny-2.gif';
import bunnyDance3 from '../../../public/glyphs/dance/bunny-3.gif';
import catDance1 from '../../../public/glyphs/dance/cat-1.gif';
import catDance2 from '../../../public/glyphs/dance/cat-2.gif';
import catDance3 from '../../../public/glyphs/dance/cat-3.gif';
import circleDance1 from '../../../public/glyphs/dance/circle-1.gif';
import circleDance2 from '../../../public/glyphs/dance/circle-2.gif';
import circleDance3 from '../../../public/glyphs/dance/circle-3.gif';
import dogDance1 from '../../../public/glyphs/dance/dog-1.gif';
import dogDance2 from '../../../public/glyphs/dance/dog-2.gif';
import dogDance3 from '../../../public/glyphs/dance/dog-3.gif';
import foxDance1 from '../../../public/glyphs/dance/fox-1.gif';
import foxDance2 from '../../../public/glyphs/dance/fox-2.gif';
import foxDance3 from '../../../public/glyphs/dance/fox-3.gif';
import frogDance1 from '../../../public/glyphs/dance/frog-1.gif';
import frogDance2 from '../../../public/glyphs/dance/frog-2.gif';
import frogDance3 from '../../../public/glyphs/dance/frog-3.gif';
import heartDance1 from '../../../public/glyphs/dance/heart-1.gif';
import heartDance2 from '../../../public/glyphs/dance/heart-2.gif';
import heartDance3 from '../../../public/glyphs/dance/heart-3.gif';
import kingDance1 from '../../../public/glyphs/dance/king-1.gif';
import kingDance2 from '../../../public/glyphs/dance/king-2.gif';
import kingDance3 from '../../../public/glyphs/dance/king-3.gif';
import starDance1 from '../../../public/glyphs/dance/star-1.gif';
import starDance2 from '../../../public/glyphs/dance/star-2.gif';
import starDance3 from '../../../public/glyphs/dance/star-3.gif';

/** Wrap a filled silhouette so the board's two-tone king colours apply. */
const piece = (body: string): string =>
  `<svg class="king" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g class="king-shape">${body}</g></svg>`;

/** A simple geometric crown: three points, a band, and three jewels. */
export const KING_SVG = piece(
  '<path d="M4.4 18.2 3 8.2l5.3 4.2L12 5.6l3.7 6.8L21 8.2l-1.4 10z"/>' +
    '<rect x="4.2" y="18.9" width="15.6" height="2.7" rx="1.1"/>' +
    '<circle cx="3" cy="7.3" r="1.35"/><circle cx="12" cy="4.5" r="1.55"/><circle cx="21" cy="7.3" r="1.35"/>',
);

export const STAR_SVG = piece(
  '<path d="M12 3.2l2.4 6.2h6.5l-5.2 3.9 2 6.3L12 16.2 6.3 19.6l2-6.3-5.2-3.9h6.5z"/>',
);

export const HEART_SVG = piece(
  '<path d="M12 20.2S3.8 14.6 3.8 9.4A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 8.2 2.3c0 5.2-8.2 10.8-8.2 10.8z"/>',
);

export const CIRCLE_SVG = piece('<circle cx="12" cy="12" r="7.4"/>');

/** Animal glyphs drawn as full-colour cartoon images (not line SVGs). */
export const IMAGE_GLYPHS = ['cat', 'dog', 'bunny', 'bird', 'fox', 'frog'] as const;
export type ImageGlyph = (typeof IMAGE_GLYPHS)[number];

const GLYPH_URLS: Record<ImageGlyph, string> = {
  cat: catUrl,
  dog: dogUrl,
  bunny: bunnyUrl,
  bird: birdUrl,
  fox: foxUrl,
  frog: frogUrl,
};

/** Stable asset URL for an animal glyph (hashed by Vite). */
export function glyphImageUrl(glyph: ImageGlyph): string {
  return GLYPH_URLS[glyph];
}

/**
 * Win-celebration dance clips keyed by the Settings king icon.
 * Each glyph has 2–3 loops; one is chosen at random when a puzzle is finished.
 */
const DANCE_URLS: Record<KingGlyph, readonly string[]> = {
  king: [kingDance1, kingDance2, kingDance3],
  star: [starDance1, starDance2, starDance3],
  heart: [heartDance1, heartDance2, heartDance3],
  circle: [circleDance1, circleDance2, circleDance3],
  cat: [catDance1, catDance2, catDance3],
  dog: [dogDance1, dogDance2, dogDance3],
  bunny: [bunnyDance1, bunnyDance2, bunnyDance3],
  bird: [birdDance1, birdDance2, birdDance3],
  fox: [foxDance1, foxDance2, foxDance3],
  frog: [frogDance1, frogDance2, frogDance3],
};

/** Pick a random celebration GIF for the current king-icon setting. */
export function dancingCelebrationUrl(glyph: KingGlyph): string {
  const pool = DANCE_URLS[glyph] ?? DANCE_URLS.king;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

/** @deprecated Prefer dancingCelebrationUrl(glyph). */
export function dancingCatUrl(): string {
  return dancingCelebrationUrl('cat');
}

const pieceImg = (glyph: ImageGlyph): string =>
  `<img class="king king-img" src="${glyphImageUrl(glyph)}" alt="" draggable="false" aria-hidden="true"/>`;

/** Markup for a placed piece, by Settings glyph id. */
export const PIECE_MARKUP: Record<KingGlyph, string> = {
  king: KING_SVG,
  star: STAR_SVG,
  heart: HEART_SVG,
  circle: CIRCLE_SVG,
  cat: pieceImg('cat'),
  dog: pieceImg('dog'),
  bunny: pieceImg('bunny'),
  bird: pieceImg('bird'),
  fox: pieceImg('fox'),
  frog: pieceImg('frog'),
};

export const GLYPH_LABELS: Record<KingGlyph, string> = {
  king: 'King',
  star: 'Star',
  heart: 'Heart',
  circle: 'Circle',
  cat: 'Cat',
  dog: 'Dog',
  bunny: 'Bunny',
  bird: 'Bird',
  fox: 'Fox',
  frog: 'Frog',
};

export function pieceMarkup(glyph: KingGlyph): string {
  return PIECE_MARKUP[glyph] ?? KING_SVG;
}

/** A cross-mark with a halo of the opposite tone. */
export const MARK_SVG =
  '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path class="mark-halo" d="M8 8l8 8M16 8l-8 8"/><path class="mark-line" d="M8 8l8 8M16 8l-8 8"/></svg>';

export const LOCK_SVG =
  '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none"/><rect x="5.5" y="11" width="13" height="9.5" rx="2.2"/></svg>';

export { ICONS, type IconName } from '../../common/ui/icons';
