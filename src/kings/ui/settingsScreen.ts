import { buildSettingsScreen, createPickerRow, createToggleRow, type SettingsRow } from '../../common/ui/settingsLayout';
import { KING_GLYPHS } from '../state/types';
import { GLYPH_LABELS, pieceMarkup } from './glyphs';
import type { AppContext } from './kingsApp';
import type { Screen } from './screen';

export function createSettingsScreen(context: AppContext): Screen {
  const { store } = context;
  const settings = () => store.data.settings;

  const glyph: SettingsRow = createPickerRow(
    'King icon',
    KING_GLYPHS.map((id) => ({ value: id, label: GLYPH_LABELS[id], markup: pieceMarkup(id) })),
    () => settings().glyph,
    (value) => store.setGlyph(value),
    'glyph-grid',
  );

  return buildSettingsScreen({
    gameName: 'Kings',
    groups: [
      { label: 'King icon', rows: [glyph], className: 'glyph-group' },
      {
        label: 'Hints',
        rows: [
          createToggleRow('Hint button', 'Shows a button that explains a real deduction without naming a king.', () => settings().hintEnabled, (on) => store.setHintEnabled(on)),
          createToggleRow('Reveal King button', 'Shows a button that places one correct king for you.', () => settings().revealEnabled, (on) => store.setRevealEnabled(on)),
          createToggleRow(
            'Warn wrong kings',
            'If you place a king that is not in the unique solution, the cell shakes and a note tells you. Counts as a hint for your statistics.',
            () => settings().verifyKings,
            (on) => store.setVerifyKings(on),
          ),
        ],
      },
      {
        label: 'Playing',
        rows: [
          createToggleRow(
            'Auto-X on place',
            'When you place a king, mark its row, column, coloured region and eight neighbours. Off by default.',
            () => settings().autoMark,
            (on) => store.setAutoMark(on),
          ),
          createToggleRow(
            'Dance on win',
            'When you finish a puzzle, show a dancing version of your king icon on the completion card (a random clip each time). Off by default.',
            () => settings().dancingCat,
            (on) => store.setDancingCat(on),
          ),
        ],
      },
    ],
    onClose: () => context.navigate('home'),
    onOpenRules: () => context.navigate('rules'),
    confirm: (options) => context.confirm(options),
    deleteSummary: 'every level you have completed, your statistics, your daily records, your custom game choices, the puzzle in progress and your settings',
    async onDelete() {
      await store.deleteAllData();
      context.navigate('home');
    },
  });
}
