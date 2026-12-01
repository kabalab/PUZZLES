/**
 * A hands-on tutorial: a few short steps, each with a sentence or two of rules and (usually) a
 * tiny live board to try them on. A step with a task says when it is done, but Next is always
 * there, so a player who knows the rules can skip through. The board itself is the game's own
 * view, driven by a `TutorialPlayer`.
 */
import { createElement } from '../ui/dom';
import { ICONS } from '../ui/icons';
import './tutorial.css';

export interface TutorialStep<TStage> {
  title: string;
  /** The rule, in plain words. */
  text: string;
  /** What to try on the board. A step without a task is just read. */
  task?: string;
  /** Said once the task is done. */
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
  /** Has the player done what the step asks? */
  done(stage: TStage): boolean;
}

export interface TutorialOptions<TStage> {
  /** "Inkflow": the heading says "How to play Inkflow". */
  gameName: string;
  steps(): TutorialStep<TStage>[];
  /** Build the player; it must call `changed` after every move. */
  createPlayer(changed: () => void): TutorialPlayer<TStage>;
  /** Called when the tutorial is opened. */
  onOpen?(): void;
  /** Leave the tutorial (finished or skipped). */
  close(): void;
}

export interface TutorialScreen {
  element: HTMLElement;
  update(): void;
  onShow(): void;
  onHide(): void;
}

export function createTutorialScreen<TStage>(options: TutorialOptions<TStage>): TutorialScreen {
  let steps: TutorialStep<TStage>[] = [];
  let index = 0;
  let open = false;

  const player = options.createPlayer(() => refreshTask());

  const stepLabel = createElement('div', { class: 'sub' }, '');
  const dots = createElement('div', { class: 'tutorial-dots', 'aria-hidden': 'true' });
  const boardArea = createElement('div', { class: 'tutorial-board' }, player.element);
  const titleText = createElement('h2', null, '');
  const bodyText = createElement('p', { class: 'tutorial-text' }, '');
  const taskText = createElement('p', { class: 'tutorial-task', role: 'status', 'aria-live': 'polite' });
  const card = createElement('div', { class: 'tutorial-card' }, titleText, bodyText, taskText);

  const backButton = createElement('button', { type: 'button', class: 'btn-quiet', onClick: () => go(index - 1) }, 'Back');
  const nextButton = createElement('button', { type: 'button', class: 'btn-primary', onClick: () => (index >= steps.length - 1 ? options.close() : go(index + 1)) }, 'Next');
  const skipButton = createElement('button', { type: 'button', class: 'tutorial-skip', onClick: () => options.close() }, 'Skip tutorial');

  const element = createElement(
    'section',
    { class: 'tutorial', 'aria-label': `How to play ${options.gameName}` },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close tutorial', html: ICONS.close, onClick: () => options.close() }),
      createElement('div', { class: 'title' }, createElement('div', { class: 'level' }, `How to play ${options.gameName}`), stepLabel),
      skipButton,
    ),
    createElement('main', { class: 'tutorial-main' }, dots, boardArea, card),
    createElement('nav', { class: 'tutorial-nav' }, backButton, nextButton),
  );

  const fitBoard = (): void => {
    const width = boardArea.clientWidth;
    const height = boardArea.clientHeight;
    if (width > 0 && height > 0) player.resize(width, height);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitBoard).observe(boardArea);

  function refreshTask(): void {
    const step = steps[index];
    if (!step) return;
    const done = !!step.task && !!step.stage && player.done(step.stage);
    taskText.hidden = !step.task;
    taskText.classList.toggle('done', done);
    taskText.replaceChildren(createElement('span', { class: 'tutorial-task-icon', html: done ? ICONS.check : ICONS.play }), createElement('span', null, done ? (step.doneText ?? 'Well done!') : (step.task ?? '')));
    nextButton.classList.toggle('ready', done);
  }

  function go(to: number): void {
    if (steps.length === 0) return;
    index = Math.max(0, Math.min(steps.length - 1, to));
    const step = steps[index] as TutorialStep<TStage>;
    stepLabel.textContent = `Step ${index + 1} of ${steps.length}`;
    titleText.textContent = step.title;
    bodyText.textContent = step.text;
    boardArea.hidden = !step.stage;
    element.classList.toggle('text-only', !step.stage);
    if (step.stage) player.load(step.stage);
    refreshTask();
    backButton.disabled = index === 0;
    nextButton.textContent = index === steps.length - 1 ? 'Finish' : 'Next';
    dots.replaceChildren(...steps.map((_, i) => createElement('span', { class: i === index ? 'on' : i < index ? 'past' : '' })));
    requestAnimationFrame(() => fitBoard());
  }

  return {
    element,
    // the tutorial's boards are its own, so nothing in the store changes what it shows
    update() {},
    onShow() {
      // shown again without being left (the tab came back): carry on where the player was
      if (open) return;
      open = true;
      steps = options.steps();
      options.onOpen?.();
      go(0);
    },
    onHide() {
      open = false;
    },
  };
}
