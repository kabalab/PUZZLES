import type { GameUi, ScreenContext } from '../../common/gameKit/ui/types';
import { entryButton } from '../../common/gameKit/ui/homeScreen';
import { applyTheme, siteTheme } from '../../common/ui/theme';
import { createElement } from '../../common/ui/dom';
import { ICONS } from '../../common/ui/icons';
import { createPickerRow, createToggleRow } from '../../common/ui/settingsLayout';
import { SIZES, type InkBoard, type InkPuzzle } from '../engine/types';
import { addDrawing, defaultExtra, type InkExtra } from '../saveData';
import { inkflowDefinition } from '../gameDefinition';
import { RibbonController } from './ribbon/ribbonController';
import { createRibbonScreen } from './ribbon/ribbonScreen';
import { createInkBoardView, SETTING_FLOW, SETTING_PALETTE } from './boardView';
import { drawingSvg } from './drawing';
import { createGalleryScreen, galleryOf } from './galleryScreen';
import { DEFAULT_PALETTE, PALETTES, paletteSwatch, setActivePalette } from './palette';
import { inkflowTutorial } from './tutorial';

type InkContext = ScreenContext<InkPuzzle, InkBoard>;

const controllers = new WeakMap<object, RibbonController>();

/** One ribbon controller per mounted game (the Home entry and the Ribbon screen share it). */
export function ribbonOf(context: InkContext): RibbonController {
  let controller = controllers.get(context.store);
  if (!controller) {
    controller = new RibbonController(context.store, context.source);
    controllers.set(context.store, controller);
  }
  return controller;
}

const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M14 14h12v10h8v10" fill="none" stroke="var(--ink-a)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M14 34h6" fill="none" stroke="var(--ink-b)" stroke-width="7" stroke-linecap="round"/></svg>`;

export function extraOf(store: InkContext['store']): InkExtra {
  const saved = store.data.extra as Partial<InkExtra>;
  if (!saved.ribbons) Object.assign(store.data.extra, defaultExtra());
  return store.data.extra as InkExtra;
}

export const inkflowUi: GameUi<InkPuzzle, InkBoard> = {
  definition: inkflowDefinition,
  tagline: 'Draw one flowing shape in ink.',
  logo: LOGO,
  rules: [
    { title: 'The goal', body: 'Fill some cells with ink so that all the ink forms one single shape. The cells touching along a side must be joined: there are no loose islands.' },
    {
      title: 'The numbers',
      body: 'A number sits in an empty cell and describes the ink in the eight cells around it (corners included), read in a circle. Each digit is the length of one unbroken run of inked cells, so "3" means three inked cells in a row around it, and "3 1" means a run of three and a separate single cell, with empty cells between them. A 0 means no ink around it at all.',
    },
    { title: 'No blocks', body: 'Ink may never fill a whole 2\u00d72 square. A shape is a path or a branching ribbon, never a thick patch.' },
    {
      title: 'Two inks',
      body: 'With two inks you draw two shapes, one in each colour. Each ink must form one single shape; the two inks are free to touch each other. The numbers are coloured: the digits in each ink\u2019s colour describe the runs of that ink only. If a number shows only one colour, there is none of the other ink around it; a plain 0 means neither ink.',
    },
    {
      title: 'Marking',
      body: 'Tap a cell to ink it, tap again to clear it. Drag across empty cells to paint, or drag across ink to wipe it away. Double-click a cell to mark it empty with a dot. With two inks: tap for the first colour, double-click or hold for the second, then tap again for a dot. Numbered cells are fixed. With Auto-X on, the cells around a finished number are crossed out for you.',
    },
    {
      title: 'Ribbon',
      body: 'The ribbon is an endless chain of 6\u00d76 boards joined into one long strip. The ink you leave along the bottom of a board carries on into the top of the next, which you can see waiting below. Solve a board to reveal the next one\u2019s numbers.',
    },
    { title: 'Hints', body: 'A hint names the clearest next step and explains the rule behind it. Using a hint or Reveal means the puzzle no longer counts as solved without help.' },
  ],
  tutorial: inkflowTutorial,
  assist: { name: 'Mark empty cells', description: 'After you ink a cell, mark as empty the cells that can no longer hold ink because of the numbers and the 2\u00d72 rule.' },
  hintDescription: 'Show the Hint button. A hint names the next sure step and the rule behind it.',
  revealDescription: 'Show the Reveal button, which fixes a wrong cell or fills in one correct cell.',
  deleteSummary: 'your Inkflow progress, ribbons, drawings, statistics, daily records and settings',
  statsNote: 'Daily puzzles and ribbon boards are not counted in these totals.',
  createBoardView: (host) => createInkBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: 'Ink colours',
        className: 'glyph-group',
        rows: [
          createPickerRow(
            'Ink colours',
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value),
          ),
          createToggleRow('Flowing ink', 'Join neighbouring ink cells into one smooth shape. Turn it off to see every cell on its own.', () => store.setting(SETTING_FLOW, true), (on) => store.setSetting(SETTING_FLOW, on)),
        ],
      },
    ];
  },
  completionBadge: (session) => `<div class="badge-drawing">${drawingSvg({ n: session.puzzle.n, cells: session.puzzle.solution }, 'drawing big')}</div>`,
  dailyDetail: (difficulty) => {
    const size = SIZES[difficulty as keyof typeof SIZES];
    return size ? `${size}\u00d7${size}` : '';
  },
  homeEntries(context) {
    const controller = ribbonOf(context);
    const chip = createElement('span', { class: 'chip', hidden: true });
    const gallery = createElement('span', { class: 'chip', hidden: true });
    const refresh = (): void => {
      const kind = context.store.variant === 'two' ? 'two' : 'one';
      const done = controller.solvedCount(kind);
      chip.hidden = !controller.has(kind);
      chip.textContent = `${done} solved`;
      const drawingCount = galleryOf(context).length;
      gallery.hidden = drawingCount === 0;
      gallery.textContent = String(drawingCount);
    };
    context.store.subscribe(refresh);
    refresh();
    return [entryButton('Ribbon', ICONS.ribbon, () => context.navigate('ribbon'), chip, true), entryButton('Drawings', ICONS.grid, () => context.navigate('gallery'), gallery)];
  },
  screens(context) {
    return {
      ribbon: { screen: createRibbonScreen(context, ribbonOf(context)), rest: 'right' },
      gallery: { screen: createGalleryScreen(context), rest: 'below' },
    };
  },
  onMount(context) {
    // the chosen ink colours paint the whole page (drawings, links), not just the board
    const sync = (): void => {
      if (setActivePalette(context.store.setting(SETTING_PALETTE, DEFAULT_PALETTE))) applyTheme(siteTheme.get());
    };
    sync();
    context.store.subscribe(sync);
  },
};

/** A solved puzzle (level or daily) leaves a drawing in the gallery. */
export function recordDrawing(session: { puzzle: InkPuzzle; mode: string; clock: { elapsedMs(): number } }, store: InkContext['store']): void {
  const extra = extraOf(store);
  addDrawing(extra, {
    n: session.puzzle.n,
    inks: session.puzzle.inks,
    cells: session.puzzle.solution.slice(),
    difficulty: session.puzzle.difficulty,
    kind: session.mode === 'daily' ? 'daily' : 'level',
    elapsedMs: Math.round(session.clock.elapsedMs()),
    at: Date.now(),
  });
  store.save();
}
