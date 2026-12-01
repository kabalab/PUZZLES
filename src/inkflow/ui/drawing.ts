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
export function drawingSvg(drawing: DrawingData, className = 'drawing'): string {
  const { n: size, cells } = drawing;
  const paths: Record<number, string[]> = { 1: [], 2: [] };
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const value = cells[row * size + col] as number;
      if (value !== 1 && value !== 2) continue;
      const x = col + 0.5;
      const y = row + 0.5;
      const inkPaths = paths[value] as string[];
      // a cell is a round dot; neighbours of the same ink are joined into one flowing stroke
      inkPaths.push(`M${x} ${y}h0`);
      if (col + 1 < size && cells[row * size + col + 1] === value) inkPaths.push(`M${x} ${y}h1`);
      if (row + 1 < size && cells[(row + 1) * size + col] === value) inkPaths.push(`M${x} ${y}v1`);
    }
  }
  const pathFor = (value: number, colour: string): string =>
    (paths[value] as string[]).length > 0 ? `<path d="${(paths[value] as string[]).join('')}" fill="none" stroke="${colour}" stroke-width="0.74" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  return `<svg class="${className}" viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${pathFor(1, 'var(--ink-a)')}${pathFor(2, 'var(--ink-b)')}</svg>`;
}
