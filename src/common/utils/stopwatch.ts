/** A stopwatch that can be paused, resumed and restored from a saved number of milliseconds. */
export class Stopwatch {
  private accumulatedMs: number;
  private startedAt: number | null = null;

  constructor(
    initialMs = 0,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.accumulatedMs = Math.max(0, Math.floor(initialMs));
  }

  get running(): boolean {
    return this.startedAt !== null;
  }

  elapsedMs(): number {
    return this.accumulatedMs + (this.startedAt === null ? 0 : Math.max(0, this.now() - this.startedAt));
  }

  start(): void {
    if (this.startedAt === null) this.startedAt = this.now();
  }

  pause(): void {
    if (this.startedAt !== null) {
      this.accumulatedMs = this.elapsedMs();
      this.startedAt = null;
    }
  }

  reset(ms = 0): void {
    this.accumulatedMs = Math.max(0, Math.floor(ms));
    this.startedAt = null;
  }
}

/** 83 seconds -> "1:23", 3 723 seconds -> "1:02:03". */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const twoDigits = (value: number): string => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}` : `${minutes}:${twoDigits(seconds)}`;
}
