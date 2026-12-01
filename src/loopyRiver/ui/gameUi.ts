import type { GameUi } from '../../common/gameKit/ui/types';
import { applyTheme, siteTheme } from '../../common/ui/theme';
import { createPickerRow, createToggleRow } from '../../common/ui/settingsLayout';
import { boardGeometry } from '../engine/geometry';
import { SIZES, type LoopyBoard, type LoopyPuzzle } from '../engine/types';
import { loopyDefinition } from '../gameDefinition';
import { createLoopyBoardView, SETTING_DOTS, SETTING_PALETTE } from './boardView';
import { DEFAULT_PALETTE, PALETTES, paletteSwatch, setActivePalette } from './palette';
import { loopyTutorial } from './tutorial';

const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M14 15h12v9h8v9H20v-9h-6z" fill="none" stroke="var(--lp-river)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M14 15h12v9h8v9H20v-9h-6z" fill="none" stroke="var(--lp-river-hi)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/></svg>`;

/** The finished loop as a small picture (the completion card). */
export function loopPicture(puzzle: LoopyPuzzle): string {
  const size = puzzle.n;
  const geometry = boardGeometry(size);
  const pointOf = (i: number): string => `${(i % size) + 0.5} ${Math.floor(i / size) + 0.5}`;
  let riverPath = '';
  for (let edge = 0; edge < geometry.edgeCount; edge++) if (puzzle.solution[edge] === 1) riverPath += `M${pointOf(geometry.firstCellOf[edge] as number)}L${pointOf(geometry.secondCellOf[edge] as number)}`;
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false"><path d="${riverPath}" class="lp-river"/><path d="${riverPath}" class="lp-river-hi"/></svg>`;
}

export const loopyUi: GameUi<LoopyPuzzle, LoopyBoard> = {
  definition: loopyDefinition,
  tagline: 'Draw one loop through every cell.',
  logo: LOGO,
  rules: [
    { title: 'The goal', body: 'Draw a single closed loop, a river, that passes through every open cell exactly once. It travels from the middle of a cell to the middle of a neighbour: up, down, left or right.' },
    {
      title: 'Walls and blocked cells',
      body: 'The loop never enters a blocked cell and never crosses a wall (the thick bars between two cells). Every other cell must be on the loop, and the loop never crosses or touches itself.',
    },
    { title: 'One loop', body: 'Every cell has exactly two lines. When every cell does and the lines make one circuit, the puzzle is solved. Several small loops are not allowed.' },
    {
      title: 'Drawing',
      body: 'Drag from cell to cell to draw the river. Drag back over a line to take it away. Tap near the side of a cell to put a cross on that edge when you know the loop cannot use it; tap again to clear it.',
    },
    { title: 'Hints', body: 'A hint names the clearest next step and explains the rule behind it, or warns you about a wrong mark first. Using a hint or Reveal means the puzzle no longer counts as solved without help.' },
  ],
  tutorial: loopyTutorial,
  assist: { name: 'Cross finished cells', description: 'After you draw, put a cross on the other sides of every cell that already has its two lines.' },
  hintDescription: 'Show the Hint button. A hint names the next sure step and the rule behind it.',
  revealDescription: 'Show the Reveal button, which fixes a wrong mark or fills in one correct edge.',
  deleteSummary: 'your Loopy River progress, statistics, daily records and settings',
  statsNote: 'Daily puzzles are not counted in these totals.',
  createBoardView: (host) => createLoopyBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: 'River',
        className: 'glyph-group',
        rows: [
          createPickerRow(
            'River colours',
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value),
          ),
          createToggleRow('Show cell dots', 'Mark the middle of every open cell with a small dot.', () => store.setting(SETTING_DOTS, true), (on) => store.setSetting(SETTING_DOTS, on)),
        ],
      },
    ];
  },
  completionBadge: (session) => `<div class="badge-loopy">${loopPicture(session.puzzle)}</div>`,
  dailyDetail: (difficulty) => {
    const size = SIZES[difficulty as keyof typeof SIZES];
    return size ? `${size}\u00d7${size}` : '';
  },
  onMount(context) {
    // the chosen colours paint the whole page (Home tile, completion card), not just the board
    const sync = (): void => {
      if (setActivePalette(context.store.setting(SETTING_PALETTE, DEFAULT_PALETTE))) applyTheme(siteTheme.get());
    };
    sync();
    context.store.subscribe(sync);
  },
};
