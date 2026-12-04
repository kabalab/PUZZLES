import { dateKey, formatDate, DAILY_DIFFICULTIES } from '../../utils/daily';
import { createDailyList } from '../../ui/dailyList';
import { createStreakBanner } from '../../ui/streakBanner';
import { capitalize, createElement } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import type { Difficulty, PuzzleBase } from '../gameDefinition';
import type { ScreenContext, Screen } from './types';

/**
 * Today's puzzles: four, one for each difficulty. A game with several variants (one ink, two
 * inks) has a set of four for each of them, all shown here, and a day counts once every one is solved.
 * Each puzzle keeps its own board and time, and survives closing the browser.
 */
export function createDailyScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;

  const dateLine = createElement('p', { class: 'daily-date' });
  const streakBanner = createStreakBanner();
  /** Which daily row is opening right now (`variant|difficulty`), so the list can show feedback. */
  let openingKey: string | null = null;
  const sets = definition.variants.map((variantInfo) => {
    const list = createDailyList(async (difficulty) => {
      if (store.loading || openingKey) return;
      openingKey = `${variantInfo.id}|${difficulty}`;
      context.update();
      try {
        await store.openDaily(difficulty as Difficulty, store.today(), variantInfo.id);
        if (store.game?.mode === 'daily') context.navigate('game');
      } finally {
        openingKey = null;
        context.update();
      }
    });
    return { variant: variantInfo.id, list, heading: hasVariants ? createElement('h2', { class: 'daily-set' }, variantInfo.label) : null };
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
      ...sets.flatMap((set) => [set.heading, set.list.element]),
      createElement(
        'p',
        { class: 'fine' },
        `Everyone gets the same ${hasVariants ? `${DAILY_DIFFICULTIES.length * definition.variants.length} puzzles` : 'four puzzles'} each day${hasVariants ? `: ${DAILY_DIFFICULTIES.length} for each ${definition.variantTitle.toLowerCase()} choice` : ''}. Your time is kept while the puzzle is open, even if you close the browser, and each puzzle is saved on this device. A new set arrives at midnight.`,
      ),
    ),
  );

  return {
    element,
    update() {
      const today = dateKey();
      const total = store.dailyTotal();
      const done = store.dailiesDoneAll(today);
      dateLine.textContent = `${formatDate(today)} \u00b7 ${done} of ${total} solved`;
      streakBanner.update(store.streak(), store.bestStreak(), done, total);
      for (const set of sets) {
        set.list.update(
          DAILY_DIFFICULTIES.map((difficulty) => {
            const record = store.dailyRecord(difficulty, today, set.variant);
            const isOpen = store.isOpenDaily(difficulty, today, set.variant);
            return {
              difficulty,
              label: capitalize(difficulty),
              status: record ? record.status : 'none',
              elapsedMs: isOpen ? store.elapsedMs() : (record?.elapsedMs ?? 0),
              noHints: record?.noHints ?? false,
              detail: ui.dailyDetail?.(difficulty),
              opening: openingKey === `${set.variant}|${difficulty}`,
            };
          }),
        );
      }
    },
  };
}
