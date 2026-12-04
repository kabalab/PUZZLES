import { formatDuration } from '../utils/stopwatch';
import { createElement } from './dom';
import { ICONS } from './icons';

export interface DailyListItem {
  difficulty: string;
  label: string;
  status: 'none' | 'playing' | 'done';
  elapsedMs: number;
  noHints: boolean;
  /** Extra text after the label, such as the board size. */
  detail?: string;
  /** True while this row's puzzle is being generated / opened. */
  opening?: boolean;
}

/** The four daily puzzles of today, one row each, with their state and saved time. */
export function createDailyList(onOpen: (difficulty: string) => void): { element: HTMLElement; update(items: DailyListItem[]): void } {
  const element = createElement('div', { class: 'group entries daily-list', role: 'list', 'aria-label': 'Daily puzzles' });
  const rows = new Map<string, { button: HTMLButtonElement; icon: HTMLElement; subtitle: HTMLElement; chip: HTMLElement }>();

  return {
    element,
    update(items) {
      for (const item of items) {
        let row = rows.get(item.difficulty);
        if (!row) {
          const icon = createElement('span', { class: 'ico' });
          const subtitle = createElement('span', { class: 'daily-sub' });
          const chip = createElement('span', { class: 'chip' });
          const button = createElement(
            'button',
            { type: 'button', class: 'entry daily-row', role: 'listitem', 'data-difficulty': item.difficulty, onClick: () => onOpen(item.difficulty) },
            icon,
            createElement('span', { class: 'name' }, createElement('span', { class: 'daily-name' }, item.label), subtitle),
            chip,
          );
          element.append(button);
          row = { button, icon, subtitle, chip };
          rows.set(item.difficulty, row);
        }
        const opening = !!item.opening;
        row.button.dataset.status = opening ? 'opening' : item.status;
        row.button.disabled = opening;
        row.button.setAttribute('aria-label', opening ? `Opening ${item.label} daily puzzle` : `${item.label} daily puzzle`);
        row.button.setAttribute('aria-busy', opening ? 'true' : 'false');
        row.icon.innerHTML = item.status === 'done' && !opening ? ICONS.check : ICONS.calendar;
        const elapsedText = item.status === 'none' ? '' : formatDuration(item.elapsedMs);
        row.subtitle.textContent = opening
          ? 'Opening\u2026'
          : item.status === 'none'
            ? item.detail ?? 'Not started'
            : item.status === 'playing'
              ? `In progress \u00b7 ${elapsedText}`
              : `Solved in ${elapsedText}${item.noHints ? ' \u00b7 no hints' : ''}`;
        row.chip.textContent = opening ? '…' : item.status === 'none' ? 'Play' : item.status === 'playing' ? 'Resume' : 'View';
      }
    },
  };
}
