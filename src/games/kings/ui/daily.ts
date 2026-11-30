import { dateKey, prettyDate } from '../../../shared/daily';
import { dailyList } from '../../../shared/ui/dailyList';
import { capitalize, h } from '../../../shared/ui/dom';
import { DIFFICULTIES, type Difficulty } from '../engine/types';
import { ICONS } from '../theme/glyphs';
import type { AppContext } from './app';
import type { Screen } from './screen';

/** Today's four puzzles. Each keeps its own board and time, and survives closing the browser. */
export function createDailyScreen(ctx: AppContext): Screen {
  const { store } = ctx;
  const dateLine = h('p', { class: 'daily-date' });
  const list = dailyList(async (difficulty) => {
    if (store.loading) return;
    await store.openDaily(difficulty as Difficulty);
    if (store.game?.mode === 'daily') ctx.navigate('game');
  });

  const el = h(
    'section',
    { class: 'daily', 'aria-label': 'Daily puzzles' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close daily puzzles', html: ICONS.close, onClick: () => ctx.navigate('home') }),
      h('span'),
    ),
    h(
      'div',
      { class: 'page' },
      h('h1', null, 'Daily puzzles'),
      dateLine,
      list.el,
      h('p', { class: 'fine' }, 'Everyone gets the same four puzzles each day. Your time is kept while the puzzle is open, even if you close the browser, and each puzzle is saved on this device. A new set arrives at midnight.'),
    ),
  );

  return {
    el,
    update() {
      const today = dateKey();
      dateLine.textContent = `${prettyDate(today)} \u00b7 ${store.dailiesDone(today)} of ${DIFFICULTIES.length} solved`;
      list.update(
        DIFFICULTIES.map((d) => {
          const rec = store.dailyRecord(d, today);
          const live = rec?.status === 'playing' && store.game?.mode === 'daily' && store.game.date === today && store.game.puzzle.difficulty === d;
          return {
            difficulty: d,
            label: capitalize(d),
            status: rec ? rec.status : 'none',
            elapsedMs: live ? store.elapsedMs() : (rec?.elapsedMs ?? 0),
            noHints: rec?.noHints ?? false,
          };
        }),
      );
    },
  };
}
