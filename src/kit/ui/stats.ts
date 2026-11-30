import { formatTime } from '../../shared/timer';
import { capitalize, h } from '../../shared/ui/dom';
import { ICONS } from '../../shared/ui/icons';
import { DIFFICULTIES, type PuzzleBase } from '../def';
import type { KitContext, KitScreen } from './types';

export function createStatsScreen<P extends PuzzleBase, B>(ctx: KitContext<P, B>): KitScreen {
  const { store, ui } = ctx;
  const { def } = ui;
  const multi = def.variants.length > 1;

  const cell = (stat: string): HTMLElement => h('div', { class: 'num', 'data-stat': stat }, '0');
  const tables = def.variants.map((v) => {
    const key = v.id || 'all';
    const rows = DIFFICULTIES.map((d) => ({
      d,
      completed: cell(`${key}-${d}-completed`),
      noHints: cell(`${key}-${d}-no-hints`),
      best: cell(`${key}-${d}-best`),
    }));
    const total = { completed: cell(`${key}-total-completed`), noHints: cell(`${key}-total-no-hints`) };
    const table = h(
      'div',
      { class: 'group stat-table wide', role: 'table', 'aria-label': `${v.label || def.name} puzzles solved` },
      h(
        'div',
        { class: 'head', role: 'row' },
        h('span'),
        h('span', { role: 'columnheader' }, 'Solved'),
        h('span', { role: 'columnheader' }, 'No hints'),
        h('span', { role: 'columnheader' }, 'Best'),
      ),
      ...rows.map((r) =>
        h('div', { class: 'line', role: 'row', 'data-difficulty': r.d }, h('span', { class: 'name', role: 'rowheader' }, capitalize(r.d)), r.completed, r.noHints, r.best),
      ),
      h('div', { class: 'line total', role: 'row' }, h('span', { class: 'name', role: 'rowheader' }, 'Total'), total.completed, total.noHints, h('span')),
    );
    return { v, rows, total, table };
  });

  const body: HTMLElement[] = [h('h1', null, 'Statistics')];
  for (const t of tables) {
    if (multi) body.push(h('div', { class: 'group-label' }, t.v.label));
    body.push(t.table);
  }
  body.push(h('p', { class: 'fine' }, ui.statsNote));

  const el = h(
    'section',
    { class: 'stats', 'aria-label': 'Statistics' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close statistics', html: ICONS.close, onClick: () => ctx.navigate('home') }),
      h('span'),
    ),
    h('div', { class: 'page' }, ...body),
  );

  return {
    el,
    update() {
      for (const t of tables) {
        let completed = 0;
        let noHints = 0;
        for (const r of t.rows) {
          const stat = store.statsFor(t.v.id, r.d);
          r.completed.textContent = String(stat.completed);
          r.noHints.textContent = String(stat.noHints);
          r.best.textContent = stat.bestMs === null ? '\u2013' : formatTime(stat.bestMs);
          completed += stat.completed;
          noHints += stat.noHints;
        }
        t.total.completed.textContent = String(completed);
        t.total.noHints.textContent = String(noHints);
      }
    },
  };
}
