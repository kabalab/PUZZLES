import { segmented } from '../../shared/ui/components';
import { capitalize, h } from '../../shared/ui/dom';
import { ICONS } from '../../shared/ui/icons';
import { DAILY_DIFFICULTIES } from '../../shared/daily';
import { formatTime } from '../../shared/timer';
import { DIFFICULTIES, type Difficulty, type PuzzleBase } from '../def';
import type { KitContext, KitScreen } from './types';

export const DIFFICULTY_OPTIONS = DIFFICULTIES.map((d) => ({ value: d, label: capitalize(d) }));

/** A row of Home that opens another screen. */
export function entryButton(label: string, icon: string, onClick: () => void, chip?: HTMLElement, feature = false): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: feature ? 'entry entry-feature' : 'entry', 'aria-label': label, onClick },
    h('span', { class: 'ico', html: icon }),
    h('span', { class: 'name' }, label),
    chip,
    h('span', { class: 'chev', html: ICONS.chevron }),
  );
}

export function createHomeScreen<P extends PuzzleBase, B>(ctx: KitContext<P, B>): KitScreen {
  const { store, ui } = ctx;
  const { def } = ui;
  const multi = def.variants.length > 1;

  const levelText = h('span');
  const progressChip = h('span', { class: 'chip', hidden: true }, 'In progress');
  const playButton = h('button', { type: 'button', class: 'btn-primary', 'aria-label': 'Play' }, 'Play');

  const variant = segmented<string>(def.variantTitle, def.variants.map((v) => ({ value: v.id, label: v.label })), store.variant, (to) => store.setVariant(to));
  const difficulty = segmented<Difficulty>('Difficulty', DIFFICULTY_OPTIONS, store.difficulty, (to) => store.setDifficulty(to));

  const completed = h('div', { class: 'value', 'data-stat': 'completed' }, '0');
  const noHints = h('div', { class: 'value', 'data-stat': 'no-hints' }, '0');
  const best = h('div', { class: 'value', 'data-stat': 'best' }, '\u2013');
  const statCard = h(
    'button',
    { type: 'button', class: 'stat-card', 'aria-label': 'Statistics', onClick: () => ctx.navigate('stats') },
    h('div', null, completed, h('div', { class: 'label' }, 'Completed')),
    h('div', null, noHints, h('div', { class: 'label' }, 'No hints')),
    h('div', null, best, h('div', { class: 'label' }, 'Best time')),
  );
  statCard.style.setProperty('--cols', '3');

  const dailyChip = h('span', { class: 'chip chip-accent', 'data-stat': 'daily-done' }, '0/4');
  const dailyButton = entryButton('Daily puzzles', ICONS.calendar, () => ctx.navigate('daily'), dailyChip, true);
  const rulesButton = entryButton('How to play', ICONS.rules, () => ctx.navigate('rules'));

  playButton.addEventListener('click', async () => {
    if (store.loading) return;
    // Play starts the selected level; it would replace a different level that has been played on
    if (!store.levelMatchesSelection() && store.hasUnsavedProgress('level')) {
      const ok = await ctx.confirm({
        title: 'Start a new puzzle?',
        body: 'Your unfinished puzzle will be replaced by the one you chose. Puzzles you have completed are not affected.',
        confirmLabel: 'Start new puzzle',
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
        h('div', { class: 'logo-tile', html: ui.logo }),
        h('h1', null, def.name.toUpperCase()),
        h('p', null, ui.tagline),
      ),
      h('div', { class: 'play-block' }, h('div', { class: 'level-line' }, levelText, progressChip), playButton),
      multi ? variant.el : null,
      difficulty.el,
      statCard,
      h('div', { class: 'home-links' }, dailyButton, ...(ui.homeEntries?.(ctx) ?? []), rulesButton),
    ),
  );

  return {
    el,
    update() {
      const label = multi ? `${def.variants.find((v) => v.id === store.variant)?.label ?? ''} \u00b7 ` : '';
      levelText.textContent = `Level ${store.level} \u00b7 ${label}${capitalize(store.difficulty)}`;
      progressChip.hidden = !store.levelMatchesSelection();
      dailyChip.textContent = `${store.dailiesDone(store.today(), def.variants[0]?.id ?? '')}/${DAILY_DIFFICULTIES.length}`;
      variant.set(store.variant);
      difficulty.set(store.difficulty);
      const stats = store.currentStats;
      completed.textContent = String(stats.completed);
      noHints.textContent = String(stats.noHints);
      best.textContent = stats.bestMs === null ? '\u2013' : formatTime(stats.bestMs);
    },
  };
}
