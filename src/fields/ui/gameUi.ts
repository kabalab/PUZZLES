import type { GameUi } from '../../common/gameKit/ui/types';
import { applyTheme, siteTheme } from '../../common/ui/theme';
import { createPickerRow, createToggleRow } from '../../common/ui/settingsLayout';
import { LIGHT, SIZES, type FieldsBoard, type FieldsPuzzle } from '../engine/types';
import { fieldsDefinition } from '../gameDefinition';
import { createFieldsBoardView, SETTING_FINISHED, SETTING_PALETTE } from './boardView';
import { DEFAULT_PALETTE, PALETTES, paletteSwatch, setActivePalette } from './palette';
import { fieldsTutorial } from './tutorial';

const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M10 10h16v9h-7v10h-9z" fill="var(--fld-light)"/>
<path d="M26 10h12v14h-12z" fill="var(--fld-shadow)"/>
<path d="M19 29h-9v9h14v-9z" fill="var(--fld-shadow)"/>
<path d="M24 24h14v14h-14z" fill="var(--fld-light)"/></svg>`;

/** A finished board as a small picture (the completion card). */
export function boardPicture(puzzle: FieldsPuzzle): string {
  const size = puzzle.n;
  const rects: string[] = [];
  for (let i = 0; i < size * size; i++) {
    const fill = puzzle.solution[i] === LIGHT ? 'var(--fld-light)' : 'var(--fld-shadow)';
    rects.push(`<rect x="${i % size}" y="${Math.floor(i / size)}" width="1.02" height="1.02" fill="${fill}"/>`);
  }
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${rects.join('')}</svg>`;
}

export const fieldsUi: GameUi<FieldsPuzzle, FieldsBoard> = {
  definition: fieldsDefinition,
  tagline: 'Split the board into light and shadow fields.',
  logo: LOGO,
  rules: [
    { title: 'The goal', body: 'Colour every cell light or shadow. Cells of the same colour that touch along a side make one field.' },
    {
      title: 'The numbers',
      body: 'Every field holds exactly one number, and the number is how many cells the field has. Numbered cells start coloured, and some plain cells start coloured too.',
    },
    {
      title: 'Keeping fields apart',
      body: 'Two fields of the same colour never touch along a side (they would be one field). So a field is always ringed by cells of the other colour or by the edge of the board.',
    },
    { title: 'Marking', body: 'Tap a cell to make it light, tap again for shadow, and again to clear it. Drag across cells to paint. A finished field fades its number.' },
    { title: 'Hints', body: 'A hint names the clearest next step and explains the rule behind it, or warns you about a wrong colour first. Using a hint or Reveal means the puzzle no longer counts as solved without help.' },
  ],
  tutorial: fieldsTutorial,
  assist: { name: 'Surround finished fields', description: 'After you colour a cell, colour the cells around every field that already has its number of cells.' },
  hintDescription: 'Show the Hint button. A hint names the next sure step and the rule behind it.',
  revealDescription: 'Show the Reveal button, which fixes a wrong cell or fills in one correct cell.',
  deleteSummary: 'your Fields progress, statistics, daily records and settings',
  statsNote: 'Daily puzzles are not counted in these totals.',
  createBoardView: (host) => createFieldsBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: 'Colours',
        className: 'glyph-group',
        rows: [
          createPickerRow(
            'Light and shadow',
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value),
          ),
          createToggleRow('Fade finished fields', 'Dim the numbers of fields that already have the right number of cells.', () => store.setting(SETTING_FINISHED, true), (on) => store.setSetting(SETTING_FINISHED, on)),
        ],
      },
    ];
  },
  completionBadge: (session) => `<div class="badge-fields">${boardPicture(session.puzzle)}</div>`,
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
