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
  n: number,
  regions: ArrayLike<number>,
  limit = Number.POSITIVE_INFINITY,
): number[][] {
  const out: number[][] = [];
  const perm: number[] = [];
  const colTaken: boolean[] = new Array(n).fill(false);
  const regionCount: number[] = new Array(n).fill(0);

  const place = (row: number): void => {
    if (out.length >= limit) return;
    if (row === n) {
      out.push(perm.slice());
      return;
    }
    for (let col = 0; col < n; col++) {
      if (colTaken[col]) continue;
      const reg = regions[row * n + col] as number;
      if ((regionCount[reg] as number) > 0) continue;
      let clash = false;
      for (let prev = 0; prev < row; prev++) {
        const dr = row - prev;
        const dc = Math.abs(col - (perm[prev] as number));
        if (Math.max(dr, dc) <= 1) {
          clash = true;
          break;
        }
      }
      if (clash) continue;
      colTaken[col] = true;
      regionCount[reg] = (regionCount[reg] as number) + 1;
      perm.push(col);
      place(row + 1);
      perm.pop();
      regionCount[reg] = (regionCount[reg] as number) - 1;
      colTaken[col] = false;
    }
  };

  place(0);
  return out;
}

/** Literal check of a complete solution against the four rules (used as a test assertion). */
export function satisfiesAllRules(n: number, regions: ArrayLike<number>, solution: readonly number[]): boolean {
  if (solution.length !== n) return false;
  const colSeen = new Set<number>();
  const regSeen = new Set<number>();
  for (let r = 0; r < n; r++) {
    const c = solution[r] as number;
    if (c < 0 || c >= n) return false;
    if (colSeen.has(c)) return false;
    colSeen.add(c);
    const g = regions[r * n + c] as number;
    if (regSeen.has(g)) return false;
    regSeen.add(g);
  }
  if (regSeen.size !== n) return false;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      if (Math.max(Math.abs(a - b), Math.abs((solution[a] as number) - (solution[b] as number))) <= 1) return false;
    }
  }
  return true;
}
