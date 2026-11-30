import { Rng } from '../../../src/shared/rng';

/** Random permutation with no two kings touching (consecutive columns differ by >= 2). */
export function randomNonTouchingPermutation(n: number, rng: Rng): number[] {
  for (;;) {
    const perm = rng.shuffle(Array.from({ length: n }, (_, i) => i));
    let ok = true;
    for (let r = 0; r + 1 < n; r++) if (Math.abs((perm[r] as number) - (perm[r + 1] as number)) < 2) ok = false;
    if (ok) return perm;
  }
}

/**
 * Test-only layout builder, written independently of the real generator.
 * Seeds one region at every king of a random permutation, then either labels the rest at
 * random (regions may be scattered) or grows them connected.
 */
export function randomSeededLayout(n: number, rng: Rng, connected = false): number[] {
  const perm = randomNonTouchingPermutation(n, rng);
  if (!connected) {
    const regions = Array.from({ length: n * n }, () => rng.int(n));
    for (let r = 0; r < n; r++) regions[r * n + (perm[r] as number)] = r;
    return regions;
  }
  const regions = new Array<number>(n * n).fill(-1);
  for (let r = 0; r < n; r++) regions[r * n + (perm[r] as number)] = r;
  let remaining = n * n - n;
  while (remaining > 0) {
    const options: [number, number][] = [];
    for (let cell = 0; cell < n * n; cell++) {
      if (regions[cell] !== -1) continue;
      const r = Math.floor(cell / n);
      const c = cell % n;
      const around = [
        r > 0 ? cell - n : -1,
        r < n - 1 ? cell + n : -1,
        c > 0 ? cell - 1 : -1,
        c < n - 1 ? cell + 1 : -1,
      ];
      for (const nb of around) if (nb >= 0 && regions[nb] !== -1) options.push([cell, regions[nb] as number]);
    }
    const [cell, id] = rng.pick(options);
    regions[cell] = id;
    remaining--;
  }
  return regions;
}

/** Fully random labelling that still contains every region id (often has no solution). */
export function randomLayout(n: number, rng: Rng): number[] {
  const regions = Array.from({ length: n * n }, () => rng.int(n));
  const cells = rng.shuffle(Array.from({ length: n * n }, (_, i) => i));
  for (let g = 0; g < n; g++) regions[cells[g] as number] = g;
  return regions;
}
