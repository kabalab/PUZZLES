import { buildSettingsScreen, pickerRow, toggleRow, type SettingsRow } from '../../../shared/ui/settingsScreen';
import { KING_GLYPHS } from '../state/types';
import { GLYPH_LABELS, pieceMarkup } from '../theme/glyphs';
import type { AppContext } from './app';
import type { Screen } from './screen';

export function createSettingsScreen(ctx: AppContext): Screen {
  const { store } = ctx;
  const s = () => store.data.settings;

  const glyph: SettingsRow = pickerRow(
    'King icon',
    KING_GLYPHS.map((id) => ({ value: id, label: GLYPH_LABELS[id], markup: pieceMarkup(id) })),
    () => s().glyph,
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
          toggleRow('Hint button', 'Shows a button that explains a real deduction without naming a king.', () => s().hintEnabled, (on) => store.setHintEnabled(on)),
          toggleRow('Reveal King button', 'Shows a button that places one correct king for you.', () => s().revealEnabled, (on) => store.setRevealEnabled(on)),
          toggleRow(
            'Warn wrong kings',
            'If you place a king that is not in the unique solution, the cell shakes and a note tells you. Counts as a hint for your statistics.',
            () => s().verifyKings,
            (on) => store.setVerifyKings(on),
          ),
        ],
      },
      {
        label: 'Playing',
        rows: [
          toggleRow(
            'Auto-X on place',
            'When you place a king, mark its row, column, coloured region and eight neighbours. Off by default.',
            () => s().autoMark,
            (on) => store.setAutoMark(on),
          ),
        ],
      },
    ],
    onClose: () => ctx.navigate('home'),
    onOpenRules: () => ctx.navigate('rules'),
    confirm: (options) => ctx.confirm(options),
    deleteSummary: 'every level you have completed, your statistics, your daily records, your custom game choices, the puzzle in progress and your settings',
    async onDelete() {
      await store.deleteAllData();
      ctx.navigate('home');
    },
  });
}
