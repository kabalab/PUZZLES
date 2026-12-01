import type { BoardHost, BoardRender, BoardView } from '../../common/gameKit/gameDefinition';
import { siteTheme } from '../../common/ui/theme';
import { createElement } from '../../common/ui/dom';
import { hapticTap } from '../../common/ui/haptics';
import { edgeBetween, boardGeometry } from '../engine/geometry';
import { initialState, UNKNOWN } from '../engine/rules';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from '../engine/types';
import { nextMark, withAssist } from '../gameDefinition';
import { DEFAULT_PALETTE, riverColours } from './palette';

export const SETTING_PALETTE = 'palette';
export const SETTING_DOTS = 'dots';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function svgNode(tag: string, attrs: Record<string, string | number> = {}, className?: string): SVGElement {
  const element = document.createElementNS(SVG_NAMESPACE, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  if (className) element.setAttribute('class', className);
  return element as SVGElement;
}

interface Stroke {
  /** The cell the finger is in now. */
  cell: number;
  /** Where it last was, as fractions of the board. */
  x: number;
  y: number;
  /** The cell the finger went down in, and where inside it. */
  start: number;
  downX: number;
  downY: number;
  moved: boolean;
  mode: 'draw' | 'erase' | null;
  /** The edges changed by this stroke, newest last, with what they held before. */
  changes: { edge: number; previous: number }[];
}

/** The board of a Loopy River puzzle: draw the loop with a finger; tap beside a cell to cross an edge. */
export function createLoopyBoardView(host: BoardHost<LoopyPuzzle, LoopyBoard>): BoardView<LoopyPuzzle, LoopyBoard> {
  const svg = svgNode('svg', { class: 'lp-board', role: 'application', 'aria-label': 'Loopy River board', tabindex: 0 }) as SVGSVGElement;
  const frame = createElement('div', { class: 'board-frame lp-frame' });
  frame.append(svg);
  const layers = {
    cells: svgNode('g'),
    lines: svgNode('g'),
    marks: svgNode('g'),
    over: svgNode('g'),
  };
  svg.append(layers.cells, layers.lines, layers.marks, layers.over);

  let builtFor = '';
  let size = 0;
  let current: BoardRender<LoopyPuzzle, LoopyBoard> | null = null;
  let initialEdgeValues: ArrayLike<number> = [];
  let focusCell = 0;
  let stroke: Stroke | null = null;

  const buildKey = (puzzle: LoopyPuzzle, dots: boolean): string => `${puzzle.seed}|${puzzle.n}|${puzzle.blocked.join('')}|${puzzle.walls.join('')}|${dots}`;
  const centreOf = (i: number): [number, number] => [(i % size) + 0.5, Math.floor(i / size) + 0.5];

  function build(puzzle: LoopyPuzzle, dots: boolean): void {
    size = puzzle.n;
    const geometry = boardGeometry(size);
    initialEdgeValues = initialState(puzzle).edgeValues;
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    layers.cells.replaceChildren();
    for (let i = 0; i < geometry.cellCount; i++) {
      const row = Math.floor(i / size);
      const col = i % size;
      const blocked = puzzle.blocked[i] === 1;
      const rect = svgNode('rect', { x: col, y: row, width: 1, height: 1, 'data-i': i }, blocked ? 'lp-block' : 'lp-cell');
      layers.cells.append(rect);
      if (blocked) {
        // a small cross-hatch so a blocked cell reads as "not part of the river"
        layers.cells.append(svgNode('path', { d: `M${col + 0.3} ${row + 0.3}L${col + 0.7} ${row + 0.7}M${col + 0.7} ${row + 0.3}L${col + 0.3} ${row + 0.7}` }, 'lp-block-mark'));
      } else if (dots) {
        layers.cells.append(svgNode('circle', { cx: col + 0.5, cy: row + 0.5, r: 0.06 }, 'lp-dot'));
      }
    }
    for (let edge = 0; edge < geometry.edgeCount; edge++) {
      if (puzzle.walls[edge] !== 1) continue;
      const firstCell = geometry.firstCellOf[edge] as number;
      const horizontalEdge = edge < size * (size - 1);
      const row = Math.floor(firstCell / size);
      const col = firstCell % size;
      const wallPath = horizontalEdge ? `M${col + 1} ${row + 0.04}L${col + 1} ${row + 0.96}` : `M${col + 0.04} ${row + 1}L${col + 0.96} ${row + 1}`;
      layers.cells.append(svgNode('path', { d: wallPath }, 'lp-wall'));
    }
    builtFor = buildKey(puzzle, dots);
  }

  function paint(render: BoardRender<LoopyPuzzle, LoopyBoard>): void {
    const { puzzle, board } = render;
    const geometry = boardGeometry(size);
    const colours = riverColours(host.setting(SETTING_PALETTE, DEFAULT_PALETTE), siteTheme.get());
    svg.style.setProperty('--lp-river', colours.river);
    svg.style.setProperty('--lp-river-hi', colours.riverHighlight);
    svg.style.setProperty('--lp-wall', colours.wall);
    svg.classList.toggle('solved', render.solved);
    const edgeIdOffset = size * size;

    // the loop and the crosses
    layers.lines.replaceChildren();
    layers.marks.replaceChildren();
    let riverPath = '';
    for (let edge = 0; edge < geometry.edgeCount; edge++) {
      const value = board.edges[edge] as number;
      const [ax, ay] = centreOf(geometry.firstCellOf[edge] as number);
      const [bx, by] = centreOf(geometry.secondCellOf[edge] as number);
      if (value === LINE) riverPath += `M${ax} ${ay}L${bx} ${by}`;
      else if (value === CROSS) {
        const midX = (ax + bx) / 2;
        const midY = (ay + by) / 2;
        const crossSize = 0.1;
        layers.marks.append(svgNode('path', { d: `M${midX - crossSize} ${midY - crossSize}L${midX + crossSize} ${midY + crossSize}M${midX + crossSize} ${midY - crossSize}L${midX - crossSize} ${midY + crossSize}` }, 'lp-cross'));
      }
    }
    if (riverPath) {
      layers.lines.append(svgNode('path', { d: riverPath }, 'lp-river'), svgNode('path', { d: riverPath }, 'lp-river-hi'));
    }

    // hints, conflicts and reveals sit on top
    layers.over.replaceChildren();
    const hint = render.hint;
    const focusCells = new Set<number>();
    const edgeTargets: number[] = [];
    const cellTargets: number[] = [];
    if (hint) {
      for (const target of hint.targets) {
        if (target >= edgeIdOffset) {
          edgeTargets.push(target - edgeIdOffset);
          focusCells.add(geometry.firstCellOf[target - edgeIdOffset] as number);
          focusCells.add(geometry.secondCellOf[target - edgeIdOffset] as number);
        } else {
          cellTargets.push(target);
          focusCells.add(target);
        }
      }
      for (const target of hint.related) focusCells.add(target >= edgeIdOffset ? (geometry.firstCellOf[target - edgeIdOffset] as number) : target);
      for (let i = 0; i < geometry.cellCount; i++) {
        if (focusCells.has(i) || puzzle.blocked[i] === 1) continue;
        layers.over.append(svgNode('rect', { x: i % size, y: Math.floor(i / size), width: 1, height: 1 }, 'lp-dim'));
      }
    }
    const drawRing = (i: number, kind: string): void => {
      const [cx, cy] = centreOf(i);
      layers.over.append(svgNode('circle', { cx, cy, r: 0.36 }, `lp-ring ${kind}`));
    };
    const drawEdge = (edge: number, kind: string): void => {
      const [ax, ay] = centreOf(geometry.firstCellOf[edge] as number);
      const [bx, by] = centreOf(geometry.secondCellOf[edge] as number);
      layers.over.append(svgNode('path', { d: `M${ax} ${ay}L${bx} ${by}` }, kind));
    };
    // a hint that asks for a pipe shows it faintly, where it goes
    const ghostPipe = hint?.answer?.value === 'ink' && hint.tone === 'info';
    for (const edge of edgeTargets) {
      drawEdge(edge, 'lp-target');
      if (ghostPipe && board.edges[edge] !== LINE) drawEdge(edge, 'lp-ghost');
    }
    for (const i of cellTargets) drawRing(i, 'target');
    if (hint) for (const target of hint.related) if (target < edgeIdOffset && !cellTargets.includes(target)) drawRing(target, 'related');
    for (const i of render.conflicts) if (i < edgeIdOffset) drawRing(i, 'conflict');
    for (const wrongId of render.wrong) if (wrongId >= edgeIdOffset) drawEdge(wrongId - edgeIdOffset, 'lp-wrong');
    for (const flashId of render.revealedCells) if (flashId >= edgeIdOffset) drawEdge(flashId - edgeIdOffset, 'lp-flash');
    if (!render.solved && document.activeElement === svg) {
      const [cx, cy] = centreOf(focusCell);
      layers.over.append(svgNode('rect', { x: cx - 0.45, y: cy - 0.45, width: 0.9, height: 0.9, rx: 0.12 }, 'lp-focus'));
    }
  }

  /* ---------------------------------------------------------- touching it */

  const toBoard = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = svg.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * size, y: ((clientY - rect.top) / rect.height) * size };
  };
  const cellOf = (x: number, y: number): number => {
    const col = Math.floor(x);
    const row = Math.floor(y);
    return col < 0 || row < 0 || col >= size || row >= size ? -1 : row * size + col;
  };

  const usable = (edge: number): boolean => edge >= 0 && initialEdgeValues[edge] === UNKNOWN;

  function setEdge(edge: number, value: number): void {
    const board = host.board();
    if (board.edges[edge] === value) return;
    const edges = board.edges.slice();
    edges[edge] = value;
    host.setBoard({ edges });
    hapticTap();
  }

  /** The finger went from one cell into another. */
  function step(from: number, to: number): void {
    if (!stroke) return;
    const geometry = boardGeometry(size);
    const edge = edgeBetween(geometry, from, to);
    if (edge < 0 || !usable(edge)) return;
    const lastChange = stroke.changes[stroke.changes.length - 1];
    if (lastChange && lastChange.edge === edge) {
      // back over the edge just drawn: undo it
      setEdge(edge, lastChange.previous);
      stroke.changes.pop();
      return;
    }
    const currentMark = host.board().edges[edge] as number;
    if (stroke.mode === null) stroke.mode = currentMark === LINE ? 'erase' : 'draw';
    if (stroke.mode === 'draw' && currentMark !== LINE) {
      stroke.changes.push({ edge, previous: currentMark });
      setEdge(edge, LINE);
    } else if (stroke.mode === 'erase' && currentMark === LINE) {
      stroke.changes.push({ edge, previous: currentMark });
      setEdge(edge, BLANK);
    }
  }

  /** Follow the finger to a new point, visiting every cell on the way. */
  function follow(x: number, y: number): void {
    if (!stroke) return;
    const dx = x - stroke.x;
    const dy = y - stroke.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.2));
    for (let stepIndex = 1; stepIndex <= steps; stepIndex++) {
      const pointX = stroke.x + (dx * stepIndex) / steps;
      const pointY = stroke.y + (dy * stepIndex) / steps;
      const cell = cellOf(pointX, pointY);
      if (cell < 0 || cell === stroke.cell) continue;
      stroke.moved = true;
      if (stroke.cell >= 0) step(stroke.cell, cell);
      stroke.cell = cell;
      focusCell = cell;
    }
    stroke.x = x;
    stroke.y = y;
  }

  /** A tap: toggle a cross on the side of the cell that was touched (the middle of a cell does nothing). */
  function tap(cell: number, fractionX: number, fractionY: number): void {
    const dx = fractionX - 0.5;
    const dy = fractionY - 0.5;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.16) return;
    const geometry = boardGeometry(size);
    const to = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? cell + 1 : cell - 1) : dy > 0 ? cell + size : cell - size;
    if (to < 0 || to >= geometry.cellCount) return;
    if (Math.abs(dx) > Math.abs(dy) && Math.floor(to / size) !== Math.floor(cell / size)) return;
    const edge = edgeBetween(geometry, cell, to);
    if (edge < 0 || !usable(edge)) {
      host.notice('A wall or a blocked cell is there: the river cannot pass.');
      return;
    }
    const currentMark = host.board().edges[edge] as number;
    setEdge(edge, currentMark === LINE ? BLANK : nextMark(currentMark));
  }

  function endStroke(): void {
    if (!stroke) return;
    const ended = stroke;
    stroke = null;
    if (!ended.moved && ended.start >= 0) tap(ended.start, ended.downX - Math.floor(ended.downX), ended.downY - Math.floor(ended.downY));
    if (host.setting('assist', false)) host.setBoard(withAssist(host.puzzle(), host.board()));
    host.endStroke();
  }

  svg.addEventListener('pointerdown', (event) => {
    if (!current || current.solved || event.button > 0) return;
    const { x, y } = toBoard(event.clientX, event.clientY);
    const cell = cellOf(x, y);
    if (cell < 0) return;
    event.preventDefault();
    focusCell = cell;
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      /* not all environments support capture */
    }
    host.beginStroke();
    stroke = { cell, x, y, start: cell, downX: x, downY: y, moved: false, mode: null, changes: [] };
  });
  svg.addEventListener('pointermove', (event) => {
    if (!stroke) return;
    const { x, y } = toBoard(event.clientX, event.clientY);
    follow(x, y);
  });
  const finish = (): void => endStroke();
  svg.addEventListener('pointerup', finish);
  svg.addEventListener('pointercancel', finish);
  svg.addEventListener('lostpointercapture', finish);
  svg.addEventListener('focus', () => current && paint(current));
  svg.addEventListener('blur', () => current && paint(current));

  // keyboard: arrows move, Shift+arrow draws or erases the line to that neighbour, Alt+arrow crosses it
  svg.addEventListener('keydown', (event) => {
    if (!current || current.solved) return;
    const moves: Record<string, number> = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 };
    const stepBy = moves[event.key];
    if (stepBy === undefined) return;
    event.preventDefault();
    const to = focusCell + stepBy;
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (to < 0 || to >= size * size || (horizontal && Math.floor(to / size) !== Math.floor(focusCell / size))) return;
    if (event.shiftKey || event.altKey) {
      const geometry = boardGeometry(size);
      const edge = edgeBetween(geometry, focusCell, to);
      if (edge >= 0 && usable(edge)) {
        const currentMark = host.board().edges[edge] as number;
        const next = event.shiftKey ? (currentMark === LINE ? BLANK : LINE) : currentMark === CROSS ? BLANK : CROSS;
        const edges = host.board().edges.slice();
        edges[edge] = next;
        host.commit({ edges });
      }
    }
    focusCell = to;
    paint(current);
  });

  return {
    element: frame,
    aspect: () => 1,
    resize(width, height) {
      const side = Math.floor(Math.min(width, height));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
      frame.style.setProperty('--thick', '2px');
    },
    render(state) {
      current = state;
      const dots = host.setting(SETTING_DOTS, true);
      if (buildKey(state.puzzle, dots) !== builtFor) build(state.puzzle, dots);
      paint(state);
    },
  };
}
