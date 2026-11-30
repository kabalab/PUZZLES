import { DIFFICULTIES, type Difficulty } from '../engine/types';
import { ICONS, KING_SVG } from '../theme/glyphs';
import type { AppContext } from './app';
import { segmented } from '../../../shared/ui/components';
import { capitalize, h } from '../../../shared/ui/dom';
import type { Screen } from './screen';

export const DIFFICULTY_OPTIONS = DIFFICULTIES.map((d) => ({ value: d, label: capitalize(d) }));

/** Ask before a difficulty change throws away puzzle progress; returns whether to go ahead. */
export async function confirmDifficultyChange(ctx: AppContext, to: Difficulty): Promise<boolean> {
  // only a numbered level belongs to a difficulty; a custom puzzle is not affected by this setting
  if (!ctx.store.hasUnsavedProgress('standard')) return true;
  return ctx.confirm({
    title: `Switch to ${capitalize(to)}?`,
    body: 'Your unfinished puzzle will be replaced by a new one. Levels you have completed are not affected.',
    confirmLabel: `Switch to ${capitalize(to)}`,
    danger: true,
  });
}

export function createHomeScreen(ctx: AppContext): Screen {
  const { store } = ctx;

  const levelText = h('span');
  const progressChip = h('span', { class: 'chip', hidden: true }, 'In progress');
  const playButton = h('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Play' }, 'Play');

  const difficulty = segmented<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.difficulty, async (to) => {
    if (to === store.difficulty) return;
    if (!(await confirmDifficultyChange(ctx, to))) {
      difficulty.set(store.difficulty);
      return;
    }
    store.setDifficulty(to);
  });

  // the counters of the difficulty selected above (each difficulty keeps its own)
  const completed = h('div', { class: 'value', 'data-stat': 'completed' }, '0');
  const noHints = h('div', { class: 'value', 'data-stat': 'no-hints' }, '0');
  const statCard = h(
    'button',
    { type: 'button', class: 'stat-card', 'aria-label': 'Statistics' },
    h('div', null, completed, h('div', { class: 'label' }, 'Completed')),
    h('div', null, noHints, h('div', { class: 'label' }, 'No hints')),
  );
  statCard.style.setProperty('--cols', '2');

  const dailyChip = h('span', { class: 'chip chip-accent', 'data-stat': 'daily-done' }, '0/4');
  const dailyButton = h(
    'button',
    { type: 'button', class: 'entry entry-feature', 'aria-label': 'Daily puzzles' },
    h('span', { class: 'ico', html: ICONS.calendar }),
    h('span', { class: 'name' }, 'Daily puzzles'),
    dailyChip,
    h('span', { class: 'chev', html: ICONS.chevron }),
  );
  dailyButton.addEventListener('click', () => ctx.navigate('daily'));

  const customChip = h('span', { class: 'chip', hidden: true }, 'In progress');
  const customButton = h(
    'button',
    { type: 'button', class: 'entry', 'aria-label': 'Custom game' },
    h('span', { class: 'ico', html: ICONS.grid }),
    h('span', { class: 'name' }, 'Custom game'),
    customChip,
    h('span', { class: 'chev', html: ICONS.chevron }),
  );
  customButton.addEventListener('click', () => ctx.navigate('custom'));

  const rulesButton = h(
    'button',
    { type: 'button', class: 'entry', 'aria-label': 'How to play' },
    h('span', { class: 'ico', html: ICONS.rules }),
    h('span', { class: 'name' }, 'How to play'),
    h('span', { class: 'chev', html: ICONS.chevron }),
  );
  rulesButton.addEventListener('click', () => ctx.navigate('rules'));

  playButton.addEventListener('click', async () => {
    if (store.loading) return;
    // Play is about numbered levels; it would replace a custom puzzle that has been played on
    if (store.hasUnsavedProgress('custom')) {
      const ok = await ctx.confirm({
        title: 'Start a level?',
        body: 'Your unfinished custom puzzle will be replaced.',
        confirmLabel: 'Start a level',
        danger: true,
      });
      if (!ok) return;
    }
    const spinner = setTimeout(() => playButton.classList.add('busy'), 160);
    try {
      await store.play();
    } finally {
      clearTimeout(spinner);
      playButton.classList.remove('busy');
    }
    if (store.game) ctx.navigate('game');
  });
  statCard.addEventListener('click', () => ctx.navigate('stats'));

  const el = h(
    'section',
    { class: 'home', 'aria-label': 'Home' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'All puzzles', html: ICONS.back, onClick: () => ctx.exit() }),
      h(
        'div',
        { class: 'topbar-end' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Statistics', html: ICONS.stats, onClick: () => ctx.navigate('stats') }),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Settings', html: ICONS.settings, onClick: () => ctx.navigate('settings') }),
      ),
    ),
    h(
      'main',
      { class: 'home-main' },
      h(
        'div',
        { class: 'logo' },
        h('div', { class: 'king-wrap', html: KING_SVG }),
        h('h1', null, 'KINGS'),
        h('p', null, 'One king in every row, column and color.'),
      ),
      h('div', { class: 'play-block' }, h('div', { class: 'level-line' }, levelText, progressChip), playButton),
      difficulty.el,
      statCard,
      h('div', { class: 'home-links' }, dailyButton, customButton, rulesButton),
    ),
  );

  return {
    el,
    update() {
      levelText.textContent = `Level ${store.level} \u00b7 ${capitalize(store.difficulty)}`;
      progressChip.hidden = !store.hasGameInProgress('standard');
      customChip.hidden = !store.hasGameInProgress('custom');
      dailyChip.textContent = `${store.dailiesDone()}/${DIFFICULTIES.length}`;
      difficulty.set(store.difficulty);
      completed.textContent = String(store.currentStats.completed);
      noHints.textContent = String(store.currentStats.noHints);
    },
  };
}
