/** The Drawings screen: every board you have solved leaves its ink shape here. */
import type { KitContext, KitScreen } from '../../../kit/ui/types';
import { formatTime } from '../../../shared/timer';
import { capitalize, h } from '../../../shared/ui/dom';
import { ICONS } from '../../../shared/ui/icons';
import { GALLERY_LIMIT, type Drawing, type InkExtra } from '../extra';
import type { InkBoard, InkPuzzle } from '../engine/types';
import { drawingSvg } from './drawing';

type Ctx = KitContext<InkPuzzle, InkBoard>;

const KIND_LABEL: Record<Drawing['kind'], string> = { level: 'Puzzle', daily: 'Daily', ribbon: 'Ribbon' };

export const galleryOf = (ctx: Ctx): Drawing[] => ((ctx.store.data.extra as Partial<InkExtra>).gallery ?? []) as Drawing[];

const describe = (d: Drawing): string => `${KIND_LABEL[d.kind]} \u00b7 ${capitalize(d.difficulty)} \u00b7 ${d.n}\u00d7${d.n}`;

export function createGalleryScreen(ctx: Ctx): KitScreen {
  const { store } = ctx;
  const count = h('p', { class: 'daily-date' });
  const grid = h('div', { class: 'drawing-grid' });
  const empty = h('p', { class: 'fine', hidden: true }, 'Solve a puzzle and its ink shape will be kept here.');
  let signature = '';

  function open(d: Drawing): void {
    const sheet = ctx.sheet([
      h('h2', null, describe(d)),
      h('div', { class: 'drawing-large', html: drawingSvg({ n: d.n, cells: d.cells }, 'drawing big') }),
      h('p', { class: 'fine' }, `${d.inks === 2 ? 'Two inks' : 'One ink'} \u00b7 solved in ${formatTime(d.elapsedMs)}${d.at ? ` \u00b7 ${new Date(d.at).toLocaleDateString()}` : ''}`),
      h(
        'div',
        { class: 'stack' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn-quiet danger',
            onClick: () => {
              const extra = store.data.extra as Partial<InkExtra>;
              extra.gallery = (extra.gallery ?? []).filter((x) => x.id !== d.id);
              store.save();
              sheet.close();
              store.emit();
            },
          },
          'Remove drawing',
        ),
      ),
    ]);
  }

  const el = h(
    'section',
    { class: 'gallery', 'aria-label': 'Drawings' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close drawings', html: ICONS.close, onClick: () => ctx.navigate('home') }),
      h('span'),
    ),
    h('div', { class: 'page' }, h('h1', null, 'Drawings'), count, empty, grid, h('p', { class: 'fine' }, `Each solved board leaves a drawing. The latest ${GALLERY_LIMIT} are kept on this device.`)),
  );

  return {
    el,
    update() {
      const list = galleryOf(ctx);
      count.textContent = list.length === 0 ? '' : `${list.length} ${list.length === 1 ? 'drawing' : 'drawings'}`;
      empty.hidden = list.length > 0;
      const sig = list.map((d) => d.id).join(',') + store.setting('palette', '');
      if (sig === signature) return;
      signature = sig;
      grid.replaceChildren(
        ...list.map((d) =>
          h(
            'button',
            { type: 'button', class: 'drawing-card', 'aria-label': describe(d), onClick: () => open(d) },
            h('span', { class: 'drawing-frame', html: drawingSvg({ n: d.n, cells: d.cells }) }),
            h('span', { class: 'drawing-tag' }, describe(d)),
          ),
        ),
      );
    },
  };
}
