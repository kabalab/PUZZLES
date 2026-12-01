/**
 * The Ribbon screen: an endless strip of linked boards. Each board overlaps the one above by a
 * row (the row they share is drawn once, by the upper board), so the column reads as one long
 * strip. Under the board in play waits the next one, dimmed, its numbers hidden until the board
 * above is solved. Only the boards near the viewport exist in the page (a ribbon can run to
 * thousands); the rest is empty space of the right height.
 */
import { DIFFICULTY_OPTIONS } from '../../../common/gameKit/ui/homeScreen';
import type { ScreenContext, Screen } from '../../../common/gameKit/ui/types';
import type { BoardHost, BoardView, Difficulty } from '../../../common/gameKit/gameDefinition';
import { createSegmentedControl } from '../../../common/ui/components';
import { capitalize, createElement } from '../../../common/ui/dom';
import { ICONS } from '../../../common/ui/icons';
import { RIBBON_SIZE, type InkBoard, type InkPuzzle } from '../../engine/types';
import { newInkBoard } from '../../gameDefinition';
import { createInkBoardView } from '../boardView';
import { drawingSvg } from '../drawing';
import type { InkKind, RibbonController } from './ribbonController';

const MAX_BOARD_SIDE = 440;
const MIN_BOARD_SIDE = 200;
/** How much of the next board shows under the one in play, as a share of a board. */
const PREVIEW_SHOWN = 0.45;

type InkContext = ScreenContext<InkPuzzle, InkBoard>;

interface Slot {
  index: number;
  element: HTMLElement;
  view: BoardView<InkPuzzle, InkBoard>;
  puzzle: InkPuzzle | null;
  loading: boolean;
  signature: string;
}

/** Three linked boards with ink running down through them: the picture at the top of the start page. */
const RIBBON_ART = `<svg class="ribbon-art" viewBox="0 0 220 150" aria-hidden="true" focusable="false">
<g fill="none" stroke="currentColor" stroke-opacity=".16" stroke-width="1.2">
<rect x="20" y="8" width="60" height="60" rx="8"/><rect x="80" y="45" width="60" height="60" rx="8"/><rect x="140" y="82" width="60" height="60" rx="8"/>
<path d="M30 8v60M40 8v60M50 8v60M60 8v60M70 8v60M20 18h60M20 28h60M20 38h60M20 48h60M20 58h60"/>
<path d="M90 45v60M100 45v60M110 45v60M120 45v60M130 45v60M80 55h60M80 65h60M80 75h60M80 85h60M80 95h60"/>
<path d="M150 82v60M160 82v60M170 82v60M180 82v60M190 82v60M140 92h60M140 102h60M140 112h60M140 122h60M140 132h60"/>
</g>
<path d="M35 23h20v20h-10v20h40v20h20v10h30v30h20v15" fill="none" stroke="var(--ink-a)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M65 23v10M125 60h-10v10M185 97v10h-10" fill="none" stroke="var(--ink-b)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/** A small sample of each kind of ink for the choice cards. */
const SAMPLE_ONE = { n: 5, cells: [0, 1, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1] };
const SAMPLE_TWO = { n: 5, cells: [1, 1, 0, 2, 2, 0, 1, 0, 0, 2, 1, 1, 0, 2, 2, 1, 0, 0, 0, 2, 1, 1, 0, 2, 2] };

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
  /** From the top of one board to the top of the next: a board less the row they share. */
  const stride = (): number => side - side / RIBBON_SIZE;

  /* ----------------------------------------------------------- the setup panel */

  let chosenDifficulty: Difficulty = store.difficulty;
  const inkCard = (value: InkKind, title: string, text: string, sample: { n: number; cells: number[] }): HTMLButtonElement =>
    createElement(
      'button',
      { type: 'button', class: 'ink-card', 'data-kind': value, 'aria-pressed': 'false', onClick: () => store.setVariant(value) },
      createElement('span', { class: 'ink-card-art', html: drawingSvg(sample, 'drawing') }),
      createElement('span', { class: 'ink-card-title' }, title),
      createElement('span', { class: 'ink-card-text' }, text),
    );
  const inkCards = [inkCard('one', 'One ink', 'One shape that winds on forever.', SAMPLE_ONE), inkCard('two', 'Two inks', 'Two shapes that wind around each other.', SAMPLE_TWO)];
  const difficultyPicker = createSegmentedControl<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, chosenDifficulty, (to) => {
    chosenDifficulty = to;
  });
  const statValue = (): HTMLElement => createElement('span', { class: 'ribbon-stat-value' }, '0');
  const statBoards = statValue();
  const statLongest = statValue();
  const statClean = statValue();
  const stats = createElement(
    'div',
    { class: 'ribbon-stats' },
    createElement('div', { class: 'ribbon-stat' }, statBoards, createElement('span', { class: 'ribbon-stat-label' }, 'boards solved')),
    createElement('div', { class: 'ribbon-stat' }, statLongest, createElement('span', { class: 'ribbon-stat-label' }, 'longest ribbon')),
    createElement('div', { class: 'ribbon-stat' }, statClean, createElement('span', { class: 'ribbon-stat-label' }, 'without hints')),
  );

  const continueArt = createElement('span', { class: 'continue-art' });
  const continueTitle = createElement('span', { class: 'continue-title' }, 'Continue');
  const continueText = createElement('span', { class: 'continue-text' });
  const continueCard = createElement(
    'button',
    { type: 'button', class: 'continue-card', 'aria-label': 'Continue ribbon' },
    continueArt,
    createElement('span', { class: 'continue-words' }, continueTitle, continueText),
    createElement('span', { class: 'continue-go', html: ICONS.play }),
  );
  const startButton = createElement('button', { type: 'button', class: 'btn-quiet', 'aria-label': 'Start a new ribbon' }, 'New ribbon');

  continueCard.addEventListener('click', () => {
    playing = true;
    context.store.notifyListeners();
    requestAnimationFrame(() => scrollToActive());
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
    requestAnimationFrame(() => scrollToActive());
  });

  const setup = createElement(
    'div',
    { class: 'ribbon-setup-scroll' },
    createElement(
      'main',
      { class: 'ribbon-setup' },
      createElement(
        'div',
        { class: 'ribbon-hero' },
        createElement('div', { html: RIBBON_ART }),
        createElement('h1', null, 'Ribbon'),
        createElement('p', null, 'An endless strip of boards. The ink you leave along the bottom of one board flows on into the next.'),
      ),
      continueCard,
      createElement('div', { class: 'ribbon-section' }, createElement('h2', null, 'Ink'), createElement('div', { class: 'ink-cards' }, ...inkCards)),
      createElement('div', { class: 'ribbon-section' }, createElement('h2', null, 'Difficulty'), difficultyPicker.element),
      stats,
      createElement('div', { class: 'stack' }, startButton),
    ),
  );

  function renderSetup(): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    for (const card of inkCards) {
      const chosen = card.dataset.kind === inkKind;
      card.classList.toggle('chosen', chosen);
      card.setAttribute('aria-pressed', String(chosen));
    }
    difficultyPicker.setValue(chosenDifficulty);
    const totals = controller.stats(inkKind);
    statBoards.textContent = String(totals.boards);
    statLongest.textContent = String(totals.longest);
    statClean.textContent = String(totals.noHints);
    continueCard.hidden = !ribbon;
    startButton.textContent = ribbon ? 'New ribbon' : 'Start ribbon';
    startButton.className = ribbon ? 'btn-quiet' : 'btn-primary';
    if (ribbon) {
      const done = ribbon.current;
      continueText.textContent = `Board ${done + 1} \u00b7 ${capitalize(ribbon.difficulty)} \u00b7 ${done} ${done === 1 ? 'board' : 'boards'} solved`;
      const drawing = done > 0 ? controller.lastDrawing(inkKind) : null;
      const art = drawing ? drawingSvg(drawing, 'drawing') : ICONS.ribbon;
      if (continueArt.dataset.art !== art) {
        continueArt.dataset.art = art;
        continueArt.innerHTML = art;
      }
    }
  }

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
      createElement('button', {
        type: 'button',
        class: 'icon-btn',
        'aria-label': 'Ribbon options',
        html: ICONS.menu,
        onClick: () => {
          controller.pause();
          playing = false;
          store.notifyListeners();
        },
      }),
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

  const currentIndex = (): number => controller.save(kind())?.current ?? 0;

  /** The cells shown on board `index`: the live board, a solved one as left, or the empty next board. */
  function cellsOf(index: number, puzzle: InkPuzzle): number[] | null {
    const inkKind = kind();
    const current = currentIndex();
    if (index === current) return controller.active(inkKind)?.board.cells ?? null;
    if (index < current) return controller.boardCells(inkKind, index);
    return newInkBoard(puzzle).cells;
  }

  /** The second row of the board below `index`, so the ink flows across the seam. */
  function rowBelow(index: number): number[] | null {
    const below = slots.get(index + 1);
    if (!below?.puzzle) return null;
    const cells = cellsOf(index + 1, below.puzzle);
    return cells ? cells.slice(RIBBON_SIZE, RIBBON_SIZE * 2) : null;
  }

  function slotHost(slot: Slot): BoardHost<InkPuzzle, InkBoard> {
    const currentKind = (): InkKind => kind();
    const isLive = (): boolean => currentIndex() === slot.index && !!controller.active(currentKind());
    const liveHost = (): BoardHost<InkPuzzle, InkBoard> => controller.host(currentKind());
    return {
      puzzle: () => slot.puzzle as InkPuzzle,
      board: () => (isLive() ? liveHost().board() : { cells: (slot.puzzle && cellsOf(slot.index, slot.puzzle)) ?? [] }),
      commit: (board) => isLive() && liveHost().commit(board),
      beginStroke: () => isLive() && liveHost().beginStroke(),
      setBoard: (board) => isLive() && liveHost().setBoard(board),
      endStroke: () => isLive() && liveHost().endStroke(),
      setting: (key, fallback) => liveHost().setting(key, fallback),
      notice: (text) => store.showNotice(text),
    };
  }

  function makeSlot(index: number): Slot {
    const element = createElement('div', { class: 'ribbon-slot', 'data-index': index });
    const slot: Slot = { index, element, view: null as unknown as BoardView<InkPuzzle, InkBoard>, puzzle: null, loading: false, signature: '' };
    slot.view = createInkBoardView(slotHost(slot), {
      rowBelow: () => rowBelow(slot.index),
      hideClues: () => slot.index > currentIndex(),
    });
    element.append(slot.view.element);
    column.append(element);
    return slot;
  }

  function layoutSlot(slot: Slot): void {
    slot.element.style.top = `${slot.index * stride()}px`;
    slot.element.style.height = `${side}px`;
    // the upper board is drawn over the lower one, so the row they share shows the upper board's numbers
    slot.element.style.zIndex = String(100000 - slot.index);
    slot.view.resize(side, side);
  }

  function renderSlot(slot: Slot): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !slot.puzzle) return;
    const current = ribbon.current;
    const live = current === slot.index;
    const preview = slot.index > current;
    const session = live ? controller.active(inkKind) : null;
    slot.element.classList.toggle('live', live);
    slot.element.classList.toggle('preview', preview);
    slot.element.classList.toggle('first', slot.index === 0);
    if (live && !session) {
      slot.view.element.hidden = true;
      return;
    }
    slot.view.element.hidden = false;
    const cells = cellsOf(slot.index, slot.puzzle);
    if (!cells) return;
    if (!live) {
      // a finished or waiting board only changes if its look or the board under it changes
      const look = `${side}|${current}|${store.setting('palette', '')}|${store.setting('flow', true)}|${document.documentElement.dataset.theme ?? ''}|${rowBelow(slot.index)?.join('') ?? ''}`;
      if (look === slot.signature) return;
      slot.signature = look;
    }
    const played = session as NonNullable<typeof session>;
    slot.view.render({
      puzzle: slot.puzzle,
      board: { cells },
      hint: live ? played.hint : null,
      conflicts: live ? played.conflicts() : [],
      wrong: live && store.settings.warnWrong ? played.wrongCells() : [],
      solved: !live || played.solved,
      revealedCells: live ? played.revealedCells : [],
    });
  }

  function syncSlots(): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon || !playing) return;
    const height = scroll.clientHeight || 600;
    const top = scroll.scrollTop;
    const perSlot = stride();
    const first = Math.max(0, Math.floor((top - height) / perSlot));
    const last = Math.min(ribbon.current + 1, Math.ceil((top + height * 2) / perSlot));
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
            renderSlot(owner);
            // the board above draws its bottom row's ink into this one
            const above = slots.get(owner.index - 1);
            if (above) renderSlot(above);
          },
          () => {
            owner.loading = false;
          },
        );
      } else if (slot.puzzle) {
        renderSlot(slot);
      }
    }
  }

  function scrollToActive(behavior: ScrollBehavior = 'auto'): void {
    const ribbon = controller.save(kind());
    if (!ribbon) return;
    const liveTop = ribbon.current * stride();
    // the whole board in play, and as much of the next one as fits
    const wanted = liveTop + side + side * PREVIEW_SHOWN - scroll.clientHeight;
    const target = Math.max(0, Math.min(liveTop - 12, wanted));
    if (behavior === 'smooth') scroll.scrollTo({ top: target, behavior });
    else scroll.scrollTop = target;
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
  const nearBottom = (): boolean => scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < side;
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => measure()).observe(scroll);
  window.addEventListener('resize', measure);

  function sizeColumn(): void {
    // every board so far, the one in play and the waiting one
    const lastIndex = currentIndex() + 1;
    column.style.height = `${lastIndex * stride() + side + 24}px`;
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

  // the time on a board is not shown, but it is still kept (for the drawings): saved every ten seconds
  const checkpointTimer = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(checkpointTimer);
      return;
    }
    if (playing && context.current() === 'ribbon' && controller.active(kind())?.clock.running) controller.checkpoint(kind());
  }, 10_000);

  function renderSub(): void {
    const inkKind = kind();
    const ribbon = controller.save(inkKind);
    if (!ribbon) return;
    const inks = inkKind === 'two' ? 'Two inks' : 'One ink';
    subtitleElement.textContent = `${inks} \u00b7 ${capitalize(ribbon.difficulty)} \u00b7 ${ribbon.current} solved`;
  }

  /* ------------------------------------------------------------------- the screen */

  let lastKey = '';
  return {
    element: root,
    onShow() {
      const inkKind = kind();
      playing = controller.has(inkKind);
      chosenDifficulty = controller.save(inkKind)?.difficulty ?? store.difficulty;
      controller.refreshAutoMarks(inkKind);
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
      if (!playing) {
        subtitleElement.textContent = '';
        renderSetup();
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
        requestAnimationFrame(() => scrollToActive('smooth'));
      }
      renderHint();
      renderToast();
    },
  };
}
