/**
 * Independent oracle for the tests.
 *
 * It enumerates column permutations and checks the four rules *literally*:
 *   - one king per row (by construction), one per column (permutation),
 *   - one king per region (counted),
 *   - no two kings touch: ALL pairs of kings are compared with Chebyshev distance,
 *     not just consecutive rows.
 * It deliberately shares no code, no data structure and no shortcut with
 * src/engine/solver.ts, so agreement between the two is meaningful evidence.
 */
export function bruteForceSolutions(
  size: number,
  regions: ArrayLike<number>,
  limit = Number.POSITIVE_INFINITY,
): number[][] {
  const out: number[][] = [];
  const columns: number[] = [];
  const colTaken: boolean[] = new Array(size).fill(false);
  const regionCount: number[] = new Array(size).fill(0);

  const place = (row: number): void => {
    if (out.length >= limit) return;
    if (row === size) {
      out.push(columns.slice());
      return;
    }
    for (let col = 0; col < size; col++) {
      if (colTaken[col]) continue;
      const reg = regions[row * size + col] as number;
      if ((regionCount[reg] as number) > 0) continue;
      let clash = false;
      for (let earlierRow = 0; earlierRow < row; earlierRow++) {
        const rowGap = row - earlierRow;
        const colGap = Math.abs(col - (columns[earlierRow] as number));
        if (Math.max(rowGap, colGap) <= 1) {
          clash = true;
          break;
        }
      }
      if (clash) continue;
      colTaken[col] = true;
      regionCount[reg] = (regionCount[reg] as number) + 1;
      columns.push(col);
      place(row + 1);
      columns.pop();
      regionCount[reg] = (regionCount[reg] as number) - 1;
      colTaken[col] = false;
    }
  };

  place(0);
  return out;
}

/** Literal check of a complete solution against the four rules (used as a test assertion). */
export function satisfiesAllRules(size: number, regions: ArrayLike<number>, solution: readonly number[]): boolean {
  if (solution.length !== size) return false;
  const colSeen = new Set<number>();
  const regSeen = new Set<number>();
  for (let row = 0; row < size; row++) {
    const col = solution[row] as number;
    if (col < 0 || col >= size) return false;
    if (colSeen.has(col)) return false;
    colSeen.add(col);
    const region = regions[row * size + col] as number;
    if (regSeen.has(region)) return false;
    regSeen.add(region);
  }
  if (regSeen.size !== size) return false;
  for (let regionA = 0; regionA < size; regionA++) {
    for (let regionB = regionA + 1; regionB < size; regionB++) {
      if (Math.max(Math.abs(regionA - regionB), Math.abs((solution[regionA] as number) - (solution[regionB] as number))) <= 1) return false;
    }
  }
  return true;
}
