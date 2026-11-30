import { formatTime } from '../timer';
import { h } from './dom';
import { ICONS } from './icons';

export interface DailyListItem {
  difficulty: string;
  label: string;
  status: 'none' | 'playing' | 'done';
  elapsedMs: number;
  noHints: boolean;
  /** Extra text after the label, such as the board size. */
  detail?: string;
}

/** The four daily puzzles of today, one row each, with their state and saved time. */
export function dailyList(onOpen: (difficulty: string) => void): { el: HTMLElement; update(items: DailyListItem[]): void } {
  const el = h('div', { class: 'group entries daily-list', role: 'list', 'aria-label': 'Daily puzzles' });
  const rows = new Map<string, { btn: HTMLButtonElement; ico: HTMLElement; sub: HTMLElement; chip: HTMLElement }>();

  return {
    el,
    update(items) {
      for (const item of items) {
        let row = rows.get(item.difficulty);
        if (!row) {
          const ico = h('span', { class: 'ico' });
          const sub = h('span', { class: 'daily-sub' });
          const chip = h('span', { class: 'chip' });
          const btn = h(
            'button',
            { type: 'button', class: 'entry daily-row', role: 'listitem', 'data-difficulty': item.difficulty, onClick: () => onOpen(item.difficulty) },
            ico,
            h('span', { class: 'name' }, h('span', { class: 'daily-name' }, item.label), sub),
            chip,
          );
          el.append(btn);
          row = { btn, ico, sub, chip };
          rows.set(item.difficulty, row);
        }
        row.btn.dataset.status = item.status;
        row.btn.setAttribute('aria-label', `${item.label} daily puzzle`);
        row.ico.innerHTML = item.status === 'done' ? ICONS.check : ICONS.calendar;
        const clock = item.status === 'none' ? '' : formatTime(item.elapsedMs);
        row.sub.textContent =
          item.status === 'none'
            ? item.detail ?? 'Not started'
            : item.status === 'playing'
              ? `In progress \u00b7 ${clock}`
              : `Solved in ${clock}${item.noHints ? ' \u00b7 no hints' : ''}`;
        row.chip.textContent = item.status === 'none' ? 'Play' : item.status === 'playing' ? 'Resume' : 'View';
      }
    },
  };
}
