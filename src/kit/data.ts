/** The save document every kit game uses, and how it is read back safely. */
import { dateKey, isDateKey, shiftDate, type DailyEntry } from '../shared/daily';
import { isInt, isObject, type KeyValueStore } from '../shared/storage';
import { DIFFICULTIES, isDifficulty, type Difficulty, type GameDef, type PuzzleBase } from './def';
import type { SavedSession } from './session';

export const SCHEMA_VERSION = 1;
/** A daily's board is kept this many days after its date; its record (time) much longer. */
export const DAILY_SAVE_DAYS = 3;
export const DAILY_RECORD_DAYS = 400;

export type SettingValue = string | number | boolean;

export interface KitSettings {
  hintEnabled: boolean;
  revealEnabled: boolean;
  warnWrong: boolean;
  /** The game's own assist (Auto-X for Kings; for example "mark cells that are surely empty"). */
  autoAssist: boolean;
  /** The game's own choices (ink style, palette...). */
  extra: Record<string, SettingValue>;
}

export interface DifficultyStat {
  completed: number;
  noHints: number;
  bestMs: number | null;
}

export interface DailyRecord extends DailyEntry {
  save: SavedSession | null;
}

export interface KitData {
  v: number;
  settings: KitSettings;
  variant: string;
  difficulty: Difficulty;
  /** variant -> difficulty -> counters. The level of a difficulty is its completed count plus one. */
  stats: Record<string, Record<Difficulty, DifficultyStat>>;
  main: SavedSession | null;
  dailies: Record<string, DailyRecord>;
  /** Whatever the game itself keeps (ribbons, a gallery of drawings). */
  extra: Record<string, unknown>;
}

export const emptyStats = (): Record<Difficulty, DifficultyStat> => ({
  easy: { completed: 0, noHints: 0, bestMs: null },
  medium: { completed: 0, noHints: 0, bestMs: null },
  hard: { completed: 0, noHints: 0, bestMs: null },
  expert: { completed: 0, noHints: 0, bestMs: null },
});

export function defaultSettings(): KitSettings {
  return { hintEnabled: true, revealEnabled: true, warnWrong: false, autoAssist: false, extra: {} };
}

export function defaultData<P extends PuzzleBase, B>(def: GameDef<P, B>): KitData {
  const stats: KitData['stats'] = {};
  for (const v of def.variants) stats[v.id] = emptyStats();
  return {
    v: SCHEMA_VERSION,
    settings: defaultSettings(),
    variant: def.variants[0]?.id ?? '',
    difficulty: 'easy',
    stats,
    main: null,
    dailies: {},
    extra: {},
  };
}

function parseStat(raw: unknown): DifficultyStat {
  const o = isObject(raw) ? raw : {};
  const completed = isInt(o.completed, 0, 1e9) ? o.completed : 0;
  const noHints = isInt(o.noHints, 0, completed) ? o.noHints : 0;
  const best = typeof o.bestMs === 'number' && Number.isFinite(o.bestMs) && o.bestMs >= 0 ? Math.round(o.bestMs) : null;
  return { completed, noHints, bestMs: best };
}

function parseSettings(raw: unknown): KitSettings {
  const base = defaultSettings();
  if (!isObject(raw)) return base;
  const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
  const extra: Record<string, SettingValue> = {};
  if (isObject(raw.extra)) {
    for (const [k, v] of Object.entries(raw.extra)) {
      if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) extra[k] = v;
    }
  }
  return {
    hintEnabled: bool(raw.hintEnabled, base.hintEnabled),
    revealEnabled: bool(raw.revealEnabled, base.revealEnabled),
    warnWrong: bool(raw.warnWrong, base.warnWrong),
    autoAssist: bool(raw.autoAssist, base.autoAssist),
    extra,
  };
}

/** Is this a saved session whose puzzle and board are valid for the game? */
function sessionOk<P extends PuzzleBase, B>(def: GameDef<P, B>, raw: unknown): raw is SavedSession {
  if (!isObject(raw)) return false;
  const puzzle = def.parsePuzzle(raw.puzzle);
  return !!puzzle && def.parseBoard(puzzle, raw.board) !== null;
}

function parseDailies<P extends PuzzleBase, B>(def: GameDef<P, B>, raw: unknown, today: string): Record<string, DailyRecord> {
  const out: Record<string, DailyRecord> = {};
  if (!isObject(raw)) return out;
  const keepRecords = shiftDate(today, -DAILY_RECORD_DAYS);
  const keepBoards = shiftDate(today, -DAILY_SAVE_DAYS);
  for (const value of Object.values(raw)) {
    if (!isObject(value)) continue;
    const date = value.date;
    if (!isDateKey(date) || date < keepRecords) continue;
    if (!isDifficulty(value.difficulty)) continue;
    const variant = typeof value.variant === 'string' ? value.variant : '';
    if (variant !== '' && !def.variants.some((v) => v.id === variant)) continue;
    const status = value.status === 'done' ? 'done' : value.status === 'playing' ? 'playing' : null;
    if (!status) continue;
    const elapsedMs = typeof value.elapsedMs === 'number' && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 ? Math.round(value.elapsedMs) : 0;
    let save: SavedSession | null = null;
    if (status === 'playing' && date >= keepBoards && sessionOk(def, value.save)) save = value.save;
    // a puzzle that was started but whose board is gone cannot be resumed; drop that record
    if (status === 'playing' && !save) continue;
    const key = variant ? `${date}|${value.difficulty}|${variant}` : `${date}|${value.difficulty}`;
    out[key] = { date, difficulty: value.difficulty, variant, status, elapsedMs, noHints: value.noHints === true, save };
  }
  return out;
}

export function parseData<P extends PuzzleBase, B>(
  def: GameDef<P, B>,
  raw: unknown,
  parseExtra?: (raw: unknown) => Record<string, unknown>,
  today: string = dateKey(),
): KitData {
  const base = defaultData(def);
  if (!isObject(raw)) return base;
  const stats: KitData['stats'] = {};
  const rawStats = isObject(raw.stats) ? raw.stats : {};
  for (const v of def.variants) {
    const per = isObject(rawStats[v.id]) ? (rawStats[v.id] as Record<string, unknown>) : {};
    const row = emptyStats();
    for (const d of DIFFICULTIES) row[d] = parseStat(per[d]);
    stats[v.id] = row;
  }
  const variant = typeof raw.variant === 'string' && def.variants.some((v) => v.id === raw.variant) ? raw.variant : base.variant;
  const difficulty = isDifficulty(raw.difficulty) ? raw.difficulty : base.difficulty;
  let main: SavedSession | null = null;
  if (sessionOk(def, raw.main) && (raw.main as SavedSession).mode === 'level' && !(raw.main as SavedSession).solved) main = raw.main as SavedSession;
  return {
    v: SCHEMA_VERSION,
    settings: parseSettings(raw.settings),
    variant,
    difficulty,
    stats,
    main,
    dailies: parseDailies(def, raw.dailies, today),
    extra: parseExtra ? parseExtra(raw.extra) : isObject(raw.extra) ? { ...raw.extra } : {},
  };
}

export async function loadData<P extends PuzzleBase, B>(
  def: GameDef<P, B>,
  kv: KeyValueStore,
  parseExtra?: (raw: unknown) => Record<string, unknown>,
  today?: string,
): Promise<KitData> {
  const text = await kv.get(def.storageKey);
  if (!text) return defaultData(def);
  try {
    return parseData(def, JSON.parse(text) as unknown, parseExtra, today);
  } catch {
    return defaultData(def);
  }
}
