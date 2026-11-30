import { buildSettingsScreen, toggleRow, type SettingsGroup } from '../../shared/ui/settingsScreen';
import type { PuzzleBase } from '../def';
import type { KitContext, KitScreen } from './types';

/** Settings: the same sections in every game (see shared/ui/settingsScreen.ts). */
export function createSettingsScreen<P extends PuzzleBase, B>(ctx: KitContext<P, B>): KitScreen {
  const { store, ui } = ctx;
  const groups: SettingsGroup[] = [...ui.settingsGroups(store)];
  groups.push({
    label: 'Hints',
    rows: [
      toggleRow('Hint button', ui.hintDescription ?? 'Show the Hint button. A hint explains a real deduction.', () => store.settings.hintEnabled, (on) => store.setFlag('hintEnabled', on)),
      toggleRow('Reveal button', ui.revealDescription ?? 'Show the Reveal button, which fills in one correct cell.', () => store.settings.revealEnabled, (on) => store.setFlag('revealEnabled', on)),
      toggleRow(
        'Warn wrong moves',
        'Mark a move that disagrees with the one solution as soon as you make it. This counts as a hint.',
        () => store.settings.warnWrong,
        (on) => store.setFlag('warnWrong', on),
      ),
    ],
  });
  if (ui.assist) {
    groups.push({
      label: 'Playing',
      rows: [toggleRow(ui.assist.name, ui.assist.description, () => store.settings.autoAssist, (on) => store.setFlag('autoAssist', on))],
    });
  }
  const screen = buildSettingsScreen({
    gameName: ui.def.name,
    groups,
    onClose: () => ctx.navigate('home'),
    onOpenRules: () => ctx.navigate('rules'),
    onDelete: async () => {
      await store.deleteAllData();
      ctx.navigate('home');
    },
    confirm: (o) => ctx.confirm(o),
    deleteSummary: ui.deleteSummary,
  });
  return { el: screen.el, update: screen.update };
}
