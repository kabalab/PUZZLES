/**
 * Where the app gets its puzzles from.
 *
 * Keeps at most one background job. While you play level N it quietly prepares level N+1 at
 * the same difficulty, so "Next level" is normally instant. Changing difficulty cancels the
 * stale job. If a Web Worker is unavailable or fails, generation falls back to time-sliced
 * work on the main thread, so the app still works (just with tiny pauses between slices).
 */
import { generatePuzzleAsync, type AsyncControl } from '../engine/generator';
import type { Difficulty, Puzzle } from '../engine/types';
import type { WorkerReply, WorkerRequest } from './protocol';

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type SpawnWorker = () => WorkerLike | null;

/** A job was cancelled on purpose (difficulty changed, app closing). Never retried. */
export class CancelledError extends Error {
  constructor() {
    super('cancelled');
    this.name = 'CancelledError';
  }
}

interface Job {
  difficulty: Difficulty;
  /** Board size for a custom game; undefined lets the generator pick one for the difficulty. */
  size: number | undefined;
  promise: Promise<Puzzle>;
  cancel: () => void;
}

export class PuzzleSource {
  private worker: WorkerLike | null = null;
  private workerBroken = false;
  private nextId = 1;
  private job: Job | null = null;
  private readonly pending = new Map<number, { resolve: (puzzle: Puzzle) => void; reject: (error: Error) => void }>();

  /**
   * @param workerTimeoutMs a worker job that has not answered by then is assumed lost and the
   *   puzzle is generated on the main thread instead (a safety net for a worker that fails
   *   silently inside the iOS web view).
   * @param mainFallbackDelayMs while workers are unproven, also start main-thread generation
   *   after this delay so dailies do not sit idle waiting for a dead worker.
   */
  constructor(
    private readonly spawn: SpawnWorker | null,
    private readonly recentHashes: () => string[],
    private readonly workerTimeoutMs = 8_000,
    private readonly mainFallbackDelayMs = 350,
  ) {}

  /** Start preparing a puzzle in the background (no-op if one is already on the way or ready). */
  prefetch(difficulty: Difficulty, size?: number): void {
    const job = this.jobFor(difficulty, size);
    // a failed or cancelled prefetch must never become an unhandled rejection;
    // request() will notice and generate afresh
    job.promise.catch(() => undefined);
  }

  /**
   * Get a puzzle now: reuse the prepared one when it matches, otherwise generate one.
   * Each puzzle is handed out exactly once.
   */
  async request(difficulty: Difficulty, size?: number): Promise<Puzzle> {
    let job = this.jobFor(difficulty, size);
    for (let tries = 0; ; tries++) {
      try {
        const puzzle = await job.promise;
        if (this.job === job) this.job = null; // consumed
        return puzzle;
      } catch (error) {
        if (this.job === job) this.job = null;
        if (error instanceof CancelledError || tries >= 1) throw error;
        // the worker misbehaved: fall back to the main thread and try once more
        this.workerBroken = true;
        job = this.jobFor(difficulty, size);
      }
    }
  }

  /**
   * The one puzzle that `seed` gives at `difficulty` (daily puzzles): no recent-layout avoidance, so
   * every device gets the same board. Runs beside the prefetch job and never disturbs it.
   */
  requestSeeded(difficulty: Difficulty, seed: number): Promise<Puzzle> {
    const onMainThread = async (): Promise<Puzzle> => {
      const puzzle = await generatePuzzleAsync({ difficulty, seed });
      if (!puzzle) throw new CancelledError();
      return puzzle;
    };
    const worker = this.ensureWorker();
    if (!worker) return onMainThread();
    const id = this.nextId++;
    const workerJob = new Promise<Puzzle>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          worker.postMessage({ type: 'cancel', id });
          reject(new Error('worker timed out'));
        }
      }, this.workerTimeoutMs);
      this.pending.set(id, {
        resolve: (puzzle) => {
          clearTimeout(timer);
          resolve(puzzle);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      worker.postMessage({ type: 'generate', id, difficulty, seed, avoid: [] });
    });

    // Race a briefly delayed main-thread generate so a silent worker does not stall dailies.
    return new Promise<Puzzle>((resolve, reject) => {
      let settled = false;
      const win = (puzzle: Puzzle): void => {
        if (settled) return;
        settled = true;
        resolve(puzzle);
      };
      workerJob.then(win, () => {
        this.workerBroken = true;
      });
      setTimeout(() => {
        if (settled) return;
        onMainThread().then(win, (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
      }, this.mainFallbackDelayMs);
    });
  }

  /** Drop any prepared or running job (for example when the difficulty changes). */
  cancel(): void {
    this.job?.cancel();
    this.job = null;
  }

  dispose(): void {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
  }

  /** The current job if it matches, otherwise cancel it and start a fresh one. */
  private jobFor(difficulty: Difficulty, size?: number): Job {
    if (this.job && this.job.difficulty === difficulty && this.job.size === size) return this.job;
    this.job?.cancel();
    this.job = this.start(difficulty, size);
    return this.job;
  }

  private start(difficulty: Difficulty, size?: number): Job {
    const id = this.nextId++;
    const avoid = this.recentHashes();
    const worker = this.ensureWorker();
    if (worker) {
      const promise = new Promise<Puzzle>((resolve, reject) => {
        const timer = setTimeout(() => {
          // no answer at all: give up on the worker (request() will retry on the main thread)
          if (this.pending.delete(id)) {
            worker.postMessage({ type: 'cancel', id });
            reject(new Error('worker timed out'));
          }
        }, this.workerTimeoutMs);
        this.pending.set(id, {
          resolve: (puzzle) => {
            clearTimeout(timer);
            resolve(puzzle);
          },
          reject: (error) => {
            clearTimeout(timer);
            reject(error);
          },
        });
      });
      worker.postMessage({ type: 'generate', id, difficulty, size, avoid });
      return {
        difficulty,
        size,
        promise,
        cancel: () => {
          const entry = this.pending.get(id);
          if (!entry) return;
          this.pending.delete(id);
          worker.postMessage({ type: 'cancel', id });
          entry.reject(new CancelledError());
        },
      };
    }
    const control: AsyncControl = { cancelled: false };
    const promise = generatePuzzleAsync({ difficulty, size, avoid: new Set(avoid) }, control).then((puzzle) => {
      if (!puzzle) throw new CancelledError();
      return puzzle;
    });
    return {
      difficulty,
      size,
      promise,
      cancel: () => {
        control.cancelled = true;
      },
    };
  }

  private ensureWorker(): WorkerLike | null {
    if (this.workerBroken || !this.spawn) return null;
    if (this.worker) return this.worker;
    try {
      const worker = this.spawn();
      if (!worker) {
        this.workerBroken = true;
        return null;
      }
      worker.onmessage = (event): void => {
        const reply = event.data;
        const entry = this.pending.get(reply.id);
        if (!entry) return;
        this.pending.delete(reply.id);
        if (reply.type === 'done') entry.resolve(reply.puzzle);
        else if (reply.type === 'cancelled') entry.reject(new CancelledError());
        else entry.reject(new Error(reply.message));
      };
      worker.onerror = (): void => {
        this.workerBroken = true;
        for (const [, entry] of this.pending) entry.reject(new Error('worker failed'));
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
        this.job = null;
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerBroken = true;
      return null;
    }
  }
}
