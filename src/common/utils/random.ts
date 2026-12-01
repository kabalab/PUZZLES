/**
 * Small deterministic PRNG (sfc32, seeded through splitmix32).
 * Every random decision in the engine goes through this class, so a puzzle can be
 * reproduced exactly from its 32-bit seed (used by the tests and the daily puzzles).
 */
export class SeededRandom {
  private stateA: number;
  private stateB: number;
  private stateC: number;
  private stateD: number;

  constructor(seed: number) {
    let splitmixState = seed | 0;
    const nextSplitmix = (): number => {
      splitmixState = (splitmixState + 0x9e3779b9) | 0;
      let mixed = splitmixState;
      mixed = Math.imul(mixed ^ (mixed >>> 16), 0x85ebca6b);
      mixed = Math.imul(mixed ^ (mixed >>> 13), 0xc2b2ae35);
      return (mixed ^ (mixed >>> 16)) | 0;
    };
    this.stateA = nextSplitmix();
    this.stateB = nextSplitmix();
    this.stateC = nextSplitmix();
    this.stateD = nextSplitmix();
    for (let i = 0; i < 15; i++) this.nextUint32();
  }

  /** Next unsigned 32-bit integer. */
  nextUint32(): number {
    const output = (((this.stateA + this.stateB) | 0) + this.stateD) | 0;
    this.stateD = (this.stateD + 1) | 0;
    this.stateA = this.stateB ^ (this.stateB >>> 9);
    this.stateB = (this.stateC + (this.stateC << 3)) | 0;
    this.stateC = (this.stateC << 21) | (this.stateC >>> 11);
    this.stateC = (this.stateC + output) | 0;
    return output >>> 0;
  }

  /** Float in [0, 1). */
  nextFloat(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Integer in [0, n). */
  nextInt(limit: number): number {
    return Math.floor(this.nextFloat() * limit);
  }

  /** Float in [lo, hi). */
  nextFloatBetween(min: number, max: number): number {
    return min + (max - min) * this.nextFloat();
  }

  chance(probability: number): boolean {
    return this.nextFloat() < probability;
  }

  pickOne<T>(items: ArrayLike<T>): T {
    return items[this.nextInt(items.length)] as T;
  }

  /** In-place Fisher-Yates shuffle; returns the same array for chaining. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const swapped = items[i] as T;
      items[i] = items[j] as T;
      items[j] = swapped;
    }
    return items;
  }

  /** Derive an independent child generator (used to give each attempt its own stream). */
  fork(): SeededRandom {
    return new SeededRandom(this.nextUint32());
  }
}

/** A fresh 32-bit seed from the platform CSPRNG when available, else Math.random. */
export function randomSeed(): number {
  const globalScope = globalThis as { crypto?: { getRandomValues?: (values: Uint32Array) => Uint32Array } };
  if (globalScope.crypto?.getRandomValues) {
    const randomValues = new Uint32Array(1);
    globalScope.crypto.getRandomValues(randomValues);
    return randomValues[0] as number;
  }
  return Math.floor(Math.random() * 4294967296) >>> 0;
}
