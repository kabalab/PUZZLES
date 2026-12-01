import { createElement } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import type { PuzzleBase } from '../gameDefinition';
import type { ScreenContext, Screen } from './types';

export function createRulesScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  const { ui } = context;
  const element = createElement(
    'section',
    { class: 'rules', 'aria-label': 'How to play' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close how to play', html: ICONS.close, onClick: () => context.back() }),
      createElement('span'),
    ),
    createElement(
      'div',
      { class: 'page' },
      createElement('h1', null, 'How to play'),
      createElement('div', { class: 'group rules-list' }, ...ui.rules.map((rule) => createElement('div', { class: 'rule' }, createElement('h2', null, rule.title), createElement('p', null, rule.body)))),
    ),
  );
  return { element, update() {} };
}
