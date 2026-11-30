import { dateKey, prettyDate, DAILY_DIFFICULTIES } from '../../shared/daily';
import { segmented } from '../../shared/ui/components';
import { dailyList } from '../../shared/ui/dailyList';
import { capitalize, h } from '../../shared/ui/dom';
import { ICONS } from '../../shared/ui/icons';
import type { Difficulty, PuzzleBase } from '../def';
import type { KitContext, KitScreen } from './types';

/** Today's four puzzles. Each keeps its own board and time, and survives closing the browser. */
export function createDailyScreen<P extends PuzzleBase, B>(ctx: KitContext<P, B>): KitScreen {
  const { store, ui } = ctx;
  const { def } = ui;
  const multi = def.variants.length > 1;
  let variant = def.variants[0]?.id ?? '';

  const dateLine = h('p', { class: 'daily-date' });
  const list = dailyList(async (difficulty) => {
    if (store.loading) return;
    await store.openDaily(difficulty as Difficulty, store.today(), variant);
    if (store.game?.mode === 'daily') ctx.navigate('game');
  });
  const picker = segmented<string>(
    def.variantTitle,
    def.variants.map((v) => ({ value: v.id, label: v.label })),
    variant,
    (to) => {
      variant = to;
      ctx.store.emit();
    },
  );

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
      multi ? h('div', { class: 'daily-variant' }, picker.el) : null,
      list.el,
      h(
        'p',
        { class: 'fine' },
        `Everyone gets the same ${multi ? 'puzzles' : 'four puzzles'} each day${multi ? ` (one set for each ${def.variantTitle.toLowerCase()} choice)` : ''}. Your time is kept while the puzzle is open, even if you close the browser, and each puzzle is saved on this device. A new set arrives at midnight.`,
      ),
    ),
  );

  return {
    el,
    update() {
      const today = dateKey();
      picker.set(variant);
      dateLine.textContent = `${prettyDate(today)} \u00b7 ${store.dailiesDone(today, variant)} of ${DAILY_DIFFICULTIES.length} solved`;
      list.update(
        DAILY_DIFFICULTIES.map((d) => {
          const rec = store.dailyRecord(d, today, variant);
          const live = store.isLive(d, today, variant);
          return {
            difficulty: d,
            label: capitalize(d),
            status: rec ? rec.status : 'none',
            elapsedMs: live ? store.elapsedMs() : (rec?.elapsedMs ?? 0),
            noHints: rec?.noHints ?? false,
            detail: ui.dailyDetail?.(d),
          };
        }),
      );
    },
  };
}
