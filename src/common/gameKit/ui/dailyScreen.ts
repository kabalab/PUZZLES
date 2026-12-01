import { dateKey, formatDate, DAILY_DIFFICULTIES } from '../../utils/daily';
import { createSegmentedControl } from '../../ui/components';
import { createDailyList } from '../../ui/dailyList';
import { capitalize, createElement } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import type { Difficulty, PuzzleBase } from '../gameDefinition';
import type { ScreenContext, Screen } from './types';

/** Today's four puzzles. Each keeps its own board and time, and survives closing the browser. */
export function createDailyScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  const { store, ui } = context;
  const { definition } = ui;
  const hasVariants = definition.variants.length > 1;
  let variant = definition.variants[0]?.id ?? '';

  const dateLine = createElement('p', { class: 'daily-date' });
  const dailyList = createDailyList(async (difficulty) => {
    if (store.loading) return;
    await store.openDaily(difficulty as Difficulty, store.today(), variant);
    if (store.game?.mode === 'daily') context.navigate('game');
  });
  const variantPicker = createSegmentedControl<string>(
    definition.variantTitle,
    definition.variants.map((variantInfo) => ({ value: variantInfo.id, label: variantInfo.label })),
    variant,
    (to) => {
      variant = to;
      context.store.notifyListeners();
    },
  );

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
      hasVariants ? createElement('div', { class: 'daily-variant' }, variantPicker.element) : null,
      dailyList.element,
      createElement(
        'p',
        { class: 'fine' },
        `Everyone gets the same ${hasVariants ? 'puzzles' : 'four puzzles'} each day${hasVariants ? ` (one set for each ${definition.variantTitle.toLowerCase()} choice)` : ''}. Your time is kept while the puzzle is open, even if you close the browser, and each puzzle is saved on this device. A new set arrives at midnight.`,
      ),
    ),
  );

  return {
    element,
    update() {
      const today = dateKey();
      variantPicker.setValue(variant);
      dateLine.textContent = `${formatDate(today)} \u00b7 ${store.dailiesDone(today, variant)} of ${DAILY_DIFFICULTIES.length} solved`;
      dailyList.update(
        DAILY_DIFFICULTIES.map((difficulty) => {
          const record = store.dailyRecord(difficulty, today, variant);
          const isOpen = store.isOpenDaily(difficulty, today, variant);
          return {
            difficulty,
            label: capitalize(difficulty),
            status: record ? record.status : 'none',
            elapsedMs: isOpen ? store.elapsedMs() : (record?.elapsedMs ?? 0),
            noHints: record?.noHints ?? false,
            detail: ui.dailyDetail?.(difficulty),
          };
        }),
      );
    },
  };
}
