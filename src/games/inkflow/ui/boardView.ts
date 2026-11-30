import type { BoardHost, BoardRender, BoardView } from '../../../kit/def';
import { siteTheme } from '../../../shared/theme';
import { h } from '../../../shared/ui/dom';
import { hapticTap } from '../../../shared/ui/haptics';
import { nextValue, withAssist } from '../game';
import { BLANK, DOT, FIXED_EMPTY, FREE, INK_A, INK_B, isInk, isLocked, type InkBoard, type InkPuzzle } from '../engine/types';
import { DEFAULT_PALETTE, inkColors } from './palette';

export const SETTING_PALETTE = 'palette';
export const SETTING_FLOW = 'flow';

interface CellEls {
  el: HTMLElement;
  blob: HTMLElement;
  num: HTMLElement;
  dot: HTMLElement;
}

/** The board of an Inkflow puzzle: ink flows between neighbouring cells; a tap cycles a cell; a drag paints. */
export function createInkBoardView(host: BoardHost<InkPuzzle, InkBoard>): BoardView<InkPuzzle, InkBoard> {
  const board = h('div', { class: 'board ink-board', role: 'grid', 'aria-label': 'Inkflow board' });
  const frame = h('div', { class: 'board-frame ink-frame' }, board);
  let els: CellEls[] = [];
  let builtFor = '';
  let n = 0;
  let current: BoardRender<InkPuzzle, InkBoard> | null = null;
  let side = 0;
  let focusCell = 0;

  const keyOf = (p: InkPuzzle): string => `${p.seed}|${p.variant}|${p.n}|${p.fixed.join('')}|${p.clues.join(',')}`;

  function build(p: InkPuzzle): void {
    n = p.n;
    board.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    board.style.gridTemplateRows = `repeat(${n}, 1fr)`;
    board.replaceChildren();
    els = [];
    for (let i = 0; i < n * n; i++) {
      const blob = h('span', { class: 'blob' });
      const num = h('span', { class: 'clue-num' });
      const dot = h('span', { class: 'dot' });
      const el = h('div', { class: 'cell ink-cell', role: 'gridcell', 'data-i': i, tabindex: i === 0 ? '0' : '-1' }, blob, num, dot);
      board.append(el);
      els.push({ el, blob, num, dot });
    }
    builtFor = keyOf(p);
  }

  const cellName = (i: number): string => `Row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;

  function paint(r: BoardRender<InkPuzzle, InkBoard>): void {
    const { puzzle: p, board: b } = r;
    const palette = host.setting(SETTING_PALETTE, DEFAULT_PALETTE);
    const colours = inkColors(palette, siteTheme.get());
    board.style.setProperty('--ink-a', colours.a);
    board.style.setProperty('--ink-b', colours.b);
    const flow = host.setting(SETTING_FLOW, true);
    const hintOn = !!r.hint;
    const focus = new Set<number>([...(r.hint?.targets ?? []), ...(r.hint?.related ?? [])]);
    const targets = new Set(r.hint?.targets ?? []);
    const bad = new Set<number>([...r.conflicts, ...r.wrong]);
    const flash = new Set(r.flash);
    board.classList.toggle('solved', r.solved);
    const at = (rr: number, cc: number): number => (rr < 0 || cc < 0 || rr >= n || cc >= n ? 0 : (b.cells[rr * n + cc] as number));
    for (let i = 0; i < n * n; i++) {
      const e = els[i] as CellEls;
      const v = b.cells[i] as number;
      const clue = p.clues[i] as number;
      const locked = isLocked(p, i);
      const row = Math.floor(i / n);
      const col = i % n;
      const classes = ['cell', 'ink-cell'];
      if (clue >= 0) classes.push('has-clue');
      if (locked && clue < 0 && p.fixed[i] !== FIXED_EMPTY) classes.push('given');
      if (p.fixed[i] === FIXED_EMPTY) classes.push('wall');
      if (isInk(v)) classes.push(v === INK_B ? 'ink-b' : 'ink-a');
      if (v === DOT && !locked) classes.push('marked');
      if (bad.has(i)) classes.push('conflict');
      if (hintOn && !focus.has(i)) classes.push('dim');
      if (targets.has(i)) classes.push('target');
      else if (focus.has(i)) classes.push('related');
      if (flash.has(i)) classes.push('reveal-flash');
      if (i === focusCell && !r.solved) classes.push('focused');
      const cls = classes.join(' ');
      if (e.el.className !== cls) e.el.className = cls;
      // the ink flows into neighbours of the same ink
      if (isInk(v)) {
        const same = (rr: number, cc: number): boolean => flow && at(rr, cc) === v;
        const up = same(row - 1, col);
        const down = same(row + 1, col);
        const left = same(row, col - 1);
        const right = same(row, col + 1);
        const g = '12%';
        // joined sides reach a hair into the neighbour, so no seam shows between cells
        const o = '-0.6px';
        e.blob.style.inset = `${up ? o : g} ${right ? o : g} ${down ? o : g} ${left ? o : g}`;
        const rad = (a: boolean, c: boolean): string => (a || c ? '0' : '38%');
        e.blob.style.borderRadius = `${rad(up, left)} ${rad(up, right)} ${rad(down, right)} ${rad(down, left)}`;
      }
      e.num.textContent = clue >= 0 ? String(clue) : '';
      const label = clue >= 0 ? `${clue}` : v === INK_A ? 'ink' : v === INK_B ? 'second ink' : v === DOT ? 'marked empty' : 'empty';
      const text = `${cellName(i)}, ${label}${locked && clue < 0 && p.fixed[i] !== FREE ? ', fixed' : ''}`;
      if (e.el.getAttribute('aria-label') !== text) e.el.setAttribute('aria-label', text);
      e.el.setAttribute('tabindex', i === focusCell ? '0' : '-1');
    }
  }

  /* ---------------------------------------------------------- touching it */

  interface Stroke {
    value: number;
    erase: boolean;
    start: number;
    last: number;
    rect: DOMRect;
  }
  let stroke: Stroke | null = null;

  const cellAt = (x: number, y: number, rect: DOMRect): number => {
    const c = Math.floor(((x - rect.left) / rect.width) * n);
    const r = Math.floor(((y - rect.top) / rect.height) * n);
    if (c < 0 || r < 0 || c >= n || r >= n) return -1;
    return r * n + c;
  };

  function put(i: number, value: number): boolean {
    const b = host.board();
    if (b.cells[i] === value) return false;
    const cells = b.cells.slice();
    cells[i] = value;
    host.setBoard({ cells });
    return true;
  }

  function apply(i: number): void {
    if (!stroke || i < 0) return;
    const p = host.puzzle();
    if (isLocked(p, i)) return;
    const b = host.board();
    const cur = b.cells[i] as number;
    if (i === stroke.start) {
      if (put(i, stroke.value)) hapticTap();
      return;
    }
    // sliding over other cells paints the first cell's result on empty ones, or clears when erasing
    if (stroke.erase) {
      if (cur !== BLANK && put(i, BLANK)) hapticTap();
    } else if (cur === BLANK && put(i, stroke.value)) hapticTap();
  }

  function endStroke(): void {
    if (!stroke) return;
    stroke = null;
    if (host.setting('assist', false)) {
      const p = host.puzzle();
      host.setBoard(withAssist(p, host.board()));
    }
    host.endStroke();
  }

  board.addEventListener('pointerdown', (e) => {
    if (!current || current.solved || e.button > 0) return;
    const rect = board.getBoundingClientRect();
    const i = cellAt(e.clientX, e.clientY, rect);
    if (i < 0) return;
    e.preventDefault();
    focusCell = i;
    const p = host.puzzle();
    if (isLocked(p, i)) {
      if (p.clues[i]! < 0) host.notice('That cell is part of the puzzle and cannot be changed.');
      return;
    }
    try {
      board.setPointerCapture(e.pointerId);
    } catch {
      /* not all environments support capture */
    }
    host.beginStroke();
    const value = nextValue(p, host.board().cells[i] as number);
    stroke = { value, erase: value === BLANK, start: i, last: i, rect };
    apply(i);
  });
  board.addEventListener('pointermove', (e) => {
    if (!stroke) return;
    const i = cellAt(e.clientX, e.clientY, stroke.rect);
    if (i !== stroke.last && i >= 0) {
      stroke.last = i;
      apply(i);
    }
  });
  const finish = (): void => endStroke();
  board.addEventListener('pointerup', finish);
  board.addEventListener('pointercancel', finish);
  board.addEventListener('lostpointercapture', finish);

  // keyboard: arrows move, Enter or Space cycles the cell, Backspace clears it
  board.addEventListener('keydown', (e) => {
    if (!current || current.solved) return;
    const moves: Record<string, number> = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 };
    const step = moves[e.key];
    if (step !== undefined) {
      e.preventDefault();
      const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      const next = focusCell + step;
      const sameRow = Math.floor(next / n) === Math.floor(focusCell / n);
      if (next >= 0 && next < n * n && (!horizontal || sameRow)) {
        focusCell = next;
        paint(current);
        els[next]?.el.focus();
      }
      return;
    }
    const p = host.puzzle();
    if (isLocked(p, focusCell)) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      host.commit(setCell(host.board(), focusCell, nextValue(p, host.board().cells[focusCell] as number)));
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      host.commit(setCell(host.board(), focusCell, BLANK));
    }
  });

  return {
    el: frame,
    aspect: () => 1,
    resize(width, height) {
      side = Math.floor(Math.min(width, height));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
      frame.style.setProperty('--cell-px', `${side / Math.max(1, n)}px`);
      frame.style.setProperty('--thick', '2px');
    },
    render(state) {
      current = state;
      if (keyOf(state.puzzle) !== builtFor) {
        build(state.puzzle);
        if (side > 0) frame.style.setProperty('--cell-px', `${side / n}px`);
      }
      paint(state);
    },
  };
}

function setCell(b: InkBoard, i: number, value: number): InkBoard {
  const cells = b.cells.slice();
  cells[i] = value;
  return { cells };
}
