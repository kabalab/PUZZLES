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
import { siteTheme, type Theme } from '../theme';
import { segmented, switchRow } from './components';
import { h } from './dom';
import { ICONS } from './icons';

export interface SettingsRow {
  el: HTMLElement;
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
export function toggleRow(name: string, description: string, get: () => boolean, set: (on: boolean) => void): SettingsRow {
  const sw = switchRow(name, description, get(), set);
  return { el: sw.el, update: () => sw.set(get()) };
}

/** A picker of icon-like options (king icons, ink styles, palettes) shown as a grid of buttons. */
export function pickerRow<T extends string>(
  label: string,
  options: readonly { value: T; label: string; markup: string }[],
  get: () => T,
  set: (value: T) => void,
  cls = 'glyph-grid',
): SettingsRow {
  const buttons = options.map((opt) =>
    h(
      'button',
      {
        type: 'button',
        class: 'glyph-btn',
        'data-glyph': opt.value,
        'aria-label': opt.label,
        'aria-pressed': 'false',
        onClick: () => set(opt.value),
      },
      h('span', { class: 'glyph-preview', html: opt.markup }),
      h('span', { class: 'glyph-name' }, opt.label),
    ),
  );
  const el = h('div', { class: cls, role: 'group', 'aria-label': label }, ...buttons);
  const update = (): void => {
    const current = get();
    for (const btn of buttons) {
      const on = btn.dataset.glyph === current;
      btn.setAttribute('aria-pressed', String(on));
      btn.classList.toggle('on', on);
    }
  };
  update();
  return { el, update };
}

/** A segmented choice (for example "Ink: one or two"). */
export function choiceRow<T extends string>(
  label: string,
  options: readonly { value: T; label: string }[],
  get: () => T,
  set: (value: T) => void,
): SettingsRow {
  const seg = segmented<T>(label, options, get(), set);
  return { el: seg.el, update: () => seg.set(get()) };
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

export function buildSettingsScreen(opts: SettingsScreenOptions): { el: HTMLElement; update(): void } {
  const theme = segmented<Theme>(
    'Theme',
    [
      { value: 'dark', label: 'Dark' },
      { value: 'light', label: 'Light' },
    ],
    siteTheme.get(),
    (value) => siteTheme.set(value),
  );
  const themeRow: SettingsRow = { el: theme.el, update: () => theme.set(siteTheme.get()) };

  const all: SettingsGroup[] = [{ label: 'Appearance', rows: [themeRow] }, ...opts.groups.filter((g) => g.rows.length > 0)];

  const rulesEntry = h(
    'button',
    { type: 'button', class: 'entry', 'aria-label': 'How to play' },
    h('span', { class: 'ico', html: ICONS.rules }),
    h('span', { class: 'name' }, 'How to play'),
    h('span', { class: 'chev', html: ICONS.chevron }),
  );
  rulesEntry.addEventListener('click', () => opts.onOpenRules());

  const deleteButton = h('button', { type: 'button', class: 'btn-quiet danger', 'aria-label': 'Delete all data' }, 'Delete all data');
  deleteButton.addEventListener('click', async () => {
    const ok = await opts.confirm({
      title: `Delete all ${opts.gameName} data?`,
      body: `This erases ${opts.deleteSummary} from this device. It cannot be undone.`,
      confirmLabel: 'Delete everything',
      danger: true,
    });
    if (!ok) return;
    await opts.onDelete();
  });

  const body: HTMLElement[] = [h('h1', null, 'Settings')];
  for (const group of all) {
    body.push(h('div', { class: 'group-label' }, group.label));
    body.push(h('div', { class: group.className ? `group ${group.className}` : 'group' }, ...group.rows.map((r) => r.el)));
  }
  body.push(h('div', { class: 'group-label' }, 'Help'), h('div', { class: 'group entries' }, rulesEntry));
  body.push(
    h('div', { class: 'group-label' }, 'Data'),
    h(
      'div',
      { class: 'group' },
      h(
        'div',
        { class: 'row' },
        h('div', null, h('div', { class: 'name' }, 'Start over'), h('div', { class: 'desc' }, `Erases your ${opts.gameName} progress, statistics, daily records and settings from this browser, as if you had never played.`)),
      ),
      deleteButton,
    ),
    h('p', { class: 'fine' }, `Everything stays in this browser. There are no ads, no accounts and no tracking, and puzzles are generated on your device, so ${opts.gameName} works offline.`),
  );

  const el = h(
    'section',
    { class: 'settings', 'aria-label': 'Settings' },
    h(
      'header',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close settings', html: ICONS.close, onClick: () => opts.onClose() }),
      h('span'),
    ),
    h('div', { class: 'page' }, ...body),
  );

  return {
    el,
    update() {
      for (const group of all) for (const row of group.rows) row.update();
    },
  };
}
