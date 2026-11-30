/**
 * What Inkflow keeps beyond the kit's save document: one ribbon per kind of ink, and the
 * gallery of drawings. A ribbon is saved as its seed plus what the player has done on each board,
 * so the whole ribbon can be rebuilt (board k is a pure function of the seed and k).
 */
import { isDifficulty, type Difficulty } from '../../kit/def';
import { isInt, isObject } from '../../shared/storage';

export const GALLERY_LIMIT = 120;

export interface RibbonBoardSave {
  /** The player's cells: BLANK / ink / DOT per cell. */
  cells: number[];
  solved: boolean;
  usedHelp: boolean;
  elapsedMs: number;
}

export interface RibbonSave {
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

function parseRibbon(raw: unknown, inks: 1 | 2): RibbonSave | null {
  if (!isObject(raw)) return null;
  if (!isInt(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty) || !isInt(raw.current, 0, 1_000_000)) return null;
  const boards: Record<string, RibbonBoardSave> = {};
  if (isObject(raw.boards)) {
    for (const [key, value] of Object.entries(raw.boards)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index > raw.current || !isObject(value)) continue;
      const cells = value.cells;
      if (!Array.isArray(cells) || cells.length !== 36 || !cells.every((c) => isInt(c, 0, inks === 2 ? 3 : 3))) continue;
      boards[key] = {
        cells: cells as number[],
        solved: value.solved === true,
        usedHelp: value.usedHelp === true,
        elapsedMs: typeof value.elapsedMs === 'number' && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 ? Math.round(value.elapsedMs) : 0,
      };
    }
  }
  // every board before the current one must be solved, or the ribbon cannot be trusted
  for (let k = 0; k < raw.current; k++) if (!boards[String(k)]?.solved) return null;
  return {
    seed: raw.seed,
    difficulty: raw.difficulty,
    current: raw.current,
    boards,
    startedAt: typeof raw.startedAt === 'number' && Number.isFinite(raw.startedAt) ? raw.startedAt : 0,
  };
}

function parseStats(raw: unknown): RibbonStats {
  const o = isObject(raw) ? raw : {};
  const boards = isInt(o.boards, 0, 1e9) ? o.boards : 0;
  return {
    boards,
    noHints: isInt(o.noHints, 0, boards) ? o.noHints : 0,
    longest: isInt(o.longest, 0, 1e9) ? o.longest : 0,
  };
}

function parseDrawing(raw: unknown): Drawing | null {
  if (!isObject(raw)) return null;
  const n = raw.n;
  if (!isInt(n, 4, 10) || !isInt(raw.id, 0, 1e9)) return null;
  const inks = raw.inks === 2 ? 2 : raw.inks === 1 ? 1 : null;
  if (!inks || !isDifficulty(raw.difficulty)) return null;
  const cells = raw.cells;
  if (!Array.isArray(cells) || cells.length !== n * n || !cells.every((c) => isInt(c, 0, inks))) return null;
  if (raw.kind !== 'level' && raw.kind !== 'daily' && raw.kind !== 'ribbon') return null;
  return {
    id: raw.id,
    n,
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
  const out = defaultExtra();
  if (!isObject(raw)) return out;
  if (isObject(raw.ribbons)) {
    const one = parseRibbon(raw.ribbons.one, 1);
    const two = parseRibbon(raw.ribbons.two, 2);
    if (one) out.ribbons.one = one;
    if (two) out.ribbons.two = two;
  }
  if (isObject(raw.ribbonStats)) {
    out.ribbonStats = { one: parseStats(raw.ribbonStats.one), two: parseStats(raw.ribbonStats.two) };
  }
  if (Array.isArray(raw.gallery)) {
    for (const item of raw.gallery) {
      const d = parseDrawing(item);
      if (d) out.gallery.push(d);
      if (out.gallery.length >= GALLERY_LIMIT) break;
    }
  }
  const maxId = out.gallery.reduce((m, d) => Math.max(m, d.id), 0);
  out.nextDrawingId = isInt(raw.nextDrawingId, 1, 1e9) ? Math.max(raw.nextDrawingId, maxId + 1) : maxId + 1;
  return out;
}

/** Add a drawing to the front of the gallery (newest first), keeping it to its size limit. */
export function addDrawing(extra: InkExtra, drawing: Omit<Drawing, 'id'>): void {
  extra.gallery.unshift({ ...drawing, id: extra.nextDrawingId++ });
  if (extra.gallery.length > GALLERY_LIMIT) extra.gallery.length = GALLERY_LIMIT;
}
