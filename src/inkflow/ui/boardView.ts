import type { BoardHost, BoardRender, BoardView } from '../../common/gameKit/gameDefinition';
import { siteTheme } from '../../common/ui/theme';
import { createElement } from '../../common/ui/dom';
import { hapticTap } from '../../common/ui/haptics';
import { nextValue, withAssist } from '../gameDefinition';
import { clueRuns } from '../engine/geometry';
import { AUTO_MARK, BLANK, DOT, FIXED_EMPTY, FREE, INK_A, INK_B, isInk, isLocked, isMark, type InkBoard, type InkPuzzle } from '../engine/types';
import { DEFAULT_PALETTE, inkColors } from './palette';

export const SETTING_PALETTE = 'palette';
export const SETTING_FLOW = 'flow';

interface CellElements {
  element: HTMLElement;
  givenMark: HTMLElement;
  clueLabel: HTMLElement;
  dot: HTMLElement;
  cross: HTMLElement;
}

const CROSS_SVG = '<svg viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M2 2l6 6M8 2l-6 6"/></svg>';

/**
 * The number printed on a cell, as markup. One ink: its runs ("3 1"). Two inks: each ink's runs
 * in its colour; a colour with no ink around is left out, and a cell with none of either shows 0.
 */
export function clueMarkup(puzzle: Pick<InkPuzzle, 'inks' | 'clues' | 'cluesB'>, cell: number): string {
  const first = puzzle.clues[cell] as number;
  if (first < 0) return '';
  const runs = (code: number, kind: string): string =>
    clueRuns(code)
      .map((length) => `<span class="run ${kind}">${length}</span>`)
      .join('');
  if (puzzle.inks === 1) return first === 0 ? '<span class="run">0</span>' : runs(first, '');
  const second = puzzle.cluesB[cell] as number;
  if (first === 0 && second === 0) return '<span class="run">0</span>';
  return runs(first, 'run-a') + runs(second, 'run-b');
}

/** How many digits a clue shows (for sizing). */
export function clueDigits(puzzle: Pick<InkPuzzle, 'inks' | 'clues' | 'cluesB'>, cell: number): number {
  const first = puzzle.clues[cell] as number;
  if (first < 0) return 0;
  const second = puzzle.inks === 2 ? (puzzle.cluesB[cell] as number) : 0;
  return Math.max(1, clueRuns(first).length + clueRuns(second).length);
}

/** Words for a screen reader: "3 1", or "first ink 2, second ink 1". */
function clueSpeech(puzzle: InkPuzzle, cell: number): string {
  const first = puzzle.clues[cell] as number;
  const text = (code: number): string => (code <= 0 ? '0' : clueRuns(code).join(' '));
  if (puzzle.inks === 1) return `number ${text(first)}`;
  return `first ink ${text(first)}, second ink ${text(puzzle.cluesB[cell] as number)}`;
}

/** How the Ribbon joins boards into one strip. */
export interface InkBoardOptions {
  /** The cells of the row just under this board (the next board's second row), so ink flows across the seam. */
  rowBelow?: () => number[] | null;
  /** Show the numbers as empty circles (the next board, before this one is solved). */
  hideClues?: () => boolean;
}

/** Round-capped strokes for one ink colour — same language as the gallery drawings. */
function inkPathData(size: number, cells: number[], colour: number, valueAt: (row: number, col: number) => number): string {
  const parts: string[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if ((cells[row * size + col] as number) !== colour) continue;
      const x = col + 0.5;
      const y = row + 0.5;
      parts.push(`M${x} ${y}h0`);
      if (valueAt(row, col + 1) === colour) parts.push(`M${x} ${y}h1`);
      if (valueAt(row + 1, col) === colour) {
        // Into the ribbon board below: stop at the seam so the next board can continue.
        const end = row + 1 >= size ? size : y + 1;
        parts.push(`M${x} ${y}V${end}`);
      }
    }
  }
  return parts.join('');
}

/** The board of an Inkflow puzzle: ink flows between neighbouring cells; a tap cycles ink; a drag paints or erases; a double-click marks empty. */
export function createInkBoardView(host: BoardHost<InkPuzzle, InkBoard>, options: InkBoardOptions = {}): BoardView<InkPuzzle, InkBoard> {
  const boardElement = createElement('div', { class: 'board ink-board', role: 'grid', 'aria-label': 'Inkflow board' });
  const inkLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  inkLayer.setAttribute('class', 'ink-layer');
  inkLayer.setAttribute('aria-hidden', 'true');
  inkLayer.setAttribute('focusable', 'false');
  const inkPathA = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  inkPathA.setAttribute('class', 'ink-stroke ink-stroke-a');
  const inkPathB = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  inkPathB.setAttribute('class', 'ink-stroke ink-stroke-b');
  inkLayer.append(inkPathA, inkPathB);
  const frame = createElement('div', { class: 'board-frame ink-frame' }, boardElement);
  let cellElements: CellElements[] = [];
  let builtFor = '';
  let size = 0;
  let current: BoardRender<InkPuzzle, InkBoard> | null = null;
  let side = 0;
  let focusCell = 0;

  const buildKey = (puzzle: InkPuzzle): string => `${puzzle.seed}|${puzzle.variant}|${puzzle.n}|${puzzle.fixed.join('')}|${puzzle.clues.join(',')}|${puzzle.cluesB.join(',')}`;

  function build(puzzle: InkPuzzle): void {
    size = puzzle.n;
    boardElement.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardElement.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    boardElement.replaceChildren();
    inkLayer.setAttribute('viewBox', `0 0 ${size} ${size}`);
    boardElement.append(inkLayer);
    cellElements = [];
    for (let cell = 0; cell < size * size; cell++) {
      const givenMark = createElement('span', { class: 'given-mark' });
      const clueLabel = createElement('span', { class: 'clue-num' });
      const dot = createElement('span', { class: 'dot' });
      const cross = createElement('span', { class: 'auto-x' });
      cross.innerHTML = CROSS_SVG;
      const element = createElement('div', { class: 'cell ink-cell', role: 'gridcell', 'data-i': cell, tabindex: cell === 0 ? '0' : '-1' }, givenMark, clueLabel, dot, cross);
      boardElement.append(element);
      cellElements.push({ element, givenMark, clueLabel, dot, cross });
      const digits = clueDigits(puzzle, cell);
      clueLabel.innerHTML = clueMarkup(puzzle, cell);
      clueLabel.className = `clue-num digits-${digits}`;
    }
    builtFor = buildKey(puzzle);
  }

  const cellName = (cell: number): string => `Row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;

  function paint(render: BoardRender<InkPuzzle, InkBoard>): void {
    const { puzzle, board } = render;
    const palette = host.setting(SETTING_PALETTE, DEFAULT_PALETTE);
    const colours = inkColors(palette, siteTheme.get());
    boardElement.style.setProperty('--ink-a', colours.inkA);
    boardElement.style.setProperty('--ink-b', colours.inkB);
    const flow = host.setting(SETTING_FLOW, true);
    const hintOn = !!render.hint;
    const focus = new Set<number>([...(render.hint?.targets ?? []), ...(render.hint?.related ?? [])]);
    const targets = new Set(render.hint?.targets ?? []);
    const badCells = new Set<number>([...render.conflicts, ...render.wrong]);
    const flashing = new Set(render.revealedCells);
    boardElement.classList.toggle('solved', render.solved);
    boardElement.classList.toggle('clues-hidden', options.hideClues?.() ?? false);
    const below = options.rowBelow?.() ?? null;
    const valueAt = (atRow: number, atCol: number): number => {
      if (atCol < 0 || atCol >= size || atRow < 0) return 0;
      if (atRow >= size) return atRow === size && below ? (below[atCol] ?? 0) : 0;
      return board.cells[atRow * size + atCol] as number;
    };
    for (let cell = 0; cell < size * size; cell++) {
      const parts = cellElements[cell] as CellElements;
      const value = board.cells[cell] as number;
      const clue = puzzle.clues[cell] as number;
      const locked = isLocked(puzzle, cell);
      const classes = ['cell', 'ink-cell'];
      if (clue >= 0) classes.push('has-clue');
      if (locked && clue < 0 && puzzle.fixed[cell] !== FIXED_EMPTY) classes.push('given');
      if (puzzle.fixed[cell] === FIXED_EMPTY) classes.push('wall');
      if (isInk(value)) classes.push(value === INK_B ? 'ink-b' : 'ink-a');
      if (value === DOT && !locked) classes.push('marked');
      if (value === AUTO_MARK && !locked) classes.push('auto-marked');
      if (badCells.has(cell)) classes.push('conflict');
      if (hintOn && !focus.has(cell)) classes.push('dim');
      if (targets.has(cell)) classes.push('target');
      else if (focus.has(cell)) classes.push('related');
      if (flashing.has(cell)) classes.push('reveal-flash');
      if (cell === focusCell && !render.solved) classes.push('focused');
      const className = classes.join(' ');
      if (parts.element.className !== className) parts.element.className = className;
      const label = clue >= 0 ? clueSpeech(puzzle, cell) : value === INK_A ? 'ink' : value === INK_B ? 'second ink' : isMark(value) ? 'marked empty' : 'empty';
      const text = `${cellName(cell)}, ${label}${locked && clue < 0 && puzzle.fixed[cell] !== FREE ? ', fixed' : ''}`;
      if (parts.element.getAttribute('aria-label') !== text) parts.element.setAttribute('aria-label', text);
      parts.element.setAttribute('tabindex', cell === focusCell ? '0' : '-1');
    }

    // One SVG stroke layer for the whole board — round caps keep T/+ joins smooth (no blocky cell corners).
    const flowValueAt = (atRow: number, atCol: number): number => (flow ? valueAt(atRow, atCol) : 0);
    const pathA = inkPathData(size, board.cells, INK_A, flowValueAt);
    const pathB = inkPathData(size, board.cells, INK_B, flowValueAt);
    if (inkPathA.getAttribute('d') !== pathA) inkPathA.setAttribute('d', pathA);
    if (inkPathB.getAttribute('d') !== pathB) inkPathB.setAttribute('d', pathB);
    inkPathA.style.display = pathA ? '' : 'none';
    inkPathB.style.display = pathB ? '' : 'none';
  }

  /* ---------------------------------------------------------- touching it */

  const DOUBLE_TAP_MS = 350;
  const HOLD_MS = 450;

  interface Stroke {
    value: number;
    erase: boolean;
    start: number;
    last: number;
    rect: DOMRect;
  }
  interface PendingTap {
    cell: number;
    rect: DOMRect;
  }
  let stroke: Stroke | null = null;
  let pending: PendingTap | null = null;
  let lastTap: { cell: number; time: number } | null = null;
  let strokeOpen = false;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;

  const cellAt = (x: number, y: number, rect: DOMRect): number => {
    const col = Math.floor(((x - rect.left) / rect.width) * size);
    const row = Math.floor(((y - rect.top) / rect.height) * size);
    if (col < 0 || row < 0 || col >= size || row >= size) return -1;
    return row * size + col;
  };

  function clearHoldTimer(): void {
    if (holdTimer === null) return;
    clearTimeout(holdTimer);
    holdTimer = null;
  }

  function setCellValue(cell: number, value: number): boolean {
    const board = host.board();
    if (board.cells[cell] === value) return false;
    const cells = board.cells.slice();
    cells[cell] = value;
    host.setBoard({ cells });
    return true;
  }

  function paintCell(cell: number): void {
    if (!stroke || cell < 0) return;
    const puzzle = host.puzzle();
    if (isLocked(puzzle, cell)) return;
    const board = host.board();
    const currentValue = board.cells[cell] as number;
    if (cell === stroke.start) {
      if (setCellValue(cell, stroke.value)) hapticTap();
      return;
    }
    // sliding over other cells paints ink on empty ones, or clears ink/dots when erasing
    if (stroke.erase) {
      if (currentValue !== BLANK && setCellValue(cell, BLANK)) hapticTap();
    } else if ((currentValue === BLANK || currentValue === AUTO_MARK) && setCellValue(cell, stroke.value)) hapticTap();
  }

  function beginOpenStroke(): void {
    if (strokeOpen) return;
    strokeOpen = true;
    host.beginStroke();
  }

  function endStroke(): void {
    clearHoldTimer();
    stroke = null;
    pending = null;
    if (!strokeOpen) return;
    strokeOpen = false;
    if (host.setting('assist', false)) {
      const puzzle = host.puzzle();
      host.setBoard(withAssist(puzzle, host.board()));
    }
    host.endStroke();
  }

  /**
   * A tap cycles the first ink. Double-tap: second ink in two-ink mode, otherwise a dot.
   * In two-ink mode a later tap on the second ink turns it into a dot.
   */
  function applyTap(cell: number): void {
    const puzzle = host.puzzle();
    if (isLocked(puzzle, cell)) return;
    const now = performance.now();
    const doubled = !!lastTap && lastTap.cell === cell && now - lastTap.time < DOUBLE_TAP_MS;
    if (doubled) {
      const currentValue = host.board().cells[cell] as number;
      let next: number;
      if (puzzle.inks === 2) {
        next = currentValue === INK_B ? DOT : INK_B;
      } else {
        next = currentValue === DOT ? BLANK : DOT;
      }
      if (setCellValue(cell, next)) hapticTap();
      lastTap = null;
      return;
    }
    const value = nextValue(puzzle, host.board().cells[cell] as number);
    if (setCellValue(cell, value)) hapticTap();
    lastTap = { cell, time: now };
  }

  function startDrag(from: number, to: number, rect: DOMRect, paintValue = INK_A): void {
    clearHoldTimer();
    const startValue = host.board().cells[from] as number;
    const erase = paintValue === INK_A && (isInk(startValue) || startValue === DOT);
    stroke = { value: erase ? BLANK : paintValue, erase, start: from, last: from, rect };
    lastTap = null;
    pending = null;
    paintCell(from);
    if (to !== from) {
      stroke.last = to;
      paintCell(to);
    }
  }

  /** Hold in two-ink mode: place the second ink and keep painting it if the pointer moves. */
  function startHoldPaint(cell: number, rect: DOMRect): void {
    holdTimer = null;
    if (!pending || pending.cell !== cell) return;
    stroke = { value: INK_B, erase: false, start: cell, last: cell, rect };
    lastTap = null;
    pending = null;
    paintCell(cell);
  }

  boardElement.addEventListener('pointerdown', (event) => {
    if (!current || current.solved || event.button > 0) return;
    const rect = boardElement.getBoundingClientRect();
    const cell = cellAt(event.clientX, event.clientY, rect);
    if (cell < 0) return;
    event.preventDefault();
    focusCell = cell;
    const puzzle = host.puzzle();
    if (isLocked(puzzle, cell)) {
      if (puzzle.clues[cell]! < 0) host.notice('That cell is part of the puzzle and cannot be changed.');
      return;
    }
    try {
      boardElement.setPointerCapture(event.pointerId);
    } catch {
      /* not all environments support capture */
    }
    beginOpenStroke();
    // wait to see if this is a tap, a hold (second ink), or a drag
    pending = { cell, rect };
    stroke = null;
    clearHoldTimer();
    if (puzzle.inks === 2) {
      holdTimer = setTimeout(() => startHoldPaint(cell, rect), HOLD_MS);
    }
  });
  boardElement.addEventListener('pointermove', (event) => {
    if (pending) {
      const cell = cellAt(event.clientX, event.clientY, pending.rect);
      if (cell >= 0 && cell !== pending.cell) startDrag(pending.cell, cell, pending.rect);
      return;
    }
    if (!stroke) return;
    const cell = cellAt(event.clientX, event.clientY, stroke.rect);
    if (cell !== stroke.last && cell >= 0) {
      stroke.last = cell;
      paintCell(cell);
    }
  });
  const finish = (): void => {
    clearHoldTimer();
    if (pending) {
      applyTap(pending.cell);
      pending = null;
    }
    endStroke();
  };
  boardElement.addEventListener('pointerup', finish);
  boardElement.addEventListener('pointercancel', finish);
  boardElement.addEventListener('lostpointercapture', finish);

  // keyboard: arrows move, Enter/Space cycle, 2 for second ink, Period marks empty, Backspace clears
  boardElement.addEventListener('keydown', (event) => {
    if (!current || current.solved) return;
    const moves: Record<string, number> = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 };
    const step = moves[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      const next = focusCell + step;
      const sameRow = Math.floor(next / size) === Math.floor(focusCell / size);
      if (next >= 0 && next < size * size && (!horizontal || sameRow)) {
        focusCell = next;
        paint(current);
        cellElements[next]?.element.focus();
      }
      return;
    }
    const puzzle = host.puzzle();
    if (isLocked(puzzle, focusCell)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      host.commit(setCell(host.board(), focusCell, nextValue(puzzle, host.board().cells[focusCell] as number)));
    } else if (event.key === '2' && puzzle.inks === 2) {
      event.preventDefault();
      host.commit(setCell(host.board(), focusCell, INK_B));
    } else if (event.key === '.' || event.key === 'x' || event.key === 'X') {
      event.preventDefault();
      const currentValue = host.board().cells[focusCell] as number;
      host.commit(setCell(host.board(), focusCell, currentValue === DOT ? BLANK : DOT));
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      host.commit(setCell(host.board(), focusCell, BLANK));
    }
  });

  return {
    element: frame,
    aspect: () => 1,
    resize(width, height) {
      side = Math.floor(Math.min(width, height));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
      frame.style.setProperty('--cell-px', `${side / Math.max(1, size)}px`);
      frame.style.setProperty('--thick', '2px');
    },
    render(state) {
      current = state;
      if (buildKey(state.puzzle) !== builtFor) {
        build(state.puzzle);
        if (side > 0) frame.style.setProperty('--cell-px', `${side / size}px`);
      }
      paint(state);
    },
  };
}

function setCell(board: InkBoard, cell: number, value: number): InkBoard {
  const cells = board.cells.slice();
  cells[cell] = value;
  return { cells };
}
