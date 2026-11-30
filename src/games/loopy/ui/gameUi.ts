import type { GameUi } from '../../../kit/ui/types';
import { applyTheme, siteTheme } from '../../../shared/theme';
import { pickerRow, toggleRow } from '../../../shared/ui/settingsScreen';
import { geometry } from '../engine/geometry';
import { SIZES, type LoopyBoard, type LoopyPuzzle } from '../engine/types';
import { loopyDef } from '../game';
import { createLoopyBoardView, SETTING_DOTS, SETTING_PALETTE } from './boardView';
import { DEFAULT_PALETTE, PALETTES, paletteSwatch, setActivePalette } from './palette';

const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="5" width="38" height="38" rx="9" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="2"/>
<path d="M14 15h12v9h8v9H20v-9h-6z" fill="none" stroke="var(--lp-river)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M14 15h12v9h8v9H20v-9h-6z" fill="none" stroke="var(--lp-river-hi)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/></svg>`;

/** The finished loop as a small picture (the completion card). */
export function loopPicture(p: LoopyPuzzle): string {
  const n = p.n;
  const g = geometry(n);
  const at = (i: number): string => `${(i % n) + 0.5} ${Math.floor(i / n) + 0.5}`;
  let d = '';
  for (let e = 0; e < g.edges; e++) if (p.solution[e] === 1) d += `M${at(g.a[e] as number)}L${at(g.b[e] as number)}`;
  return `<svg viewBox="0 0 ${n} ${n}" aria-hidden="true" focusable="false"><path d="${d}" class="lp-river"/><path d="${d}" class="lp-river-hi"/></svg>`;
}

export const loopyUi: GameUi<LoopyPuzzle, LoopyBoard> = {
  def: loopyDef,
  tagline: 'Draw one loop through every cell.',
  logo: LOGO,
  rules: [
    { title: 'The goal', body: 'Draw a single closed loop, a river, that passes through every open cell exactly once. It travels from the middle of a cell to the middle of a neighbour: up, down, left or right.' },
    {
      title: 'Walls and blocked cells',
      body: 'The loop never enters a blocked cell and never crosses a wall (the thick bars between two cells). Every other cell must be on the loop, and the loop never crosses or touches itself.',
    },
    { title: 'One loop', body: 'Every cell has exactly two lines. When every cell does and the lines make one circuit, the puzzle is solved. Several small loops are not allowed.' },
    {
      title: 'Drawing',
      body: 'Drag from cell to cell to draw the river. Drag back over a line to take it away. Tap near the side of a cell to put a cross on that edge when you know the loop cannot use it; tap again to clear it.',
    },
    { title: 'Hints', body: 'A hint names the clearest next step and explains the rule behind it, or warns you about a wrong mark first. Using a hint or Reveal means the puzzle no longer counts as solved without help.' },
  ],
  assist: { name: 'Cross finished cells', description: 'After you draw, put a cross on the other sides of every cell that already has its two lines.' },
  hintDescription: 'Show the Hint button. A hint names the next sure step and the rule behind it.',
  revealDescription: 'Show the Reveal button, which fixes a wrong mark or fills in one correct edge.',
  deleteSummary: 'your Loopy River progress, statistics, daily records and settings',
  statsNote: 'Daily puzzles are not counted in these totals.',
  createBoardView: (host) => createLoopyBoardView(host),
  settingsGroups(store) {
    return [
      {
        label: 'River',
        className: 'glyph-group',
        rows: [
          pickerRow(
            'River colours',
            PALETTES.map((p) => ({ value: p.id, label: p.label, markup: paletteSwatch(p) })),
            () => store.setting(SETTING_PALETTE, DEFAULT_PALETTE),
            (value) => store.setSetting(SETTING_PALETTE, value),
          ),
          toggleRow('Show cell dots', 'Mark the middle of every open cell with a small dot.', () => store.setting(SETTING_DOTS, true), (on) => store.setSetting(SETTING_DOTS, on)),
        ],
      },
    ];
  },
  completionBadge: (session) => `<div class="badge-loopy">${loopPicture(session.puzzle)}</div>`,
  dailyDetail: (d) => {
    const n = SIZES[d as keyof typeof SIZES];
    return n ? `${n}\u00d7${n}` : '';
  },
  onMount(ctx) {
    // the chosen colours paint the whole page (Home tile, completion card), not just the board
    const sync = (): void => {
      if (setActivePalette(ctx.store.setting(SETTING_PALETTE, DEFAULT_PALETTE))) applyTheme(siteTheme.get());
    };
    sync();
    ctx.store.subscribe(sync);
  },
};
