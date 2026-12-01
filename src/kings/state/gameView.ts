/** What the game screen shows besides the board itself. Short-lived, never persisted. */
import type { HintKind } from '../engine/hints';
import type { GameMode } from './types';

export interface Notice {
  text: string;
  tone: 'info' | 'good' | 'warn';
}

export interface ActiveHint {
  kind: HintKind;
  text: string;
  /** Cells that cannot hold a king (or conflicting kings). */
  targets: number[];
  /** Whole units that explain it. */
  related: number[];
}

export interface GameView {
  selected: number | null;
  hint: ActiveHint | null;
  notice: Notice | null;
  /** Set when the puzzle has just been solved. `level` is 0 for a custom game. */
  completion: { mode: GameMode; level: number; noHints: boolean; elapsedMs: number } | null;
  revealedFlash: number | null;
  lockedFlash: number | null;
  /** Bumped by every user action so the UI can replay one-off animations. */
  tick: number;
}

export const freshView = (): GameView => ({
  selected: null,
  hint: null,
  notice: null,
  completion: null,
  revealedFlash: null,
  lockedFlash: null,
  tick: 0,
});
