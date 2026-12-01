import { buildSettingsScreen, createToggleRow, type SettingsGroup } from '../../ui/settingsLayout';
import type { PuzzleBase } from '../gameDefinition';
import type { ScreenContext, Screen } from './types';

/** Settings: the same sections in every game (see common/ui/settingsLayout.ts). */
export function createSettingsScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  const { store, ui } = context;
  const groups: SettingsGroup[] = [...ui.settingsGroups(store)];
  groups.push({
    label: 'Hints',
    rows: [
      createToggleRow('Hint button', ui.hintDescription ?? 'Show the Hint button. A hint explains a real deduction.', () => store.settings.hintEnabled, (on) => store.setFlag('hintEnabled', on)),
      createToggleRow('Reveal button', ui.revealDescription ?? 'Show the Reveal button, which fills in one correct cell.', () => store.settings.revealEnabled, (on) => store.setFlag('revealEnabled', on)),
      createToggleRow(
        'Warn wrong moves',
        'Mark a move that disagrees with the one solution as soon as you make it. This counts as a hint.',
        () => store.settings.warnWrong,
        (on) => store.setFlag('warnWrong', on),
      ),
    ],
  });
  const playing = [];
  if (ui.assist) playing.push(createToggleRow(ui.assist.name, ui.assist.description, () => store.settings.autoAssist, (on) => store.setFlag('autoAssist', on)));
  const autoMarks = ui.definition.autoMarks;
  if (autoMarks) playing.push(createToggleRow(autoMarks.name, autoMarks.description, () => store.autoMarksOn(), (on) => store.setSetting(autoMarks.setting, on)));
  if (playing.length > 0) groups.push({ label: 'Playing', rows: playing });
  const screen = buildSettingsScreen({
    gameName: ui.definition.name,
    groups,
    onClose: () => context.navigate('home'),
    onOpenRules: () => context.navigate('rules'),
    onDelete: async () => {
      await store.deleteAllData();
      context.navigate('home');
    },
    confirm: (options) => context.confirm(options),
    deleteSummary: ui.deleteSummary,
  });
  return { element: screen.element, update: screen.update };
}
