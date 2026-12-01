/**
 * The Settings screen every game shares, so they all offer the same set:
 *
 *   Appearance   Dark / Light theme (one choice for the whole site)
 *   <Style>      the game's own look: king icon, ink style, light/shadow palette, river colour
 *   Hints        Hint button, Reveal button, Warn wrong moves
 *   Playing      the game's auto-assist (Auto-X for Kings, and its equivalents)
 *   Help         How to play
 *   Data         Delete all data
 *
 * A game supplies the rows; this module lays them out and wires theme, help and delete.
 */
import { siteTheme, type Theme } from './theme';
import { createSegmentedControl, createSwitchRow } from './components';
import { createElement } from './dom';
import { ICONS } from './icons';

export interface SettingsRow {
  element: HTMLElement;
  /** Re-read the value from the store. */
  update(): void;
}

export interface SettingsGroup {
  label: string;
  rows: SettingsRow[];
  /** Extra class for the group box (for example a picker grid). */
  className?: string;
}

/** An on/off row bound to a getter and a setter. */
export function createToggleRow(name: string, description: string, get: () => boolean, set: (on: boolean) => void): SettingsRow {
  const switchControl = createSwitchRow(name, description, get(), set);
  return { element: switchControl.element, update: () => switchControl.setOn(get()) };
}

/** A picker of icon-like options (king icons, ink styles, palettes) shown as a grid of buttons. */
export function createPickerRow<T extends string>(
  label: string,
  options: readonly { value: T; label: string; markup: string }[],
  get: () => T,
  set: (value: T) => void,
  gridClassName = 'glyph-grid',
): SettingsRow {
  const buttons = options.map((option) =>
    createElement(
      'button',
      {
        type: 'button',
        class: 'glyph-btn',
        'data-glyph': option.value,
        'aria-label': option.label,
        'aria-pressed': 'false',
        onClick: () => set(option.value),
      },
      createElement('span', { class: 'glyph-preview', html: option.markup }),
      createElement('span', { class: 'glyph-name' }, option.label),
    ),
  );
  const element = createElement('div', { class: gridClassName, role: 'group', 'aria-label': label }, ...buttons);
  const update = (): void => {
    const current = get();
    for (const button of buttons) {
      const isSelected = button.dataset.glyph === current;
      button.setAttribute('aria-pressed', String(isSelected));
      button.classList.toggle('on', isSelected);
    }
  };
  update();
  return { element, update };
}

export interface SettingsScreenOptions {
  /** Display name of the game ("Kings"). */
  gameName: string;
  groups: SettingsGroup[];
  onClose(): void;
  onOpenRules(): void;
  /** Erase this game's data (the caller has already been confirmed). */
  onDelete(): Promise<void>;
  confirm(options: { title: string; body: string; confirmLabel: string; danger?: boolean }): Promise<boolean>;
  /** What "delete" removes, for the confirmation text. */
  deleteSummary: string;
}

export function buildSettingsScreen(options: SettingsScreenOptions): { element: HTMLElement; update(): void } {
  const themeControl = createSegmentedControl<Theme>(
    'Theme',
    [
      { value: 'dark', label: 'Dark' },
      { value: 'light', label: 'Light' },
    ],
    siteTheme.get(),
    (value) => siteTheme.set(value),
  );
  const themeRow: SettingsRow = { element: themeControl.element, update: () => themeControl.setValue(siteTheme.get()) };

  const allGroups: SettingsGroup[] = [{ label: 'Appearance', rows: [themeRow] }, ...options.groups.filter((group) => group.rows.length > 0)];

  const rulesEntry = createElement(
    'button',
    { type: 'button', class: 'entry', 'aria-label': 'How to play' },
    createElement('span', { class: 'ico', html: ICONS.rules }),
    createElement('span', { class: 'name' }, 'How to play'),
    createElement('span', { class: 'chev', html: ICONS.chevron }),
  );
  rulesEntry.addEventListener('click', () => options.onOpenRules());

  const deleteButton = createElement('button', { type: 'button', class: 'btn-quiet danger', 'aria-label': 'Delete all data' }, 'Delete all data');
  deleteButton.addEventListener('click', async () => {
    const confirmed = await options.confirm({
      title: `Delete all ${options.gameName} data?`,
      body: `This erases ${options.deleteSummary} from this device. It cannot be undone.`,
      confirmLabel: 'Delete everything',
      danger: true,
    });
    if (!confirmed) return;
    await options.onDelete();
  });

  const body: HTMLElement[] = [createElement('h1', null, 'Settings')];
  for (const group of allGroups) {
    body.push(createElement('div', { class: 'group-label' }, group.label));
    body.push(createElement('div', { class: group.className ? `group ${group.className}` : 'group' }, ...group.rows.map((row) => row.element)));
  }
  body.push(createElement('div', { class: 'group-label' }, 'Help'), createElement('div', { class: 'group entries' }, rulesEntry));
  body.push(
    createElement('div', { class: 'group-label' }, 'Data'),
    createElement(
      'div',
      { class: 'group' },
      createElement(
        'div',
        { class: 'row' },
        createElement('div', null, createElement('div', { class: 'name' }, 'Start over'), createElement('div', { class: 'desc' }, `Erases your ${options.gameName} progress, statistics, daily records and settings from this browser, as if you had never played.`)),
      ),
      deleteButton,
    ),
    createElement('p', { class: 'fine' }, `Everything stays in this browser. There are no ads, no accounts and no tracking, and puzzles are generated on your device, so ${options.gameName} works offline.`),
  );

  const element = createElement(
    'section',
    { class: 'settings', 'aria-label': 'Settings' },
    createElement(
      'header',
      { class: 'topbar' },
      createElement('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close settings', html: ICONS.close, onClick: () => options.onClose() }),
      createElement('span'),
    ),
    createElement('div', { class: 'page' }, ...body),
  );

  return {
    element,
    update() {
      for (const group of allGroups) for (const row of group.rows) row.update();
    },
  };
}
