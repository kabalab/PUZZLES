import type { BoardHost, BoardRender, BoardView } from '../../common/gameKit/gameDefinition';
import { createElement } from '../../common/ui/dom';
import { hapticTap } from '../../common/ui/haptics';
import { siteTheme } from '../../common/ui/theme';
import { BLANK, COLOUR_A, COLOUR_B, isLocked, type MamboBoard, type MamboEdge, type MamboPuzzle } from '../engine/types';
import { nextValue } from '../gameDefinition';
import {
  DEFAULT_CUSTOM_A,
  DEFAULT_CUSTOM_B,
  DEFAULT_PALETTE,
  mamboColours,
  SETTING_CUSTOM_A,
  SETTING_CUSTOM_B,
} from './palette';

export const SETTING_PALETTE = 'palette';

function cornerMarks(): HTMLElement {
  return createElement(
    'span',
    { class: 'corners', 'aria-hidden': 'true' },
    createElement('i', { class: 'tl' }),
    createElement('i', { class: 'tr' }),
    createElement('i', { class: 'bl' }),
    createElement('i', { class: 'br' }),
  );
}

/** Matched SVG marks so = and ≠ share the same optical weight and centering. */
function edgeMark(kind: MamboEdge['kind']): string {
  if (kind === 'eq') {
    return '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.25h7M2.5 7.75h7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  }
  return '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.25h7M2.5 7.75h7M3.4 9.1 8.6 2.9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
}

/** Mambo board: two colours; tap cycles; drag paints; = / ≠ on shared borders. */
export function createMamboBoardView(host: BoardHost<MamboPuzzle, MamboBoard>): BoardView<MamboPuzzle, MamboBoard> {
  const boardElement = createElement('div', { class: 'board mb-board', role: 'grid', 'aria-label': 'Mambo board' });
  const edgesLayer = createElement('div', { class: 'mb-edges', 'aria-hidden': 'true' });
  const frame = createElement('div', { class: 'board-frame mb-frame' }, boardElement, edgesLayer);
  let cellElements: HTMLElement[] = [];
  let edgeElements: HTMLElement[] = [];
  let builtFor = '';
  let size = 0;
  let current: BoardRender<MamboPuzzle, MamboBoard> | null = null;
  let side = 0;
  let focusCell = 0;

  const buildKey = (puzzle: MamboPuzzle): string =>
    `${puzzle.seed}|${puzzle.n}|${puzzle.given.join('')}|${puzzle.edges.map((edge) => `${edge.a}${edge.kind}${edge.b}`).join(',')}`;

  function placeEdge(edge: MamboEdge): HTMLElement {
    const horizontal = edge.b === edge.a + 1;
    const row = Math.floor(edge.a / size);
    const col = edge.a % size;
    const element = createElement('span', {
      class: `mb-edge ${edge.kind}`,
      title: edge.kind === 'eq' ? 'Same colour' : 'Different colours',
      html: edgeMark(edge.kind),
    });
    if (horizontal) {
      element.style.left = `calc(${col + 1} * var(--cell-px))`;
      element.style.top = `calc(${row + 0.5} * var(--cell-px))`;
    } else {
      element.style.left = `calc(${col + 0.5} * var(--cell-px))`;
      element.style.top = `calc(${row + 1} * var(--cell-px))`;
    }
    return element;
  }

  function build(puzzle: MamboPuzzle): void {
    size = puzzle.n;
    boardElement.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardElement.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    boardElement.replaceChildren();
    cellElements = [];
    for (let cell = 0; cell < size * size; cell++) {
      const element = createElement(
        'div',
        { class: 'cell mb-cell', role: 'gridcell', 'data-i': cell, tabindex: cell === 0 ? '0' : '-1' },
        createElement('span', { class: 'glyph', 'aria-hidden': 'true' }),
        cornerMarks(),
      );
      boardElement.append(element);
      cellElements.push(element);
    }
    edgesLayer.replaceChildren();
    edgeElements = puzzle.edges.map((edge) => {
      const element = placeEdge(edge);
      edgesLayer.append(element);
      return element;
    });
    builtFor = buildKey(puzzle);
  }

  const cellName = (cell: number): string => `Row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;

  function paint(render: BoardRender<MamboPuzzle, MamboBoard>): void {
    const { puzzle, board } = render;
    const paletteId = host.setting(SETTING_PALETTE, DEFAULT_PALETTE);
    const colours = mamboColours(
      paletteId,
      siteTheme.get(),
      host.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A),
      host.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B),
    );
    boardElement.style.setProperty('--mb-a', colours.a);
    boardElement.style.setProperty('--mb-a-ink', colours.aInk);
    boardElement.style.setProperty('--mb-b', colours.b);
    boardElement.style.setProperty('--mb-b-ink', colours.bInk);
    const hintOn = !!render.hint;
    const focus = new Set<number>([...(render.hint?.targets ?? []), ...(render.hint?.related ?? [])]);
    const targets = new Set(render.hint?.targets ?? []);
    const badCells = new Set<number>([...render.conflicts, ...render.wrong]);
    const flashing = new Set(render.revealedCells);
    boardElement.classList.toggle('solved', render.solved);

    const half = size / 2;
    const lineSettled = (indices: number[]): boolean => {
      const values = indices.map((i) => board.cells[i] as number);
      if (values.some((value) => value !== COLOUR_A && value !== COLOUR_B)) return false;
      let countA = 0;
      let countB = 0;
      for (const value of values) {
        if (value === COLOUR_A) countA++;
        else countB++;
      }
      if (countA !== half || countB !== half) return false;
      for (let i = 0; i < values.length - 2; i++) {
        if (values[i] === values[i + 1] && values[i] === values[i + 2]) return false;
      }
      return true;
    };
    const settledRows = new Set<number>();
    const settledCols = new Set<number>();
    const rowKeys = new Map<string, number>();
    const colKeys = new Map<string, number>();
    for (let r = 0; r < size; r++) {
      const indices = Array.from({ length: size }, (_, c) => r * size + c);
      if (!lineSettled(indices)) continue;
      const key = indices.map((i) => board.cells[i]).join('');
      const prior = rowKeys.get(key);
      if (prior !== undefined) {
        settledRows.delete(prior);
        continue;
      }
      rowKeys.set(key, r);
      settledRows.add(r);
    }
    for (let c = 0; c < size; c++) {
      const indices = Array.from({ length: size }, (_, r) => r * size + c);
      if (!lineSettled(indices)) continue;
      const key = indices.map((i) => board.cells[i]).join('');
      const prior = colKeys.get(key);
      if (prior !== undefined) {
        settledCols.delete(prior);
        continue;
      }
      colKeys.set(key, c);
      settledCols.add(c);
    }

    for (let cell = 0; cell < size * size; cell++) {
      const element = cellElements[cell] as HTMLElement;
      const value = board.cells[cell] as number;
      const locked = isLocked(puzzle, cell);
      const row = Math.floor(cell / size);
      const col = cell % size;
      const classes = ['cell', 'mb-cell'];
      if (value === COLOUR_A) classes.push('mb-a');
      else if (value === COLOUR_B) classes.push('mb-b');
      if (locked) classes.push('given');
      if (settledRows.has(row) || settledCols.has(col)) classes.push('line-done');
      if (badCells.has(cell)) classes.push('conflict');
      if (hintOn && !focus.has(cell)) classes.push('dim');
      if (targets.has(cell)) classes.push('target');
      else if (focus.has(cell)) classes.push('related');
      if (flashing.has(cell)) classes.push('reveal-flash');
      if (cell === focusCell && !render.solved) classes.push('focused');
      const className = classes.join(' ');
      if (element.className !== className) element.className = className;
      const colourText = value === COLOUR_A ? 'first colour' : value === COLOUR_B ? 'second colour' : 'blank';
      const ariaLabel = `${cellName(cell)}, ${colourText}${locked ? ', fixed' : ''}`;
      if (element.getAttribute('aria-label') !== ariaLabel) element.setAttribute('aria-label', ariaLabel);
      element.setAttribute('tabindex', cell === focusCell ? '0' : '-1');
    }

    // keep edge markers in sync if cell size changed
    void edgeElements;
  }

  interface Stroke {
    value: number;
    erase: boolean;
    start: number;
    last: number;
    rect: DOMRect;
  }
  let stroke: Stroke | null = null;

  const cellAt = (x: number, y: number, rect: DOMRect): number => {
    const col = Math.floor(((x - rect.left) / rect.width) * size);
    const row = Math.floor(((y - rect.top) / rect.height) * size);
    if (col < 0 || row < 0 || col >= size || row >= size) return -1;
    return row * size + col;
  };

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
    const currentValue = host.board().cells[cell] as number;
    if (cell === stroke.start) {
      if (setCellValue(cell, stroke.value)) hapticTap();
      return;
    }
    if (stroke.erase) {
      if (currentValue !== BLANK && setCellValue(cell, BLANK)) hapticTap();
    } else if (currentValue === BLANK && setCellValue(cell, stroke.value)) hapticTap();
  }

  function endStroke(): void {
    if (!stroke) return;
    stroke = null;
    host.endStroke();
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
      host.notice('That cell is part of the puzzle and cannot be changed.');
      return;
    }
    try {
      boardElement.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    host.beginStroke();
    const value = nextValue(host.board().cells[cell] as number);
    stroke = { value, erase: value === BLANK, start: cell, last: cell, rect };
    paintCell(cell);
  });
  boardElement.addEventListener('pointermove', (event) => {
    if (!stroke) return;
    const cell = cellAt(event.clientX, event.clientY, stroke.rect);
    if (cell !== stroke.last && cell >= 0) {
      stroke.last = cell;
      paintCell(cell);
    }
  });
  const finish = (): void => endStroke();
  boardElement.addEventListener('pointerup', finish);
  boardElement.addEventListener('pointercancel', finish);
  boardElement.addEventListener('lostpointercapture', finish);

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
        cellElements[next]?.focus();
      }
      return;
    }
    const puzzle = host.puzzle();
    if (isLocked(puzzle, focusCell)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      host.commit(setCell(host.board(), focusCell, nextValue(host.board().cells[focusCell] as number)));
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

function setCell(board: MamboBoard, cell: number, value: number): MamboBoard {
  const cells = board.cells.slice();
  cells[cell] = value;
  return { cells };
}
