import type { BoardHost, BoardRender, BoardView } from '../../../kit/def';
import { siteTheme } from '../../../shared/theme';
import { h } from '../../../shared/ui/dom';
import { hapticTap } from '../../../shared/ui/haptics';
import { edgeBetween, geometry } from '../engine/geometry';
import { initialState, UNKNOWN } from '../engine/rules';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from '../engine/types';
import { nextMark, withAssist } from '../game';
import { DEFAULT_PALETTE, riverColours } from './palette';

export const SETTING_PALETTE = 'palette';
export const SETTING_DOTS = 'dots';

const NS = 'http://www.w3.org/2000/svg';

function node(tag: string, attrs: Record<string, string | number> = {}, className?: string): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (className) el.setAttribute('class', className);
  return el as SVGElement;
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
  stack: { edge: number; prev: number }[];
}

/** The board of a Loopy River puzzle: draw the loop with a finger; tap beside a cell to cross an edge. */
export function createLoopyBoardView(host: BoardHost<LoopyPuzzle, LoopyBoard>): BoardView<LoopyPuzzle, LoopyBoard> {
  const svg = node('svg', { class: 'lp-board', role: 'application', 'aria-label': 'Loopy River board', tabindex: 0 }) as SVGSVGElement;
  const frame = h('div', { class: 'board-frame lp-frame' });
  frame.append(svg);
  const layers = {
    cells: node('g'),
    lines: node('g'),
    marks: node('g'),
    over: node('g'),
  };
  svg.append(layers.cells, layers.lines, layers.marks, layers.over);

  let builtFor = '';
  let n = 0;
  let current: BoardRender<LoopyPuzzle, LoopyBoard> | null = null;
  let okEdges: ArrayLike<number> = [];
  let focusCell = 0;
  let stroke: Stroke | null = null;

  const keyOf = (p: LoopyPuzzle, dots: boolean): string => `${p.seed}|${p.n}|${p.blocked.join('')}|${p.walls.join('')}|${dots}`;
  const centre = (i: number): [number, number] => [(i % n) + 0.5, Math.floor(i / n) + 0.5];

  function build(p: LoopyPuzzle, dots: boolean): void {
    n = p.n;
    const g = geometry(n);
    okEdges = initialState(p).val;
    svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
    layers.cells.replaceChildren();
    for (let i = 0; i < g.cells; i++) {
      const r = Math.floor(i / n);
      const c = i % n;
      const blocked = p.blocked[i] === 1;
      const rect = node('rect', { x: c, y: r, width: 1, height: 1, 'data-i': i }, blocked ? 'lp-block' : 'lp-cell');
      layers.cells.append(rect);
      if (blocked) {
        // a small cross-hatch so a blocked cell reads as "not part of the river"
        layers.cells.append(node('path', { d: `M${c + 0.3} ${r + 0.3}L${c + 0.7} ${r + 0.7}M${c + 0.7} ${r + 0.3}L${c + 0.3} ${r + 0.7}` }, 'lp-block-mark'));
      } else if (dots) {
        layers.cells.append(node('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.06 }, 'lp-dot'));
      }
    }
    for (let e = 0; e < g.edges; e++) {
      if (p.walls[e] !== 1) continue;
      const a = g.a[e] as number;
      const horizontalEdge = e < n * (n - 1);
      const r = Math.floor(a / n);
      const c = a % n;
      const d = horizontalEdge ? `M${c + 1} ${r + 0.04}L${c + 1} ${r + 0.96}` : `M${c + 0.04} ${r + 1}L${c + 0.96} ${r + 1}`;
      layers.cells.append(node('path', { d }, 'lp-wall'));
    }
    builtFor = keyOf(p, dots);
  }

  function paint(r: BoardRender<LoopyPuzzle, LoopyBoard>): void {
    const { puzzle: p, board: b } = r;
    const g = geometry(n);
    const colours = riverColours(host.setting(SETTING_PALETTE, DEFAULT_PALETTE), siteTheme.get());
    svg.style.setProperty('--lp-river', colours.river);
    svg.style.setProperty('--lp-river-hi', colours.riverHi);
    svg.style.setProperty('--lp-wall', colours.wall);
    svg.classList.toggle('solved', r.solved);
    const base = n * n;

    // the loop and the crosses
    layers.lines.replaceChildren();
    layers.marks.replaceChildren();
    let d = '';
    for (let e = 0; e < g.edges; e++) {
      const v = b.edges[e] as number;
      const [ax, ay] = centre(g.a[e] as number);
      const [bx, by] = centre(g.b[e] as number);
      if (v === LINE) d += `M${ax} ${ay}L${bx} ${by}`;
      else if (v === CROSS) {
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const s = 0.1;
        layers.marks.append(node('path', { d: `M${mx - s} ${my - s}L${mx + s} ${my + s}M${mx + s} ${my - s}L${mx - s} ${my + s}` }, 'lp-cross'));
      }
    }
    if (d) {
      layers.lines.append(node('path', { d }, 'lp-river'), node('path', { d }, 'lp-river-hi'));
    }

    // hints, conflicts and reveals sit on top
    layers.over.replaceChildren();
    const hint = r.hint;
    const focusCells = new Set<number>();
    const edgeTargets: number[] = [];
    const cellTargets: number[] = [];
    if (hint) {
      for (const t of hint.targets) {
        if (t >= base) {
          edgeTargets.push(t - base);
          focusCells.add(g.a[t - base] as number);
          focusCells.add(g.b[t - base] as number);
        } else {
          cellTargets.push(t);
          focusCells.add(t);
        }
      }
      for (const t of hint.related) focusCells.add(t >= base ? (g.a[t - base] as number) : t);
      for (let i = 0; i < g.cells; i++) {
        if (focusCells.has(i) || p.blocked[i] === 1) continue;
        layers.over.append(node('rect', { x: i % n, y: Math.floor(i / n), width: 1, height: 1 }, 'lp-dim'));
      }
    }
    const ring = (i: number, kind: string): void => {
      const [cx, cy] = centre(i);
      layers.over.append(node('circle', { cx, cy, r: 0.36 }, `lp-ring ${kind}`));
    };
    const drawEdge = (e: number, kind: string): void => {
      const [ax, ay] = centre(g.a[e] as number);
      const [bx, by] = centre(g.b[e] as number);
      layers.over.append(node('path', { d: `M${ax} ${ay}L${bx} ${by}` }, kind));
    };
    for (const e of edgeTargets) drawEdge(e, 'lp-target');
    for (const i of cellTargets) ring(i, 'target');
    if (hint) for (const t of hint.related) if (t < base && !cellTargets.includes(t)) ring(t, 'related');
    for (const i of r.conflicts) if (i < base) ring(i, 'conflict');
    for (const w of r.wrong) if (w >= base) drawEdge(w - base, 'lp-wrong');
    for (const f of r.flash) if (f >= base) drawEdge(f - base, 'lp-flash');
    if (!r.solved && document.activeElement === svg) {
      const [cx, cy] = centre(focusCell);
      layers.over.append(node('rect', { x: cx - 0.45, y: cy - 0.45, width: 0.9, height: 0.9, rx: 0.12 }, 'lp-focus'));
    }
  }

  /* ---------------------------------------------------------- touching it */

  const toBoard = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = svg.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * n, y: ((clientY - rect.top) / rect.height) * n };
  };
  const cellOf = (x: number, y: number): number => {
    const c = Math.floor(x);
    const r = Math.floor(y);
    return c < 0 || r < 0 || c >= n || r >= n ? -1 : r * n + c;
  };

  const usable = (e: number): boolean => e >= 0 && okEdges[e] === UNKNOWN;

  function setEdge(e: number, value: number): void {
    const b = host.board();
    if (b.edges[e] === value) return;
    const edges = b.edges.slice();
    edges[e] = value;
    host.setBoard({ edges });
    hapticTap();
  }

  /** The finger went from one cell into another. */
  function step(from: number, to: number): void {
    if (!stroke) return;
    const g = geometry(n);
    const e = edgeBetween(g, from, to);
    if (e < 0 || !usable(e)) return;
    const top = stroke.stack[stroke.stack.length - 1];
    if (top && top.edge === e) {
      // back over the edge just drawn: undo it
      setEdge(e, top.prev);
      stroke.stack.pop();
      return;
    }
    const cur = host.board().edges[e] as number;
    if (stroke.mode === null) stroke.mode = cur === LINE ? 'erase' : 'draw';
    if (stroke.mode === 'draw' && cur !== LINE) {
      stroke.stack.push({ edge: e, prev: cur });
      setEdge(e, LINE);
    } else if (stroke.mode === 'erase' && cur === LINE) {
      stroke.stack.push({ edge: e, prev: cur });
      setEdge(e, BLANK);
    }
  }

  /** Follow the finger to a new point, visiting every cell on the way. */
  function follow(x: number, y: number): void {
    if (!stroke) return;
    const dx = x - stroke.x;
    const dy = y - stroke.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.2));
    for (let k = 1; k <= steps; k++) {
      const px = stroke.x + (dx * k) / steps;
      const py = stroke.y + (dy * k) / steps;
      const cell = cellOf(px, py);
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
  function tap(cell: number, fx: number, fy: number): void {
    const dx = fx - 0.5;
    const dy = fy - 0.5;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.16) return;
    const g = geometry(n);
    const to = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? cell + 1 : cell - 1) : dy > 0 ? cell + n : cell - n;
    if (to < 0 || to >= g.cells) return;
    if (Math.abs(dx) > Math.abs(dy) && Math.floor(to / n) !== Math.floor(cell / n)) return;
    const e = edgeBetween(g, cell, to);
    if (e < 0 || !usable(e)) {
      host.notice('A wall or a blocked cell is there: the river cannot pass.');
      return;
    }
    const cur = host.board().edges[e] as number;
    setEdge(e, cur === LINE ? BLANK : nextMark(cur));
  }

  function endStroke(): void {
    if (!stroke) return;
    const s = stroke;
    stroke = null;
    if (!s.moved && s.start >= 0) tap(s.start, s.downX - Math.floor(s.downX), s.downY - Math.floor(s.downY));
    if (host.setting('assist', false)) host.setBoard(withAssist(host.puzzle(), host.board()));
    host.endStroke();
  }

  svg.addEventListener('pointerdown', (e) => {
    if (!current || current.solved || e.button > 0) return;
    const { x, y } = toBoard(e.clientX, e.clientY);
    const cell = cellOf(x, y);
    if (cell < 0) return;
    e.preventDefault();
    focusCell = cell;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      /* not all environments support capture */
    }
    host.beginStroke();
    stroke = { cell, x, y, start: cell, downX: x, downY: y, moved: false, mode: null, stack: [] };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!stroke) return;
    const { x, y } = toBoard(e.clientX, e.clientY);
    follow(x, y);
  });
  const finish = (): void => endStroke();
  svg.addEventListener('pointerup', finish);
  svg.addEventListener('pointercancel', finish);
  svg.addEventListener('lostpointercapture', finish);
  svg.addEventListener('focus', () => current && paint(current));
  svg.addEventListener('blur', () => current && paint(current));

  // keyboard: arrows move, Shift+arrow draws or erases the line to that neighbour, Alt+arrow crosses it
  svg.addEventListener('keydown', (e) => {
    if (!current || current.solved) return;
    const moves: Record<string, number> = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 };
    const stepBy = moves[e.key];
    if (stepBy === undefined) return;
    e.preventDefault();
    const to = focusCell + stepBy;
    const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    if (to < 0 || to >= n * n || (horizontal && Math.floor(to / n) !== Math.floor(focusCell / n))) return;
    if (e.shiftKey || e.altKey) {
      const g = geometry(n);
      const edge = edgeBetween(g, focusCell, to);
      if (edge >= 0 && usable(edge)) {
        const cur = host.board().edges[edge] as number;
        const next = e.shiftKey ? (cur === LINE ? BLANK : LINE) : cur === CROSS ? BLANK : CROSS;
        const edges = host.board().edges.slice();
        edges[edge] = next;
        host.commit({ edges });
      }
    }
    focusCell = to;
    paint(current);
  });

  return {
    el: frame,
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
      if (keyOf(state.puzzle, dots) !== builtFor) build(state.puzzle, dots);
      paint(state);
    },
  };
}
