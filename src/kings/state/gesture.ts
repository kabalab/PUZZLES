/**
 * What a finger does on the board.
 *
 *   tap                  puts an X on an empty cell, or takes an X (or a king) away
 *   two quick taps       put a king on the cell, whatever was there
 *   press and drag       from an empty cell: X every empty cell you pass over
 *                        from an X:          clear every X you pass over
 *                        (kings are never touched by a drag, and a revealed king never changes)
 *
 * This is the whole decision logic and nothing else: no DOM, no storage, no timers, so it is
 * tested directly. The board turns pointer events into cell indices and calls begin / drag /
 * end; the store supplies the operations on the real board.
 */

export type CellState = 'empty' | 'mark' | 'king' | 'locked';

export interface GestureOps {
  stateOf(cell: number): CellState;
  /** Set what is on a cell. Never called for a locked king. */
  put(cell: number, to: 'empty' | 'mark' | 'king'): void;
  /** The finger landed on a revealed (locked) king: it does not change, but say so. */
  refused(cell: number): void;
  /** The finger lifted (or the gesture was interrupted). `changed` says whether the board did. */
  finish(changed: boolean): void;
}

/** Two taps on the same cell closer together than this (press to press) are a double tap. */
export const DOUBLE_TAP_MS = 350;

export class BoardGesture {
  private active = false;
  private start = -1;
  private startTime = 0;
  private cursor = -1;
  private mode: 'mark' | 'clear' | null = null;
  private moved = false;
  /** A press on a king takes it away only on release, so a drag that starts on one is harmless. */
  private removeOnRelease = false;
  private changed = false;
  private doubled = false;
  private refusedStart = false;
  private lastTap: { cell: number; time: number } | null = null;

  constructor(
    private readonly ops: GestureOps,
    private readonly doubleTapMs = DOUBLE_TAP_MS,
  ) {}

  get busy(): boolean {
    return this.active;
  }

  /** Forget a half-finished tap (a new puzzle, a restart). */
  reset(): void {
    this.active = false;
    this.lastTap = null;
  }

  /** A finger went down on `cell` at time `now` (milliseconds). */
  begin(cell: number, now: number): void {
    if (this.active) return; // one finger at a time
    this.active = true;
    this.start = cell;
    this.startTime = now;
    this.cursor = cell;
    this.mode = null;
    this.moved = false;
    this.removeOnRelease = false;
    this.changed = false;
    this.doubled = false;
    this.refusedStart = false;

    const state = this.ops.stateOf(cell);
    if (state === 'locked') {
      this.lastTap = null;
      this.refusedStart = true;
      this.ops.refused(cell);
      return;
    }
    const quick = this.lastTap !== null && this.lastTap.cell === cell && now - this.lastTap.time <= this.doubleTapMs;
    this.lastTap = null;
    if (quick) {
      // the second of two quick taps: a king, whatever the first tap left behind
      this.doubled = true;
      if (state !== 'king') {
        this.ops.put(cell, 'king');
        this.changed = true;
      }
      return;
    }
    if (state === 'empty') {
      this.ops.put(cell, 'mark');
      this.mode = 'mark';
      this.changed = true;
    } else if (state === 'mark') {
      this.ops.put(cell, 'empty');
      this.mode = 'clear';
      this.changed = true;
    } else {
      this.removeOnRelease = true;
    }
  }

  /** The finger is now over `cell` (call once for each cell it crosses, in order). */
  drag(cell: number): void {
    if (!this.active || cell === this.cursor) return;
    this.cursor = cell;
    this.moved = true;
    this.removeOnRelease = false;
    if (this.mode === null) return;
    const state = this.ops.stateOf(cell);
    if (this.mode === 'mark' && state === 'empty') {
      this.ops.put(cell, 'mark');
      this.changed = true;
    } else if (this.mode === 'clear' && state === 'mark') {
      this.ops.put(cell, 'empty');
      this.changed = true;
    }
  }

  /** The finger lifted. */
  end(): void {
    if (!this.active) return;
    this.active = false;
    if (this.moved) {
      this.lastTap = null;
    } else {
      if (this.removeOnRelease) {
        this.ops.put(this.start, 'empty');
        this.changed = true;
      }
      // a plain tap can be the first half of a double tap (the second half never is a first half)
      if (!this.doubled && !this.refusedStart) this.lastTap = { cell: this.start, time: this.startTime };
    }
    this.ops.finish(this.changed);
  }

  /** The gesture was interrupted (a call, a system gesture): keep what was done, undo nothing. */
  cancel(): void {
    if (!this.active) return;
    this.active = false;
    this.lastTap = null;
    this.ops.finish(this.changed);
  }
}
