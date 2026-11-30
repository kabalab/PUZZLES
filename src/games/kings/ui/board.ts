import { colOf, rowOf } from '../engine/board';
import { isMarkValue, KING, type GameState } from '../state/game';
import type { KingGlyph } from '../state/types';
import type { GameView } from '../state/store';
import { LOCK_SVG, MARK_SVG, pieceMarkup } from '../theme/glyphs';
import { regionName } from '../theme/palette';
import { h } from '../../../shared/ui/dom';

/** What the board reports to the app. The rules for what a touch means live in state/gesture.ts. */
export interface BoardInput {
  /** A finger went down on a cell, at `now` ms (the pointer event's timestamp). */
  down(cell: number, now: number): void;
  /** The finger moved onto another cell; called for every cell it crosses, in order. */
  drag(cell: number): void;
  /** The finger lifted. */
  up(): void;
  /** The system interrupted the touch. */
  cancel(): void;
  /** Keyboard and assistive technology: advance a cell through empty, X, king. */
  cycle(cell: number): void;
}

/**
 * Renders the puzzle grid and turns touches into cell events. Cells are created once per
 * puzzle; each update touches only the cells whose look actually changed, which keeps taps
 * instant and keeps one-off animations (the crown "pop") from replaying when only a highlight
 * changes.
 */
export class BoardView {
  readonly frame: HTMLElement;
  private readonly board: HTMLElement;
  private cells: HTMLElement[] = [];
  private classSig: string[] = [];
  private contentSig: string[] = [];
  private layoutKey = '';
  private lastTick = -1;
  private flashed: HTMLElement[] = [];
  private n = 0;

  /** The finger being followed (a second finger is ignored), and where it was last seen. */
  private pointer: number | null = null;
  private last: { x: number; y: number } | null = null;
  private rect: DOMRect | null = null;
  /** The click the browser sends after a touch was already handled as a touch. */
  private ignoreClicksUntil = 0;
  /** Where the last touch lifted, and until when the click that follows it is to be swallowed. */
  private ghost: { x: number; y: number; until: number } | null = null;
  private readonly onViewportChange = (): void => {
    this.rect = null;
    this.abort();
  };

  constructor(private readonly input: BoardInput) {
    this.board = h('div', { class: 'board', role: 'group', 'aria-label': 'Puzzle board' });
    this.frame = h('div', { class: 'board-frame' }, this.board);
    // When a finger lifts, the browser sends a click to whatever is under it *at that moment*.
    // If the touch has just put down the last king, that is the completion card, and the click
    // would press one of its buttons (start the next level, or leave) when nobody asked. So the
    // one click that follows a lift on the board, at the same spot, is swallowed, wherever it
    // would have landed.
    document.addEventListener(
      'click',
      (event) => {
        const ghost = this.ghost;
        if (!ghost) return;
        if (performance.now() > ghost.until) {
          this.ghost = null;
          return;
        }
        if (Math.hypot(event.clientX - ghost.x, event.clientY - ghost.y) > 24) return;
        this.ghost = null;
        event.stopPropagation();
        event.preventDefault();
      },
      true,
    );
    this.board.addEventListener('pointerdown', (event) => this.onDown(event));
    // The rest of a touch is heard on the whole document, not on the board: if something appears
    // over the finger while it is down (the completion card, when this touch puts down the last
    // king) the lift is delivered to that instead, and the board must still see it end.
    document.addEventListener('pointermove', (event) => this.onMove(event), true);
    document.addEventListener('pointerup', (event) => this.onEnd(event, false), true);
    document.addEventListener('pointercancel', (event) => this.onEnd(event, true), true);
    // a touch cannot outlive the app being put away
    window.addEventListener('blur', () => this.abort());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.abort();
    });
    // iOS PWA: visual viewport shifts (safe area / chrome) can desync coordinate math mid-gesture
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', this.onViewportChange);
      vv.addEventListener('scroll', this.onViewportChange);
    }
    // A click that follows a touch has been handled already. A click with no touch before it
    // comes from assistive technology (VoiceOver's double tap), which cannot do a quick double
    // tap or a drag, so it cycles the cell instead.
    this.board.addEventListener('click', (event) => {
      if (performance.now() < this.ignoreClicksUntil) return;
      const cell = (event.target as HTMLElement).closest<HTMLElement>('.cell');
      if (cell) this.input.cycle(Number(cell.dataset.i));
    });
    this.board.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const cell = (event.target as HTMLElement).closest<HTMLElement>('.cell');
      if (!cell) return;
      event.preventDefault();
      this.input.cycle(Number(cell.dataset.i));
    });
  }

  /** Prefer the painted cell under the finger (avoids iOS PWA rect drift); fall back to grid math. */
  private cellAt(x: number, y: number): number {
    if (this.n === 0) return -1;
    const stack = typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(x, y) : [];
    for (const node of stack) {
      if (!(node instanceof Element)) continue;
      const cell = node.closest?.('.cell') as HTMLElement | null;
      if (cell && cell.dataset.i != null && this.board.contains(cell)) {
        const i = Number(cell.dataset.i);
        if (Number.isInteger(i) && i >= 0 && i < this.n * this.n) return i;
      }
    }
    const r = this.rect ?? this.board.getBoundingClientRect();
    this.rect = r;
    if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return -1;
    const col = Math.min(this.n - 1, Math.floor(((x - r.left) / r.width) * this.n));
    const row = Math.min(this.n - 1, Math.floor(((y - r.top) / r.height) * this.n));
    return row * this.n + col;
  }

  /** Stop following a finger that can no longer report its lift (the app lost focus, say). */
  private abort(): void {
    if (this.pointer === null) return;
    this.pointer = null;
    this.last = null;
    this.input.cancel();
  }

  private onDown(event: PointerEvent): void {
    if (this.pointer !== null) {
      // A finger already down is a second finger: ignore it. The same finger going down again
      // means its lift was lost, so start over rather than stay deaf to the board.
      if (event.pointerId !== this.pointer) return;
      this.abort();
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.rect = this.board.getBoundingClientRect();
    const cell = this.cellAt(event.clientX, event.clientY);
    if (cell < 0) return;
    if (cell < 0) return;
    this.pointer = event.pointerId;
    this.last = { x: event.clientX, y: event.clientY };
    this.ghost = null;
    this.ignoreClicksUntil = Number.POSITIVE_INFINITY;
    try {
      // keep receiving the finger's moves even when it slides off the board
      this.board.setPointerCapture(event.pointerId);
    } catch {
      /* a pointer that cannot be captured (a synthetic one) is still followed */
    }
    event.preventDefault();
    this.input.down(cell, event.timeStamp);
  }

  private onMove(event: PointerEvent): void {
    if (event.pointerId !== this.pointer) return;
    // a fast finger can move several cells between two events: use every sample the browser kept
    const samples = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    for (const sample of samples.length > 0 ? samples : [event]) this.walkTo(sample.clientX, sample.clientY);
  }

  /** Report every cell on the straight line from where the finger was to where it is. */
  private walkTo(x: number, y: number): void {
    const from = this.last;
    if (!from) return;
    const r = this.rect ?? this.board.getBoundingClientRect();
    this.rect = r;
    const cellPx = Math.min(r.width, r.height) / Math.max(1, this.n);
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (cellPx / 3)));
    for (let i = 1; i <= steps; i++) {
      const cell = this.cellAt(from.x + ((x - from.x) * i) / steps, from.y + ((y - from.y) * i) / steps);
      if (cell >= 0) this.input.drag(cell);
    }
    this.last = { x, y };
  }

  private onEnd(event: PointerEvent, cancelled: boolean): void {
    if (event.pointerId !== this.pointer) return;
    this.pointer = null;
    this.last = null;
    this.ignoreClicksUntil = performance.now() + 500; // the click that follows a lift
    if (!cancelled) this.ghost = { x: event.clientX, y: event.clientY, until: performance.now() + 500 };
    try {
      this.board.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
    if (cancelled) this.input.cancel();
    else this.input.up();
  }

  /** Square size in CSS pixels. */
  resize(size: number): void {
    const px = Math.max(0, Math.floor(size));
    this.frame.style.width = `${px}px`;
    this.frame.style.height = `${px}px`;
    const cell = this.n > 0 ? px / this.n : 40;
    this.frame.style.setProperty('--thick', `${Math.max(2, Math.round(cell / 13))}px`);
  }

  /** (Re)build the cells when the puzzle or its colours change. */
  private layout(g: GameState): void {
    const { n, regions } = g.puzzle;
    const key = `${n}|${regions.join('')}|${g.palette.join(',')}`;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.n = n;
    this.board.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    this.board.style.gridTemplateRows = `repeat(${n}, 1fr)`;
    this.board.replaceChildren();
    this.cells = [];
    this.classSig = [];
    this.contentSig = [];
    this.flashed = [];
    const thick = 'var(--thick) solid var(--region-border)';
    // Internal region edges are painted from both cells at half width so corners stay closed
    // without a double-thick shared line.
    const half = 'calc(var(--thick) / 2) solid var(--region-border)';
    const thin = '1px solid var(--cell-line)';
    const none = '0 solid transparent';
    for (let i = 0; i < n * n; i++) {
      const r = rowOf(n, i);
      const c = colOf(n, i);
      const region = regions[i] as number;
      const top = r === 0 ? thick : regions[i - n] !== region ? half : thin;
      const left = c === 0 ? thick : regions[i - 1] !== region ? half : thin;
      const right = c === n - 1 ? thick : regions[i + 1] !== region ? half : none;
      const bottom = r === n - 1 ? thick : regions[i + n] !== region ? half : none;
      const el = h('div', {
        class: 'cell',
        role: 'button',
        tabindex: '0',
        'data-i': i,
        style: {
          backgroundColor: `var(--r${g.palette[region]})`,
          borderTop: top,
          borderLeft: left,
          borderRight: right,
          borderBottom: bottom,
        },
      });
      el.style.setProperty('--row', String(r));
      this.cells.push(el);
      this.board.append(el);
    }
    this.resize(this.frame.clientWidth);
  }

  render(g: GameState, view: GameView, conflicts: ReadonlySet<number>, glyph: KingGlyph = 'king'): void {
    this.layout(g);
    const { n, regions } = g.puzzle;
    const sel = view.selected;
    const selRow = sel === null ? -1 : rowOf(n, sel);
    const selCol = sel === null ? -1 : colOf(n, sel);
    const selRegion = sel === null ? -1 : (regions[sel] as number);
    const hint = view.hint;
    const targets = new Set(hint?.targets ?? []);
    const related = new Set(hint?.related ?? []);
    const targetClass = hint && hint.kind === 'elimination' ? 'target' : 'conflict';

    this.board.classList.toggle('solved', g.solved);
    this.board.classList.toggle('has-hint', !!hint);

    for (let i = 0; i < n * n; i++) {
      const el = this.cells[i] as HTMLElement;
      const state = g.cells[i] as number;
      const locked = g.revealed.has(i);
      let cls = 'cell';
      if (sel === i) cls += ' selected';
      else if (sel !== null && !hint && (rowOf(n, i) === selRow || colOf(n, i) === selCol || regions[i] === selRegion)) cls += ' peer';
      if (locked) cls += ' locked';
      if (hint) {
        // while a hint is showing, fade everything except what the hint is about
        if (related.has(i) && !targets.has(i)) cls += ' related';
        else if (!targets.has(i)) cls += ' dim';
      }
      if (targets.has(i)) cls += ` ${targetClass}`;
      if (conflicts.has(i)) cls += ' conflict';
      if (this.classSig[i] !== cls) {
        el.className = cls;
        this.classSig[i] = cls;
      }
      const content = `${state}${locked ? 'L' : ''}|${glyph}`;
      if (this.contentSig[i] !== content) {
        this.contentSig[i] = content;
        el.innerHTML =
          state === KING
            ? pieceMarkup(glyph) + (locked ? `<span class="lock-badge">${LOCK_SVG}</span>` : '')
            : isMarkValue(state)
              ? MARK_SVG
              : '';
        const what = state === KING ? (locked ? 'king, revealed and locked' : 'king') : isMarkValue(state) ? 'marked' : 'empty';
        el.setAttribute(
          'aria-label',
          `Row ${rowOf(n, i) + 1}, column ${colOf(n, i) + 1}, ${regionName(g.palette[regions[i] as number] as number)} region, ${what}`,
        );
      }
    }

    // one-off animations replay on every user action, not on every re-render
    if (view.tick !== this.lastTick) {
      this.lastTick = view.tick;
      for (const el of this.flashed) el.classList.remove('shake', 'reveal-flash');
      this.flashed = [];
      const flash = (cell: number | null, klass: string): void => {
        if (cell === null) return;
        const el = this.cells[cell];
        if (!el) return;
        void el.offsetWidth; // restart the animation
        el.classList.add(klass);
        this.flashed.push(el);
      };
      flash(view.lockedFlash, 'shake');
      flash(view.revealedFlash, 'reveal-flash');
    }
  }
}
