/** The Drawings screen: every board you have solved leaves its ink shape here. */
import type { ScreenContext, Screen } from '../../common/gameKit/ui/types';
import { formatDuration } from '../../common/utils/stopwatch';
import { capitalize, createElement } from '../../common/ui/dom';
import { ICONS } from '../../common/ui/icons';
import { GALLERY_LIMIT, type Drawing, type InkExtra } from '../saveData';
import type { InkBoard, InkPuzzle } from '../engine/types';
import { drawingSvg } from './drawing';

type InkContext = ScreenContext<InkPuzzle, InkBoard>;

const KIND_LABEL: Record<Drawing['kind'], string> = { level: 'Puzzle', daily: 'Daily', ribbon: 'Ribbon' };

export const galleryOf = (context: InkContext): Drawing[] => ((context.store.data.extra as Partial<InkExtra>).gallery ?? []) as Drawing[];

const describeDrawing = (drawing: Drawing): string => `${KIND_LABEL[drawing.kind]} \u00b7 ${capitalize(drawing.difficulty)} \u00b7 ${drawing.n}\u00d7${drawing.n}`;

export function createGalleryScreen(context: InkContext): Screen {
  const { store } = context;
  const count = createElement('p', { class: 'daily-date' });
  const grid = createElement('div', { class: 'drawing-grid' });
  const empty = createElement('p', { class: 'fine', hidden: true }, 'Solve a puzzle and its ink shape will be kept here.');
  let signature = '';

  function open(drawing: Drawing): void {
    const sheet = context.sheet([
      createElement('h2', null, describeDrawing(drawing)),
      createElement('div', { class: 'drawing-large', html: drawingSvg({ n: drawing.n, cells: drawing.cells }, 'drawing big') }),
      createElement('p', { class: 'fine' }, `${drawing.inks === 2 ? 'Two inks' : 'One ink'} \u00b7 solved in ${formatDuration(drawing.elapsedMs)}${drawing.at ? ` \u00b7 ${new Date(drawing.at).toLocaleDateString()}` : ''}`),
      createElement(
        'div',
        { class: 'stack' },
        createElement(
          'button',
          {
            type: 'button',
            class: 'btn-quiet danger',
            onClick: () => {
              const extra = store.data.extra as Partial<InkExtra>;
              extra.gallery = (extra.gallery ?? []).filter((item) => item.id !== drawing.id);
              store.save();
              sheet.close();
              store.notifyListeners();
            },
          },
          'Remove drawing',
        ),
      ),
    ]);
  }

  const element = createElement(
    'section',
    { class: 'gallery', 'aria-label': 'Drawings' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close drawings', html: ICONS.close, onClick: () => context.navigate('home') }),
      createElement('span'),
    ),
    createElement('div', { class: 'page' }, createElement('h1', null, 'Drawings'), count, empty, grid, createElement('p', { class: 'fine' }, `Each solved board leaves a drawing. The latest ${GALLERY_LIMIT} are kept on this device.`)),
  );

  return {
    element,
    update() {
      const drawings = galleryOf(context);
      count.textContent = drawings.length === 0 ? '' : `${drawings.length} ${drawings.length === 1 ? 'drawing' : 'drawings'}`;
      empty.hidden = drawings.length > 0;
      const nextSignature = drawings.map((drawing) => drawing.id).join(',') + store.setting('palette', '');
      if (nextSignature === signature) return;
      signature = nextSignature;
      grid.replaceChildren(
        ...drawings.map((drawing) =>
          createElement(
            'button',
            { type: 'button', class: 'drawing-card', 'aria-label': describeDrawing(drawing), onClick: () => open(drawing) },
            createElement('span', { class: 'drawing-frame', html: drawingSvg({ n: drawing.n, cells: drawing.cells }) }),
            createElement('span', { class: 'drawing-tag' }, describeDrawing(drawing)),
          ),
        ),
      );
    },
  };
}
