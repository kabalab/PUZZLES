import { h } from '../../shared/ui/dom';
import { ICONS } from '../../shared/ui/icons';
import type { PuzzleBase } from '../def';
import type { KitContext, KitScreen } from './types';

export function createRulesScreen<P extends PuzzleBase, B>(ctx: KitContext<P, B>): KitScreen {
  const { ui } = ctx;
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
      h('div', { class: 'group rules-list' }, ...ui.rules.map((r) => h('div', { class: 'rule' }, h('h2', null, r.title), h('p', null, r.body)))),
    ),
  );
  return { el, update() {} };
}
