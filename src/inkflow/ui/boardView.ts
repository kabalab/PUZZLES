import type { BoardHost, BoardRender, BoardView } from '../../common/gameKit/gameDefinition';
import { siteTheme } from '../../common/ui/theme';
import { createElement } from '../../common/ui/dom';
import { hapticTap } from '../../common/ui/haptics';
import { nextValue, withAssist } from '../gameDefinition';
import { BLANK, DOT, FIXED_EMPTY, FREE, INK_A, INK_B, isInk, isLocked, type InkBoard, type InkPuzzle } from '../engine/types';
import { DEFAULT_PALETTE, inkColors } from './palette';

export const SETTING_PALETTE = 'palette';
export const SETTING_FLOW = 'flow';

interface CellElements {
  element: HTMLElement;
  blob: HTMLElement;
  clueLabel: HTMLElement;
  dot: HTMLElement;
}

/** The board of an Inkflow puzzle: ink flows between neighbouring cells; a tap cycles a cell; a drag paints. */
export function createInkBoardView(host: BoardHost<InkPuzzle, InkBoard>): BoardView<InkPuzzle, InkBoard> {
  const boardElement = createElement('div', { class: 'board ink-board', role: 'grid', 'aria-label': 'Inkflow board' });
  const frame = createElement('div', { class: 'board-frame ink-frame' }, boardElement);
  let cellElements: CellElements[] = [];
  let builtFor = '';
  let size = 0;
  let current: BoardRender<InkPuzzle, InkBoard> | null = null;
  let side = 0;
  let focusCell = 0;

  const buildKey = (puzzle: InkPuzzle): string => `${puzzle.seed}|${puzzle.variant}|${puzzle.n}|${puzzle.fixed.join('')}|${puzzle.clues.join(',')}`;

  function build(puzzle: InkPuzzle): void {
    size = puzzle.n;
    boardElement.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardElement.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    boardElement.replaceChildren();
    cellElements = [];
    for (let cell = 0; cell < size * size; cell++) {
      const blob = createElement('span', { class: 'blob' });
      const clueLabel = createElement('span', { class: 'clue-num' });
      const dot = createElement('span', { class: 'dot' });
      const element = createElement('div', { class: 'cell ink-cell', role: 'gridcell', 'data-i': cell, tabindex: cell === 0 ? '0' : '-1' }, blob, clueLabel, dot);
      boardElement.append(element);
      cellElements.push({ element, blob, clueLabel, dot });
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
    const valueAt = (atRow: number, atCol: number): number => (atRow < 0 || atCol < 0 || atRow >= size || atCol >= size ? 0 : (board.cells[atRow * size + atCol] as number));
    for (let cell = 0; cell < size * size; cell++) {
      const parts = cellElements[cell] as CellElements;
      const value = board.cells[cell] as number;
      const clue = puzzle.clues[cell] as number;
      const locked = isLocked(puzzle, cell);
      const row = Math.floor(cell / size);
      const col = cell % size;
      const classes = ['cell', 'ink-cell'];
      if (clue >= 0) classes.push('has-clue');
      if (locked && clue < 0 && puzzle.fixed[cell] !== FIXED_EMPTY) classes.push('given');
      if (puzzle.fixed[cell] === FIXED_EMPTY) classes.push('wall');
      if (isInk(value)) classes.push(value === INK_B ? 'ink-b' : 'ink-a');
      if (value === DOT && !locked) classes.push('marked');
      if (badCells.has(cell)) classes.push('conflict');
      if (hintOn && !focus.has(cell)) classes.push('dim');
      if (targets.has(cell)) classes.push('target');
      else if (focus.has(cell)) classes.push('related');
      if (flashing.has(cell)) classes.push('reveal-flash');
      if (cell === focusCell && !render.solved) classes.push('focused');
      const className = classes.join(' ');
      if (parts.element.className !== className) parts.element.className = className;
      // the ink flows into neighbours of the same ink
      if (isInk(value)) {
        const sameInk = (otherRow: number, otherCol: number): boolean => flow && valueAt(otherRow, otherCol) === value;
        const up = sameInk(row - 1, col);
        const down = sameInk(row + 1, col);
        const left = sameInk(row, col - 1);
        const right = sameInk(row, col + 1);
        const gap = '12%';
        // joined sides reach a hair into the neighbour, so no seam shows between cells
        const overlap = '-0.6px';
        parts.blob.style.inset = `${up ? overlap : gap} ${right ? overlap : gap} ${down ? overlap : gap} ${left ? overlap : gap}`;
        const cornerRadius = (firstJoined: boolean, secondJoined: boolean): string => (firstJoined || secondJoined ? '0' : '38%');
        parts.blob.style.borderRadius = `${cornerRadius(up, left)} ${cornerRadius(up, right)} ${cornerRadius(down, right)} ${cornerRadius(down, left)}`;
      }
      parts.clueLabel.textContent = clue >= 0 ? String(clue) : '';
      const label = clue >= 0 ? `${clue}` : value === INK_A ? 'ink' : value === INK_B ? 'second ink' : value === DOT ? 'marked empty' : 'empty';
      const text = `${cellName(cell)}, ${label}${locked && clue < 0 && puzzle.fixed[cell] !== FREE ? ', fixed' : ''}`;
      if (parts.element.getAttribute('aria-label') !== text) parts.element.setAttribute('aria-label', text);
      parts.element.setAttribute('tabindex', cell === focusCell ? '0' : '-1');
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
    const board = host.board();
    const currentValue = board.cells[cell] as number;
    if (cell === stroke.start) {
      if (setCellValue(cell, stroke.value)) hapticTap();
      return;
    }
    // sliding over other cells paints the first cell's result on empty ones, or clears when erasing
    if (stroke.erase) {
      if (currentValue !== BLANK && setCellValue(cell, BLANK)) hapticTap();
    } else if (currentValue === BLANK && setCellValue(cell, stroke.value)) hapticTap();
  }

  function endStroke(): void {
    if (!stroke) return;
    stroke = null;
    if (host.setting('assist', false)) {
      const puzzle = host.puzzle();
      host.setBoard(withAssist(puzzle, host.board()));
    }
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
      if (puzzle.clues[cell]! < 0) host.notice('That cell is part of the puzzle and cannot be changed.');
      return;
    }
    try {
      boardElement.setPointerCapture(event.pointerId);
    } catch {
      /* not all environments support capture */
    }
    host.beginStroke();
    const value = nextValue(puzzle, host.board().cells[cell] as number);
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

  // keyboard: arrows move, Enter or Space cycles the cell, Backspace clears it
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
