import { createElement } from './dom';
import { ICONS } from './icons';

export interface StreakBanner {
  element: HTMLElement;
  update(current: number, best: number, solvedToday: number, total: number): void;
}

/** The streak on a Daily screen: days in a row, the best run, and what today still needs. */
export function createStreakBanner(): StreakBanner {
  const count = createElement('span', { class: 'streak-count' }, '0');
  const label = createElement('span', { class: 'streak-label' }, 'day streak');
  const note = createElement('span', { class: 'streak-note' });
  const element = createElement(
    'div',
    { class: 'streak-banner', role: 'status' },
    createElement('span', { class: 'streak-flame', html: ICONS.flame }),
    createElement('span', { class: 'streak-text' }, createElement('span', { class: 'streak-main' }, count, label), note),
  );
  return {
    element,
    update(current, best, solvedToday, total) {
      count.textContent = String(current);
      element.classList.toggle('lit', current > 0);
      const left = total - solvedToday;
      const todayText = left === 0 ? 'Today is done.' : `Solve ${left === total ? total === 4 ? 'all four' : `all ${total}` : `the other ${left}`} today to ${current > 0 ? 'keep it going' : 'start one'}.`;
      note.textContent = best > 0 ? `${todayText} Best: ${best} ${best === 1 ? 'day' : 'days'}.` : todayText;
    },
  };
}
