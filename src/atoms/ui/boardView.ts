import type { BoardHost, BoardRender, BoardView } from '../../common/gameKit/gameDefinition';
import { createElement } from '../../common/ui/dom';
import { hapticTap } from '../../common/ui/haptics';
import { siteTheme } from '../../common/ui/theme';
import { cellCol, cellRow } from '../engine/geometry';
import { degreeOf } from '../engine/validate';
import { nextBridge } from '../gameDefinition';
import type { AtomsBoard, AtomsPuzzle } from '../engine/types';
import { DEFAULT_PALETTE, atomColours } from './palette';

export const SETTING_PALETTE = 'palette';
export const SETTING_DOTS = 'dots';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgNode(tag: string, attrs: Record<string, string | number> = {}, className?: string): SVGElement {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  if (className) element.setAttribute('class', className);
  return element;
}

/** Atoms board: numbered islands; tap a corridor (or drag atom→atom) to cycle 0/1/2 bridges. */
export function createAtomsBoardView(host: BoardHost<AtomsPuzzle, AtomsBoard>): BoardView<AtomsPuzzle, AtomsBoard> {
  const svg = svgNode('svg', { class: 'at-board', role: 'application', 'aria-label': 'Atoms board', tabindex: 0 }) as SVGSVGElement;
  const frame = createElement('div', { class: 'board-frame at-frame' });
  frame.append(svg);
  const layers = {
    grid: svgNode('g'),
    hit: svgNode('g'),
    bridges: svgNode('g'),
    atoms: svgNode('g'),
    over: svgNode('g'),
  };
  svg.append(layers.grid, layers.hit, layers.bridges, layers.atoms, layers.over);

  let builtFor = '';
  let size = 0;
  let current: BoardRender<AtomsPuzzle, AtomsBoard> | null = null;
  let focusCorridor = 0;
  let pointerAtom: number | null = null;
  let previousBridges: number[] = [];
  let previousFull = new Set<number>();

  const buildKey = (puzzle: AtomsPuzzle, dots: boolean): string =>
    `${puzzle.seed}|${puzzle.n}|${puzzle.atoms.map((a) => `${a.cell}:${a.need}`).join(',')}|${dots}`;

  const centre = (cell: number): [number, number] => [cellCol(cell, size) + 0.5, cellRow(cell, size) + 0.5];

  function build(puzzle: AtomsPuzzle, dots: boolean): void {
    size = puzzle.n;
    previousBridges = [];
    previousFull = new Set();
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    layers.grid.replaceChildren();
    layers.hit.replaceChildren();
    if (dots) {
      for (let cell = 0; cell < size * size; cell++) {
        if (puzzle.atoms.some((atom) => atom.cell === cell)) continue;
        const [x, y] = centre(cell);
        layers.grid.append(svgNode('circle', { cx: x, cy: y, r: 0.05 }, 'at-dot'));
      }
    }
    puzzle.corridors.forEach((corridor, index) => {
      const [ax, ay] = centre(puzzle.atoms[corridor.a]!.cell);
      const [bx, by] = centre(puzzle.atoms[corridor.b]!.cell);
      const hit = svgNode('line', { x1: ax, y1: ay, x2: bx, y2: by, 'data-c': index }, 'at-hit');
      hit.setAttribute('stroke-width', '0.45');
      hit.setAttribute('stroke', 'transparent');
      layers.hit.append(hit);
    });
    builtFor = buildKey(puzzle, dots);
  }

  function paint(render: BoardRender<AtomsPuzzle, AtomsBoard>): void {
    const { puzzle, board } = render;
    const colours = atomColours(host.setting(SETTING_PALETTE, DEFAULT_PALETTE), siteTheme.get());
    svg.style.setProperty('--at-atom', colours.atom);
    svg.style.setProperty('--at-atom-ink', colours.atomInk);
    svg.style.setProperty('--at-bridge', colours.bridge);
    svg.style.setProperty('--at-bridge-hi', colours.bridgeHi);
    svg.classList.toggle('solved', render.solved);

    const atomOffset = puzzle.atoms.length;
    const bad = new Set(render.conflicts);
    const wrong = new Set(render.wrong);
    const targets = new Set(render.hint?.targets ?? []);
    const related = new Set(render.hint?.related ?? []);
    const hintOn = !!render.hint;
    const flash = new Set(render.revealedCells);

    const nextFull = new Set<number>();
    layers.bridges.replaceChildren();
    puzzle.corridors.forEach((corridor, index) => {
      const value = board.bridges[index] as number;
      if (value <= 0) return;
      const [ax, ay] = centre(puzzle.atoms[corridor.a]!.cell);
      const [bx, by] = centre(puzzle.atoms[corridor.b]!.cell);
      const id = atomOffset + index;
      const prev = previousBridges[index] ?? 0;
      const classes = ['at-bridge'];
      if (prev < value) classes.push(prev === 0 ? 'at-bridge-draw' : 'at-bridge-grow');
      if (bad.has(id) || wrong.has(id)) classes.push('conflict');
      if (targets.has(id)) classes.push('target');
      else if (related.has(id)) classes.push('related');
      if (hintOn && !targets.has(id) && !related.has(id)) classes.push('dim');
      if (flash.has(id)) classes.push('reveal-flash');
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const addLine = (x1: number, y1: number, x2: number, y2: number): void => {
        const line = svgNode('line', { x1, y1, x2, y2 }, classes.join(' '));
        line.style.setProperty('--at-len', String(length));
        layers.bridges.append(line);
      };
      if (value === 1) {
        addLine(ax, ay, bx, by);
      } else {
        const dx = bx - ax;
        const dy = by - ay;
        const ox = (-dy / length) * 0.08;
        const oy = (dx / length) * 0.08;
        addLine(ax + ox, ay + oy, bx + ox, by + oy);
        addLine(ax - ox, ay - oy, bx - ox, by - oy);
      }
    });

    layers.atoms.replaceChildren();
    puzzle.atoms.forEach((atom, index) => {
      const [x, y] = centre(atom.cell);
      const degree = degreeOf(puzzle, board.bridges, index);
      const full = degree === atom.need;
      if (full) nextFull.add(index);
      const classes = ['at-atom'];
      if (full) classes.push('full');
      if (full && !previousFull.has(index)) classes.push('at-atom-pop');
      if (degree > atom.need) classes.push('over');
      if (bad.has(index)) classes.push('conflict');
      if (targets.has(index)) classes.push('target');
      else if (related.has(index)) classes.push('related');
      if (hintOn && !targets.has(index) && !related.has(index)) classes.push('dim');
      const group = svgNode('g', {}, classes.join(' '));
      if (full) group.append(svgNode('circle', { cx: x, cy: y, r: 0.4 }, 'at-atom-ring'));
      group.append(svgNode('circle', { cx: x, cy: y, r: 0.32, 'data-a': index }, 'at-atom-disk'));
      const label = svgNode('text', { x, y: y + 0.08, 'text-anchor': 'middle' }, 'at-atom-label');
      label.textContent = String(atom.need);
      group.append(label);
      layers.atoms.append(group);
    });
    previousBridges = board.bridges.slice();
    previousFull = nextFull;
  }

  function setBridge(corridor: number, value: number): void {
    const bridges = host.board().bridges.slice();
    if (bridges[corridor] === value) return;
    bridges[corridor] = value;
    host.commit({ bridges });
    hapticTap();
  }

  function cycleCorridor(corridor: number): void {
    setBridge(corridor, nextBridge(host.board().bridges[corridor] as number));
  }

  function corridorBetween(a: number, b: number): number {
    const puzzle = host.puzzle();
    return puzzle.corridors.findIndex(
      (corridor) => (corridor.a === a && corridor.b === b) || (corridor.a === b && corridor.b === a),
    );
  }

  function atomAtPoint(clientX: number, clientY: number): number {
    const puzzle = host.puzzle();
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * size;
    const y = ((clientY - rect.top) / rect.height) * size;
    let best = -1;
    let bestDist = 0.38;
    puzzle.atoms.forEach((atom, index) => {
      const [ax, ay] = centre(atom.cell);
      const dist = Math.hypot(ax - x, ay - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }

  function corridorAtPoint(clientX: number, clientY: number): number {
    const puzzle = host.puzzle();
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * size;
    const y = ((clientY - rect.top) / rect.height) * size;
    let best = -1;
    let bestDist = 0.22;
    puzzle.corridors.forEach((corridor, index) => {
      const [ax, ay] = centre(puzzle.atoms[corridor.a]!.cell);
      const [bx, by] = centre(puzzle.atoms[corridor.b]!.cell);
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((x - ax) * dx + (y - ay) * dy) / len2;
      t = Math.max(0.15, Math.min(0.85, t));
      const px = ax + t * dx;
      const py = ay + t * dy;
      const dist = Math.hypot(px - x, py - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    return best;
  }

  svg.addEventListener('pointerdown', (event) => {
    if (!current || current.solved || event.button > 0) return;
    event.preventDefault();
    const atom = atomAtPoint(event.clientX, event.clientY);
    if (atom >= 0) {
      pointerAtom = atom;
      try {
        svg.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      return;
    }
    const corridor = corridorAtPoint(event.clientX, event.clientY);
    if (corridor >= 0) {
      focusCorridor = corridor;
      cycleCorridor(corridor);
    }
  });

  svg.addEventListener('pointerup', (event) => {
    if (pointerAtom === null) return;
    const start = pointerAtom;
    pointerAtom = null;
    const end = atomAtPoint(event.clientX, event.clientY);
    if (end >= 0 && end !== start) {
      const corridor = corridorBetween(start, end);
      if (corridor >= 0) {
        focusCorridor = corridor;
        cycleCorridor(corridor);
        return;
      }
      host.notice('Those atoms do not share a clear path.');
      return;
    }
    // tap on atom alone: cycle first incomplete incident corridor
    const puzzle = host.puzzle();
    const board = host.board();
    const incidents = puzzle.corridors
      .map((corridor, index) => ({ corridor, index }))
      .filter(({ corridor }) => corridor.a === start || corridor.b === start);
    const open = incidents.find(({ index }) => board.bridges[index] !== puzzle.solution[index]) ?? incidents[0];
    if (open) {
      focusCorridor = open.index;
      cycleCorridor(open.index);
    }
  });

  svg.addEventListener('pointercancel', () => {
    pointerAtom = null;
  });

  return {
    element: frame,
    aspect: () => 1,
    resize(width, height) {
      const side = Math.floor(Math.min(width, height));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
    },
    render(state) {
      current = state;
      const dots = host.setting(SETTING_DOTS, true);
      if (buildKey(state.puzzle, dots) !== builtFor) build(state.puzzle, dots);
      paint(state);
      void focusCorridor;
    },
  };
}
