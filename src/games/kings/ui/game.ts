import { conflictingKings } from '../engine/board';
import type { Difficulty } from '../engine/types';
import { conflictsOf } from '../state/game';
import { ICONS, pieceMarkup } from '../theme/glyphs';
import type { AppContext } from './app';
import { BoardView } from './board';
import { segmented } from '../../../shared/ui/components';
import { prettyDate } from '../../../shared/daily';
import { formatTime } from '../../../shared/timer';
import { capitalize, h } from '../../../shared/ui/dom';
import { confirmDifficultyChange, DIFFICULTY_OPTIONS } from './home';
import type { Screen } from './screen';

const TOAST_MS = 4500;

function actionButton(kind: string, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: `action ${kind}`, 'aria-label': label, onClick },
    h('span', { html: icon }),
    h('span', null, label),
  );
}

export function createGameScreen(ctx: AppContext): Screen {
  const { store } = ctx;
  const board = new BoardView({
    down: (cell, now) => store.touchDown(cell, now),
    drag: (cell) => store.touchDrag(cell),
    up: () => store.touchUp(),
    cancel: () => store.touchCancel(),
    cycle: (cell) => store.tap(cell),
  });

  const levelEl = h('div', { class: 'level' }, 'Level 1');
  const subEl = h('div', { class: 'sub' }, '');
  const boardArea = h('div', { class: 'board-area' }, board.frame);

  // Shown only while a hint is being given. It slides up over the button bar and never moves
  // the board (a board that shifts under your finger turns a double-tap into a mis-tap).
  const hintCard = h('div', { class: 'hint-card', role: 'status', 'aria-live': 'polite', hidden: true });
  hintCard.addEventListener('click', () => store.dismissHint());
  // a short note (for example "took off your king") appears briefly above the board instead
  const toast = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

  const hintButton = actionButton('hint', 'Hint', ICONS.hint, () => store.useHint());
  const revealButton = actionButton('reveal', 'Reveal', ICONS.reveal, () => store.useReveal());
  const restartButton = actionButton('restart', 'Restart', ICONS.restart, async () => {
    if (store.hasUnsavedProgress()) {
      const ok = await ctx.confirm({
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
      const ok = await ctx.confirm({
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
      const sheet = ctx.sheet([
        h('h2', null, 'Daily puzzle'),
        h(
          'div',
          { class: 'stack' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn-quiet',
              onClick: () => {
                sheet.close();
                ctx.navigate('daily');
              },
            },
            'All daily puzzles',
          ),
        ),
      ]);
      return;
    }
    if (store.game?.mode === 'custom') {
      const sheet = ctx.sheet([
        h('h2', null, 'Custom puzzle'),
        h(
          'div',
          { class: 'stack' },
          h(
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
          h(
            'button',
            {
              type: 'button',
              class: 'btn-quiet',
              onClick: () => {
                sheet.close();
                ctx.navigate('custom');
              },
            },
            'Change size or difficulty',
          ),
        ),
      ]);
      return;
    }
    const seg = segmented<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.difficulty, async (to) => {
      if (to === store.difficulty) return;
      if (!(await confirmDifficultyChange(ctx, to))) {
        seg.set(store.difficulty);
        return;
      }
      sheet.close();
      store.setDifficulty(to);
      await store.startLevel();
    });
    const sheet = ctx.sheet([
      h('h2', null, 'Puzzle'),
      h('div', { class: 'field-label' }, 'Difficulty'),
      seg.el,
      h(
        'div',
        { class: 'stack' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn-quiet',
            onClick: async () => {
              sheet.close();
              await newPuzzle();
            },
          },
          'New puzzle',
        ),
      ),
    ]);
  }

  const playArea = h(
    'div',
    { class: 'play-area' },
    boardArea,
    h('nav', { class: 'actions', 'aria-label': 'Actions' }, hintButton, revealButton, restartButton),
  );

  const el = h(
    'section',
    { class: 'game', 'aria-label': 'Puzzle' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Back to home', html: ICONS.back, onClick: () => ctx.navigate('home') }),
      h('div', { class: 'title' }, levelEl, subEl),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Puzzle menu', html: ICONS.menu, onClick: openMenu }),
    ),
    playArea,
    hintCard,
    toast,
  );

  /* keep the board as large as fits, always square */
  const fit = (): void => {
    const style = getComputedStyle(boardArea);
    const w = boardArea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const hgt = boardArea.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    board.resize(Math.min(w, hgt));
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(boardArea);
  window.addEventListener('resize', fit);
  const vv = window.visualViewport;
  if (vv) {
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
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
        h('span', { html: warn ? ICONS.warn : ICONS.hint }),
        h('p', null, hint.text),
        h('button', {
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
  function renderCompletion(): void {
    const done = store.view.completion;
    if (done && !completionEl) {
      const custom = done.mode === 'custom';
      const daily = done.mode === 'daily';
      const nextLabel = daily ? 'Daily puzzles' : custom ? 'New puzzle' : 'Next level';
      const next = h('button', { type: 'button', class: 'btn-primary', 'aria-label': nextLabel }, nextLabel);
      next.addEventListener('click', async () => {
        if (daily) {
          ctx.navigate('daily');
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
      const subText = daily
        ? `${formatTime(done.elapsedMs)}${done.noHints ? ' \u00b7 no hints used' : ' \u00b7 solved with a little help'}`
        : done.noHints
          ? 'No hints used'
          : 'Solved with a little help';
      completionEl = h(
        'div',
        { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'badge', html: pieceMarkup(store.data.settings.glyph) }),
          h('h2', null, title),
          h('p', { class: done.noHints ? 'sub good' : 'sub' }, subText),
          h(
            'div',
            { class: 'stack' },
            next,
            h('button', { type: 'button', class: 'btn-quiet', onClick: () => ctx.navigate('home') }, 'Home'),
          ),
        ),
      );
      el.append(completionEl);
    } else if (!done && completionEl) {
      completionEl.remove();
      completionEl = null;
    }
  }

  /** The line under the title. A daily also shows its day and a running clock. */
  function renderSub(): void {
    const g = store.game;
    if (!g) return;
    const size = `${capitalize(g.puzzle.difficulty)} \u00b7 ${g.puzzle.n}\u00d7${g.puzzle.n}`;
    subEl.textContent = g.mode === 'daily' && g.date ? `${prettyDate(g.date)} \u00b7 ${size} \u00b7 ${formatTime(store.elapsedMs())}` : size;
  }

  // the clock on a daily ticks once a second and is saved every ten seconds while it runs
  let ticks = 0;
  const clockTimer = setInterval(() => {
    if (!el.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!store.clock.running) return;
    renderSub();
    if (++ticks % 10 === 0) store.checkpoint();
  }, 1000);

  let fittedFor = '';
  return {
    el,
    onShow() {
      requestAnimationFrame(fit);
    },
    update() {
      const g = store.game;
      board.frame.hidden = !g;
      if (g) {
        // measure the available space only when a different puzzle appears (the resize observer
        // covers rotation and other layout changes), never on every tap
        const key = `${g.puzzle.seed}:${g.puzzle.n}`;
        if (key !== fittedFor) {
          fittedFor = key;
          requestAnimationFrame(fit);
        }
        // numbered levels show their number; a custom puzzle has no counter; a daily shows its day
        levelEl.textContent = g.mode === 'custom' ? 'Custom' : g.mode === 'daily' ? 'Daily' : `Level ${g.level}`;
        renderSub();
        board.render(g, store.view, conflictingKings(conflictsOf(g)), store.data.settings.glyph);
        hintButton.disabled = g.solved;
        revealButton.disabled = g.solved;
        restartButton.disabled = g.solved;
      } else {
        levelEl.textContent = `Level ${store.level}`;
        subEl.textContent = capitalize(store.difficulty);
      }
      hintButton.hidden = !store.data.settings.hintEnabled;
      revealButton.hidden = !store.data.settings.revealEnabled;
      renderHint();
      renderToast();
      renderCompletion();
    },
  };
}
