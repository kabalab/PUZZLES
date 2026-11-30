import type { BoardHost, BoardRender, BoardView } from '../../../kit/def';
import { h } from '../../../shared/ui/dom';
import { hapticTap } from '../../../shared/ui/haptics';
import { BLANK, isLocked, LIGHT, SHADOW, type FieldsBoard, type FieldsPuzzle } from '../engine/types';
import { fieldsOf } from '../engine/validate';
import { nextValue, withAssist } from '../game';
import { DEFAULT_PALETTE, fieldColours } from './palette';
import { siteTheme } from '../../../shared/theme';

export const SETTING_PALETTE = 'palette';
export const SETTING_FINISHED = 'finished';

interface CellEls {
  el: HTMLElement;
  num: HTMLElement;
}

/** The board of a Fields puzzle: light and shadow cells; a tap cycles a cell; a drag paints. */
export function createFieldsBoardView(host: BoardHost<FieldsPuzzle, FieldsBoard>): BoardView<FieldsPuzzle, FieldsBoard> {
  const board = h('div', { class: 'board fld-board', role: 'grid', 'aria-label': 'Fields board' });
  const frame = h('div', { class: 'board-frame fld-frame' }, board);
  let els: CellEls[] = [];
  let builtFor = '';
  let n = 0;
  let current: BoardRender<FieldsPuzzle, FieldsBoard> | null = null;
  let side = 0;
  let focusCell = 0;

  const keyOf = (p: FieldsPuzzle): string => `${p.seed}|${p.n}|${p.given.join('')}|${p.clues.join(',')}`;

  function build(p: FieldsPuzzle): void {
    n = p.n;
    board.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    board.style.gridTemplateRows = `repeat(${n}, 1fr)`;
    board.replaceChildren();
    els = [];
    for (let i = 0; i < n * n; i++) {
      const num = h('span', { class: 'clue-num' });
      const pin = h('span', { class: 'pin' });
      const el = h('div', { class: 'cell fld-cell', role: 'gridcell', 'data-i': i, tabindex: i === 0 ? '0' : '-1' }, pin, num);
      board.append(el);
      els.push({ el, num });
    }
    builtFor = keyOf(p);
  }

  const cellName = (i: number): string => `Row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;

  function paint(r: BoardRender<FieldsPuzzle, FieldsBoard>): void {
    const { puzzle: p, board: b } = r;
    const colours = fieldColours(host.setting('palette', DEFAULT_PALETTE), siteTheme.get());
    board.style.setProperty('--fld-light', colours.light);
    board.style.setProperty('--fld-light-ink', colours.lightInk);
    board.style.setProperty('--fld-shadow', colours.shadow);
    board.style.setProperty('--fld-shadow-ink', colours.shadowInk);
    const showFinished = host.setting(SETTING_FINISHED, true);
    const hintOn = !!r.hint;
    const focus = new Set<number>([...(r.hint?.targets ?? []), ...(r.hint?.related ?? [])]);
    const targets = new Set(r.hint?.targets ?? []);
    const bad = new Set<number>([...r.conflicts, ...r.wrong]);
    const flash = new Set(r.flash);
    board.classList.toggle('solved', r.solved);

    // a field that has exactly its number's worth of cells is finished
    const finished = new Set<number>();
    if (showFinished) {
      for (const f of fieldsOf(n, b.cells, p.clues)) {
        if (f.clues.length === 1 && f.cells.length === (p.clues[f.clues[0] as number] as number)) for (const c of f.cells) finished.add(c);
      }
    }

    for (let i = 0; i < n * n; i++) {
      const e = els[i] as CellEls;
      const v = b.cells[i] as number;
      const clue = p.clues[i] as number;
      const locked = isLocked(p, i);
      const classes = ['cell', 'fld-cell'];
      if (v === LIGHT) classes.push('f-light');
      else if (v === SHADOW) classes.push('f-shadow');
      if (clue >= 0) classes.push('has-clue');
      if (locked && clue < 0) classes.push('given');
      if (finished.has(i)) classes.push('finished');
      if (bad.has(i)) classes.push('conflict');
      if (hintOn && !focus.has(i)) classes.push('dim');
      if (targets.has(i)) classes.push('target');
      else if (focus.has(i)) classes.push('related');
      if (flash.has(i)) classes.push('reveal-flash');
      if (i === focusCell && !r.solved) classes.push('focused');
      const cls = classes.join(' ');
      if (e.el.className !== cls) e.el.className = cls;
      const text = clue >= 0 ? String(clue) : '';
      if (e.num.textContent !== text) e.num.textContent = text;
      const label = clue >= 0 ? `${clue}, ` : '';
      const colourText = v === LIGHT ? 'light' : v === SHADOW ? 'shadow' : 'blank';
      const aria = `${cellName(i)}, ${label}${colourText}${locked ? ', fixed' : ''}`;
      if (e.el.getAttribute('aria-label') !== aria) e.el.setAttribute('aria-label', aria);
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
    const cur = host.board().cells[i] as number;
    if (i === stroke.start) {
      if (put(i, stroke.value)) hapticTap();
      return;
    }
    // sliding over other cells paints the first cell's result on blank ones, or clears when erasing
    if (stroke.erase) {
      if (cur !== BLANK && put(i, BLANK)) hapticTap();
    } else if (cur === BLANK && put(i, stroke.value)) hapticTap();
  }

  function endStroke(): void {
    if (!stroke) return;
    stroke = null;
    if (host.setting('assist', false)) host.setBoard(withAssist(host.puzzle(), host.board()));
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
      host.notice('That cell is part of the puzzle and cannot be changed.');
      return;
    }
    try {
      board.setPointerCapture(e.pointerId);
    } catch {
      /* not all environments support capture */
    }
    host.beginStroke();
    const value = nextValue(host.board().cells[i] as number);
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
      host.commit(setCell(host.board(), focusCell, nextValue(host.board().cells[focusCell] as number)));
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

function setCell(b: FieldsBoard, i: number, value: number): FieldsBoard {
  const cells = b.cells.slice();
  cells[i] = value;
  return { cells };
}
