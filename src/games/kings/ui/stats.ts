import { DIFFICULTIES } from '../engine/types';
import { totalStats } from '../state/types';
import { ICONS } from '../theme/glyphs';
import type { AppContext } from './app';
import { capitalize, h } from '../../../shared/ui/dom';
import type { Screen } from './screen';

export function createStatsScreen(ctx: AppContext): Screen {
  const { store } = ctx;

  const cell = (stat: string): HTMLElement => h('div', { class: 'num', 'data-stat': stat }, '0');
  const rows = DIFFICULTIES.map((d) => ({
    d,
    completed: cell(`${d}-completed`),
    noHints: cell(`${d}-no-hints`),
  }));
  const totalCompleted = cell('total-completed');
  const totalNoHints = cell('total-no-hints');

  const el = h(
    'section',
    { class: 'stats', 'aria-label': 'Statistics' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close statistics', html: ICONS.close, onClick: () => ctx.navigate('home') }),
      h('span'),
    ),
    h(
      'div',
      { class: 'page' },
      h('h1', null, 'Statistics'),
      h(
        'div',
        { class: 'group stat-table', role: 'table', 'aria-label': 'Levels completed per difficulty' },
        h('div', { class: 'head', role: 'row' }, h('span'), h('span', { role: 'columnheader' }, 'Completed'), h('span', { role: 'columnheader' }, 'No hints')),
        ...rows.map((r) =>
          h('div', { class: 'line', role: 'row', 'data-difficulty': r.d }, h('span', { class: 'name', role: 'rowheader' }, capitalize(r.d)), r.completed, r.noHints),
        ),
        h('div', { class: 'line total', role: 'row' }, h('span', { class: 'name', role: 'rowheader' }, 'Total'), totalCompleted, totalNoHints),
      ),
      h(
        'p',
        { class: 'fine' },
        'Each difficulty counts its own levels. A level counts as completed without hints only if you used neither the Hint nor Reveal King on it. Restart does not count as a hint. Custom games are not counted.',
      ),
    ),
  );

  return {
    el,
    update() {
      for (const r of rows) {
        r.completed.textContent = String(store.data.stats[r.d].completed);
        r.noHints.textContent = String(store.data.stats[r.d].noHints);
      }
      const total = totalStats(store.data.stats);
      totalCompleted.textContent = String(total.completed);
      totalNoHints.textContent = String(total.noHints);
    },
  };
}
