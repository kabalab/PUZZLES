import { dateKey, formatDate } from '../../common/utils/daily';
import { createDailyList } from '../../common/ui/dailyList';
import { createStreakBanner } from '../../common/ui/streakBanner';
import { capitalize, createElement } from '../../common/ui/dom';
import { DIFFICULTIES, type Difficulty } from '../engine/types';
import { ICONS } from './glyphs';
import type { AppContext } from './kingsApp';
import type { Screen } from './screen';

/** Today's four puzzles. Each keeps its own board and time, and survives closing the browser. */
export function createDailyScreen(context: AppContext): Screen {
  const { store } = context;
  const dateLine = createElement('p', { class: 'daily-date' });
  const streakBanner = createStreakBanner();
  let opening: Difficulty | null = null;

  const paint = (): void => {
    const today = dateKey();
    dateLine.textContent = `${formatDate(today)} \u00b7 ${store.dailiesDone(today)} of ${DIFFICULTIES.length} solved`;
    streakBanner.update(store.streak(), store.data.streak.best, store.dailiesDone(today), DIFFICULTIES.length);
    list.update(
      DIFFICULTIES.map((difficulty) => {
        const rec = store.dailyRecord(difficulty, today);
        const live = rec?.status === 'playing' && store.game?.mode === 'daily' && store.game.date === today && store.game.puzzle.difficulty === difficulty;
        return {
          difficulty,
          label: capitalize(difficulty),
          status: rec ? rec.status : 'none',
          elapsedMs: live ? store.elapsedMs() : (rec?.elapsedMs ?? 0),
          noHints: rec?.noHints ?? false,
          opening: opening === difficulty,
        };
      }),
    );
  };

  const list = createDailyList(async (difficulty) => {
    if (store.loading || opening) return;
    opening = difficulty as Difficulty;
    paint();
    try {
      await store.openDaily(difficulty as Difficulty);
      if (store.game?.mode === 'daily') context.navigate('game');
    } finally {
      opening = null;
      paint();
    }
  });

  const element = createElement(
    'section',
    { class: 'daily', 'aria-label': 'Daily puzzles' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close daily puzzles', html: ICONS.close, onClick: () => context.navigate('home') }),
      createElement('span'),
    ),
    createElement(
      'div',
      { class: 'page' },
      createElement('h1', null, 'Daily puzzles'),
      dateLine,
      streakBanner.element,
      list.element,
      createElement('p', { class: 'fine' }, 'Everyone gets the same four puzzles each day. Your time is kept while the puzzle is open, even if you close the browser, and each puzzle is saved on this device. A new set arrives at midnight.'),
    ),
  );

  return {
    element,
    update: paint,
  };
}
