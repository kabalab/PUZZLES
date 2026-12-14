import type { DailyEntry } from '../../common/utils/daily';
import type { Theme } from '../../common/ui/theme';
import { emptyStreak, type Streak } from '../../common/utils/streak';
import { DIFFICULTIES, type Difficulty, type Puzzle } from '../engine/types';

export type { Theme };

/**
 * standard: the numbered levels of one difficulty (each difficulty has its own counter).
 * custom:   a puzzle with the difficulty and board size you chose. No level number, and it never
 *           touches the statistics.
 * daily:    the puzzle of one calendar day and difficulty, the same for everyone. It has its own
 *           record (time, finished or not) and never touches the level counters.
 */
export type GameMode = 'standard' | 'custom' | 'daily';

/** Piece drawn on the board instead of the crown. Remembered in Settings. */
export const KING_GLYPHS = [
  'king',
  'star',
  'heart',
  'circle',
  'cat',
  'dog',
  'bunny',
  'bird',
  'fox',
  'frog',
] as const;
export type KingGlyph = (typeof KING_GLYPHS)[number];

export interface Settings {
  theme: Theme;
  /** Show the logical Hint button. */
  hintEnabled: boolean;
  /** Show the Reveal King button. */
  revealEnabled: boolean;
  /**
   * When you place a piece that is not in the unique solution, shake it and tell you.
   * Counts as hint use for the "No hints" statistic.
   */
  verifyKings: boolean;
  /**
   * When you place a piece, automatically X its row, column, region and eight neighbours
   * (empty cells only). Off by default.
   */
  autoMark: boolean;
  /** Which glyph is drawn for a placed piece. */
  glyph: KingGlyph;
  /** Show a dancing celebration of the selected king icon on the completion card. Off by default. */
  dancingCat: boolean;
}

/** Counters for one difficulty. */
export interface DifficultyStats {
  /** Levels completed at this difficulty. The next level number is completed + 1. */
  completed: number;
  /** Of those, levels completed without using either kind of hint (or verify-assist). */
  noHints: number;
  /** Fastest finish of a numbered level at this difficulty, in milliseconds. */
  bestMs: number | null;
}

export type Stats = Record<Difficulty, DifficultyStats>;

export interface CustomSettings {
  difficulty: Difficulty;
  /** Board size for custom games only: 5 to 15. Standard difficulties keep their own ranges. */
  size: number;
}

/** Everything needed to resume the puzzle in progress. */
export interface GameSave {
  mode: GameMode;
  puzzle: Puzzle;
  /** One character per cell: 0 empty, 1 player mark, 2 king, 3 auto mark. */
  cells: string;
  /** Kings placed by Reveal King. They are locked. */
  revealed: number[];
  usedLogicHint: boolean;
  usedReveal: boolean;
  /** True if verify-against-solution told the player a placement was wrong. */
  usedVerify: boolean;
  /** Level number within the puzzle's difficulty. Always 0 in custom mode (no counter). */
  level: number;
  /** palette[regionId] = index into the colour palette. */
  palette: number[];
  /** Time spent on this puzzle, in milliseconds (kept for every kind of game; shown for dailies). */
  elapsedMs: number;
  /** The calendar day of a daily puzzle (YYYY-MM-DD); null for every other kind of game. */
  date: string | null;
  /** A finished daily kept so it can be looked at again. Never set on other kinds of game. */
  solved: boolean;
}

/** One daily puzzle: its record, and its board while it is unfinished (or kept after solving). */
export interface DailyRecord extends DailyEntry {
  save: GameSave | null;
}

/** The whole persisted state (one small JSON document). */
export interface AppData {
  v: 4;
  settings: Settings;
  stats: Stats;
  /** The difficulty selected on the home screen (standard mode). */
  difficulty: Difficulty;
  /** The last custom-game choices, remembered for next time. */
  custom: CustomSettings;
  game: GameSave | null;
  /** Daily puzzles by dailyKey(date, difficulty). Old boards are trimmed (see pruneDailies). */
  dailies: Record<string, DailyRecord>;
  /** Hashes of recent puzzle layouts, so the generator avoids repeating them. */
  recent: string[];
  /** Days in a row with all four dailies solved. */
  streak: Streak;
  /** The tutorial has been opened once (it opens by itself on a first visit). */
  tutorialSeen: boolean;
}

export const SCHEMA_VERSION = 4 as const;
export const RECENT_LIMIT = 200;
export const PALETTE_SIZE = 15;

export function emptyStats(): Stats {
  return Object.fromEntries(DIFFICULTIES.map((difficulty) => [difficulty, { completed: 0, noHints: 0, bestMs: null }])) as Stats;
}

/** Sum over all four difficulties. Best time is per-difficulty only. */
export function totalStats(stats: Stats): DifficultyStats {
  let completed = 0;
  let noHints = 0;
  for (const difficulty of DIFFICULTIES) {
    completed += stats[difficulty].completed;
    noHints += stats[difficulty].noHints;
  }
  return { completed, noHints, bestMs: null };
}

export function defaultSettings(): Settings {
  return {
    theme: 'dark',
    hintEnabled: true,
    revealEnabled: true,
    verifyKings: false,
    autoMark: false,
    glyph: 'king',
    dancingCat: false,
  };
}

export function defaultData(): AppData {
  return {
    v: SCHEMA_VERSION,
    settings: defaultSettings(),
    stats: emptyStats(),
    difficulty: 'easy',
    custom: { difficulty: 'medium', size: 8 },
    game: null,
    dailies: {},
    recent: [],
    streak: emptyStreak(),
    tutorialSeen: false,
  };
}
