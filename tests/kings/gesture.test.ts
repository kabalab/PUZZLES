import { describe, expect, it } from 'vitest';
import { BoardGesture, DOUBLE_TAP_MS, type CellState, type GestureOps } from '../../src/games/kings/state/gesture';

/** A bare row of cells and a gesture over it, recording everything that happens. */
function rig(initial: Partial<Record<number, CellState>> = {}, cellsInRow = 8) {
  const cells: CellState[] = Array.from({ length: cellsInRow }, (_, i) => initial[i] ?? 'empty');
  const log = { refused: [] as number[], finished: [] as boolean[], puts: 0 };
  const ops: GestureOps = {
    stateOf: (cell) => cells[cell] as CellState,
    put: (cell, to) => {
      if (cells[cell] === 'locked') throw new Error(`a locked cell (${cell}) was touched`);
      cells[cell] = to;
      log.puts++;
    },
    refused: (cell) => log.refused.push(cell),
    finish: (changed) => log.finished.push(changed),
  };
  const gesture = new BoardGesture(ops);
  /** A tap at `at` ms: finger down, then up. */
  const tap = (cell: number, at: number): void => {
    gesture.begin(cell, at);
    gesture.end();
  };
  /** Press at `at`, drag over `path`, lift. */
  const drag = (start: number, path: number[], at = 0): void => {
    gesture.begin(start, at);
    for (const cell of path) gesture.drag(cell);
    gesture.end();
  };
  return { cells, log, gesture, tap, drag };
}

describe('a single tap', () => {
  it('puts an X on an empty cell and takes it away again', () => {
    const r = rig();
    r.tap(3, 0);
    expect(r.cells[3]).toBe('mark');
    r.tap(3, 1000);
    expect(r.cells[3]).toBe('empty');
  });

  it('takes a king away, but only when the finger lifts', () => {
    const r = rig({ 3: 'king' });
    r.gesture.begin(3, 0);
    expect(r.cells[3]).toBe('king'); // still there while the finger is down
    r.gesture.end();
    expect(r.cells[3]).toBe('empty');
  });

  it('never touches a revealed (locked) king, and says so', () => {
    const r = rig({ 3: 'locked' });
    r.tap(3, 0);
    expect(r.cells[3]).toBe('locked');
    expect(r.log.refused).toEqual([3]);
    expect(r.log.finished).toEqual([false]); // nothing changed, so nothing to save
  });

  it('reports whether the board changed, so the store only saves when it must', () => {
    const r = rig();
    r.tap(1, 0);
    r.tap(1, 1000);
    expect(r.log.finished).toEqual([true, true]);
  });
});

describe('two quick taps', () => {
  it('put a king on an empty cell', () => {
    const r = rig();
    r.tap(2, 0);
    expect(r.cells[2]).toBe('mark');
    r.tap(2, 120);
    expect(r.cells[2]).toBe('king');
  });

  it('put a king on a cell that already had an X', () => {
    const r = rig({ 2: 'mark' });
    r.tap(2, 0); // clears the X
    expect(r.cells[2]).toBe('empty');
    r.tap(2, 150);
    expect(r.cells[2]).toBe('king');
  });

  it('leave a king a king (it is removed and put straight back)', () => {
    const r = rig({ 2: 'king' });
    r.tap(2, 0);
    expect(r.cells[2]).toBe('empty');
    r.tap(2, 150);
    expect(r.cells[2]).toBe('king');
  });

  it('need the second tap to be quick: the window is exactly DOUBLE_TAP_MS, press to press', () => {
    const inside = rig();
    inside.tap(4, 0);
    inside.tap(4, DOUBLE_TAP_MS);
    expect(inside.cells[4]).toBe('king');

    const outside = rig();
    outside.tap(4, 0);
    outside.tap(4, DOUBLE_TAP_MS + 1);
    expect(outside.cells[4]).toBe('empty'); // a slow second tap just takes the X away
  });

  it('must be on the same cell', () => {
    const r = rig();
    r.tap(1, 0);
    r.tap(2, 100);
    expect(r.cells[1]).toBe('mark');
    expect(r.cells[2]).toBe('mark'); // a second X, not a king
  });

  it('do not turn a third quick tap into another king', () => {
    const r = rig();
    r.tap(5, 0);
    r.tap(5, 100); // king
    r.tap(5, 200); // a new single tap on a king
    expect(r.cells[5]).toBe('empty');
  });

  it('are not formed by a drag followed by a tap', () => {
    const r = rig();
    r.drag(1, [2, 3], 0); // X on 1, 2, 3
    r.tap(3, 100); // a plain tap on the X it ended on
    expect(r.cells[3]).toBe('empty');
  });

  it('are forgotten by reset (a new puzzle)', () => {
    const r = rig();
    r.tap(6, 0);
    r.gesture.reset();
    r.tap(6, 100);
    expect(r.cells[6]).toBe('empty'); // the X from the first tap was cleared, no king
  });

  it('cannot put a king on a revealed king, and refuse it each time', () => {
    const r = rig({ 3: 'locked' });
    r.tap(3, 0);
    r.tap(3, 100);
    expect(r.cells[3]).toBe('locked');
    expect(r.log.refused).toEqual([3, 3]);
  });
});

describe('press and drag', () => {
  it('from an empty cell puts an X on every empty cell it passes', () => {
    const r = rig();
    r.drag(1, [2, 3, 4]);
    expect([1, 2, 3, 4].map((i) => r.cells[i])).toEqual(['mark', 'mark', 'mark', 'mark']);
    expect(r.cells[5]).toBe('empty');
  });

  it('from an empty cell leaves kings and existing X alone', () => {
    const r = rig({ 3: 'king', 4: 'mark' });
    r.drag(1, [2, 3, 4, 5]);
    expect(r.cells.slice(1, 6)).toEqual(['mark', 'mark', 'king', 'mark', 'mark']);
  });

  it('from an X clears the X it passes, and nothing else', () => {
    const r = rig({ 1: 'mark', 2: 'mark', 3: 'king', 4: 'mark', 5: 'empty' });
    r.drag(1, [2, 3, 4, 5]);
    expect(r.cells.slice(1, 6)).toEqual(['empty', 'empty', 'king', 'empty', 'empty']);
  });

  it('from a king does nothing at all, and the king stays', () => {
    const r = rig({ 1: 'king', 2: 'mark' });
    r.drag(1, [2, 3, 4]);
    expect(r.cells.slice(1, 5)).toEqual(['king', 'mark', 'empty', 'empty']);
  });

  it('never touches a revealed king, whichever way it goes', () => {
    const marking = rig({ 3: 'locked' });
    marking.drag(1, [2, 3, 4]);
    expect(marking.cells.slice(1, 5)).toEqual(['mark', 'mark', 'locked', 'mark']);
    const clearing = rig({ 1: 'mark', 2: 'mark', 3: 'locked', 4: 'mark' });
    clearing.drag(1, [2, 3, 4]);
    expect(clearing.cells.slice(1, 5)).toEqual(['empty', 'empty', 'locked', 'empty']);
  });

  it('coming back over the start cell changes nothing', () => {
    const r = rig();
    r.drag(2, [3, 2, 3, 2, 1]);
    expect([1, 2, 3].map((i) => r.cells[i])).toEqual(['mark', 'mark', 'mark']);
  });

  it('can go back and forth over the same cells without flicker', () => {
    const r = rig({ 3: 'mark' });
    r.drag(1, [2, 3, 4, 3, 2, 1]);
    expect(r.cells.slice(1, 5)).toEqual(['mark', 'mark', 'mark', 'mark']);
  });

  it('is one gesture: the board is reported changed once, when the finger lifts', () => {
    const r = rig();
    r.drag(1, [2, 3, 4]);
    expect(r.log.finished).toEqual([true]);
  });

  it('that changes nothing reports no change', () => {
    const r = rig({ 1: 'king', 2: 'king' });
    r.drag(1, [2]);
    expect(r.log.finished).toEqual([false]);
  });

  it('puts the first X down at the moment of the press, before any movement', () => {
    const r = rig();
    r.gesture.begin(2, 0);
    expect(r.cells[2]).toBe('mark');
    r.gesture.drag(3);
    expect(r.cells[3]).toBe('mark');
    r.gesture.end();
  });
});

describe('one finger at a time, and interruptions', () => {
  it('a second finger is ignored while the first is down', () => {
    const r = rig();
    r.gesture.begin(1, 0);
    r.gesture.begin(5, 10);
    expect(r.cells[5]).toBe('empty');
    r.gesture.end();
    expect(r.cells[1]).toBe('mark');
  });

  it('a cancelled gesture keeps what it did and is not the first half of a double tap', () => {
    const r = rig();
    r.gesture.begin(1, 0);
    r.gesture.drag(2);
    r.gesture.cancel();
    expect(r.cells.slice(1, 3)).toEqual(['mark', 'mark']);
    expect(r.gesture.busy).toBe(false);
    r.tap(2, 50);
    expect(r.cells[2]).toBe('empty'); // an ordinary tap on an X, not a king
  });

  it('ending or dragging with no finger down does nothing', () => {
    const r = rig();
    r.gesture.drag(3);
    r.gesture.end();
    r.gesture.cancel();
    expect(r.cells.every((c) => c === 'empty')).toBe(true);
    expect(r.log.finished).toEqual([]);
  });

  it('a press on a king that is cancelled leaves the king in place', () => {
    const r = rig({ 1: 'king' });
    r.gesture.begin(1, 0);
    r.gesture.cancel();
    expect(r.cells[1]).toBe('king');
  });
});
