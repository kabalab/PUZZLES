/**
 * The Ribbon screen: an endless column of linked boards. Only the boards near the viewport
 * exist in the page (a ribbon can run to thousands), the rest are empty space of the right height.
 */
import { DIFFICULTY_OPTIONS } from '../../../kit/ui/home';
import type { KitContext, KitScreen } from '../../../kit/ui/types';
import type { BoardHost, BoardView, Difficulty } from '../../../kit/def';
import { formatTime } from '../../../shared/timer';
import { segmented } from '../../../shared/ui/components';
import { capitalize, h } from '../../../shared/ui/dom';
import { ICONS } from '../../../shared/ui/icons';
import { RIBBON_SIZE, type InkBoard, type InkPuzzle } from '../engine/types';
import { portRow } from '../engine/ribbon';
import { createInkBoardView } from '../ui/boardView';
import type { InkKind, RibbonController } from './controller';

const HEAD = 30;
const LINK = 24;
const MAX_SIDE = 440;
const MIN_SIDE = 200;

type Ctx = KitContext<InkPuzzle, InkBoard>;

interface Slot {
  index: number;
  el: HTMLElement;
  clock: HTMLElement;
  holder: HTMLElement;
  view: BoardView<InkPuzzle, InkBoard>;
  puzzle: InkPuzzle | null;
  loading: boolean;
  sig: string;
}

export function createRibbonScreen(ctx: Ctx, controller: RibbonController): KitScreen {
  const { store } = ctx;
  let playing = false;
  let side = 340;
  const slots = new Map<number, Slot>();
  let raf = 0;
  let toastSig = '';
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let toastHide: ReturnType<typeof setTimeout> | undefined;
  let hintSig = '';
  let hintHide: ReturnType<typeof setTimeout> | undefined;

  const kind = (): InkKind => (store.variant === 'two' ? 'two' : 'one');
  const slotH = (): number => HEAD + side + LINK;

  /* ----------------------------------------------------------- the setup panel */

  let chosenDifficulty: Difficulty = store.difficulty;
  const inkPicker = segmented<string>('Ink', [{ value: 'one', label: 'One ink' }, { value: 'two', label: 'Two inks' }], store.variant, (to) => store.setVariant(to));
  const diffPicker = segmented<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, chosenDifficulty, (to) => {
    chosenDifficulty = to;
  });
  const setupInfo = h('p', { class: 'setup-info' });
  const continueButton = h('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Continue ribbon' }, 'Continue');
  const startButton = h('button', { type: 'button', class: 'btn-quiet', 'aria-label': 'Start a new ribbon' }, 'New ribbon');

  continueButton.addEventListener('click', () => {
    playing = true;
    ctx.store.emit();
    requestAnimationFrame(scrollToActive);
  });
  startButton.addEventListener('click', async () => {
    if (controller.has(kind()) && controller.solvedCount(kind()) > 0) {
      const ok = await ctx.confirm({
        title: 'Start a new ribbon?',
        body: 'Your current ribbon of this ink will be replaced. The drawings you have collected stay in your gallery.',
        confirmLabel: 'New ribbon',
        danger: true,
      });
      if (!ok) return;
    }
    clearSlots();
    controller.start(kind(), chosenDifficulty);
    playing = true;
    store.emit();
    requestAnimationFrame(scrollToActive);
  });

  const setup = h(
    'main',
    { class: 'ribbon-setup' },
    h('div', { class: 'logo' }, h('div', { class: 'logo-tile', html: ICONS.ribbon }), h('h1', null, 'RIBBON'), h('p', null, 'An endless chain of linked boards. The ink flows from one board into the next.')),
    inkPicker.el,
    diffPicker.el,
    setupInfo,
    h('div', { class: 'stack' }, continueButton, startButton),
  );

  /* ------------------------------------------------------------- the play view */

  const titleEl = h('div', { class: 'level' }, 'Ribbon');
  const subEl = h('div', { class: 'sub' }, '');
  const column = h('div', { class: 'ribbon-column' });
  const scroll = h('div', { class: 'ribbon-scroll', tabindex: '-1' }, column);
  const loadingEl = h('div', { class: 'ribbon-loading', hidden: true }, h('span', { class: 'spinner' }), h('span', null, 'Making the next board\u2026'));
  const failedEl = h('div', { class: 'ribbon-failed', hidden: true }, h('p', null, 'Could not make the next board.'), h('button', { type: 'button', class: 'btn-quiet', onClick: () => void controller.open(kind()) }, 'Try again'));

  const actionButton = (cls: string, label: string, icon: string, onClick: () => void): HTMLButtonElement =>
    h('button', { type: 'button', class: `action ${cls}`, 'aria-label': label, onClick }, h('span', { html: icon }), h('span', null, label));
  const undoButton = actionButton('undo', 'Undo', ICONS.undo, () => controller.undo(kind()));
  const redoButton = actionButton('redo', 'Redo', ICONS.redo, () => controller.redo(kind()));
  const hintButton = actionButton('hint', 'Hint', ICONS.hint, () => controller.hint(kind()));
  const revealButton = actionButton('reveal', 'Reveal', ICONS.reveal, () => controller.reveal(kind()));
  const restartButton = actionButton('restart', 'Restart', ICONS.restart, async () => {
    const s = controller.active(kind());
    if (s?.hasProgress) {
      const ok = await ctx.confirm({
        title: 'Restart this board?',
        body: 'The board will be cleared. If you have used a hint on it, that still counts.',
        confirmLabel: 'Restart',
        danger: true,
      });
      if (!ok) return;
    }
    controller.restart(kind());
  });

  const hintCard = h('div', { class: 'hint-card', role: 'status', 'aria-live': 'polite', hidden: true });
  hintCard.addEventListener('click', () => controller.dismissHint(kind()));
  const toast = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

  const play = h(
    'div',
    { class: 'play-area ribbon-play' },
    scroll,
    loadingEl,
    failedEl,
    h('nav', { class: 'actions', 'aria-label': 'Actions' }, undoButton, redoButton, hintButton, revealButton, restartButton),
  );

  const el = h(
    'section',
    { class: 'game ribbon', 'aria-label': 'Ribbon' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Back to home', html: ICONS.back, onClick: () => ctx.navigate('home') }),
      h('div', { class: 'title' }, titleEl, subEl),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Ribbon options', html: ICONS.menu, onClick: () => {
        controller.pause();
        playing = false;
        store.emit();
      } }),
    ),
    setup,
    play,
    hintCard,
    toast,
  );

  /* --------------------------------------------------------------- the boards */

  function clearSlots(): void {
    for (const slot of slots.values()) slot.el.remove();
    slots.clear();
  }

  function slotHost(slot: Slot): BoardHost<InkPuzzle, InkBoard> {
    const k = (): InkKind => kind();
    const live = (): boolean => controller.save(k())?.current === slot.index && !!controller.active(k());
    const real = (): BoardHost<InkPuzzle, InkBoard> => controller.host(k());
    const frozen = (): InkBoard => ({ cells: controller.boardCells(k(), slot.index) ?? [] });
    return {
      puzzle: () => slot.puzzle as InkPuzzle,
      board: () => (live() ? real().board() : frozen()),
      commit: (b) => live() && real().commit(b),
      beginStroke: () => live() && real().beginStroke(),
      setBoard: (b) => live() && real().setBoard(b),
      endStroke: () => live() && real().endStroke(),
      setting: (key, fallback) => real().setting(key, fallback),
      notice: (text) => store.notify(text),
    };
  }

  function makeSlot(index: number): Slot {
    const clock = h('span', { class: 'slot-time' });
    const holder = h('div', { class: 'slot-board' });
    const el = h(
      'div',
      { class: 'ribbon-slot', 'data-index': index },
      h('div', { class: 'slot-head' }, h('span', { class: 'slot-name' }, `Board ${index + 1}`), clock),
      holder,
    );
    const slot = { index, el, clock, holder, puzzle: null, loading: false, sig: '' } as unknown as Slot;
    slot.view = createInkBoardView(slotHost(slot));
    holder.append(slot.view.el);
    column.append(el);
    return slot;
  }

  function linkEl(index: number, puzzle: InkPuzzle): HTMLElement {
    const r = controller.save(kind());
    const row = r ? portRow(r.seed, index, puzzle.inks, RIBBON_SIZE) : [];
    const link = h('div', { class: 'slot-link', 'aria-hidden': 'true' });
    row.forEach((v, c) => {
      if (v === 0) return;
      const bar = h('span', { class: v === 2 ? 'bar ink-b' : 'bar ink-a' });
      bar.style.left = `${(c / RIBBON_SIZE) * 100}%`;
      bar.style.width = `${100 / RIBBON_SIZE}%`;
      link.append(bar);
    });
    return link;
  }

  function layoutSlot(slot: Slot): void {
    slot.el.style.top = `${slot.index * slotH()}px`;
    slot.el.style.height = `${slotH()}px`;
    slot.holder.style.height = `${side}px`;
    slot.view.resize(side, side);
  }

  function renderSlot(slot: Slot): void {
    const k = kind();
    const r = controller.save(k);
    if (!r || !slot.puzzle) return;
    const live = r.current === slot.index;
    const session = live ? controller.active(k) : null;
    if (live && !session) {
      slot.view.el.hidden = true;
      return;
    }
    slot.view.el.hidden = false;
    const cells = live ? (session as NonNullable<typeof session>).board.cells : controller.boardCells(k, slot.index);
    if (!cells) return;
    if (!live) {
      // a finished board only changes if the look changes
      const sig = `${side}|${store.setting('palette', '')}|${store.setting('flow', true)}|${document.documentElement.dataset.theme ?? ''}|${store.settings.warnWrong}`;
      if (sig === slot.sig) return;
      slot.sig = sig;
    }
    const wrong = live && store.settings.warnWrong ? (session as NonNullable<typeof session>).wrong() : [];
    slot.view.render({
      puzzle: slot.puzzle,
      board: { cells },
      hint: live ? (session as NonNullable<typeof session>).hint : null,
      conflicts: live ? (session as NonNullable<typeof session>).conflicts() : [],
      wrong,
      solved: !live || (session as NonNullable<typeof session>).solved,
      flash: live ? (session as NonNullable<typeof session>).flash : [],
    });
  }

  function slotClock(slot: Slot): void {
    const k = kind();
    const r = controller.save(k);
    if (!r) return;
    if (slot.index === r.current) {
      const s = controller.active(k);
      slot.clock.textContent = s ? formatTime(s.clock.elapsed()) : '';
      slot.clock.className = 'slot-time';
    } else {
      const saved = r.boards[String(slot.index)];
      slot.clock.textContent = saved ? `\u2713 ${formatTime(saved.elapsedMs)}${saved.usedHelp ? '' : ' \u00b7 no hints'}` : '';
      slot.clock.className = 'slot-time done';
    }
  }

  function syncSlots(): void {
    const k = kind();
    const r = controller.save(k);
    if (!r || !playing) return;
    const height = scroll.clientHeight || 600;
    const top = scroll.scrollTop;
    const per = slotH();
    const first = Math.max(0, Math.floor((top - height) / per));
    const last = Math.min(r.current, Math.ceil((top + height * 2) / per));
    for (const [index, slot] of slots) {
      if (index < first || index > last) {
        slot.el.remove();
        slots.delete(index);
      }
    }
    for (let i = first; i <= last; i++) {
      let slot = slots.get(i);
      if (!slot) {
        slot = makeSlot(i);
        slots.set(i, slot);
        layoutSlot(slot);
      }
      if (!slot.puzzle && !slot.loading) {
        slot.loading = true;
        const owner = slot;
        void controller.puzzle(k, i).then(
          (p) => {
            owner.loading = false;
            owner.puzzle = p;
            if (slots.get(owner.index) !== owner) return;
            owner.el.append(linkEl(owner.index, p));
            renderSlot(owner);
            slotClock(owner);
            // the link below a board appears once the board is solved
            updateLinks();
          },
          () => {
            owner.loading = false;
          },
        );
      } else if (slot.puzzle) {
        renderSlot(slot);
        slotClock(slot);
      }
    }
  }

  function updateLinks(): void {
    const r = controller.save(kind());
    if (!r) return;
    for (const slot of slots.values()) {
      const link = slot.el.querySelector<HTMLElement>('.slot-link');
      if (link) link.hidden = slot.index >= r.current;
    }
  }

  function scrollToActive(): void {
    const r = controller.save(kind());
    if (!r) return;
    const target = Math.max(0, (r.current + 1) * slotH() - scroll.clientHeight);
    scroll.scrollTop = target;
    syncSlots();
  }

  const onScroll = (): void => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      syncSlots();
    });
  };
  scroll.addEventListener('scroll', onScroll, { passive: true });

  function measure(): void {
    const width = scroll.clientWidth;
    if (width <= 0) return;
    const next = Math.max(MIN_SIDE, Math.min(MAX_SIDE, width - 32));
    if (next !== side) {
      side = next;
      const stick = nearBottom();
      for (const slot of slots.values()) {
        slot.sig = '';
        layoutSlot(slot);
      }
      sizeColumn();
      if (stick) scrollToActive();
    }
  }
  const nearBottom = (): boolean => scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < slotH();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => measure()).observe(scroll);
  window.addEventListener('resize', measure);

  function sizeColumn(): void {
    const r = controller.save(kind());
    column.style.height = `${((r?.current ?? 0) + 1) * slotH()}px`;
    column.style.setProperty('--side', `${side}px`);
  }

  /* -------------------------------------------------------------- feedback bits */

  function renderHint(): void {
    const s = controller.active(kind());
    const hint = s?.hint ?? null;
    const sig = hint ? `${hint.text}|${store.view.tick}` : '';
    if (sig === hintSig) return;
    hintSig = sig;
    clearTimeout(hintHide);
    if (hint) {
      hintCard.dataset.tone = hint.tone === 'warn' ? 'warn' : 'info';
      hintCard.replaceChildren(
        h('span', { html: hint.tone === 'warn' ? ICONS.warn : ICONS.hint }),
        h('p', null, hint.text),
        h('button', {
          type: 'button',
          class: 'hint-close',
          'aria-label': 'Dismiss hint',
          html: ICONS.close,
          onClick: (event: Event) => {
            event.stopPropagation();
            controller.dismissHint(kind());
          },
        }),
      );
      hintCard.hidden = false;
      void hintCard.offsetWidth;
      hintCard.classList.add('show');
    } else {
      hintCard.classList.remove('show');
      hintHide = setTimeout(() => {
        hintCard.hidden = true;
        hintCard.replaceChildren();
      }, 340);
    }
  }

  function renderToast(): void {
    const notice = store.view.notice;
    const sig = notice ? `${notice.tone}|${notice.text}|${store.view.tick}` : '';
    if (sig === toastSig) return;
    toastSig = sig;
    clearTimeout(toastHide);
    clearTimeout(toastTimer);
    if (notice) {
      toast.textContent = notice.text;
      toast.dataset.tone = notice.tone;
      toast.hidden = false;
      void toast.offsetWidth;
      toast.classList.add('show');
      toastTimer = setTimeout(() => controller.dismissHint(kind()), 4000);
    } else {
      toast.classList.remove('show');
      toastHide = setTimeout(() => {
        toast.hidden = true;
      }, 340);
    }
  }

  // the clock ticks once a second and is saved every ten seconds
  let ticks = 0;
  const timer = setInterval(() => {
    if (!el.isConnected) {
      clearInterval(timer);
      return;
    }
    if (!playing || ctx.current() !== 'ribbon') return;
    const s = controller.active(kind());
    if (!s || !s.clock.running) return;
    for (const slot of slots.values()) if (slot.index === controller.save(kind())?.current) slotClock(slot);
    renderSub();
    if (++ticks % 10 === 0) controller.checkpoint(kind());
  }, 1000);

  function renderSub(): void {
    const k = kind();
    const r = controller.save(k);
    if (!r) return;
    const inks = k === 'two' ? 'Two inks' : 'One ink';
    subEl.textContent = `${inks} \u00b7 ${capitalize(r.difficulty)} \u00b7 ${r.current} solved \u00b7 ${formatTime(controller.totalMs(k))}`;
  }

  /* ------------------------------------------------------------------- the screen */

  let lastKey = '';
  return {
    el,
    onShow() {
      const k = kind();
      playing = controller.has(k);
      chosenDifficulty = controller.save(k)?.difficulty ?? store.difficulty;
      store.emit();
      requestAnimationFrame(() => {
        measure();
        scrollToActive();
      });
    },
    onHide() {
      controller.pause();
    },
    update() {
      const k = kind();
      const r = controller.save(k);
      if (!r) playing = false;
      setup.hidden = playing;
      play.hidden = !playing;
      el.classList.toggle('is-setup', !playing);
      titleEl.textContent = 'Ribbon';
      inkPicker.set(store.variant);
      diffPicker.set(chosenDifficulty);
      if (!playing) {
        subEl.textContent = '';
        const done = controller.solvedCount(k);
        continueButton.hidden = !r;
        startButton.textContent = r ? 'New ribbon' : 'Start ribbon';
        startButton.className = r ? 'btn-quiet' : 'btn-primary';
        setupInfo.textContent = r
          ? `A ${capitalize(r.difficulty).toLowerCase()} ribbon is in progress: ${done} ${done === 1 ? 'board' : 'boards'} solved.`
          : `Boards are 6\u00d76. Each board hands its ink on to the next, and you can scroll back through every board you have solved.`;
        continueButton.textContent = `Continue (${done} solved)`;
        return;
      }
      if (!controller.active(k) && !controller.loading && !controller.failed) void controller.open(k);
      const key = `${k}:${r?.seed}`;
      if (key !== lastKey) {
        lastKey = key;
        clearSlots();
      }
      loadingEl.hidden = !controller.loading || !!controller.active(k);
      failedEl.hidden = !controller.failed;
      sizeColumn();
      measure();
      syncSlots();
      updateLinks();
      renderSub();
      const s = controller.active(k);
      undoButton.disabled = !s?.canUndo;
      redoButton.disabled = !s?.canRedo;
      hintButton.disabled = !s || s.solved;
      revealButton.disabled = !s || s.solved;
      restartButton.disabled = !s || s.solved;
      hintButton.hidden = !store.settings.hintEnabled;
      revealButton.hidden = !store.settings.revealEnabled;
      if (s && ctx.current() === 'ribbon') controller.resume();
      if (controller.justSolved !== null) {
        const n = controller.justSolved + 1;
        controller.justSolved = null;
        store.notify(`Board ${n} solved`, 'good');
        requestAnimationFrame(() => {
          scroll.scrollTo({ top: Math.max(0, ((controller.save(k)?.current ?? 0) + 1) * slotH() - scroll.clientHeight), behavior: 'smooth' });
        });
      }
      renderHint();
      renderToast();
    },
  };
}
