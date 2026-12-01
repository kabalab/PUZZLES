import { createSegmentedControl } from '../../ui/components';
import { capitalize, createElement } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { formatDuration } from '../../utils/stopwatch';
import { DIFFICULTIES, type Difficulty, type PuzzleBase } from '../gameDefinition';
import type { ScreenContext, Screen } from './types';

export const DIFFICULTY_OPTIONS = DIFFICULTIES.map((difficulty) => ({ value: difficulty, label: capitalize(difficulty) }));

/** A row of Home that opens another screen. */
export function entryButton(label: string, icon: string, onClick: () => void, chip?: HTMLElement, feature = false): HTMLButtonElement {
  return createElement(
    'button',
    { type: 'button', class: feature ? 'entry entry-feature' : 'entry', 'aria-label': label, onClick },
    createElement('span', { class: 'ico', html: icon }),
    createElement('span', { class: 'name' }, label),
    chip,
    createElement('span', { class: 'chev', html: ICONS.chevron }),
  );
}

export function createHomeScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;

  const levelText = createElement('span');
  const progressChip = createElement('span', { class: 'chip', hidden: true }, 'In progress');
  const playButton = createElement('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Play' }, 'Play');

  const variantControl = createSegmentedControl<string>(definition.variantTitle, definition.variants.map((variantInfo) => ({ value: variantInfo.id, label: variantInfo.label })), store.variant, (to) => store.setVariant(to));
  const difficultyControl = createSegmentedControl<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.difficulty, (to) => store.setDifficulty(to));

  const completedValue = createElement('div', { class: 'value', 'data-stat': 'completed' }, '0');
  const noHintsValue = createElement('div', { class: 'value', 'data-stat': 'no-hints' }, '0');
  const bestTimeValue = createElement('div', { class: 'value', 'data-stat': 'best' }, '\u2013');
  const statCard = createElement(
    'button',
    { type: 'button', class: 'stat-card', 'aria-label': 'Statistics', onClick: () => context.navigate('stats') },
    createElement('div', null, completedValue, createElement('div', { class: 'label' }, 'Completed')),
    createElement('div', null, noHintsValue, createElement('div', { class: 'label' }, 'No hints')),
    createElement('div', null, bestTimeValue, createElement('div', { class: 'label' }, 'Best time')),
  );
  statCard.style.setProperty('--cols', '3');

  const dailyChip = createElement('span', { class: 'chip chip-accent', 'data-stat': 'daily-done' }, '0/4');
  const streakCount = createElement('span', { 'data-stat': 'streak' }, '0');
  const streakChip = createElement('span', { class: 'chip chip-streak', title: 'Daily streak: days in a row with every daily solved' }, createElement('span', { html: ICONS.flame }), streakCount);
  const dailyButton = entryButton('Daily puzzles', ICONS.calendar, () => context.navigate('daily'), createElement('span', { class: 'chips' }, streakChip, dailyChip), true);
  const rulesButton = entryButton('How to play', ICONS.rules, () => context.navigate('rules'));
  const tutorialButton = ui.tutorial ? entryButton('Tutorial', ICONS.tutorial, () => context.navigate('tutorial')) : null;

  playButton.addEventListener('click', async () => {
    if (store.loading) return;
    // Play starts the selected level; it would replace a different level that has been played on
    if (!store.levelMatchesSelection() && store.hasUnsavedProgress('level')) {
      const ok = await context.confirm({
        title: 'Start a new puzzle?',
        body: 'Your unfinished puzzle will be replaced by the one you chose. Puzzles you have completed are not affected.',
        confirmLabel: 'Start new puzzle',
        danger: true,
      });
      if (!ok) return;
    }
    const spinnerTimer = setTimeout(() => playButton.classList.add('busy'), 160);
    try {
      await store.play();
    } finally {
      clearTimeout(spinnerTimer);
      playButton.classList.remove('busy');
    }
    if (store.game) context.navigate('game');
  });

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
        createElement('div', { class: 'logo-tile', html: ui.logo }),
        createElement('h1', null, definition.name.toUpperCase()),
        createElement('p', null, ui.tagline),
      ),
      createElement('div', { class: 'play-block' }, createElement('div', { class: 'level-line' }, levelText, progressChip), playButton),
      hasVariants ? variantControl.element : null,
      difficultyControl.element,
      statCard,
      createElement('div', { class: 'home-links' }, dailyButton, ...(ui.homeEntries?.(context) ?? []), tutorialButton, rulesButton),
    ),
  );

  return {
    element,
    update() {
      const label = hasVariants ? `${definition.variants.find((variantInfo) => variantInfo.id === store.variant)?.label ?? ''} \u00b7 ` : '';
      levelText.textContent = `Level ${store.level} \u00b7 ${label}${capitalize(store.difficulty)}`;
      progressChip.hidden = !store.levelMatchesSelection();
      dailyChip.textContent = `${store.dailiesDoneAll(store.today())}/${store.dailyTotal()}`;
      const streak = store.streak();
      streakCount.textContent = String(streak);
      streakChip.classList.toggle('lit', streak > 0);
      streakChip.setAttribute('aria-label', `${streak}-day daily streak`);
      variantControl.setValue(store.variant);
      difficultyControl.setValue(store.difficulty);
      const stats = store.currentStats;
      completedValue.textContent = String(stats.completed);
      noHintsValue.textContent = String(stats.noHints);
      bestTimeValue.textContent = stats.bestMs === null ? '\u2013' : formatDuration(stats.bestMs);
    },
  };
}
