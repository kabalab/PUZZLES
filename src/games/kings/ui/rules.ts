import { ICONS } from '../theme/glyphs';
import type { AppContext } from './app';
import { h } from '../../../shared/ui/dom';
import type { Screen } from './screen';

function rule(title: string, body: string): HTMLElement {
  return h('div', { class: 'rule' }, h('h2', null, title), h('p', null, body));
}

export function createRulesScreen(ctx: AppContext): Screen {
  const el = h(
    'section',
    { class: 'rules', 'aria-label': 'How to play' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close how to play', html: ICONS.close, onClick: () => ctx.back() }),
      h('span'),
    ),
    h(
      'div',
      { class: 'page' },
      h('h1', null, 'How to play'),
      h(
        'div',
        { class: 'group rules-list' },
        rule(
          'Place the kings',
          'Put exactly one king in every row, every column and every coloured region.',
        ),
        rule(
          'They may not touch',
          'Two kings may not sit next to each other, not even diagonally. Every surrounding cell of a king must stay empty of kings.',
        ),
        rule(
          'Marks help you think',
          'Click or tap a cell once to put an X on it, or again to clear it. Press and drag (or click and drag) to mark or clear a run of empty cells. Two quick clicks or taps place a king; one click or tap on a king takes it off. Keyboard and assistive technology advance a focused cell through empty, X and king.',
        ),
        rule(
          'Mistakes show up',
          'If two kings share a row, column or region, or if they touch, those cells are outlined at once. The puzzle finishes by itself when every king is placed and none break a rule.',
        ),
        rule(
          'Hints and Reveal',
          'Hint explains a real deduction without naming a king. Reveal King places one correct king and locks it. You can turn either button off in Settings. A setting can also warn you when a king you place is not in the unique solution — that counts as a hint for your statistics.',
        ),
        rule(
          'Daily puzzles',
          'Every day has four puzzles, one for each difficulty, the same for everyone. Each keeps its own board and its own time, which is saved while the puzzle is open (even if you close the browser) and stays on record once you have solved it. They never touch your level counters.',
        ),
        rule(
          'Custom games',
          'Choose any difficulty and a board from 5×5 up to 15×15. Custom puzzles have no level number and are not counted in your statistics. The four standard difficulties keep their own board sizes.',
        ),
      ),
    ),
  );

  return {
    el,
    update() {
      /* static page */
    },
  };
}
