/**
 * What Inkflow keeps beyond the kit's save document: one ribbon per kind of ink, and the
 * gallery of drawings. A ribbon is saved as its seed plus what the player has done on each board,
 * so the whole ribbon can be rebuilt (board k is a pure function of the seed and k).
 */
import { isDifficulty, type Difficulty } from '../common/gameKit/gameDefinition';
import { isIntegerInRange, isPlainObject } from '../common/utils/storage';
import { AUTO_MARK, BLANK, PUZZLE_FORMAT, RIBBON_SIZE } from './engine/types';

export const GALLERY_LIMIT = 120;

const RIBBON_BOARD_CELL_COUNT = RIBBON_SIZE * RIBBON_SIZE;

export interface RibbonBoardSave {
  /** The player's cells: BLANK / ink / DOT / AUTO_MARK per cell. */
  cells: number[];
  solved: boolean;
  usedHelp: boolean;
  elapsedMs: number;
}

export interface RibbonSave {
  /** The puzzle format its boards were made with; a ribbon of an older format cannot be rebuilt. */
  v: typeof PUZZLE_FORMAT;
  seed: number;
  difficulty: Difficulty;
  /** Index of the board being played (every board before it is solved). */
  current: number;
  boards: Record<string, RibbonBoardSave>;
  startedAt: number;
}

export interface RibbonStats {
  /** Boards solved in all ribbons of this kind of ink. */
  boards: number;
  /** ...of which without any hint. */
  noHints: number;
  /** The most boards reached in one ribbon. */
  longest: number;
}

export interface Drawing {
  id: number;
  n: number;
  inks: 1 | 2;
  /** Per cell: 0, 1 or 2. */
  cells: number[];
  difficulty: Difficulty;
  kind: 'level' | 'daily' | 'ribbon';
  elapsedMs: number;
  /** Milliseconds since 1970, when it was solved. */
  at: number;
}

export interface InkExtra extends Record<string, unknown> {
  ribbons: Partial<Record<'one' | 'two', RibbonSave>>;
  ribbonStats: Record<'one' | 'two', RibbonStats>;
  gallery: Drawing[];
  nextDrawingId: number;
}

export const emptyRibbonStats = (): RibbonStats => ({ boards: 0, noHints: 0, longest: 0 });

export const defaultExtra = (): InkExtra => ({
  ribbons: {},
  ribbonStats: { one: emptyRibbonStats(), two: emptyRibbonStats() },
  gallery: [],
  nextDrawingId: 1,
});

function parseRibbon(raw: unknown): RibbonSave | null {
  if (!isPlainObject(raw) || raw.v !== PUZZLE_FORMAT) return null;
  if (!isIntegerInRange(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty) || !isIntegerInRange(raw.current, 0, 1_000_000)) return null;
  const boards: Record<string, RibbonBoardSave> = {};
  if (isPlainObject(raw.boards)) {
    for (const [key, value] of Object.entries(raw.boards)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index > raw.current || !isPlainObject(value)) continue;
      const cells = value.cells;
      if (!Array.isArray(cells) || cells.length !== RIBBON_BOARD_CELL_COUNT || !cells.every((value) => isIntegerInRange(value, BLANK, AUTO_MARK))) continue;
      boards[key] = {
        cells: cells as number[],
        solved: value.solved === true,
        usedHelp: value.usedHelp === true,
        elapsedMs: typeof value.elapsedMs === 'number' && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 ? Math.round(value.elapsedMs) : 0,
      };
    }
  }
  // every board before the current one must be solved, or the ribbon cannot be trusted
  for (let index = 0; index < raw.current; index++) if (!boards[String(index)]?.solved) return null;
  return {
    v: PUZZLE_FORMAT,
    seed: raw.seed,
    difficulty: raw.difficulty,
    current: raw.current,
    boards,
    startedAt: typeof raw.startedAt === 'number' && Number.isFinite(raw.startedAt) ? raw.startedAt : 0,
  };
}

function parseStats(raw: unknown): RibbonStats {
  const stats = isPlainObject(raw) ? raw : {};
  const boards = isIntegerInRange(stats.boards, 0, 1e9) ? stats.boards : 0;
  return {
    boards,
    noHints: isIntegerInRange(stats.noHints, 0, boards) ? stats.noHints : 0,
    longest: isIntegerInRange(stats.longest, 0, 1e9) ? stats.longest : 0,
  };
}

function parseDrawing(raw: unknown): Drawing | null {
  if (!isPlainObject(raw)) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 4, 10) || !isIntegerInRange(raw.id, 0, 1e9)) return null;
  const inks = raw.inks === 2 ? 2 : raw.inks === 1 ? 1 : null;
  if (!inks || !isDifficulty(raw.difficulty)) return null;
  const cells = raw.cells;
  if (!Array.isArray(cells) || cells.length !== size * size || !cells.every((value) => isIntegerInRange(value, 0, inks))) return null;
  if (raw.kind !== 'level' && raw.kind !== 'daily' && raw.kind !== 'ribbon') return null;
  return {
    id: raw.id,
    n: size,
    inks,
    cells: cells as number[],
    difficulty: raw.difficulty,
    kind: raw.kind,
    elapsedMs: typeof raw.elapsedMs === 'number' && Number.isFinite(raw.elapsedMs) && raw.elapsedMs >= 0 ? Math.round(raw.elapsedMs) : 0,
    at: typeof raw.at === 'number' && Number.isFinite(raw.at) ? raw.at : 0,
  };
}

/** Read the extra data back from storage; anything that does not hold up is dropped. */
export function parseInkExtra(raw: unknown): InkExtra {
  const extra = defaultExtra();
  if (!isPlainObject(raw)) return extra;
  if (isPlainObject(raw.ribbons)) {
    const one = parseRibbon(raw.ribbons.one);
    const two = parseRibbon(raw.ribbons.two);
    if (one) extra.ribbons.one = one;
    if (two) extra.ribbons.two = two;
  }
  if (isPlainObject(raw.ribbonStats)) {
    extra.ribbonStats = { one: parseStats(raw.ribbonStats.one), two: parseStats(raw.ribbonStats.two) };
  }
  if (Array.isArray(raw.gallery)) {
    for (const item of raw.gallery) {
      const drawing = parseDrawing(item);
      if (drawing) extra.gallery.push(drawing);
      if (extra.gallery.length >= GALLERY_LIMIT) break;
    }
  }
  const maxId = extra.gallery.reduce((highest, drawing) => Math.max(highest, drawing.id), 0);
  extra.nextDrawingId = isIntegerInRange(raw.nextDrawingId, 1, 1e9) ? Math.max(raw.nextDrawingId, maxId + 1) : maxId + 1;
  return extra;
}

/** Add a drawing to the front of the gallery (newest first), keeping it to its size limit. */
export function addDrawing(extra: InkExtra, drawing: Omit<Drawing, 'id'>): void {
  extra.gallery.unshift({ ...drawing, id: extra.nextDrawingId++ });
  if (extra.gallery.length > GALLERY_LIMIT) extra.gallery.length = GALLERY_LIMIT;
}
