import { describe, expect, it } from 'vitest';
import { BoardGesture, DOUBLE_TAP_MS, type CellState, type GestureOps } from '../../src/kings/state/gesture';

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
    const fixture = rig();
    fixture.tap(3, 0);
    expect(fixture.cells[3]).toBe('mark');
    fixture.tap(3, 1000);
    expect(fixture.cells[3]).toBe('empty');
  });

  it('takes a king away, but only when the finger lifts', () => {
    const fixture = rig({ 3: 'king' });
    fixture.gesture.begin(3, 0);
    expect(fixture.cells[3]).toBe('king'); // still there while the finger is down
    fixture.gesture.end();
    expect(fixture.cells[3]).toBe('empty');
  });

  it('never touches a revealed (locked) king, and says so', () => {
    const fixture = rig({ 3: 'locked' });
    fixture.tap(3, 0);
    expect(fixture.cells[3]).toBe('locked');
    expect(fixture.log.refused).toEqual([3]);
    expect(fixture.log.finished).toEqual([false]); // nothing changed, so nothing to save
  });

  it('reports whether the board changed, so the store only saves when it must', () => {
    const fixture = rig();
    fixture.tap(1, 0);
    fixture.tap(1, 1000);
    expect(fixture.log.finished).toEqual([true, true]);
  });
});

describe('two quick taps', () => {
  it('put a king on an empty cell', () => {
    const fixture = rig();
    fixture.tap(2, 0);
    expect(fixture.cells[2]).toBe('mark');
    fixture.tap(2, 120);
    expect(fixture.cells[2]).toBe('king');
  });

  it('put a king on a cell that already had an X', () => {
    const fixture = rig({ 2: 'mark' });
    fixture.tap(2, 0); // clears the X
    expect(fixture.cells[2]).toBe('empty');
    fixture.tap(2, 150);
    expect(fixture.cells[2]).toBe('king');
  });

  it('leave a king a king (it is removed and put straight back)', () => {
    const fixture = rig({ 2: 'king' });
    fixture.tap(2, 0);
    expect(fixture.cells[2]).toBe('empty');
    fixture.tap(2, 150);
    expect(fixture.cells[2]).toBe('king');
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
    const fixture = rig();
    fixture.tap(1, 0);
    fixture.tap(2, 100);
    expect(fixture.cells[1]).toBe('mark');
    expect(fixture.cells[2]).toBe('mark'); // a second X, not a king
  });

  it('do not turn a third quick tap into another king', () => {
    const fixture = rig();
    fixture.tap(5, 0);
    fixture.tap(5, 100); // king
    fixture.tap(5, 200); // a new single tap on a king
    expect(fixture.cells[5]).toBe('empty');
  });

  it('are not formed by a drag followed by a tap', () => {
    const fixture = rig();
    fixture.drag(1, [2, 3], 0); // X on 1, 2, 3
    fixture.tap(3, 100); // a plain tap on the X it ended on
    expect(fixture.cells[3]).toBe('empty');
  });

  it('are forgotten by reset (a new puzzle)', () => {
    const fixture = rig();
    fixture.tap(6, 0);
    fixture.gesture.reset();
    fixture.tap(6, 100);
    expect(fixture.cells[6]).toBe('empty'); // the X from the first tap was cleared, no king
  });

  it('cannot put a king on a revealed king, and refuse it each time', () => {
    const fixture = rig({ 3: 'locked' });
    fixture.tap(3, 0);
    fixture.tap(3, 100);
    expect(fixture.cells[3]).toBe('locked');
    expect(fixture.log.refused).toEqual([3, 3]);
  });
});

describe('press and drag', () => {
  it('from an empty cell puts an X on every empty cell it passes', () => {
    const fixture = rig();
    fixture.drag(1, [2, 3, 4]);
    expect([1, 2, 3, 4].map((i) => fixture.cells[i])).toEqual(['mark', 'mark', 'mark', 'mark']);
    expect(fixture.cells[5]).toBe('empty');
  });

  it('from an empty cell leaves kings and existing X alone', () => {
    const fixture = rig({ 3: 'king', 4: 'mark' });
    fixture.drag(1, [2, 3, 4, 5]);
    expect(fixture.cells.slice(1, 6)).toEqual(['mark', 'mark', 'king', 'mark', 'mark']);
  });

  it('from an X clears the X it passes, and nothing else', () => {
    const fixture = rig({ 1: 'mark', 2: 'mark', 3: 'king', 4: 'mark', 5: 'empty' });
    fixture.drag(1, [2, 3, 4, 5]);
    expect(fixture.cells.slice(1, 6)).toEqual(['empty', 'empty', 'king', 'empty', 'empty']);
  });

  it('from a king does nothing at all, and the king stays', () => {
    const fixture = rig({ 1: 'king', 2: 'mark' });
    fixture.drag(1, [2, 3, 4]);
    expect(fixture.cells.slice(1, 5)).toEqual(['king', 'mark', 'empty', 'empty']);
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
    const fixture = rig();
    fixture.drag(2, [3, 2, 3, 2, 1]);
    expect([1, 2, 3].map((i) => fixture.cells[i])).toEqual(['mark', 'mark', 'mark']);
  });

  it('can go back and forth over the same cells without flicker', () => {
    const fixture = rig({ 3: 'mark' });
    fixture.drag(1, [2, 3, 4, 3, 2, 1]);
    expect(fixture.cells.slice(1, 5)).toEqual(['mark', 'mark', 'mark', 'mark']);
  });

  it('is one gesture: the board is reported changed once, when the finger lifts', () => {
    const fixture = rig();
    fixture.drag(1, [2, 3, 4]);
    expect(fixture.log.finished).toEqual([true]);
  });

  it('that changes nothing reports no change', () => {
    const fixture = rig({ 1: 'king', 2: 'king' });
    fixture.drag(1, [2]);
    expect(fixture.log.finished).toEqual([false]);
  });

  it('puts the first X down at the moment of the press, before any movement', () => {
    const fixture = rig();
    fixture.gesture.begin(2, 0);
    expect(fixture.cells[2]).toBe('mark');
    fixture.gesture.drag(3);
    expect(fixture.cells[3]).toBe('mark');
    fixture.gesture.end();
  });
});

describe('one finger at a time, and interruptions', () => {
  it('a second finger is ignored while the first is down', () => {
    const fixture = rig();
    fixture.gesture.begin(1, 0);
    fixture.gesture.begin(5, 10);
    expect(fixture.cells[5]).toBe('empty');
    fixture.gesture.end();
    expect(fixture.cells[1]).toBe('mark');
  });

  it('a cancelled gesture keeps what it did and is not the first half of a double tap', () => {
    const fixture = rig();
    fixture.gesture.begin(1, 0);
    fixture.gesture.drag(2);
    fixture.gesture.cancel();
    expect(fixture.cells.slice(1, 3)).toEqual(['mark', 'mark']);
    expect(fixture.gesture.busy).toBe(false);
    fixture.tap(2, 50);
    expect(fixture.cells[2]).toBe('empty'); // an ordinary tap on an X, not a king
  });

  it('ending or dragging with no finger down does nothing', () => {
    const fixture = rig();
    fixture.gesture.drag(3);
    fixture.gesture.end();
    fixture.gesture.cancel();
    expect(fixture.cells.every((cell) => cell === 'empty')).toBe(true);
    expect(fixture.log.finished).toEqual([]);
  });

  it('a press on a king that is cancelled leaves the king in place', () => {
    const fixture = rig({ 1: 'king' });
    fixture.gesture.begin(1, 0);
    fixture.gesture.cancel();
    expect(fixture.cells[1]).toBe('king');
  });
});
