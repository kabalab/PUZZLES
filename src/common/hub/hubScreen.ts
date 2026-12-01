import { dateKey, peekDailyProgress, formatDate } from '../utils/daily';
import { siteTheme, type Theme } from '../ui/theme';
import { confirmSheet, openSheet, createSegmentedControl } from '../ui/components';
import { createElement } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { peekStreak } from '../utils/streak';
import { GAMES } from './gameRegistry';

const SETTINGS_ICON =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.1"/><circle cx="9" cy="17" r="2.1"/></svg>';
const CHEVRON_ICON =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>';

/** Every key this site writes, for "Delete all data". */
function allSiteStorageKeys(): string[] {
  const keys = new Set<string>(['puzzles.theme', 'kings.theme']);
  for (const game of GAMES) keys.add(game.storageKey);
  return Array.from(keys);
}

export interface HubScreen {
  element: HTMLElement;
  /** Re-read daily badges (call whenever the hub becomes visible). */
  refresh(): void;
}

export function createHubScreen(host: HTMLElement): HubScreen {
  const dateLine = createElement('p', { class: 'hub-date' });

  const cards = GAMES.map((game) => {
    const badge = createElement('span', { class: 'chip hub-badge' });
    const streakCount = createElement('span', null, '0');
    const streak = createElement('span', { class: 'chip chip-streak hub-streak' }, createElement('span', { html: ICONS.flame }), streakCount);
    const link = createElement(
      'a',
      { class: 'hub-card', href: `#/${game.id}`, 'data-game': game.id, 'aria-label': `${game.name}: ${game.tagline}` },
      createElement('span', { class: 'hub-icon', html: game.icon }),
      createElement(
        'span',
        { class: 'hub-text' },
        createElement('span', { class: 'hub-name' }, game.name),
        createElement('span', { class: 'hub-tag' }, game.tagline),
        createElement('span', { class: 'hub-chips' }, badge, streak),
      ),
      createElement('span', { class: 'chev', html: CHEVRON_ICON }),
    );
    return { game, link, badge, streak, streakCount };
  });

  const openSettings = (): void => {
    const themeControl = createSegmentedControl<Theme>(
      'Theme',
      [
        { value: 'dark', label: 'Dark' },
        { value: 'light', label: 'Light' },
      ],
      siteTheme.get(),
      (value) => siteTheme.set(value),
    );
    const sheet = openSheet(host, [
      createElement('h2', null, 'Site settings'),
      createElement('div', { class: 'field-label' }, 'Theme'),
      themeControl.element,
      createElement(
        'p',
        { class: 'fine hub-fine' },
        'Each game has its own settings, statistics and daily records, kept in this browser. Everything works offline, with no ads, accounts or tracking.',
      ),
      createElement(
        'div',
        { class: 'stack' },
        createElement(
          'button',
          {
            type: 'button',
            class: 'btn-quiet danger',
            'aria-label': 'Delete all data',
            onClick: async () => {
              const confirmed = await confirmSheet(host, {
                title: 'Delete all data?',
                body: 'This erases the progress, statistics, daily records and settings of every game on this device. It cannot be undone.',
                confirmLabel: 'Delete everything',
                danger: true,
              });
              if (!confirmed) return;
              try {
                for (const key of allSiteStorageKeys()) localStorage.removeItem(key);
              } catch {
                /* storage unavailable */
              }
              sheet.close();
              location.hash = '#/';
              location.reload();
            },
          },
          'Delete all data',
        ),
        createElement('button', { type: 'button', class: 'btn-quiet', onClick: () => sheet.close() }, 'Done'),
      ),
    ]);
  };

  const element = createElement(
    'section',
    { class: 'hub', 'aria-label': 'Puzzles' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('span'),
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Site settings', html: SETTINGS_ICON, onClick: openSettings }),
    ),
    createElement(
      'main',
      { class: 'hub-main' },
      createElement('div', { class: 'hub-title' }, createElement('h1', null, 'PUZZLES'), createElement('p', null, 'Daily and endless logic puzzles. Offline, free, no accounts.'), dateLine),
      createElement('nav', { class: 'hub-list', 'aria-label': 'Games' }, ...cards.map((card) => card.link)),
    ),
  );

  return {
    element,
    refresh() {
      dateLine.textContent = `Today \u00b7 ${formatDate(dateKey())}`;
      for (const { game, badge, streak, streakCount } of cards) {
        const progress = peekDailyProgress(game.storageKey, dateKey(), game.dailyCount);
        badge.hidden = false;
        badge.dataset.state = progress.done === progress.total ? 'done' : progress.done + progress.playing > 0 ? 'some' : 'none';
        badge.textContent = progress.done === progress.total ? 'Daily complete' : `Daily ${progress.done}/${progress.total}`;
        const days = peekStreak(game.storageKey);
        streakCount.textContent = String(days);
        streak.classList.toggle('lit', days > 0);
        streak.setAttribute('aria-label', `${days}-day daily streak`);
      }
    },
  };
}
