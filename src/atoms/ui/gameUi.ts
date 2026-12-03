import type { GameUi } from '../../common/gameKit/ui/types';
import { applyTheme, siteTheme } from '../../common/ui/theme';
import { createPickerRow, createToggleRow } from '../../common/ui/settingsLayout';
import { cellCol, cellRow } from '../engine/geometry';
import { SIZES, type AtomsBoard, type AtomsPuzzle } from '../engine/types';
import { atomsDefinition } from '../gameDefinition';
import { createAtomsBoardView, SETTING_DOTS, SETTING_PALETTE } from './boardView';
import { DEFAULT_PALETTE, PALETTES, paletteSwatch, setActivePalette } from './palette';
import { atomsTutorial } from './tutorial';

const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<circle cx="16" cy="18" r="6" fill="var(--at-atom)"/><circle cx="32" cy="18" r="6" fill="var(--at-atom)"/><circle cx="24" cy="34" r="6" fill="var(--at-atom)"/>
<path d="M22 18h4M18.5 22.5 21.5 29M29.5 22.5 26.5 29" stroke="var(--at-bridge)" stroke-width="3" stroke-linecap="round"/></svg>`;

export function networkPicture(puzzle: AtomsPuzzle): string {
  const size = puzzle.n;
  const parts: string[] = [];
  puzzle.corridors.forEach((corridor, index) => {
    if (!puzzle.solution[index]) return;
    const a = puzzle.atoms[corridor.a]!.cell;
    const b = puzzle.atoms[corridor.b]!.cell;
    const ax = cellCol(a, size) + 0.5;
    const ay = cellRow(a, size) + 0.5;
    const bx = cellCol(b, size) + 0.5;
    const by = cellRow(b, size) + 0.5;
    parts.push(`<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="at-bridge"/>`);
  });
  for (const atom of puzzle.atoms) {
    const x = cellCol(atom.cell, size) + 0.5;
    const y = cellRow(atom.cell, size) + 0.5;
    parts.push(`<circle cx="${x}" cy="${y}" r="0.28" class="at-atom-disk"/>`);
  }
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${parts.join('')}</svg>`;
}

export const atomsUi: GameUi<AtomsPuzzle, AtomsBoard> = {
  definition: atomsDefinition,
  tagline: 'Link atoms with bridges into one network.',
  logo: LOGO,
  rules: [
    {
      title: 'The goal',
      body: 'Connect every atom with bridges so the numbers are satisfied and the whole set forms one network.',
    },
    {
      title: 'Bridges',
      body: 'A bridge runs in a straight line between two atoms with only empty space between them. You may place one or two bridges on a link. Bridges never cross.',
    },
    {
      title: 'Numbers',
      body: 'Each atom’s number is exactly how many bridge ends must touch it.',
    },
    {
      title: 'One network',
      body: 'When every number is right, the atoms must still form a single connected group — no separate clusters.',
    },
    {
      title: 'Drawing',
      body: 'Tap a link between atoms to cycle empty, one bridge, two bridges. You can also drag from one atom to another. Choose colours in Settings.',
    },
    {
      title: 'Hints',
      body: 'A hint names the clearest next bridge and explains the rule behind it, or warns you about a conflict first.',
    },
  ],
  tutorial: atomsTutorial,
  assist: null,
  hintDescription: 'Show the Hint button. A hint names the next sure bridge and the rule behind it.',
  revealDescription: 'Show the Reveal button, which fixes a wrong bridge or fills in one correct link.',
  deleteSummary: 'your Atoms progress, statistics, daily records and settings',
  statsNote: 'Daily puzzles are not counted in these totals.',
  createBoardView: (host) => createAtomsBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: 'Atoms',
        className: 'glyph-group',
        rows: [
          createPickerRow(
            'Atom colours',
            PALETTES.map((palette) => ({ value: palette.id, label: palette.label, markup: paletteSwatch(palette) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value),
          ),
          createToggleRow('Show lattice dots', 'Mark empty grid cells with small dots.', () => store.setting(SETTING_DOTS, true), (on) => store.setSetting(SETTING_DOTS, on)),
        ],
      },
    ];
  },
  completionBadge: (session) => `<div class="badge-atoms">${networkPicture(session.puzzle)}</div>`,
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
