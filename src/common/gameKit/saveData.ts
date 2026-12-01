/** The save document every kit game uses, and how it is read back safely. */
import { dateKey, isDateKey, shiftDate, type DailyEntry } from '../utils/daily';
import { isIntegerInRange, isPlainObject, type KeyValueStore } from '../utils/storage';
import { emptyStreak, parseStreak, type Streak } from '../utils/streak';
import { DIFFICULTIES, isDifficulty, type Difficulty, type GameDefinition, type PuzzleBase } from './gameDefinition';
import type { SavedSession } from './session';

export const SCHEMA_VERSION = 1;
/** A daily's board is kept this many days after its date; its record (time) much longer. */
export const DAILY_SAVE_DAYS = 3;
export const DAILY_RECORD_DAYS = 400;

export type SettingValue = string | number | boolean;

export interface GameSettings {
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

/** The saved JSON document. Field names are part of the stored format and must not change. */
export interface GameSaveData {
  /** Schema version (SCHEMA_VERSION). */
  v: number;
  settings: GameSettings;
  variant: string;
  difficulty: Difficulty;
  /** variant -> difficulty -> counters. The level of a difficulty is its completed count plus one. */
  stats: Record<string, Record<Difficulty, DifficultyStat>>;
  main: SavedSession | null;
  dailies: Record<string, DailyRecord>;
  /** Days in a row with every daily solved. */
  streak: Streak;
  /** The tutorial has been opened once (it opens by itself on a first visit). */
  tutorialSeen: boolean;
  /** Whatever the game itself keeps (ribbons, a gallery of drawings). */
  extra: Record<string, unknown>;
}

export const emptyStats = (): Record<Difficulty, DifficultyStat> => ({
  easy: { completed: 0, noHints: 0, bestMs: null },
  medium: { completed: 0, noHints: 0, bestMs: null },
  hard: { completed: 0, noHints: 0, bestMs: null },
  expert: { completed: 0, noHints: 0, bestMs: null },
});

export function defaultSettings(): GameSettings {
  return { hintEnabled: true, revealEnabled: true, warnWrong: false, autoAssist: false, extra: {} };
}

export function defaultSaveData<TPuzzle extends PuzzleBase, TBoard>(definition: GameDefinition<TPuzzle, TBoard>): GameSaveData {
  const stats: GameSaveData['stats'] = {};
  for (const variant of definition.variants) stats[variant.id] = emptyStats();
  return {
    v: SCHEMA_VERSION,
    settings: defaultSettings(),
    variant: definition.variants[0]?.id ?? '',
    difficulty: 'easy',
    stats,
    main: null,
    dailies: {},
    streak: emptyStreak(),
    tutorialSeen: false,
    extra: {},
  };
}

function parseDifficultyStat(raw: unknown): DifficultyStat {
  const fields = isPlainObject(raw) ? raw : {};
  const completed = isIntegerInRange(fields.completed, 0, 1e9) ? fields.completed : 0;
  const noHints = isIntegerInRange(fields.noHints, 0, completed) ? fields.noHints : 0;
  const bestMs = typeof fields.bestMs === 'number' && Number.isFinite(fields.bestMs) && fields.bestMs >= 0 ? Math.round(fields.bestMs) : null;
  return { completed, noHints, bestMs };
}

function parseSettings(raw: unknown): GameSettings {
  const defaults = defaultSettings();
  if (!isPlainObject(raw)) return defaults;
  const readBoolean = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
  const extra: Record<string, SettingValue> = {};
  if (isPlainObject(raw.extra)) {
    for (const [key, value] of Object.entries(raw.extra)) {
      if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) extra[key] = value;
    }
  }
  return {
    hintEnabled: readBoolean(raw.hintEnabled, defaults.hintEnabled),
    revealEnabled: readBoolean(raw.revealEnabled, defaults.revealEnabled),
    warnWrong: readBoolean(raw.warnWrong, defaults.warnWrong),
    autoAssist: readBoolean(raw.autoAssist, defaults.autoAssist),
    extra,
  };
}

/** Is this a saved session whose puzzle and board are valid for the game? */
function isValidSavedSession<TPuzzle extends PuzzleBase, TBoard>(definition: GameDefinition<TPuzzle, TBoard>, raw: unknown): raw is SavedSession {
  if (!isPlainObject(raw)) return false;
  const puzzle = definition.parsePuzzle(raw.puzzle);
  return !!puzzle && definition.parseBoard(puzzle, raw.board) !== null;
}

function parseDailies<TPuzzle extends PuzzleBase, TBoard>(definition: GameDefinition<TPuzzle, TBoard>, raw: unknown, today: string): Record<string, DailyRecord> {
  const records: Record<string, DailyRecord> = {};
  if (!isPlainObject(raw)) return records;
  const oldestRecordDate = shiftDate(today, -DAILY_RECORD_DAYS);
  const oldestBoardDate = shiftDate(today, -DAILY_SAVE_DAYS);
  for (const value of Object.values(raw)) {
    if (!isPlainObject(value)) continue;
    const date = value.date;
    if (!isDateKey(date) || date < oldestRecordDate) continue;
    if (!isDifficulty(value.difficulty)) continue;
    const variant = typeof value.variant === 'string' ? value.variant : '';
    if (variant !== '' && !definition.variants.some((knownVariant) => knownVariant.id === variant)) continue;
    const status = value.status === 'done' ? 'done' : value.status === 'playing' ? 'playing' : null;
    if (!status) continue;
    const elapsedMs = typeof value.elapsedMs === 'number' && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 ? Math.round(value.elapsedMs) : 0;
    let save: SavedSession | null = null;
    if (status === 'playing' && date >= oldestBoardDate && isValidSavedSession(definition, value.save)) save = value.save;
    // a puzzle that was started but whose board is gone cannot be resumed; drop that record
    if (status === 'playing' && !save) continue;
    const key = variant ? `${date}|${value.difficulty}|${variant}` : `${date}|${value.difficulty}`;
    records[key] = { date, difficulty: value.difficulty, variant, status, elapsedMs, noHints: value.noHints === true, save };
  }
  return records;
}

export function parseSaveData<TPuzzle extends PuzzleBase, TBoard>(
  definition: GameDefinition<TPuzzle, TBoard>,
  raw: unknown,
  parseExtra?: (raw: unknown) => Record<string, unknown>,
  today: string = dateKey(),
): GameSaveData {
  const defaults = defaultSaveData(definition);
  if (!isPlainObject(raw)) return defaults;
  const stats: GameSaveData['stats'] = {};
  const rawStats = isPlainObject(raw.stats) ? raw.stats : {};
  for (const variantInfo of definition.variants) {
    const savedVariantStats = isPlainObject(rawStats[variantInfo.id]) ? (rawStats[variantInfo.id] as Record<string, unknown>) : {};
    const variantStats = emptyStats();
    for (const difficulty of DIFFICULTIES) variantStats[difficulty] = parseDifficultyStat(savedVariantStats[difficulty]);
    stats[variantInfo.id] = variantStats;
  }
  const variant = typeof raw.variant === 'string' && definition.variants.some((knownVariant) => knownVariant.id === raw.variant) ? raw.variant : defaults.variant;
  const difficulty = isDifficulty(raw.difficulty) ? raw.difficulty : defaults.difficulty;
  let main: SavedSession | null = null;
  if (isValidSavedSession(definition, raw.main) && (raw.main as SavedSession).mode === 'level' && !(raw.main as SavedSession).solved) main = raw.main as SavedSession;
  return {
    v: SCHEMA_VERSION,
    settings: parseSettings(raw.settings),
    variant,
    difficulty,
    stats,
    main,
    dailies: parseDailies(definition, raw.dailies, today),
    streak: parseStreak(raw.streak),
    tutorialSeen: raw.tutorialSeen === true,
    extra: parseExtra ? parseExtra(raw.extra) : isPlainObject(raw.extra) ? { ...raw.extra } : {},
  };
}

export async function loadSaveData<TPuzzle extends PuzzleBase, TBoard>(
  definition: GameDefinition<TPuzzle, TBoard>,
  storage: KeyValueStore,
  parseExtra?: (raw: unknown) => Record<string, unknown>,
  today?: string,
): Promise<GameSaveData> {
  const text = await storage.get(definition.storageKey);
  if (!text) return defaultSaveData(definition);
  try {
    return parseSaveData(definition, JSON.parse(text) as unknown, parseExtra, today);
  } catch {
    return defaultSaveData(definition);
  }
}
