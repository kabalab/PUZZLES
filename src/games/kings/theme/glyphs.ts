/**
 * Inline SVG glyphs and cartoon piece images. Geometric pieces (crown, star, heart, circle)
 * are two-tone SVGs so they read on every region colour. Animal pieces are full-colour
 * cartoon face images (Meowdoku-style), served from /glyphs/.
 */

import type { KingGlyph } from '../state/types';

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

export function isImageGlyph(glyph: KingGlyph): glyph is ImageGlyph {
  return (IMAGE_GLYPHS as readonly string[]).includes(glyph);
}

/** Relative URL that works with Vite's `base: './'`. */
export function glyphImageUrl(glyph: ImageGlyph): string {
  return `${import.meta.env.BASE_URL}glyphs/${glyph}.png`;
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

export { ICONS, type IconName } from "../../../shared/ui/icons";
