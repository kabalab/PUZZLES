import { dateKey, peekDailies, prettyDate } from '../shared/daily';
import { siteTheme, type Theme } from '../shared/theme';
import { confirmSheet, openSheet, segmented } from '../shared/ui/components';
import { h } from '../shared/ui/dom';
import { GAMES } from './registry';

const SETTINGS_ICON =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.1"/><circle cx="9" cy="17" r="2.1"/></svg>';
const CHEVRON =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>';

/** Every key this site writes, for "Delete all data". */
function siteKeys(): string[] {
  const keys = new Set<string>(['puzzles.theme', 'kings.theme']);
  for (const g of GAMES) keys.add(g.storageKey);
  return Array.from(keys);
}

export interface Hub {
  el: HTMLElement;
  /** Re-read daily badges (call whenever the hub becomes visible). */
  refresh(): void;
}

export function createHub(host: HTMLElement): Hub {
  const dateLine = h('p', { class: 'hub-date' });

  const cards = GAMES.map((game) => {
    const badge = h('span', { class: 'chip hub-badge' });
    const link = h(
      'a',
      { class: 'hub-card', href: `#/${game.id}`, 'data-game': game.id, 'aria-label': `${game.name}: ${game.tagline}` },
      h('span', { class: 'hub-icon', html: game.icon }),
      h('span', { class: 'hub-text' }, h('span', { class: 'hub-name' }, game.name), h('span', { class: 'hub-tag' }, game.tagline), badge),
      h('span', { class: 'chev', html: CHEVRON }),
    );
    return { game, link, badge };
  });

  const openSettings = (): void => {
    const theme = segmented<Theme>(
      'Theme',
      [
        { value: 'dark', label: 'Dark' },
        { value: 'light', label: 'Light' },
      ],
      siteTheme.get(),
      (value) => siteTheme.set(value),
    );
    const sheet = openSheet(host, [
      h('h2', null, 'Site settings'),
      h('div', { class: 'field-label' }, 'Theme'),
      theme.el,
      h(
        'p',
        { class: 'fine hub-fine' },
        'Each game has its own settings, statistics and daily records, kept in this browser. Everything works offline, with no ads, accounts or tracking.',
      ),
      h(
        'div',
        { class: 'stack' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn-quiet danger',
            'aria-label': 'Delete all data',
            onClick: async () => {
              const ok = await confirmSheet(host, {
                title: 'Delete all data?',
                body: 'This erases the progress, statistics, daily records and settings of every game on this device. It cannot be undone.',
                confirmLabel: 'Delete everything',
                danger: true,
              });
              if (!ok) return;
              try {
                for (const key of siteKeys()) localStorage.removeItem(key);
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
        h('button', { type: 'button', class: 'btn-quiet', onClick: () => sheet.close() }, 'Done'),
      ),
    ]);
  };

  const el = h(
    'section',
    { class: 'hub', 'aria-label': 'Puzzles' },
    h(
      'header',
      { class: 'topbar' },
      h('span'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Site settings', html: SETTINGS_ICON, onClick: openSettings }),
    ),
    h(
      'main',
      { class: 'hub-main' },
      h('div', { class: 'hub-title' }, h('h1', null, 'PUZZLES'), h('p', null, 'Daily and endless logic puzzles. Offline, free, no accounts.'), dateLine),
      h('nav', { class: 'hub-list', 'aria-label': 'Games' }, ...cards.map((c) => c.link)),
    ),
  );

  return {
    el,
    refresh() {
      dateLine.textContent = `Today \u00b7 ${prettyDate(dateKey())}`;
      for (const { game, badge } of cards) {
        const d = peekDailies(game.storageKey);
        badge.hidden = false;
        badge.dataset.state = d.done === d.total ? 'done' : d.done + d.playing > 0 ? 'some' : 'none';
        badge.textContent = d.done === d.total ? 'Daily complete' : `Daily ${d.done}/${d.total}`;
      }
    },
  };
}
