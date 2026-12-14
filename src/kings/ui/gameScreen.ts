import { conflictingKings } from '../engine/board';
import type { Difficulty } from '../engine/types';
import { conflictsOf } from '../state/gameState';
import { dancingCelebrationUrl, ICONS } from './glyphs';
import type { AppContext } from './kingsApp';
import { BoardView } from './boardView';
import { createSegmentedControl, guardTapThrough } from '../../common/ui/components';
import { formatDate } from '../../common/utils/daily';
import { formatDuration } from '../../common/utils/stopwatch';
import { capitalize, createElement } from '../../common/ui/dom';
import { DIFFICULTY_OPTIONS } from './homeScreen';
import type { Screen } from './screen';

const TOAST_MS = 4500;
const COMPLETION_DELAY_MS = 1000;

function actionButton(kind: string, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  return createElement(
    'button',
    { type: 'button', class: `action ${kind}`, 'aria-label': label, onClick },
    createElement('span', { html: icon }),
    createElement('span', null, label),
  );
}

export function createGameScreen(context: AppContext): Screen {
  const { store } = context;
  const board = new BoardView({
    down: (cell, now) => store.touchDown(cell, now),
    drag: (cell) => store.touchDrag(cell),
    up: () => store.touchUp(),
    cancel: () => store.touchCancel(),
    cycle: (cell) => store.tap(cell),
  });

  const levelEl = createElement('div', { class: 'level' }, 'Level 1');
  const subEl = createElement('div', { class: 'sub' }, '');
  const boardArea = createElement('div', { class: 'board-area' }, board.frame);

  // Shown only while a hint is being given. It slides up over the button bar and never moves
  // the board (a board that shifts under your finger turns a double-tap into a mis-tap).
  const hintCard = createElement('div', { class: 'hint-card', role: 'status', 'aria-live': 'polite', hidden: true });
  hintCard.addEventListener('click', () => store.dismissHint());
  // a short note (for example "took off your king") appears briefly above the board instead
  const toast = createElement('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

  const undoButton = actionButton('undo', 'Undo', ICONS.undo, () => store.undo());
  const redoButton = actionButton('redo', 'Redo', ICONS.redo, () => store.redo());
  const hintButton = actionButton('hint', 'Hint', ICONS.hint, () => store.useHint());
  const revealButton = actionButton('reveal', 'Reveal', ICONS.reveal, () => store.useReveal());
  const restartButton = actionButton('restart', 'Restart', ICONS.restart, async () => {
    if (store.hasUnsavedProgress()) {
      const ok = await context.confirm({
        title: 'Restart this puzzle?',
        body: 'Your board will be cleared. If you have used a hint on it, that still counts.',
        confirmLabel: 'Restart',
        danger: true,
      });
      if (!ok) return;
    }
    store.restart();
  });

  /** A fresh puzzle of the same kind: the next level of this difficulty, or a custom one with the same settings. */
  const newPuzzle = async (): Promise<void> => {
    if (store.hasUnsavedProgress()) {
      const ok = await context.confirm({
        title: 'Start a new puzzle?',
        body: 'Your unfinished puzzle will be replaced. It will not count as completed.',
        confirmLabel: 'New puzzle',
        danger: true,
      });
      if (!ok) return;
    }
    if (store.game?.mode === 'custom') await store.startCustom();
    else await store.startLevel();
  };

  function openMenu(): void {
    if (store.game?.mode === 'daily') {
      const sheet = context.sheet([
        createElement('h2', null, 'Daily puzzle'),
        createElement(
          'div',
          { class: 'stack' },
          createElement(
            'button',
            {
              type: 'button',
              class: 'btn-quiet',
              onClick: () => {
                sheet.close();
                context.navigate('daily');
              },
            },
            'All daily puzzles',
          ),
        ),
      ]);
      return;
    }
    if (store.game?.mode === 'custom') {
      const sheet = context.sheet([
        createElement('h2', null, 'Custom puzzle'),
        createElement(
          'div',
          { class: 'stack' },
          createElement(
            'button',
            {
              type: 'button',
              class: 'btn-quiet',
              onClick: async () => {
                sheet.close();
                await newPuzzle();
              },
            },
            'New puzzle, same settings',
          ),
          createElement(
            'button',
            {
              type: 'button',
              class: 'btn-quiet',
              onClick: () => {
                sheet.close();
                context.navigate('custom');
              },
            },
            'Change size or difficulty',
          ),
        ),
      ]);
      return;
    }
    // Selection is local until Start — setDifficulty would drop the puzzle in hand.
    let pendingDifficulty = store.difficulty;
    const difficultyControl = createSegmentedControl<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, pendingDifficulty, (to) => {
      pendingDifficulty = to;
    });
    const sheet = context.sheet([
      createElement('h2', null, 'New puzzle'),
      createElement('div', { class: 'field-label' }, 'Difficulty'),
      difficultyControl.element,
      createElement(
        'div',
        { class: 'stack' },
        createElement(
          'button',
          {
            type: 'button',
            class: 'btn-primary',
            'aria-label': 'Start puzzle',
            onClick: async () => {
              sheet.close();
              if (store.hasUnsavedProgress()) {
                const ok = await context.confirm({
                  title: 'Start a new puzzle?',
                  body: 'Your unfinished puzzle will be replaced. It will not count as completed.',
                  confirmLabel: 'New puzzle',
                  danger: true,
                });
                if (!ok) return;
              }
              if (pendingDifficulty !== store.difficulty) store.setDifficulty(pendingDifficulty);
              await store.startLevel();
            },
          },
          'Start puzzle',
        ),
      ),
    ]);
  }

  const playArea = createElement(
    'div',
    { class: 'play-area' },
    boardArea,
    createElement('nav', { class: 'actions', 'aria-label': 'Actions' }, undoButton, redoButton, hintButton, revealButton, restartButton),
  );

  const element = createElement(
    'section',
    { class: 'game', 'aria-label': 'Puzzle' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Back to home', html: ICONS.back, onClick: () => context.navigate('home') }),
      createElement('div', { class: 'title' }, levelEl, subEl),
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Puzzle menu', html: ICONS.menu, onClick: openMenu }),
    ),
    playArea,
    hintCard,
    toast,
  );

  /* keep the board as large as fits, always square */
  const fit = (): void => {
    const style = getComputedStyle(boardArea);
    const width = boardArea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const hgt = boardArea.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    board.resize(Math.min(width, hgt));
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(boardArea);
  window.addEventListener('resize', fit);
  const viewport = window.visualViewport;
  if (viewport) {
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
  }

  /* the hint card: present only while a hint is showing */
  let hintSig = '';
  let hintHide: ReturnType<typeof setTimeout> | undefined;
  function renderHint(): void {
    const hint = store.view.hint;
    const sig = hint ? `${hint.kind}|${hint.text}|${store.view.tick}` : '';
    if (sig === hintSig) return;
    hintSig = sig;
    clearTimeout(hintHide);
    if (hint) {
      const warn = hint.kind === 'conflict' || hint.kind === 'deadEnd';
      hintCard.dataset.tone = warn ? 'warn' : 'info';
      hintCard.replaceChildren(
        createElement('span', { html: warn ? ICONS.warn : ICONS.hint }),
        createElement('p', null, hint.text),
        createElement('button', {
          type: 'button',
          class: 'hint-close',
          'aria-label': 'Dismiss hint',
          html: ICONS.close,
          onClick: (event: Event) => {
            event.stopPropagation();
            store.dismissHint();
          },
        }),
      );
      hintCard.scrollTop = 0;
      hintCard.hidden = false;
      void hintCard.offsetWidth; // let the browser see the starting position before animating
      hintCard.classList.add('show');
    } else {
      hintCard.classList.remove('show');
      hintHide = setTimeout(() => {
        hintCard.hidden = true;
        hintCard.replaceChildren();
      }, 340);
    }
  }

  /* the toast: a brief note, gone by itself */
  let toastSig = '';
  let toastHide: ReturnType<typeof setTimeout> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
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
      toastTimer = setTimeout(() => store.dismissHint(), TOAST_MS);
    } else {
      toast.classList.remove('show');
      toastHide = setTimeout(() => {
        toast.hidden = true;
      }, 340);
    }
  }

  let completionEl: HTMLElement | null = null;
  let completionTimer: ReturnType<typeof setTimeout> | undefined;
  function renderCompletion(): void {
    const done = store.view.completion;
    if (done && !completionEl && completionTimer === undefined) {
      // the finished board is shown on its own for a moment before the card comes up
      completionTimer = setTimeout(() => {
        completionTimer = undefined;
        if (store.view.completion === done) showCompletion(done);
      }, COMPLETION_DELAY_MS);
    } else if (!done) {
      clearTimeout(completionTimer);
      completionTimer = undefined;
      if (completionEl) {
        completionEl.remove();
        completionEl = null;
      }
    }
  }

  function showCompletion(done: NonNullable<typeof store.view.completion>): void {
    const custom = done.mode === 'custom';
    const daily = done.mode === 'daily';
    const nextLabel = daily ? 'Daily puzzles' : custom ? 'New puzzle' : 'Next level';
    const next = createElement('button', { type: 'button', class: 'btn-primary', 'aria-label': nextLabel }, nextLabel);
    next.addEventListener('click', async () => {
      if (daily) {
        context.navigate('daily');
        return;
      }
      if (store.loading) return;
      const spinner = setTimeout(() => next.classList.add('busy'), 160);
      try {
        if (custom) await store.startCustom();
        else await store.startLevel();
      } finally {
        clearTimeout(spinner);
        next.classList.remove('busy');
      }
    });
    const title = daily ? 'Daily complete' : custom ? 'Puzzle complete' : `Level ${done.level} complete`;
    const subText = `${formatDuration(done.elapsedMs)}${done.noHints ? ' \u00b7 no hints used' : ' \u00b7 solved with a little help'}`;
    const streak = store.streak();
    const dance = store.data.settings.dancingCat
      ? createElement(
          'div',
          { class: 'dance-cat-stage', 'aria-hidden': 'true' },
          createElement('img', {
            class: 'dance-cat',
            src: dancingCelebrationUrl(store.data.settings.glyph),
            alt: '',
          }),
        )
      : null;
    completionEl = createElement(
      'div',
      { class: 'modal docked', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      dance,
      createElement(
        'div',
        { class: 'card' },
        createElement('h2', null, title),
        createElement('p', { class: done.noHints ? 'sub good' : 'sub' }, subText),
        daily && streak > 0 ? createElement('p', { class: 'streak-line' }, createElement('span', { html: ICONS.flame }), `${streak}-day streak`) : null,
        createElement(
          'div',
          { class: 'stack' },
          next,
          createElement('button', { type: 'button', class: 'btn-quiet', onClick: () => context.navigate('home') }, 'Home'),
        ),
      ),
    );
    guardTapThrough(completionEl);
    element.append(completionEl);
  }

  /** The line under the title. A daily also shows its day and a running clock. */
  function renderSub(): void {
    const game = store.game;
    if (!game) return;
    const size = `${capitalize(game.puzzle.difficulty)} \u00b7 ${game.puzzle.n}\u00d7${game.puzzle.n}`;
    subEl.textContent = game.mode === 'daily' && game.date ? `${formatDate(game.date)} \u00b7 ${size} \u00b7 ${formatDuration(store.elapsedMs())}` : `${size} \u00b7 ${formatDuration(store.elapsedMs())}`;
  }

  // the clock on a daily ticks once a second and is saved every ten seconds while it runs
  let ticks = 0;
  const clockTimer = setInterval(() => {
    if (!element.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!store.clock.running) return;
    renderSub();
    if (++ticks % 10 === 0) store.checkpoint();
  }, 1000);

  let fittedFor = '';
  return {
    element,
    onShow() {
      requestAnimationFrame(fit);
    },
    update() {
      const game = store.game;
      board.frame.hidden = !game;
      if (game) {
        // measure the available space only when a different puzzle appears (the resize observer
        // covers rotation and other layout changes), never on every tap
        const key = `${game.puzzle.seed}:${game.puzzle.n}`;
        if (key !== fittedFor) {
          fittedFor = key;
          requestAnimationFrame(fit);
        }
        // numbered levels show their number; a custom puzzle has no counter; a daily shows its day
        levelEl.textContent = game.mode === 'custom' ? 'Custom' : game.mode === 'daily' ? 'Daily' : `Level ${game.level}`;
        renderSub();
        board.render(game, store.view, conflictingKings(conflictsOf(game)), store.data.settings.glyph);
        undoButton.disabled = !store.canUndo;
        redoButton.disabled = !store.canRedo;
        hintButton.disabled = game.solved;
        revealButton.disabled = game.solved;
        restartButton.disabled = game.solved;
      } else {
        levelEl.textContent = `Level ${store.level}`;
        subEl.textContent = capitalize(store.difficulty);
        undoButton.disabled = true;
        redoButton.disabled = true;
      }
      hintButton.hidden = !store.data.settings.hintEnabled;
      revealButton.hidden = !store.data.settings.revealEnabled;
      renderHint();
      renderToast();
      renderCompletion();
    },
  };
}
