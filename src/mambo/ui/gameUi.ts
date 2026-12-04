import type { GameUi, ScreenContext } from '../../common/gameKit/ui/types';
import type { GameStore } from '../../common/gameKit/gameStore';
import { applyTheme, siteTheme } from '../../common/ui/theme';
import { createPickerRow, type SettingsRow } from '../../common/ui/settingsLayout';
import { createElement } from '../../common/ui/dom';
import { COLOUR_A, SIZES, type MamboBoard, type MamboPuzzle } from '../engine/types';
import { mamboDefinition } from '../gameDefinition';
import { createMamboBoardView, SETTING_PALETTE } from './boardView';
import { mamboTutorial } from './tutorial';
import {
  CUSTOM_PALETTE_ID,
  customSwatch,
  DEFAULT_CUSTOM_A,
  DEFAULT_CUSTOM_B,
  DEFAULT_PALETTE,
  normalizeHex,
  PALETTES,
  paletteSwatch,
  setActivePalette,
  SETTING_CUSTOM_A,
  SETTING_CUSTOM_B,
} from './palette';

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

function syncPalette(store: GameStore<MamboPuzzle, MamboBoard>): void {
  const changed = setActivePalette(
    store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
    store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A),
    store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B),
  );
  if (changed) applyTheme(siteTheme.get());
}

function createCustomColourRow(store: GameStore<MamboPuzzle, MamboBoard>): SettingsRow {
  const aInput = createElement('input', {
    type: 'color',
    value: normalizeHex(store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A), DEFAULT_CUSTOM_A),
    'aria-label': 'First colour',
  }) as HTMLInputElement;
  const bInput = createElement('input', {
    type: 'color',
    value: normalizeHex(store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B), DEFAULT_CUSTOM_B),
    'aria-label': 'Second colour',
  }) as HTMLInputElement;

  const apply = (): void => {
    store.setSetting(SETTING_CUSTOM_A, normalizeHex(aInput.value, DEFAULT_CUSTOM_A));
    store.setSetting(SETTING_CUSTOM_B, normalizeHex(bInput.value, DEFAULT_CUSTOM_B));
    if (store.setting<string>(SETTING_PALETTE, DEFAULT_PALETTE) !== CUSTOM_PALETTE_ID) {
      store.setSetting(SETTING_PALETTE, CUSTOM_PALETTE_ID);
    }
    syncPalette(store);
  };
  aInput.addEventListener('input', apply);
  bInput.addEventListener('input', apply);

  const element = createElement(
    'div',
    { class: 'mb-custom-colours' },
    createElement('div', { class: 'mb-custom-field' }, createElement('div', { class: 'label' }, 'First colour'), aInput),
    createElement('div', { class: 'mb-custom-field' }, createElement('div', { class: 'label' }, 'Second colour'), bInput),
  );

  return {
    element,
    update() {
      const selected = store.setting<string>(SETTING_PALETTE, DEFAULT_PALETTE) === CUSTOM_PALETTE_ID;
      element.toggleAttribute('hidden', !selected);
      aInput.value = normalizeHex(store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A), DEFAULT_CUSTOM_A);
      bInput.value = normalizeHex(store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B), DEFAULT_CUSTOM_B);
    },
  };
}

export const mamboUi: GameUi<MamboPuzzle, MamboBoard> = {
  definition: mamboDefinition,
  tagline: 'Fill the grid with two colours. Balance, never three in a row.',
  logo: LOGO,
  rules: [
    {
      title: 'The goal',
      body: 'Fill every cell with one of two colours. Fixed cells are part of the puzzle and cannot be changed. Fixed cells show small corner marks; the first colour has a circle and the second has a square.',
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
      title: 'Same and different',
      body: 'Some borders show = or ≠. Neighbours with = must be the same colour; neighbours with ≠ must be different colours. Those clues are part of the puzzle.',
    },
    {
      title: 'Marking',
      body: 'Tap a cell to cycle blank, first colour, second colour. Drag across cells to paint. Choose a colour pair in Settings, or pick your own Custom colours.',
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
    const customRow = createCustomColourRow(store);
    const picker = createPickerRow(
      'Colour pair',
      [
        ...PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
        {
          value: CUSTOM_PALETTE_ID,
          label: 'Custom',
          markup: customSwatch(store.setting(SETTING_CUSTOM_A, DEFAULT_CUSTOM_A), store.setting(SETTING_CUSTOM_B, DEFAULT_CUSTOM_B)),
        },
      ],
      () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
      (value) => {
        store.setSetting(SETTING_PALETTE, value);
        syncPalette(store);
        customRow.update();
      },
    );
    return [
      {
        label: 'Colours',
        className: 'glyph-group',
        rows: [picker, customRow],
      },
    ];
  },
  completionBadge: (session) => `<div class="badge-mambo">${boardPicture(session.puzzle)}</div>`,
  dailyDetail: (difficulty) => {
    const size = SIZES[difficulty as keyof typeof SIZES];
    return size ? `${size}\u00d7${size}` : '';
  },
  onMount(context: ScreenContext<MamboPuzzle, MamboBoard>) {
    const sync = (): void => syncPalette(context.store);
    sync();
    context.store.subscribe(sync);
  },
};
