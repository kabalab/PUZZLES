/** A small picture of a solved board: the ink shape (or shapes), as an inline SVG. */

export interface DrawingData {
  n: number;
  /** Per cell: 0 empty, 1 ink A, 2 ink B. */
  cells: number[];
}

/**
 * Cells are drawn as rounded squares; neighbouring cells of the same ink are joined by a
 * bridge, so a shape reads as one flowing piece. Colours come from --ink-a and --ink-b.
 */
export function drawingSvg(d: DrawingData, className = 'drawing'): string {
  const { n, cells } = d;
  const paths: Record<number, string[]> = { 1: [], 2: [] };
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = cells[r * n + c] as number;
      if (v !== 1 && v !== 2) continue;
      const x = c + 0.5;
      const y = r + 0.5;
      const list = paths[v] as string[];
      // a cell is a round dot; neighbours of the same ink are joined into one flowing stroke
      list.push(`M${x} ${y}h0`);
      if (c + 1 < n && cells[r * n + c + 1] === v) list.push(`M${x} ${y}h1`);
      if (r + 1 < n && cells[(r + 1) * n + c] === v) list.push(`M${x} ${y}v1`);
    }
  }
  const stroke = (v: number, colour: string): string =>
    (paths[v] as string[]).length > 0 ? `<path d="${(paths[v] as string[]).join('')}" fill="none" stroke="${colour}" stroke-width="0.74" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  return `<svg class="${className}" viewBox="0 0 ${n} ${n}" aria-hidden="true" focusable="false">${stroke(1, 'var(--ink-a)')}${stroke(2, 'var(--ink-b)')}</svg>`;
}
