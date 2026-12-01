/** Line icons shared by every game (24x24, drawn with currentColor). */

const icon = (body: string): string =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  hint: icon('<path d="M9.2 18h5.6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.7 10.7c.7.6 1.1 1.4 1.1 2.3v.1h5.2V16c0-.9.4-1.7 1.1-2.3A6 6 0 0 0 12 3z"/>'),
  reveal: icon('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  restart: icon('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4.5V9h4.5"/>'),
  back: icon('<path d="m14.5 5-7 7 7 7"/>'),
  menu: icon('<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>'),
  settings: icon('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.1"/><circle cx="9" cy="17" r="2.1"/>'),
  stats: icon('<path d="M5.5 20v-8M12 20V4M18.5 20v-5"/>'),
  close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
  grid: icon('<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>'),
  chevron: icon('<path d="m9.5 5 7 7-7 7"/>'),
  warn: icon('<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2h.01"/>'),
  rules: icon(
    '<path d="M6 4.5h9.5A2.5 2.5 0 0 1 18 7v13.2H8.2A2.2 2.2 0 0 0 6 22.4V4.5z"/><path d="M6 4.5A2.2 2.2 0 0 0 3.8 6.7V19"/><path d="M9.5 9.5h5.5M9.5 13h5.5M9.5 16.5h3.5"/>',
  ),
  undo: icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: icon('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  calendar: icon('<rect x="4" y="5.5" width="16" height="14.5" rx="2.6"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>'),
  check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  clock: icon('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  ribbon: icon('<path d="M4 8c4-4 6 4 10 0s4-2 6 0M4 16c4-4 6 4 10 0s4-2 6 0"/>'),
  flame: icon('<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.6-8.3.4 1.6 1.2 2.8 2.4 3.4.2-2.6 1.4-4.9 3.4-6.4-.2 2.9 3.6 5.4 3.6 10.4 0 4.1-2.8 7.1-6.5 7.1z"/><path d="M12 21c-1.6 0-2.8-1.1-2.8-2.7 0-1.8 1.5-2.6 2.2-4.1.9 1.1 3.4 2 3.4 4.2 0 1.5-1.2 2.6-2.8 2.6z"/>'),
  play: icon('<path d="M7 4.8v14.4L19 12z"/>'),
  tutorial: icon('<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.6v4.2c1.6 1.5 3.4 2.2 5.5 2.2s3.9-.7 5.5-2.2v-4.2M21.5 9.5v5"/>'),
  eraser: icon('<path d="m7 20-3.5-3.5a1.8 1.8 0 0 1 0-2.5L13 4.5a1.8 1.8 0 0 1 2.5 0L20 9a1.8 1.8 0 0 1 0 2.5L11 20z"/><path d="M8 11.5 13.5 17M9 20h11"/>'),
} as const;

export type IconName = keyof typeof ICONS;
