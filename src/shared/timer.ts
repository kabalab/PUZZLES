/** A stopwatch that can be paused, resumed and restored from a saved number of milliseconds. */
export class Stopwatch {
  private base: number;
  private startedAt: number | null = null;

  constructor(
    initialMs = 0,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.base = Math.max(0, Math.floor(initialMs));
  }

  get running(): boolean {
    return this.startedAt !== null;
  }

  elapsed(): number {
    return this.base + (this.startedAt === null ? 0 : Math.max(0, this.now() - this.startedAt));
  }

  start(): void {
    if (this.startedAt === null) this.startedAt = this.now();
  }

  pause(): void {
    if (this.startedAt !== null) {
      this.base = this.elapsed();
      this.startedAt = null;
    }
  }

  reset(ms = 0): void {
    this.base = Math.max(0, Math.floor(ms));
    this.startedAt = null;
  }
}

/** 83 seconds -> "1:23", 3 723 seconds -> "1:02:03". */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const hh = Math.floor(total / 3600);
  const two = (n: number): string => String(n).padStart(2, '0');
  return hh > 0 ? `${hh}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
