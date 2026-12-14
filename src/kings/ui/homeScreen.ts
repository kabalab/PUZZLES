import { DIFFICULTIES, type Difficulty } from '../engine/types';
import { ICONS, KING_SVG } from './glyphs';
import type { AppContext } from './kingsApp';
import { createSegmentedControl } from '../../common/ui/components';
import { capitalize, createElement } from '../../common/ui/dom';
import { formatDuration } from '../../common/utils/stopwatch';
import type { Screen } from './screen';

export const DIFFICULTY_OPTIONS = DIFFICULTIES.map((difficulty) => ({ value: difficulty, label: capitalize(difficulty) }));

/** Ask before a difficulty change throws away puzzle progress; returns whether to go ahead. */
export async function confirmDifficultyChange(context: AppContext, to: Difficulty): Promise<boolean> {
  // only a numbered level belongs to a difficulty; a custom puzzle is not affected by this setting
  if (!context.store.hasUnsavedProgress('standard')) return true;
  return context.confirm({
    title: `Switch to ${capitalize(to)}?`,
    body: 'Your unfinished puzzle will be replaced by a new one. Levels you have completed are not affected.',
    confirmLabel: `Switch to ${capitalize(to)}`,
    danger: true,
  });
}

export function createHomeScreen(context: AppContext): Screen {
  const { store } = context;

  const levelText = createElement('span');
  const progressChip = createElement('span', { class: 'chip', hidden: true }, 'In progress');
  const playButton = createElement('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Play' }, 'Play');

  const difficulty = createSegmentedControl<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.difficulty, async (to) => {
    if (to === store.difficulty) return;
    if (!(await confirmDifficultyChange(context, to))) {
      difficulty.setValue(store.difficulty);
      return;
    }
    store.setDifficulty(to);
  });

  // the counters of the difficulty selected above (each difficulty keeps its own)
  const completed = createElement('div', { class: 'value', 'data-stat': 'completed' }, '0');
  const noHints = createElement('div', { class: 'value', 'data-stat': 'no-hints' }, '0');
  const bestTime = createElement('div', { class: 'value', 'data-stat': 'best-time' }, '\u2013');
  const statCard = createElement(
    'button',
    { type: 'button', class: 'stat-card', 'aria-label': 'Statistics' },
    createElement('div', null, completed, createElement('div', { class: 'label' }, 'Completed')),
    createElement('div', null, noHints, createElement('div', { class: 'label' }, 'No hints')),
    createElement('div', null, bestTime, createElement('div', { class: 'label' }, 'Best time')),
  );
  statCard.style.setProperty('--cols', '3');

  const dailyChip = createElement('span', { class: 'chip chip-accent', 'data-stat': 'daily-done' }, '0/4');
  const streakCount = createElement('span', { 'data-stat': 'streak' }, '0');
  const streakChip = createElement('span', { class: 'chip chip-streak', title: 'Daily streak: days in a row with every daily solved' }, createElement('span', { html: ICONS.flame }), streakCount);
  const dailyButton = createElement(
    'button',
    { type: 'button', class: 'entry entry-feature', 'aria-label': 'Daily puzzles' },
    createElement('span', { class: 'ico', html: ICONS.calendar }),
    createElement('span', { class: 'name' }, 'Daily puzzles'),
    createElement('span', { class: 'chips' }, streakChip, dailyChip),
    createElement('span', { class: 'chev', html: ICONS.chevron }),
  );
  dailyButton.addEventListener('click', () => context.navigate('daily'));

  const customChip = createElement('span', { class: 'chip', hidden: true }, 'In progress');
  const customButton = createElement(
    'button',
    { type: 'button', class: 'entry', 'aria-label': 'Custom game' },
    createElement('span', { class: 'ico', html: ICONS.grid }),
    createElement('span', { class: 'name' }, 'Custom game'),
    customChip,
    createElement('span', { class: 'chev', html: ICONS.chevron }),
  );
  customButton.addEventListener('click', () => context.navigate('custom'));

  const rulesButton = createElement(
    'button',
    { type: 'button', class: 'entry', 'aria-label': 'How to play' },
    createElement('span', { class: 'ico', html: ICONS.rules }),
    createElement('span', { class: 'name' }, 'How to play'),
    createElement('span', { class: 'chev', html: ICONS.chevron }),
  );
  rulesButton.addEventListener('click', () => context.navigate('rules'));

  const tutorialButton = createElement(
    'button',
    { type: 'button', class: 'entry', 'aria-label': 'Tutorial', onClick: () => context.navigate('tutorial') },
    createElement('span', { class: 'ico', html: ICONS.tutorial }),
    createElement('span', { class: 'name' }, 'Tutorial'),
    createElement('span', { class: 'chev', html: ICONS.chevron }),
  );

  playButton.addEventListener('click', async () => {
    if (store.loading) return;
    // Play is about numbered levels; it would replace a custom puzzle that has been played on
    if (store.hasUnsavedProgress('custom')) {
      const ok = await context.confirm({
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
    if (store.game) context.navigate('game');
  });
  statCard.addEventListener('click', () => context.navigate('stats'));

  const element = createElement(
    'section',
    { class: 'home', 'aria-label': 'Home' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'All puzzles', html: ICONS.back, onClick: () => context.exit() }),
      createElement(
        'div',
        { class: 'topbar-end' },
        createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Statistics', html: ICONS.stats, onClick: () => context.navigate('stats') }),
        createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Settings', html: ICONS.settings, onClick: () => context.navigate('settings') }),
      ),
    ),
    createElement(
      'main',
      { class: 'home-main' },
      createElement(
        'div',
        { class: 'logo' },
        createElement('div', { class: 'king-wrap', html: KING_SVG }),
        createElement('h1', null, 'KINGS'),
        createElement('p', null, 'One king in every row, column and color.'),
      ),
      createElement('div', { class: 'play-block' }, createElement('div', { class: 'level-line' }, levelText, progressChip), playButton),
      difficulty.element,
      statCard,
      createElement('div', { class: 'home-links' }, dailyButton, customButton, tutorialButton, rulesButton),
    ),
  );

  return {
    element,
    update() {
      levelText.textContent = `Level ${store.level} \u00b7 ${capitalize(store.difficulty)}`;
      progressChip.hidden = !store.hasGameInProgress('standard');
      customChip.hidden = !store.hasGameInProgress('custom');
      dailyChip.textContent = `${store.dailiesDone()}/${DIFFICULTIES.length}`;
      const streak = store.streak();
      streakCount.textContent = String(streak);
      streakChip.classList.toggle('lit', streak > 0);
      streakChip.setAttribute('aria-label', `${streak}-day daily streak`);
      difficulty.setValue(store.difficulty);
      const stats = store.currentStats;
      completed.textContent = String(stats.completed);
      noHints.textContent = String(stats.noHints);
      bestTime.textContent = stats.bestMs === null ? '\u2013' : formatDuration(stats.bestMs);
    },
  };
}
