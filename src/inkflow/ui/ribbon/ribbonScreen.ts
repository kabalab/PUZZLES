/**
 * The Ribbon screen: an endless column of linked boards. Only the boards near the viewport
 * exist in the page (a ribbon can run to thousands), the rest are empty space of the right height.
 */
import { DIFFICULTY_OPTIONS } from '../../../common/gameKit/ui/homeScreen';
import type { ScreenContext, Screen } from '../../../common/gameKit/ui/types';
import type { BoardHost, BoardView, Difficulty } from '../../../common/gameKit/gameDefinition';
import { formatDuration } from '../../../common/utils/stopwatch';
import { createSegmentedControl } from '../../../common/ui/components';
import { capitalize, createElement } from '../../../common/ui/dom';
import { ICONS } from '../../../common/ui/icons';
import { RIBBON_SIZE, type InkBoard, type InkPuzzle } from '../../engine/types';
import { portRow } from '../../engine/ribbon';
import { createInkBoardView } from '../boardView';
import type { InkKind, RibbonController } from './ribbonController';

const SLOT_HEADER_HEIGHT = 30;
const SLOT_LINK_HEIGHT = 24;
const MAX_BOARD_SIDE = 440;
const MIN_BOARD_SIDE = 200;

type InkContext = ScreenContext<InkPuzzle, InkBoard>;

interface Slot {
  index: number;
  element: HTMLElement;
  clock: HTMLElement;
  holder: HTMLElement;
  view: BoardView<InkPuzzle, InkBoard>;
  puzzle: InkPuzzle | null;
  loading: boolean;
  signature: string;
}

export function createRibbonScreen(context: InkContext, controller: RibbonController): Screen {
  const { store } = context;
  let playing = false;
  let side = 340;
  const slots = new Map<number, Slot>();
  let frameRequest = 0;
  let toastSignature = '';
  let toastDismissTimer: ReturnType<typeof setTimeout> | undefined;
  let toastHideTimer: ReturnType<typeof setTimeout> | undefined;
  let hintSignature = '';
  let hintHideTimer: ReturnType<typeof setTimeout> | undefined;

  const kind = (): InkKind => (store.variant === 'two' ? 'two' : 'one');
  const slotHeight = (): number => SLOT_HEADER_HEIGHT + side + SLOT_LINK_HEIGHT;

  /* ----------------------------------------------------------- the setup panel */

  let chosenDifficulty: Difficulty = store.difficulty;
  const inkPicker = createSegmentedControl<string>('Ink', [{ value: 'one', label: 'One ink' }, { value: 'two', label: 'Two inks' }], store.variant, (to) => store.setVariant(to));
  const difficultyPicker = createSegmentedControl<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, chosenDifficulty, (to) => {
    chosenDifficulty = to;
  });
  const setupInfo = createElement('p', { class: 'setup-info' });
  const continueButton = createElement('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Continue ribbon' }, 'Continue');
  const startButton = createElement('button', { type: 'button', class: 'btn-quiet', 'aria-label': 'Start a new ribbon' }, 'New ribbon');

  continueButton.addEventListener('click', () => {
    playing = true;
    context.store.notifyListeners();
    requestAnimationFrame(scrollToActive);
  });
  startButton.addEventListener('click', async () => {
    if (controller.has(kind()) && controller.solvedCount(kind()) > 0) {
      const ok = await context.confirm({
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
    store.notifyListeners();
    requestAnimationFrame(scrollToActive);
  });

  const setup = createElement(
    'main',
    { class: 'ribbon-setup' },
    createElement('div', { class: 'logo' }, createElement('div', { class: 'logo-tile', html: ICONS.ribbon }), createElement('h1', null, 'RIBBON'), createElement('p', null, 'An endless chain of linked boards. The ink flows from one board into the next.')),
    inkPicker.element,
    difficultyPicker.element,
    setupInfo,
    createElement('div', { class: 'stack' }, continueButton, startButton),
  );

  /* ------------------------------------------------------------- the play view */

  const titleElement = createElement('div', { class: 'level' }, 'Ribbon');
  const subtitleElement = createElement('div', { class: 'sub' }, '');
  const column = createElement('div', { class: 'ribbon-column' });
  const scroll = createElement('div', { class: 'ribbon-scroll', tabindex: '-1' }, column);
  const loadingElement = createElement('div', { class: 'ribbon-loading', hidden: true }, createElement('span', { class: 'spinner' }), createElement('span', null, 'Making the next board\u2026'));
  const failedElement = createElement('div', { class: 'ribbon-failed', hidden: true }, createElement('p', null, 'Could not make the next board.'), createElement('button', { type: 'button', class: 'btn-quiet', onClick: () => void controller.open(kind()) }, 'Try again'));

  const actionButton = (className: string, label: string, icon: string, onClick: () => void): HTMLButtonElement =>
    createElement('button', { type: 'button', class: `action ${className}`, 'aria-label': label, onClick }, createElement('span', { html: icon }), createElement('span', null, label));
  const undoButton = actionButton('undo', 'Undo', ICONS.undo, () => controller.undo(kind()));
  const redoButton = actionButton('redo', 'Redo', ICONS.redo, () => controller.redo(kind()));
  const hintButton = actionButton('hint', 'Hint', ICONS.hint, () => controller.hint(kind()));
  const revealButton = actionButton('reveal', 'Reveal', ICONS.reveal, () => controller.reveal(kind()));
  const restartButton = actionButton('restart', 'Restart', ICONS.restart, async () => {
    const session = controller.active(kind());
    if (session?.hasProgress) {
      const ok = await context.confirm({
        title: 'Restart this board?',
        body: 'The board will be cleared. If you have used a hint on it, that still counts.',
        confirmLabel: 'Restart',
        danger: true,
      });
      if (!ok) return;
    }
    controller.restart(kind());
  });

  const hintCard = createElement('div', { class: 'hint-card', role: 'status', 'aria-live': 'polite', hidden: true });
  hintCard.addEventListener('click', () => controller.dismissHint(kind()));
  const toast = createElement('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

  const play = createElement(
    'div',
    { class: 'play-area ribbon-play' },
    scroll,
    loadingElement,
    failedElement,
    createElement('nav', { class: 'actions', 'aria-label': 'Actions' }, undoButton, redoButton, hintButton, revealButton, restartButton),
  );

  const root = createElement(
    'section',
    { class: 'game ribbon', 'aria-label': 'Ribbon' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Back to home', html: ICONS.back, onClick: () => context.navigate('home') }),
      createElement('div', { class: 'title' }, titleElement, subtitleElement),
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Ribbon options', html: ICONS.menu, onClick: () => {
        controller.pause();
        playing = false;
        store.notifyListeners();
      } }),
    ),
    setup,
    play,
    hintCard,
    toast,
  );

  /* --------------------------------------------------------------- the boards */

  function clearSlots(): void {
    for (const slot of slots.values()) slot.element.remove();
    slots.clear();
  }

  function slotHost(slot: Slot): BoardHost<InkPuzzle, InkBoard> {
    const currentKind = (): InkKind => kind();
    const isLive = (): boolean => controller.save(currentKind())?.current === slot.index && !!controller.active(currentKind());
    const liveHost = (): BoardHost<InkPuzzle, InkBoard> => controller.host(currentKind());
    const frozenBoard = (): InkBoard => ({ cells: controller.boardCells(currentKind(), slot.index) ?? [] });
    return {
      puzzle: () => slot.puzzle as InkPuzzle,
      board: () => (isLive() ? liveHost().board() : frozenBoard()),
      commit: (board) => isLive() && liveHost().commit(board),
      beginStroke: () => isLive() && liveHost().beginStroke(),
      setBoard: (board) => isLive() && liveHost().setBoard(board),
      endStroke: () => isLive() && liveHost().endStroke(),
      setting: (key, fallback) => liveHost().setting(key, fallback),
      notice: (text) => store.showNotice(text),
    };
  }

  function makeSlot(index: number): Slot {
    const clock = createElement('span', { class: 'slot-time' });
    const holder = createElement('div', { class: 'slot-board' });
    const element = createElement(
      'div',
      { class: 'ribbon-slot', 'data-index': index },
      createElement('div', { class: 'slot-head' }, createElement('span', { class: 'slot-name' }, `Board ${index + 1}`), clock),
      holder,
    );
    const slot: Slot = { index, element, clock, holder, view: null as unknown as BoardView<InkPuzzle, InkBoard>, puzzle: null, loading: false, signature: '' };
    slot.view = createInkBoardView(slotHost(slot));
    holder.append(slot.view.element);
    column.append(element);
    return slot;
  }

  function linkElement(index: number, puzzle: InkPuzzle): HTMLElement {
    const ribbon = controller.save(kind());
    const row = ribbon ? portRow(ribbon.seed, index, puzzle.inks, RIBBON_SIZE) : [];
    const link = createElement('div', { class: 'slot-link', 'aria-hidden': 'true' });
    row.forEach((value, col) => {
      if (value === 0) return;
      const bar = createElement('span', { class: value === 2 ? 'bar ink-b' : 'bar ink-a' });
      bar.style.left = `${(col / RIBBON_SIZE) * 100}%`;
      bar.style.width = `${100 / RIBBON_SIZE}%`;
      link.append(bar);
    });
    return link;
  }

  function layoutSlot(slot: Slot): void {
    slot.element.style.top = `${slot.index * slotHeight()}px`;
    slot.element.style.height = `${slotHeight()}px`;
    slot.holder.style.height = `${side}px`;
    slot.view.resize(side, side);
  }

  function renderSlot(slot: Slot): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !slot.puzzle) return;
    const live = ribbon.current === slot.index;
    const session = live ? controller.active(inkKind) : null;
    if (live && !session) {
      slot.view.element.hidden = true;
      return;
    }
    slot.view.element.hidden = false;
    const cells = live ? (session as NonNullable<typeof session>).board.cells : controller.boardCells(inkKind, slot.index);
    if (!cells) return;
    if (!live) {
      // a finished board only changes if the look changes
      const look = `${side}|${store.setting('palette', '')}|${store.setting('flow', true)}|${document.documentElement.dataset.theme ?? ''}|${store.settings.warnWrong}`;
      if (look === slot.signature) return;
      slot.signature = look;
    }
    const wrong = live && store.settings.warnWrong ? (session as NonNullable<typeof session>).wrongCells() : [];
    slot.view.render({
      puzzle: slot.puzzle,
      board: { cells },
      hint: live ? (session as NonNullable<typeof session>).hint : null,
      conflicts: live ? (session as NonNullable<typeof session>).conflicts() : [],
      wrong,
      solved: !live || (session as NonNullable<typeof session>).solved,
      revealedCells: live ? (session as NonNullable<typeof session>).revealedCells : [],
    });
  }

  function slotClock(slot: Slot): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon) return;
    if (slot.index === ribbon.current) {
      const session = controller.active(inkKind);
      slot.clock.textContent = session ? formatDuration(session.clock.elapsedMs()) : '';
      slot.clock.className = 'slot-time';
    } else {
      const saved = ribbon.boards[String(slot.index)];
      slot.clock.textContent = saved ? `\u2713 ${formatDuration(saved.elapsedMs)}${saved.usedHelp ? '' : ' \u00b7 no hints'}` : '';
      slot.clock.className = 'slot-time done';
    }
  }

  function syncSlots(): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !playing) return;
    const height = scroll.clientHeight || 600;
    const top = scroll.scrollTop;
    const perSlot = slotHeight();
    const first = Math.max(0, Math.floor((top - height) / perSlot));
    const last = Math.min(ribbon.current, Math.ceil((top + height * 2) / perSlot));
    for (const [index, slot] of slots) {
      if (index < first || index > last) {
        slot.element.remove();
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
        void controller.puzzle(inkKind, i).then(
          (puzzle) => {
            owner.loading = false;
            owner.puzzle = puzzle;
            if (slots.get(owner.index) !== owner) return;
            owner.element.append(linkElement(owner.index, puzzle));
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
    const ribbon = controller.save(kind());
    if (!ribbon) return;
    for (const slot of slots.values()) {
      const link = slot.element.querySelector<HTMLElement>('.slot-link');
      if (link) link.hidden = slot.index >= ribbon.current;
    }
  }

  function scrollToActive(): void {
    const ribbon = controller.save(kind());
    if (!ribbon) return;
    const target = Math.max(0, (ribbon.current + 1) * slotHeight() - scroll.clientHeight);
    scroll.scrollTop = target;
    syncSlots();
  }

  const onScroll = (): void => {
    if (frameRequest) return;
    frameRequest = requestAnimationFrame(() => {
      frameRequest = 0;
      syncSlots();
    });
  };
  scroll.addEventListener('scroll', onScroll, { passive: true });

  function measure(): void {
    const width = scroll.clientWidth;
    if (width <= 0) return;
    const nextSide = Math.max(MIN_BOARD_SIDE, Math.min(MAX_BOARD_SIDE, width - 32));
    if (nextSide !== side) {
      side = nextSide;
      const stickToBottom = nearBottom();
      for (const slot of slots.values()) {
        slot.signature = '';
        layoutSlot(slot);
      }
      sizeColumn();
      if (stickToBottom) scrollToActive();
    }
  }
  const nearBottom = (): boolean => scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < slotHeight();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => measure()).observe(scroll);
  window.addEventListener('resize', measure);

  function sizeColumn(): void {
    const ribbon = controller.save(kind());
    column.style.height = `${((ribbon?.current ?? 0) + 1) * slotHeight()}px`;
    column.style.setProperty('--side', `${side}px`);
  }

  /* -------------------------------------------------------------- feedback bits */

  function renderHint(): void {
    const session = controller.active(kind());
    const hint = session?.hint ?? null;
    const signature = hint ? `${hint.text}|${store.viewState.actionCount}` : '';
    if (signature === hintSignature) return;
    hintSignature = signature;
    clearTimeout(hintHideTimer);
    if (hint) {
      hintCard.dataset.tone = hint.tone === 'warn' ? 'warn' : 'info';
      hintCard.replaceChildren(
        createElement('span', { html: hint.tone === 'warn' ? ICONS.warn : ICONS.hint }),
        createElement('p', null, hint.text),
        createElement('button', {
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
      hintHideTimer = setTimeout(() => {
        hintCard.hidden = true;
        hintCard.replaceChildren();
      }, 340);
    }
  }

  function renderToast(): void {
    const notice = store.viewState.notice;
    const signature = notice ? `${notice.tone}|${notice.text}|${store.viewState.actionCount}` : '';
    if (signature === toastSignature) return;
    toastSignature = signature;
    clearTimeout(toastHideTimer);
    clearTimeout(toastDismissTimer);
    if (notice) {
      toast.textContent = notice.text;
      toast.dataset.tone = notice.tone;
      toast.hidden = false;
      void toast.offsetWidth;
      toast.classList.add('show');
      toastDismissTimer = setTimeout(() => controller.dismissHint(kind()), 4000);
    } else {
      toast.classList.remove('show');
      toastHideTimer = setTimeout(() => {
        toast.hidden = true;
      }, 340);
    }
  }

  // the clock ticks once a second and is saved every ten seconds
  let ticks = 0;
  const clockTimer = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!playing || context.current() !== 'ribbon') return;
    const session = controller.active(kind());
    if (!session || !session.clock.running) return;
    for (const slot of slots.values()) if (slot.index === controller.save(kind())?.current) slotClock(slot);
    renderSub();
    if (++ticks % 10 === 0) controller.checkpoint(kind());
  }, 1000);

  function renderSub(): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon) return;
    const inks = inkKind === 'two' ? 'Two inks' : 'One ink';
    subtitleElement.textContent = `${inks} \u00b7 ${capitalize(ribbon.difficulty)} \u00b7 ${ribbon.current} solved \u00b7 ${formatDuration(controller.totalMs(inkKind))}`;
  }

  /* ------------------------------------------------------------------- the screen */

  let lastKey = '';
  return {
    element: root,
    onShow() {
      const inkKind = kind();
      playing = controller.has(inkKind);
      chosenDifficulty = controller.save(inkKind)?.difficulty ?? store.difficulty;
      store.notifyListeners();
      requestAnimationFrame(() => {
        measure();
        scrollToActive();
      });
    },
    onHide() {
      controller.pause();
    },
    update() {
      const inkKind = kind();
      const ribbon = controller.save(inkKind);
      if (!ribbon) playing = false;
      setup.hidden = playing;
      play.hidden = !playing;
      root.classList.toggle('is-setup', !playing);
      titleElement.textContent = 'Ribbon';
      inkPicker.setValue(store.variant);
      difficultyPicker.setValue(chosenDifficulty);
      if (!playing) {
        subtitleElement.textContent = '';
        const done = controller.solvedCount(inkKind);
        continueButton.hidden = !ribbon;
        startButton.textContent = ribbon ? 'New ribbon' : 'Start ribbon';
        startButton.className = ribbon ? 'btn-quiet' : 'btn-primary';
        setupInfo.textContent = ribbon
          ? `A ${capitalize(ribbon.difficulty).toLowerCase()} ribbon is in progress: ${done} ${done === 1 ? 'board' : 'boards'} solved.`
          : `Boards are 6\u00d76. Each board hands its ink on to the next, and you can scroll back through every board you have solved.`;
        continueButton.textContent = `Continue (${done} solved)`;
        return;
      }
      if (!controller.active(inkKind) && !controller.loading && !controller.failed) void controller.open(inkKind);
      const key = `${inkKind}:${ribbon?.seed}`;
      if (key !== lastKey) {
        lastKey = key;
        clearSlots();
      }
      loadingElement.hidden = !controller.loading || !!controller.active(inkKind);
      failedElement.hidden = !controller.failed;
      sizeColumn();
      measure();
      syncSlots();
      updateLinks();
      renderSub();
      const session = controller.active(inkKind);
      undoButton.disabled = !session?.canUndo;
      redoButton.disabled = !session?.canRedo;
      hintButton.disabled = !session || session.solved;
      revealButton.disabled = !session || session.solved;
      restartButton.disabled = !session || session.solved;
      hintButton.hidden = !store.settings.hintEnabled;
      revealButton.hidden = !store.settings.revealEnabled;
      if (session && context.current() === 'ribbon') controller.resume();
      if (controller.justSolved !== null) {
        const boardNumber = controller.justSolved + 1;
        controller.justSolved = null;
        store.showNotice(`Board ${boardNumber} solved`, 'good');
        requestAnimationFrame(() => {
          scroll.scrollTo({ top: Math.max(0, ((controller.save(inkKind)?.current ?? 0) + 1) * slotHeight() - scroll.clientHeight), behavior: 'smooth' });
        });
      }
      renderHint();
      renderToast();
    },
  };
}
