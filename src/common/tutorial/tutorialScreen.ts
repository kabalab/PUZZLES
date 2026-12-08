/**
 * Warm-up boards, not a guided lesson: one rule line, a tiny puzzle, auto-advance when solved.
 */
import { createElement } from '../ui/dom';
import { ICONS } from '../ui/icons';
import './tutorial.css';

export interface TutorialStep<TStage> {
  /** The rule in a few words. */
  title: string;
  /** Optional extra line — usually leave it out. */
  text?: string;
  /** @deprecated Prefer letting the board teach; kept for older steps. */
  task?: string;
  /** @deprecated Prefer silent auto-advance. */
  doneText?: string;
  /** The board to show; none for a text-only step. */
  stage?: TStage;
}

/** Shows a step's board and lets the player play on it. */
export interface TutorialPlayer<TStage> {
  element: HTMLElement;
  /** Put the step's board on show, in its starting position. */
  load(stage: TStage): void;
  /** Fit the board into this many pixels. */
  resize(width: number, height: number): void;
  /** Has the player cleared this board? */
  done(stage: TStage): boolean;
}

export interface TutorialOptions<TStage> {
  gameName: string;
  steps(): TutorialStep<TStage>[];
  createPlayer(changed: () => void): TutorialPlayer<TStage>;
  onOpen?(): void;
  close(): void;
}

export interface TutorialScreen {
  element: HTMLElement;
  update(): void;
  onShow(): void;
  onHide(): void;
}

const ADVANCE_MS = 420;

export function createTutorialScreen<TStage>(options: TutorialOptions<TStage>): TutorialScreen {
  let steps: TutorialStep<TStage>[] = [];
  let index = 0;
  let open = false;
  let advanceTimer: ReturnType<typeof setTimeout> | null = null;
  let advancedForIndex = -1;

  const player = options.createPlayer(() => refreshDone());

  const stepLabel = createElement('div', { class: 'sub' }, '');
  const dots = createElement('div', { class: 'tutorial-dots', 'aria-hidden': 'true' });
  const boardArea = createElement('div', { class: 'tutorial-board' }, player.element);
  const ruleText = createElement('p', { class: 'tutorial-rule' }, '');
  const skipButton = createElement('button', { type: 'button', class: 'tutorial-skip', onClick: () => options.close() }, 'Skip');
  const nextButton = createElement('button', { type: 'button', class: 'btn-primary tutorial-play', onClick: () => advance() }, 'Next');

  const element = createElement(
    'section',
    { class: 'tutorial', 'aria-label': options.gameName },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', html: ICONS.close, onClick: () => options.close() }),
      createElement('div', { class: 'title' }, createElement('div', { class: 'level' }, options.gameName), stepLabel),
      skipButton,
    ),
    createElement('main', { class: 'tutorial-main' }, dots, boardArea, ruleText),
    createElement('nav', { class: 'tutorial-nav' }, nextButton),
  );

  const fitBoard = (): void => {
    const width = boardArea.clientWidth;
    const height = boardArea.clientHeight;
    if (width > 0 && height > 0) player.resize(width, height);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitBoard).observe(boardArea);

  function clearAdvance(): void {
    if (advanceTimer !== null) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
  }

  function advance(): void {
    clearAdvance();
    if (index >= steps.length - 1) options.close();
    else go(index + 1);
  }

  function refreshDone(): void {
    const step = steps[index];
    if (!step?.stage) return;
    const done = player.done(step.stage);
    const last = index >= steps.length - 1;
    ruleText.classList.toggle('done', done);
    nextButton.classList.toggle('ready', done);
    nextButton.textContent = last ? 'Play' : done ? 'Next' : 'Skip step';

    if (done && advancedForIndex !== index) {
      advancedForIndex = index;
      clearAdvance();
      advanceTimer = setTimeout(() => {
        advanceTimer = null;
        advance();
      }, ADVANCE_MS);
    }
  }

  function go(to: number): void {
    if (steps.length === 0) return;
    clearAdvance();
    index = Math.max(0, Math.min(steps.length - 1, to));
    advancedForIndex = -1;
    const step = steps[index] as TutorialStep<TStage>;
    stepLabel.textContent = `${index + 1}/${steps.length}`;
    const extra = step.text?.trim();
    ruleText.textContent = extra ? `${step.title} — ${extra}` : step.title;
    ruleText.classList.remove('done');
    boardArea.hidden = !step.stage;
    element.classList.toggle('text-only', !step.stage);
    if (step.stage) player.load(step.stage);
    nextButton.textContent = index >= steps.length - 1 ? 'Play' : 'Skip step';
    nextButton.classList.remove('ready');
    dots.replaceChildren(...steps.map((_, i) => createElement('span', { class: i === index ? 'on' : i < index ? 'past' : '' })));
    refreshDone();
    requestAnimationFrame(() => fitBoard());
  }

  return {
    element,
    update() {},
    onShow() {
      if (open) return;
      open = true;
      steps = options.steps();
      options.onOpen?.();
      go(0);
    },
    onHide() {
      open = false;
      clearAdvance();
    },
  };
}
