import { MAX_SIZE, MIN_SIZE, type Difficulty } from '../engine/types';
import { ICONS } from './glyphs';
import type { AppContext } from './kingsApp';
import { createSegmentedControl } from '../../common/ui/components';
import { capitalize, createElement } from '../../common/ui/dom';
import { DIFFICULTY_OPTIONS } from './homeScreen';
import type { Screen } from './screen';

/** Custom games use the full engine range (5–15). Standard difficulties keep their own sizes. */
const SIZES = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i);
/** Where a size sits along the slider, from 0 (smallest) to 1 (largest). */
const along = (size: number): number => (size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);

/** What each difficulty asks of you, in a few words (the grading is explained in kings/research.md). */
const BLURB: Record<Difficulty, string> = {
  easy: 'Only basic eliminations.',
  medium: 'Needs two regions or lines reasoned about together.',
  hard: 'Needs three at once, or a short what-if chain.',
  expert: 'Needs long what-if chains.',
};

export function createCustomScreen(context: AppContext): Screen {
  const { store } = context;

  const blurb = createElement('p', { class: 'blurb' });
  const difficulty = createSegmentedControl<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.data.custom.difficulty, (chosen) =>
    store.setCustom({ difficulty: chosen }),
  );
  // the board size is chosen by sliding, and the preview follows the thumb while it moves
  const slider = createElement('input', {
    type: 'range',
    class: 'slider',
    min: String(MIN_SIZE),
    max: String(MAX_SIZE),
    step: '1',
    value: String(store.data.custom.size),
    'aria-label': 'Board size',
  });
  slider.addEventListener('input', () => store.setCustom({ size: Number(slider.value) }));
  const ticks = SIZES.map((size) => {
    const tick = createElement('span', { 'data-tick': size }, String(size));
    tick.style.setProperty('--p', String(along(size)));
    return tick;
  });
  const sliderBox = createElement('div', { class: 'slider-box' }, slider, createElement('div', { class: 'ticks', 'aria-hidden': 'true' }, ...ticks));
  const preview = createElement('div', { class: 'size-preview', 'aria-hidden': 'true' });
  const caption = createElement('div', { class: 'size-caption', 'data-caption': 'size' });

  const start = createElement('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Start custom game' }, 'Start');
  const resume = createElement('button', { type: 'button', class: 'btn-quiet', 'aria-label': 'Resume custom game', hidden: true }, 'Resume');

  start.addEventListener('click', async () => {
    if (store.loading) return;
    if (store.hasUnsavedProgress()) {
      const ok = await context.confirm({
        title: 'Start a new puzzle?',
        body: 'Your unfinished puzzle will be replaced. It will not count as completed.',
        confirmLabel: 'Start',
        danger: true,
      });
      if (!ok) return;
    }
    const spinner = setTimeout(() => start.classList.add('busy'), 160);
    try {
      await store.startCustom();
    } finally {
      clearTimeout(spinner);
      start.classList.remove('busy');
    }
    if (store.game) context.navigate('game');
  });
  resume.addEventListener('click', () => {
    store.showMain();
    context.navigate('game');
  });

  const element = createElement(
    'section',
    { class: 'custom', 'aria-label': 'Custom game' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close custom game', html: ICONS.close, onClick: () => context.back() }),
      createElement('span'),
    ),
    createElement(
      'div',
      { class: 'page' },
      createElement('h1', null, 'Custom game'),
      createElement('div', { class: 'group-label' }, 'Difficulty'),
      createElement('div', { class: 'group' }, difficulty.element, blurb),
      createElement('div', { class: 'group-label' }, 'Board size'),
      createElement('div', { class: 'group size-group' }, sliderBox, createElement('div', { class: 'size-row' }, preview, caption)),
      createElement('div', { class: 'stack' }, start, resume),
      createElement('p', { class: 'fine' }, 'Custom puzzles have no level number and are not counted in your statistics.'),
    ),
  );

  let previewFor = 0;
  return {
    element,
    update() {
      const { difficulty: chosenDifficulty, size } = store.data.custom;
      difficulty.setValue(chosenDifficulty);
      if (slider.value !== String(size)) slider.value = String(size);
      slider.style.setProperty('--p', String(along(size)));
      slider.setAttribute('aria-valuetext', `${size} by ${size}`);
      for (const tick of ticks) tick.classList.toggle('on', Number(tick.dataset.tick) === size);
      blurb.textContent = BLURB[chosenDifficulty];
      caption.textContent = `${size} \u00d7 ${size}`;
      if (previewFor !== size) {
        previewFor = size;
        preview.style.setProperty('--n', String(size));
        preview.replaceChildren(...Array.from({ length: size * size }, () => createElement('span')));
      }
      const game = store.game;
      const open = store.hasGameInProgress('custom') && !!game;
      resume.hidden = !open;
      if (open && game) resume.textContent = `Resume ${capitalize(game.puzzle.difficulty)} \u00b7 ${game.puzzle.n}\u00d7${game.puzzle.n}`;
    },
  };
}
