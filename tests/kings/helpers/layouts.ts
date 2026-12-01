import { SeededRandom } from '../../../src/common/utils/random';

/** Random permutation with no two kings touching (consecutive columns differ by >= 2). */
export function randomNonTouchingPermutation(size: number, random: SeededRandom): number[] {
  for (;;) {
    const columns = random.shuffle(Array.from({ length: size }, (_, i) => i));
    let ok = true;
    for (let row = 0; row + 1 < size; row++) if (Math.abs((columns[row] as number) - (columns[row + 1] as number)) < 2) ok = false;
    if (ok) return columns;
  }
}

/**
 * Test-only layout builder, written independently of the real generator.
 * Seeds one region at every king of a random permutation, then either labels the rest at
 * random (regions may be scattered) or grows them connected.
 */
export function randomSeededLayout(size: number, random: SeededRandom, connected = false): number[] {
  const columns = randomNonTouchingPermutation(size, random);
  if (!connected) {
    const regions = Array.from({ length: size * size }, () => random.nextInt(size));
    for (let row = 0; row < size; row++) regions[row * size + (columns[row] as number)] = row;
    return regions;
  }
  const regions = new Array<number>(size * size).fill(-1);
  for (let row = 0; row < size; row++) regions[row * size + (columns[row] as number)] = row;
  let remaining = size * size - size;
  while (remaining > 0) {
    const options: [number, number][] = [];
    for (let cell = 0; cell < size * size; cell++) {
      if (regions[cell] !== -1) continue;
      const row = Math.floor(cell / size);
      const col = cell % size;
      const around = [
        row > 0 ? cell - size : -1,
        row < size - 1 ? cell + size : -1,
        col > 0 ? cell - 1 : -1,
        col < size - 1 ? cell + 1 : -1,
      ];
      for (const neighbour of around) if (neighbour >= 0 && regions[neighbour] !== -1) options.push([cell, regions[neighbour] as number]);
    }
    const [cell, id] = random.pickOne(options);
    regions[cell] = id;
    remaining--;
  }
  return regions;
}

/** Fully random labelling that still contains every region id (often has no solution). */
export function randomLayout(size: number, random: SeededRandom): number[] {
  const regions = Array.from({ length: size * size }, () => random.nextInt(size));
  const cells = random.shuffle(Array.from({ length: size * size }, (_, i) => i));
  for (let region = 0; region < size; region++) regions[cells[region] as number] = region;
  return regions;
}
