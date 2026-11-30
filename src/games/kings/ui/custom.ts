import { MAX_SIZE, MIN_SIZE, type Difficulty } from '../engine/types';
import { ICONS } from '../theme/glyphs';
import type { AppContext } from './app';
import { segmented } from '../../../shared/ui/components';
import { capitalize, h } from '../../../shared/ui/dom';
import { DIFFICULTY_OPTIONS } from './home';
import type { Screen } from './screen';

/** Custom games use the full engine range (5–15). Standard difficulties keep their own sizes. */
const SIZES = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i);
/** Where a size sits along the slider, from 0 (smallest) to 1 (largest). */
const along = (n: number): number => (n - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);

/** What each difficulty asks of you, in a few words (the grading is explained in research/kings.md). */
const BLURB: Record<Difficulty, string> = {
  easy: 'Only basic eliminations.',
  medium: 'Needs two regions or lines reasoned about together.',
  hard: 'Needs three at once, or a short what-if chain.',
  expert: 'Needs long what-if chains.',
};

export function createCustomScreen(ctx: AppContext): Screen {
  const { store } = ctx;

  const blurb = h('p', { class: 'blurb' });
  const difficulty = segmented<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.data.custom.difficulty, (d) =>
    store.setCustom({ difficulty: d }),
  );
  // the board size is chosen by sliding, and the preview follows the thumb while it moves
  const slider = h('input', {
    type: 'range',
    class: 'slider',
    min: String(MIN_SIZE),
    max: String(MAX_SIZE),
    step: '1',
    value: String(store.data.custom.size),
    'aria-label': 'Board size',
  });
  slider.addEventListener('input', () => store.setCustom({ size: Number(slider.value) }));
  const ticks = SIZES.map((n) => {
    const tick = h('span', { 'data-tick': n }, String(n));
    tick.style.setProperty('--p', String(along(n)));
    return tick;
  });
  const sliderBox = h('div', { class: 'slider-box' }, slider, h('div', { class: 'ticks', 'aria-hidden': 'true' }, ...ticks));
  const preview = h('div', { class: 'size-preview', 'aria-hidden': 'true' });
  const caption = h('div', { class: 'size-caption', 'data-caption': 'size' });

  const start = h('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Start custom game' }, 'Start');
  const resume = h('button', { type: 'button', class: 'btn-quiet', 'aria-label': 'Resume custom game', hidden: true }, 'Resume');

  start.addEventListener('click', async () => {
    if (store.loading) return;
    if (store.hasUnsavedProgress()) {
      const ok = await ctx.confirm({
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
    if (store.game) ctx.navigate('game');
  });
  resume.addEventListener('click', () => {
    store.showMain();
    ctx.navigate('game');
  });

  const el = h(
    'section',
    { class: 'custom', 'aria-label': 'Custom game' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close custom game', html: ICONS.close, onClick: () => ctx.back() }),
      h('span'),
    ),
    h(
      'div',
      { class: 'page' },
      h('h1', null, 'Custom game'),
      h('div', { class: 'group-label' }, 'Difficulty'),
      h('div', { class: 'group' }, difficulty.el, blurb),
      h('div', { class: 'group-label' }, 'Board size'),
      h('div', { class: 'group size-group' }, sliderBox, h('div', { class: 'size-row' }, preview, caption)),
      h('div', { class: 'stack' }, start, resume),
      h('p', { class: 'fine' }, 'Custom puzzles have no level number and are not counted in your statistics.'),
    ),
  );

  let previewFor = 0;
  return {
    el,
    update() {
      const { difficulty: d, size: n } = store.data.custom;
      difficulty.set(d);
      if (slider.value !== String(n)) slider.value = String(n);
      slider.style.setProperty('--p', String(along(n)));
      slider.setAttribute('aria-valuetext', `${n} by ${n}`);
      for (const tick of ticks) tick.classList.toggle('on', Number(tick.dataset.tick) === n);
      blurb.textContent = BLURB[d];
      caption.textContent = `${n} \u00d7 ${n}`;
      if (previewFor !== n) {
        previewFor = n;
        preview.style.setProperty('--n', String(n));
        preview.replaceChildren(...Array.from({ length: n * n }, () => h('span')));
      }
      const g = store.game;
      const open = store.hasGameInProgress('custom') && !!g;
      resume.hidden = !open;
      if (open && g) resume.textContent = `Resume ${capitalize(g.puzzle.difficulty)} \u00b7 ${g.puzzle.n}\u00d7${g.puzzle.n}`;
    },
  };
}
