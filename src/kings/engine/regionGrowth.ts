/**
 * Steps 1 and 2 of generation: choose where the kings go, then grow one region around each.
 */
import { orthNeighborTable } from './board';
import type { SeededRandom } from '../../common/utils/random';

/** Uniformly random column permutation in which consecutive rows differ by at least 2 columns. */
export function randomKingPlacement(size: number, random: SeededRandom): number[] {
  const columns = Array.from({ length: size }, (_, i) => i);
  for (;;) {
    random.shuffle(columns);
    let noneTouch = true;
    for (let row = 0; row + 1 < size; row++) {
      if (Math.abs((columns[row] as number) - (columns[row + 1] as number)) < 2) {
        noneTouch = false;
        break;
      }
    }
    if (noneTouch) return columns.slice();
  }
}

/**
 * How regions are grown. `snake` is how likely a region is to continue from its newest cell
 * (long thin shapes) rather than from anywhere on its edge (blobs); `spread` is how uneven the
 * region sizes are. Each is drawn from its range, per board (spread) or per region (snake).
 */
export interface GrowStyle {
  snake: readonly [number, number];
  spread: readonly [number, number];
}
export const DEFAULT_STYLE: GrowStyle = { snake: [0, 0.8], spread: [0.3, 0.9] };

/**
 * The growth style for a board size. Up to 12x12 it is the default, exactly as it always was.
 * Balanced layouts almost never have a unique solution on bigger boards, and when they do
 * they are almost all Hard or Expert (measured at 15x15: 17 usable boards in 30 s, 1 of them
 * Easy and none Medium). Letting the region sizes differ a lot (a few big regions, some tiny)
 * makes unique boards about seven times as common and brings Easy and Medium back, so the
 * unevenness is faded in from 13x13 up to full strength at 15x15.
 */
export function styleFor(size: number): GrowStyle {
  const strength = Math.max(0, Math.min(1, (size - 12) / 3));
  return { snake: DEFAULT_STYLE.snake, spread: [0.3 + 0.7 * strength, 0.9 + 0.8 * strength] };
}

/** A random target size for every region: at least `minSize`, adding up to the whole board. */
function regionQuotas(size: number, random: SeededRandom, minSize: number, style: GrowStyle): number[] {
  const total = size * size;
  const spread = random.nextFloatBetween(style.spread[0], style.spread[1]);
  const weights = Array.from({ length: size }, () => Math.exp(random.nextFloatBetween(-spread, spread) * 2));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const spare = total - size * minSize;
  const quotas = weights.map((weight) => minSize + Math.floor((spare * weight) / weightSum));
  for (let deficit = total - quotas.reduce((a, b) => a + b, 0); deficit > 0; deficit--) {
    const region = random.nextInt(size);
    quotas[region] = (quotas[region] as number) + 1;
  }
  return quotas;
}

/**
 * Pick the region that grows next: weighted by how far each is below its quota, or any region
 * that can still grow once every quota is met. `growWeight[region]` is -1 for regions that
 * cannot grow.
 */
function pickGrowingRegion(growWeight: readonly number[], totalWeight: number, random: SeededRandom): number {
  const size = growWeight.length;
  if (totalWeight > 0) {
    let region = -1;
    let roll = random.nextFloat() * totalWeight;
    for (let candidate = 0; candidate < size; candidate++) {
      const weight = growWeight[candidate] as number;
      if (weight <= 0) continue;
      roll -= weight;
      if (roll <= 0 || region === -1) region = candidate;
      if (roll <= 0) break;
    }
    return region;
  }
  const growable: number[] = [];
  for (let candidate = 0; candidate < size; candidate++) if ((growWeight[candidate] as number) >= 0) growable.push(candidate);
  return random.pickOne(growable);
}

/**
 * Grow one orthogonally connected region from every king until the board is covered.
 * Each region gets a random target size and a random "stringiness", so layouts range from
 * compact blobs to long winding shapes.
 */
export function growRegions(
  size: number,
  kingColumns: readonly number[],
  random: SeededRandom,
  minSize: number,
  style: GrowStyle = DEFAULT_STYLE,
): number[] {
  const total = size * size;
  const neighbours = orthNeighborTable(size);
  const regions = new Array<number>(total).fill(-1);
  const regionSizes = new Array<number>(size).fill(0);
  const frontier: Set<number>[] = Array.from({ length: size }, () => new Set<number>());
  const newestCell = new Array<number>(size).fill(-1);
  const snakiness = Array.from({ length: size }, () => random.nextFloatBetween(style.snake[0], style.snake[1]));
  const quotas = regionQuotas(size, random, minSize, style);

  const assign = (cell: number, region: number): void => {
    regions[cell] = region;
    regionSizes[region] = (regionSizes[region] as number) + 1;
    newestCell[region] = cell;
    for (const edge of frontier) edge.delete(cell);
    for (const neighbour of neighbours[cell] as number[]) if (regions[neighbour] === -1) (frontier[region] as Set<number>).add(neighbour);
  };
  for (let region = 0; region < size; region++) assign(region * size + (kingColumns[region] as number), region);

  let remaining = total - size;
  const growWeight = new Array<number>(size);
  while (remaining > 0) {
    let totalWeight = 0;
    let growableCount = 0;
    for (let region = 0; region < size; region++) {
      if ((frontier[region] as Set<number>).size === 0) {
        growWeight[region] = -1;
        continue;
      }
      growableCount++;
      const weight = Math.max(0, (quotas[region] as number) - (regionSizes[region] as number));
      growWeight[region] = weight;
      totalWeight += weight;
    }
    if (growableCount === 0) break; // cannot happen on a connected grid
    const region = pickGrowingRegion(growWeight, totalWeight, random);
    let cell = -1;
    const newest = newestCell[region] as number;
    if (newest >= 0 && random.chance(snakiness[region] as number)) {
      const freeNeighbours = (neighbours[newest] as number[]).filter((neighbour) => regions[neighbour] === -1);
      if (freeNeighbours.length) cell = random.pickOne(freeNeighbours);
    }
    if (cell < 0) cell = random.pickOne(Array.from(frontier[region] as Set<number>));
    assign(cell, region);
    remaining--;
  }
  return regions;
}
