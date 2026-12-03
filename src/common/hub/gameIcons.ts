/** Hub card icons: simple two-tone marks, drawn with currentColor and the accent. */

const wrap = (body: string): string =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Kings: a crown. */
export const KINGS_ICON = wrap(
  '<path d="M9 35 6.5 16l9.5 7.5L24 10l8 13.5 9.5-7.5L39 35z" fill="currentColor" fill-opacity=".18"/><path d="M9 40h30"/>',
);

/** Inkflow: a connected ink shape on a grid. */
export const INKFLOW_ICON = wrap(
  '<rect x="7" y="7" width="34" height="34" rx="6" stroke-opacity=".35"/>' +
    '<path d="M14 14v10h10v10h10" stroke-width="5.5"/><circle cx="14" cy="14" r="2.2" fill="currentColor"/><circle cx="34" cy="34" r="2.2" fill="currentColor"/>',
);

/** Fields: light and shadow regions. */
export const FIELDS_ICON = wrap(
  '<rect x="7" y="7" width="34" height="34" rx="6"/><path d="M7 24h17V7M24 24v17"/>' +
    '<rect x="8.5" y="8.5" width="14" height="14" rx="3" fill="currentColor" fill-opacity=".5" stroke="none"/>' +
    '<rect x="25.5" y="25.5" width="14" height="14" rx="3" fill="currentColor" fill-opacity=".5" stroke="none"/>',
);

/** Loopy River: a closed loop. */
export const LOOPY_ICON = wrap(
  '<path d="M12 12h14v8h10v14H22v-8H12z" stroke-width="4.2"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
);

/** Mambo: a two-colour checker. */
export const MAMBO_ICON = wrap(
  '<rect x="7" y="7" width="34" height="34" rx="6" stroke-opacity=".35"/>' +
    '<rect x="11" y="11" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".55" stroke="none"/>' +
    '<rect x="26" y="11" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".2" stroke="none"/>' +
    '<rect x="11" y="26" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".2" stroke="none"/>' +
    '<rect x="26" y="26" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".55" stroke="none"/>',
);

/** Atoms: islands joined by bridges. */
export const ATOMS_ICON = wrap(
  '<circle cx="14" cy="16" r="5.5" fill="currentColor" fill-opacity=".35"/>' +
    '<circle cx="34" cy="16" r="5.5" fill="currentColor" fill-opacity=".35"/>' +
    '<circle cx="24" cy="34" r="5.5" fill="currentColor" fill-opacity=".35"/>' +
    '<path d="M19.5 16h9M16.5 20.5 21.5 30M31.5 20.5 26.5 30" stroke-width="2.4"/>',
);
