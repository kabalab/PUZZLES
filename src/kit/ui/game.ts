import { prettyDate } from '../../shared/daily';
import { segmented } from '../../shared/ui/components';
import { capitalize, h } from '../../shared/ui/dom';
import { ICONS } from '../../shared/ui/icons';
import { formatTime } from '../../shared/timer';
import type { Difficulty, PuzzleBase } from '../def';
import { DIFFICULTY_OPTIONS } from './home';
import type { KitContext, KitScreen } from './types';

const TOAST_MS = 4500;

function actionButton(kind: string, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  return h('button', { type: 'button', class: `action ${kind}`, 'aria-label': label, onClick }, h('span', { html: icon }), h('span', null, label));
}

export function createGameScreen<P extends PuzzleBase, B>(ctx: KitContext<P, B>): KitScreen {
  const { store, ui } = ctx;
  const { def } = ui;
  const multi = def.variants.length > 1;
  const view = ui.createBoardView(store.host());

  const levelEl = h('div', { class: 'level' }, 'Level 1');
  const subEl = h('div', { class: 'sub' }, '');
  const boardArea = h('div', { class: 'board-area' }, view.el);

  // Shown only while a hint is being given. It slides up over the button bar and never moves the board.
  const hintCard = h('div', { class: 'hint-card', role: 'status', 'aria-live': 'polite', hidden: true });
  hintCard.addEventListener('click', () => store.dismissHint());
  const toast = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

  const undoButton = actionButton('undo', 'Undo', ICONS.undo, () => store.undo());
  const redoButton = actionButton('redo', 'Redo', ICONS.redo, () => store.redo());
  const hintButton = actionButton('hint', 'Hint', ICONS.hint, () => store.useHint());
  const revealButton = actionButton('reveal', 'Reveal', ICONS.reveal, () => store.useReveal());
  const restartButton = actionButton('restart', 'Restart', ICONS.restart, async () => {
    if (store.hasUnsavedProgress(store.game?.mode === 'daily' ? 'daily' : 'level')) {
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

  /** A fresh puzzle of the selected kind. */
  const newPuzzle = async (): Promise<void> => {
    if (store.hasUnsavedProgress('level')) {
      const ok = await ctx.confirm({
        title: 'Start a new puzzle?',
        body: 'Your unfinished puzzle will be replaced. It will not count as completed.',
        confirmLabel: 'New puzzle',
        danger: true,
      });
      if (!ok) return;
    }
    store.showMain();
    await store.startLevel();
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
    const diff = segmented<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.difficulty, (to) => store.setDifficulty(to));
    const variant = segmented<string>(def.variantTitle, def.variants.map((v) => ({ value: v.id, label: v.label })), store.variant, (to) => store.setVariant(to));
    const sheet = ctx.sheet([
      h('h2', null, 'New puzzle'),
      ...(multi ? [h('div', { class: 'field-label' }, def.variantTitle), variant.el] : []),
      h('div', { class: 'field-label' }, 'Difficulty'),
      diff.el,
      h(
        'div',
        { class: 'stack' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn-primary',
            'aria-label': 'Start puzzle',
            onClick: async () => {
              sheet.close();
              await newPuzzle();
            },
          },
          'Start puzzle',
        ),
      ),
    ]);
  }

  const playArea = h(
    'div',
    { class: 'play-area' },
    boardArea,
    h('nav', { class: 'actions', 'aria-label': 'Actions' }, undoButton, redoButton, hintButton, revealButton, restartButton),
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

  /* keep the board as large as fits, in its own proportions */
  const fit = (): void => {
    const style = getComputedStyle(boardArea);
    const w = boardArea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const hgt = boardArea.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (w > 0 && hgt > 0) view.resize(w, hgt);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(boardArea);
  window.addEventListener('resize', fit);
  const vv = window.visualViewport;
  if (vv) {
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
  }

  let hintSig = '';
  let hintHide: ReturnType<typeof setTimeout> | undefined;
  function renderHint(): void {
    const hint = store.game?.hint ?? null;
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
            store.dismissHint();
          },
        }),
      );
      hintCard.scrollTop = 0;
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
      const daily = done.mode === 'daily';
      const nextLabel = daily ? 'Daily puzzles' : 'Next puzzle';
      const next = h('button', { type: 'button', class: 'btn-primary', 'aria-label': nextLabel }, nextLabel);
      next.addEventListener('click', async () => {
        if (daily) {
          store.closeCompletion();
          ctx.navigate('daily');
          return;
        }
        if (store.loading) return;
        const spinner = setTimeout(() => next.classList.add('busy'), 160);
        try {
          await store.nextLevel();
        } finally {
          clearTimeout(spinner);
          next.classList.remove('busy');
        }
      });
      const title = daily ? 'Daily complete' : `Level ${done.level} complete`;
      const subText = `${formatTime(done.elapsedMs)}${done.noHints ? ' \u00b7 no hints used' : ' \u00b7 solved with a little help'}`;
      const session = store.game;
      completionEl = h(
        'div',
        { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'badge', html: session && ui.completionBadge ? ui.completionBadge(session) : ICONS.check }),
          h('h2', null, title),
          h('p', { class: done.noHints ? 'sub good' : 'sub' }, subText),
          h(
            'div',
            { class: 'stack' },
            next,
            h(
              'button',
              {
                type: 'button',
                class: 'btn-quiet',
                onClick: () => {
                  store.closeCompletion();
                  ctx.navigate('home');
                },
              },
              'Home',
            ),
          ),
        ),
      );
      el.append(completionEl);
    } else if (!done && completionEl) {
      completionEl.remove();
      completionEl = null;
    }
  }

  /** The line under the title: the size and difficulty; a daily also shows its day and a running clock. */
  function renderSub(): void {
    const g = store.game;
    if (!g) return;
    const v = multi ? `${def.variants.find((x) => x.id === g.puzzle.variant)?.label ?? ''} \u00b7 ` : '';
    const size = `${v}${capitalize(g.puzzle.difficulty)} \u00b7 ${def.sizeLabel(g.puzzle)}`;
    subEl.textContent = g.mode === 'daily' && g.date ? `${prettyDate(g.date)} \u00b7 ${size} \u00b7 ${formatTime(store.elapsedMs())}` : `${size} \u00b7 ${formatTime(store.elapsedMs())}`;
  }

  // the clock ticks once a second and is saved every ten seconds while it runs
  let ticks = 0;
  const clockTimer = setInterval(() => {
    if (!el.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!store.clockRunning) return;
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
      view.el.hidden = !g;
      if (g) {
        const key = `${g.puzzle.seed}:${def.sizeLabel(g.puzzle)}:${g.puzzle.variant}`;
        if (key !== fittedFor) {
          fittedFor = key;
          requestAnimationFrame(fit);
        }
        levelEl.textContent = g.mode === 'daily' ? 'Daily' : `Level ${g.level}`;
        renderSub();
        const wrong = store.wrong();
        view.render({
          puzzle: g.puzzle,
          board: g.board,
          hint: g.hint,
          conflicts: store.conflicts(),
          wrong,
          solved: g.solved,
          flash: g.flash,
        });
        undoButton.disabled = !g.canUndo;
        redoButton.disabled = !g.canRedo;
        hintButton.disabled = g.solved;
        revealButton.disabled = g.solved;
        restartButton.disabled = g.solved;
      } else {
        levelEl.textContent = `Level ${store.level}`;
        subEl.textContent = capitalize(store.difficulty);
      }
      hintButton.hidden = !store.settings.hintEnabled;
      revealButton.hidden = !store.settings.revealEnabled;
      renderHint();
      renderToast();
      renderCompletion();
    },
  };
}
