import { formatDate } from '../../utils/daily';
import { createSegmentedControl, guardTapThrough } from '../../ui/components';
import { capitalize, createElement } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { formatDuration } from '../../utils/stopwatch';
import type { Difficulty, PuzzleBase } from '../gameDefinition';
import type { Completion } from '../gameStore';
import { DIFFICULTY_OPTIONS } from './homeScreen';
import type { ScreenContext, Screen } from './types';

const TOAST_DURATION_MS = 4500;
const COMPLETION_DELAY_MS = 1000;

function actionButton(kind: string, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  return createElement('button', { type: 'button', class: `action ${kind}`, 'aria-label': label, onClick }, createElement('span', { html: icon }), createElement('span', null, label));
}

export function createGameScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;
  const boardView = ui.createBoardView(store.boardHost());

  const levelLabel = createElement('div', { class: 'level' }, 'Level 1');
  const subtitle = createElement('div', { class: 'sub' }, '');
  const boardArea = createElement('div', { class: 'board-area' }, boardView.element);

  // Shown only while a hint is being given. It slides up over the button bar and never moves the board.
  const hintCard = createElement('div', { class: 'hint-card', role: 'status', 'aria-live': 'polite', hidden: true });
  hintCard.addEventListener('click', () => store.dismissHint());
  const toast = createElement('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

  const undoButton = actionButton('undo', 'Undo', ICONS.undo, () => store.undo());
  const redoButton = actionButton('redo', 'Redo', ICONS.redo, () => store.redo());
  const hintButton = actionButton('hint', 'Hint', ICONS.hint, () => store.useHint());
  const revealButton = actionButton('reveal', 'Reveal', ICONS.reveal, () => store.useReveal());
  const restartButton = actionButton('restart', 'Restart', ICONS.restart, async () => {
    if (store.hasUnsavedProgress(store.game?.mode === 'daily' ? 'daily' : 'level')) {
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
    // Keep picks local until Start so the puzzle in hand stays put if the sheet is dismissed.
    let pendingDifficulty = store.difficulty;
    let pendingVariant = store.variant;
    const difficultyControl = createSegmentedControl<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, pendingDifficulty, (to) => {
      pendingDifficulty = to;
    });
    const variantControl = createSegmentedControl<string>(
      definition.variantTitle,
      definition.variants.map((variantInfo) => ({ value: variantInfo.id, label: variantInfo.label })),
      pendingVariant,
      (to) => {
        pendingVariant = to;
      },
    );
    const sheet = context.sheet([
      createElement('h2', null, 'New puzzle'),
      ...(hasVariants ? [createElement('div', { class: 'field-label' }, definition.variantTitle), variantControl.element] : []),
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
              if (store.hasUnsavedProgress('level')) {
                const ok = await context.confirm({
                  title: 'Start a new puzzle?',
                  body: 'Your unfinished puzzle will be replaced. It will not count as completed.',
                  confirmLabel: 'New puzzle',
                  danger: true,
                });
                if (!ok) return;
              }
              if (pendingVariant !== store.variant) store.setVariant(pendingVariant);
              if (pendingDifficulty !== store.difficulty) store.setDifficulty(pendingDifficulty);
              store.showLevel();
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
      createElement('div', { class: 'title' }, levelLabel, subtitle),
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Puzzle menu', html: ICONS.menu, onClick: openMenu }),
    ),
    playArea,
    hintCard,
    toast,
  );

  /* keep the board as large as fits, in its own proportions */
  const fitBoard = (): void => {
    const style = getComputedStyle(boardArea);
    const width = boardArea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = boardArea.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (width > 0 && height > 0) boardView.resize(width, height);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitBoard).observe(boardArea);
  window.addEventListener('resize', fitBoard);
  const visualViewport = window.visualViewport;
  if (visualViewport) {
    visualViewport.addEventListener('resize', fitBoard);
    visualViewport.addEventListener('scroll', fitBoard);
  }

  let shownHintKey = '';
  let hintHideTimer: ReturnType<typeof setTimeout> | undefined;
  function renderHint(): void {
    const hint = store.game?.hint ?? null;
    const hintKey = hint ? `${hint.text}|${store.viewState.actionCount}` : '';
    if (hintKey === shownHintKey) return;
    shownHintKey = hintKey;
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
      hintHideTimer = setTimeout(() => {
        hintCard.hidden = true;
        hintCard.replaceChildren();
      }, 340);
    }
  }

  let shownToastKey = '';
  let toastHideTimer: ReturnType<typeof setTimeout> | undefined;
  let toastDismissTimer: ReturnType<typeof setTimeout> | undefined;
  function renderToast(): void {
    const notice = store.viewState.notice;
    const toastKey = notice ? `${notice.tone}|${notice.text}|${store.viewState.actionCount}` : '';
    if (toastKey === shownToastKey) return;
    shownToastKey = toastKey;
    clearTimeout(toastHideTimer);
    clearTimeout(toastDismissTimer);
    if (notice) {
      toast.textContent = notice.text;
      toast.dataset.tone = notice.tone;
      toast.hidden = false;
      void toast.offsetWidth;
      toast.classList.add('show');
      toastDismissTimer = setTimeout(() => store.dismissHint(), TOAST_DURATION_MS);
    } else {
      toast.classList.remove('show');
      toastHideTimer = setTimeout(() => {
        toast.hidden = true;
      }, 340);
    }
  }

  let completionCard: HTMLElement | null = null;
  let completionTimer: ReturnType<typeof setTimeout> | undefined;
  function renderCompletion(): void {
    const completion = store.viewState.completion;
    if (completion && !completionCard && completionTimer === undefined) {
      // the finished board is shown on its own for a moment before the card comes up
      completionTimer = setTimeout(() => {
        completionTimer = undefined;
        if (store.viewState.completion === completion) showCompletionCard(completion);
      }, COMPLETION_DELAY_MS);
    } else if (!completion) {
      clearTimeout(completionTimer);
      completionTimer = undefined;
      if (completionCard) {
        completionCard.remove();
        completionCard = null;
      }
    }
  }

  function showCompletionCard(completion: Completion): void {
    const isDaily = completion.mode === 'daily';
    const nextLabel = isDaily ? 'Daily puzzles' : 'Next puzzle';
    const nextButton = createElement('button', { type: 'button', class: 'btn-primary', 'aria-label': nextLabel }, nextLabel);
    nextButton.addEventListener('click', async () => {
      if (isDaily) {
        store.closeCompletion();
        context.navigate('daily');
        return;
      }
      if (store.loading) return;
      const spinnerTimer = setTimeout(() => nextButton.classList.add('busy'), 160);
      try {
        await store.nextLevel();
      } finally {
        clearTimeout(spinnerTimer);
        nextButton.classList.remove('busy');
      }
    });
    const title = isDaily ? 'Daily complete' : `Level ${completion.level} complete`;
    const summary = `${formatDuration(completion.elapsedMs)}${completion.noHints ? ' \u00b7 no hints used' : ' \u00b7 solved with a little help'}`;
    const streak = store.streak();
    const streakLine = isDaily && streak > 0 ? createElement('p', { class: 'streak-line' }, createElement('span', { html: ICONS.flame }), `${streak}-day streak`) : null;
    completionCard = createElement(
      'div',
      { class: 'modal docked', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      createElement(
        'div',
        { class: 'card' },
        createElement('h2', null, title),
        createElement('p', { class: completion.noHints ? 'sub good' : 'sub' }, summary),
        streakLine,
        createElement(
          'div',
          { class: 'stack' },
          nextButton,
          createElement(
            'button',
            {
              type: 'button',
              class: 'btn-quiet',
              onClick: () => {
                store.closeCompletion();
                context.navigate('home');
              },
            },
            'Home',
          ),
        ),
      ),
    );
    guardTapThrough(completionCard);
    element.append(completionCard);
  }

  /** The line under the title: the size and difficulty; a daily also shows its day and a running clock. */
  function renderSubtitle(): void {
    const session = store.game;
    if (!session) return;
    const variantPrefix = hasVariants ? `${definition.variants.find((variantInfo) => variantInfo.id === session.puzzle.variant)?.label ?? ''} \u00b7 ` : '';
    const details = `${variantPrefix}${capitalize(session.puzzle.difficulty)} \u00b7 ${definition.sizeLabel(session.puzzle)}`;
    subtitle.textContent = session.mode === 'daily' && session.date ? `${formatDate(session.date)} \u00b7 ${details} \u00b7 ${formatDuration(store.elapsedMs())}` : `${details} \u00b7 ${formatDuration(store.elapsedMs())}`;
  }

  // the clock ticks once a second and is saved every ten seconds while it runs
  let secondsTicked = 0;
  const clockTimer = setInterval(() => {
    if (!element.isConnected) {
      clearInterval(clockTimer);
      return;
    }
    if (!store.clockRunning) return;
    renderSubtitle();
    if (++secondsTicked % 10 === 0) store.checkpoint();
  }, 1000);

  let fittedPuzzleKey = '';
  return {
    element,
    onShow() {
      requestAnimationFrame(fitBoard);
    },
    update() {
      const session = store.game;
      boardView.element.hidden = !session;
      if (session) {
        const key = `${session.puzzle.seed}:${definition.sizeLabel(session.puzzle)}:${session.puzzle.variant}`;
        if (key !== fittedPuzzleKey) {
          fittedPuzzleKey = key;
          requestAnimationFrame(fitBoard);
        }
        levelLabel.textContent = session.mode === 'daily' ? 'Daily' : `Level ${session.level}`;
        renderSubtitle();
        const wrong = store.wrongCells();
        boardView.render({
          puzzle: session.puzzle,
          board: session.board,
          hint: session.hint,
          conflicts: store.conflicts(),
          wrong,
          solved: session.solved,
          revealedCells: session.revealedCells,
        });
        undoButton.disabled = !session.canUndo;
        redoButton.disabled = !session.canRedo;
        hintButton.disabled = session.solved;
        revealButton.disabled = session.solved;
        restartButton.disabled = session.solved;
      } else {
        levelLabel.textContent = `Level ${store.level}`;
        subtitle.textContent = capitalize(store.difficulty);
      }
      hintButton.hidden = !store.settings.hintEnabled;
      revealButton.hidden = !store.settings.revealEnabled;
      renderHint();
      renderToast();
      renderCompletion();
    },
  };
}
