import { DIFFICULTIES } from '../engine/types';
import { totalStats } from '../state/types';
import { ICONS } from './glyphs';
import type { AppContext } from './kingsApp';
import { capitalize, createElement } from '../../common/ui/dom';
import { formatDuration } from '../../common/utils/stopwatch';
import type { Screen } from './screen';

export function createStatsScreen(context: AppContext): Screen {
  const { store } = context;

  const cell = (stat: string): HTMLElement => createElement('div', { class: 'num', 'data-stat': stat }, '0');
  const rows = DIFFICULTIES.map((difficulty) => ({
    d: difficulty,
    completed: cell(`${difficulty}-completed`),
    noHints: cell(`${difficulty}-no-hints`),
    best: cell(`${difficulty}-best`),
  }));
  const totalCompleted = cell('total-completed');
  const totalNoHints = cell('total-no-hints');

  const element = createElement(
    'section',
    { class: 'stats', 'aria-label': 'Statistics' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close statistics', html: ICONS.close, onClick: () => context.navigate('home') }),
      createElement('span'),
    ),
    createElement(
      'div',
      { class: 'page' },
      createElement('h1', null, 'Statistics'),
      createElement(
        'div',
        { class: 'group stat-table wide', role: 'table', 'aria-label': 'Levels completed per difficulty' },
        createElement(
          'div',
          { class: 'head', role: 'row' },
          createElement('span'),
          createElement('span', { role: 'columnheader' }, 'Completed'),
          createElement('span', { role: 'columnheader' }, 'No hints'),
          createElement('span', { role: 'columnheader' }, 'Best'),
        ),
        ...rows.map((row) =>
          createElement('div', { class: 'line', role: 'row', 'data-difficulty': row.d }, createElement('span', { class: 'name', role: 'rowheader' }, capitalize(row.d)), row.completed, row.noHints, row.best),
        ),
        createElement('div', { class: 'line total', role: 'row' }, createElement('span', { class: 'name', role: 'rowheader' }, 'Total'), totalCompleted, totalNoHints, createElement('span')),
      ),
      createElement(
        'p',
        { class: 'fine' },
        'Each difficulty counts its own levels. Best time is the fastest numbered level finish. A level counts as completed without hints only if you used neither the Hint nor Reveal King on it. Restart does not count as a hint. Custom games are not counted.',
      ),
    ),
  );

  return {
    element,
    update() {
      for (const row of rows) {
        const stat = store.data.stats[row.d];
        row.completed.textContent = String(stat.completed);
        row.noHints.textContent = String(stat.noHints);
        row.best.textContent = stat.bestMs === null ? '\u2013' : formatDuration(stat.bestMs);
      }
      const total = totalStats(store.data.stats);
      totalCompleted.textContent = String(total.completed);
      totalNoHints.textContent = String(total.noHints);
    },
  };
}
