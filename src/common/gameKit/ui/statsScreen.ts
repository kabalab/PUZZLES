import { formatDuration } from '../../utils/stopwatch';
import { capitalize, createElement } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { DIFFICULTIES, type PuzzleBase } from '../gameDefinition';
import type { ScreenContext, Screen } from './types';

export function createStatsScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;

  const statCell = (stat: string): HTMLElement => createElement('div', { class: 'num', 'data-stat': stat }, '0');
  const tables = definition.variants.map((variantInfo) => {
    const key = variantInfo.id || 'all';
    const rows = DIFFICULTIES.map((difficulty) => ({
      difficulty,
      completed: statCell(`${key}-${difficulty}-completed`),
      noHints: statCell(`${key}-${difficulty}-no-hints`),
      best: statCell(`${key}-${difficulty}-best`),
    }));
    const total = { completed: statCell(`${key}-total-completed`), noHints: statCell(`${key}-total-no-hints`) };
    const table = createElement(
      'div',
      { class: 'group stat-table wide', role: 'table', 'aria-label': `${variantInfo.label || definition.name} puzzles solved` },
      createElement(
        'div',
        { class: 'head', role: 'row' },
        createElement('span'),
        createElement('span', { role: 'columnheader' }, 'Solved'),
        createElement('span', { role: 'columnheader' }, 'No hints'),
        createElement('span', { role: 'columnheader' }, 'Best'),
      ),
      ...rows.map((row) =>
        createElement('div', { class: 'line', role: 'row', 'data-difficulty': row.difficulty }, createElement('span', { class: 'name', role: 'rowheader' }, capitalize(row.difficulty)), row.completed, row.noHints, row.best),
      ),
      createElement('div', { class: 'line total', role: 'row' }, createElement('span', { class: 'name', role: 'rowheader' }, 'Total'), total.completed, total.noHints, createElement('span')),
    );
    return { variantInfo, rows, total, table };
  });

  const body: HTMLElement[] = [createElement('h1', null, 'Statistics')];
  for (const variantTable of tables) {
    if (hasVariants) body.push(createElement('div', { class: 'group-label' }, variantTable.variantInfo.label));
    body.push(variantTable.table);
  }
  body.push(createElement('p', { class: 'fine' }, ui.statsNote));

  const element = createElement(
    'section',
    { class: 'stats', 'aria-label': 'Statistics' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close statistics', html: ICONS.close, onClick: () => context.navigate('home') }),
      createElement('span'),
    ),
    createElement('div', { class: 'page' }, ...body),
  );

  return {
    element,
    update() {
      for (const variantTable of tables) {
        let completed = 0;
        let noHints = 0;
        for (const row of variantTable.rows) {
          const stat = store.statsFor(variantTable.variantInfo.id, row.difficulty);
          row.completed.textContent = String(stat.completed);
          row.noHints.textContent = String(stat.noHints);
          row.best.textContent = stat.bestMs === null ? '\u2013' : formatDuration(stat.bestMs);
          completed += stat.completed;
          noHints += stat.noHints;
        }
        variantTable.total.completed.textContent = String(completed);
        variantTable.total.noHints.textContent = String(noHints);
      }
    },
  };
}
