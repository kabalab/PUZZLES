import type { GameUi } from '../../common/gameKit/ui/types';
import { applyTheme, siteTheme } from '../../common/ui/theme';
import { createPickerRow } from '../../common/ui/settingsLayout';
import { SIZES, type MamboBoard, type MamboPuzzle } from '../engine/types';
import { mamboDefinition } from '../gameDefinition';
import { createMamboBoardView, SETTING_PALETTE } from './boardView';
import { COLOUR_A } from '../engine/types';
import { DEFAULT_PALETTE, PALETTES, paletteSwatch, setActivePalette } from './palette';
import { mamboTutorial } from './tutorial';

const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M10 10h12v12H10z" fill="var(--mb-a)"/>
<path d="M26 10h12v12H26z" fill="var(--mb-b)"/>
<path d="M10 26h12v12H10z" fill="var(--mb-b)"/>
<path d="M26 26h12v12H26z" fill="var(--mb-a)"/></svg>`;

export function boardPicture(puzzle: MamboPuzzle): string {
  const size = puzzle.n;
  const rects: string[] = [];
  for (let i = 0; i < size * size; i++) {
    const fill = puzzle.solution[i] === COLOUR_A ? 'var(--mb-a)' : 'var(--mb-b)';
    rects.push(`<rect x="${i % size}" y="${Math.floor(i / size)}" width="1.02" height="1.02" fill="${fill}"/>`);
  }
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${rects.join('')}</svg>`;
}

export const mamboUi: GameUi<MamboPuzzle, MamboBoard> = {
  definition: mamboDefinition,
  tagline: 'Fill the grid with two colours. Balance, never three in a row.',
  logo: LOGO,
  rules: [
    {
      title: 'The goal',
      body: 'Fill every cell with one of two colours. Fixed cells are part of the puzzle and cannot be changed.',
    },
    {
      title: 'Balance',
      body: 'Every row and every column has exactly half of each colour.',
    },
    {
      title: 'No three in a line',
      body: 'Never put three cells of the same colour next to each other in a row or a column.',
    },
    {
      title: 'Unique lines',
      body: 'No two rows may be the same, and no two columns may be the same.',
    },
    {
      title: 'Marking',
      body: 'Tap a cell to cycle blank, first colour, second colour. Drag across cells to paint. Choose a colour pair in Settings.',
    },
    {
      title: 'Hints',
      body: 'A hint names the clearest next step and explains the rule behind it, or warns you about a wrong colour first. Using a hint or Reveal means the puzzle no longer counts as solved without help.',
    },
  ],
  tutorial: mamboTutorial,
  assist: null,
  hintDescription: 'Show the Hint button. A hint names the next sure step and the rule behind it.',
  revealDescription: 'Show the Reveal button, which fixes a wrong cell or fills in one correct cell.',
  deleteSummary: 'your Mambo progress, statistics, daily records and settings',
  statsNote: 'Daily puzzles are not counted in these totals.',
  createBoardView: (host) => createMamboBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: 'Colours',
        className: 'glyph-group',
        rows: [
          createPickerRow(
            'Colour pair',
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value),
          ),
        ],
      },
    ];
  },
  completionBadge: (session) => `<div class="badge-mambo">${boardPicture(session.puzzle)}</div>`,
  dailyDetail: (difficulty) => {
    const size = SIZES[difficulty as keyof typeof SIZES];
    return size ? `${size}\u00d7${size}` : '';
  },
  onMount(context) {
    const sync = (): void => {
      if (setActivePalette(context.store.setting(SETTING_PALETTE, DEFAULT_PALETTE))) applyTheme(siteTheme.get());
    };
    sync();
    context.store.subscribe(sync);
  },
};
