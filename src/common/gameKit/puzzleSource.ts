/**
 * Making puzzles off the main thread, so the interface never stutters while an Expert board is
 * being searched for. Speaks the small protocol below to a worker script that calls
 * `serveGenerator(generate)` (see workerHost.ts). Without Worker support (or in tests) the puzzle is
 * made on the calling thread instead.
 *
 * Workers that never answer (blocked module workers, bad paths, iOS web views) used to leave
 * `store.loading` true forever. Until a worker has proven itself, each request races the worker
 * against a short-delayed main-thread generate so dailies open quickly even when workers are dead.
 */
import { randomSeed } from '../utils/random';
import type { Difficulty, PuzzleBase } from './gameDefinition';
import type { PuzzleSource } from './gameStore';

export type WorkerRequest = { id: number; difficulty: Difficulty; seed: number; variant: string };
export type WorkerReply = { id: number; puzzle: unknown } | { id: number; error: string };

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type SpawnWorker = () => WorkerLike | null;

interface PooledWorker {
  worker: WorkerLike;
  busy: boolean;
  resolve: ((reply: WorkerReply) => void) | null;
  id: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const MAX_WORKERS = 3;
/** Give the worker this long alone before also generating on the main thread. */
const MAIN_FALLBACK_DELAY_MS = 350;
/** If the worker is still silent after this, stop using workers for the rest of the session. */
const WORKER_DEAD_MS = 2_000;

export class WorkerPuzzleSource<TPuzzle extends PuzzleBase> implements PuzzleSource<TPuzzle> {
  private readonly workerPool: PooledWorker[] = [];
  private nextId = 1;
  private readonly prefetched = new Map<string, Promise<TPuzzle>>();
  private disposed = false;
  private workerBroken = false;
  /** True after at least one worker reply succeeded — skip the main-thread race. */
  private workerProven = false;

  constructor(
    private readonly spawnWorker: SpawnWorker,
    private readonly generate: (difficulty: Difficulty, seed: number, variant: string) => TPuzzle,
    private readonly parsePuzzle: (raw: unknown) => TPuzzle | null,
    private readonly mainFallbackDelayMs = MAIN_FALLBACK_DELAY_MS,
    private readonly workerDeadMs = WORKER_DEAD_MS,
  ) {}

  request(difficulty: Difficulty, seed: number | null, variant: string): Promise<TPuzzle> {
    if (seed === null) {
      const key = `${variant}|${difficulty}`;
      const cached = this.prefetched.get(key);
      if (cached) {
        this.prefetched.delete(key);
        return cached;
      }
      return this.makePuzzle(difficulty, randomSeed(), variant);
    }
    return this.makePuzzle(difficulty, seed, variant);
  }

  prefetch(difficulty: Difficulty, variant: string): void {
    // Only prefetch on a proven worker. An unproven/dead worker would race onto the main
    // thread in the background and hitch the home screen for nothing.
    if (this.disposed || this.workerBroken || !this.workerProven) return;
    const key = `${variant}|${difficulty}`;
    if (this.prefetched.has(key)) return;
    const job = this.makePuzzle(difficulty, randomSeed(), variant);
    job.catch(() => this.prefetched.delete(key));
    this.prefetched.set(key, job);
  }

  dispose(): void {
    this.disposed = true;
    this.markWorkersBroken();
    this.prefetched.clear();
  }

  private makePuzzle(difficulty: Difficulty, seed: number, variant: string): Promise<TPuzzle> {
    if (this.workerBroken) return this.makeOnMainThread(difficulty, seed, variant);
    const slot = this.acquireIdleWorker();
    if (!slot) return this.makeOnMainThread(difficulty, seed, variant);

    // Proven workers: wait on the worker only (with a long safety timeout via dead timer).
    if (this.workerProven) return this.workerOnly(slot, difficulty, seed, variant);

    // Unproven: race worker vs a briefly delayed main-thread generate.
    return this.raceWorkerAndMain(slot, difficulty, seed, variant);
  }

  private workerOnly(slot: PooledWorker, difficulty: Difficulty, seed: number, variant: string): Promise<TPuzzle> {
    return new Promise<TPuzzle>((resolve, reject) => {
      this.runWorkerJob(slot, difficulty, seed, variant, (puzzle) => {
        if (puzzle) resolve(puzzle);
        else this.makeOnMainThread(difficulty, seed, variant).then(resolve, reject);
      });
    });
  }

  private raceWorkerAndMain(slot: PooledWorker, difficulty: Difficulty, seed: number, variant: string): Promise<TPuzzle> {
    return new Promise<TPuzzle>((resolve, reject) => {
      let settled = false;
      const win = (puzzle: TPuzzle): void => {
        if (settled || this.disposed) return;
        settled = true;
        resolve(puzzle);
      };
      const lose = (error: unknown): void => {
        if (settled || this.disposed) return;
        settled = true;
        reject(error);
      };

      this.runWorkerJob(slot, difficulty, seed, variant, (puzzle) => {
        if (puzzle) {
          this.workerProven = true;
          win(puzzle);
        }
        // worker failed: main-thread race (or the delayed start) still covers us
      });

      const startMain = (): void => {
        if (settled || this.disposed) return;
        this.makeOnMainThread(difficulty, seed, variant).then(win, lose);
      };

      if (this.mainFallbackDelayMs <= 0) startMain();
      else setTimeout(startMain, this.mainFallbackDelayMs);
    });
  }

  /**
   * Post one job to `slot`. `onDone(puzzle)` gets a parsed puzzle, or null when the worker
   * failed / timed out (callers fall back to the main thread).
   */
  private runWorkerJob(
    slot: PooledWorker,
    difficulty: Difficulty,
    seed: number,
    variant: string,
    onDone: (puzzle: TPuzzle | null) => void,
  ): void {
    const id = this.nextId++;
    slot.busy = true;
    slot.id = id;
    const finish = (reply: WorkerReply): void => {
      if (slot.timer !== null) {
        clearTimeout(slot.timer);
        slot.timer = null;
      }
      if (slot.id !== id) return;
      slot.busy = false;
      slot.resolve = null;
      if ('puzzle' in reply) {
        const puzzle = this.parsePuzzle(reply.puzzle);
        if (puzzle) {
          onDone(puzzle);
          return;
        }
      }
      onDone(null);
    };
    slot.resolve = finish;
    slot.timer = setTimeout(() => {
      if (slot.id !== id || !slot.resolve) return;
      this.markWorkersBroken();
    }, this.workerDeadMs);
    try {
      slot.worker.postMessage({ id, difficulty, seed, variant });
    } catch {
      this.workerBroken = true;
      finish({ id, error: 'postMessage failed' });
    }
  }

  private makeOnMainThread(difficulty: Difficulty, seed: number, variant: string): Promise<TPuzzle> {
    // a macrotask first, so a loading spinner gets to paint before the work starts
    return new Promise((resolve, reject) =>
      setTimeout(() => {
        try {
          resolve(this.generate(difficulty, seed, variant));
        } catch (error) {
          reject(error);
        }
      }, 0),
    );
  }

  /** Drop every worker and fail their in-flight jobs so callers fall back to the main thread. */
  private markWorkersBroken(): void {
    this.workerBroken = true;
    this.workerProven = false;
    const pending = this.workerPool.splice(0);
    for (const pooled of pending) {
      if (pooled.timer !== null) clearTimeout(pooled.timer);
      pooled.timer = null;
      const reply = pooled.resolve;
      pooled.resolve = null;
      pooled.busy = false;
      try {
        pooled.worker.terminate();
      } catch {
        /* ignore */
      }
      reply?.({ id: pooled.id, error: 'worker failed' });
    }
  }

  private acquireIdleWorker(): PooledWorker | null {
    if (this.disposed || this.workerBroken) return null;
    const idle = this.workerPool.find((pooled) => !pooled.busy);
    if (idle) return idle;
    if (this.workerPool.length >= MAX_WORKERS) return null;
    let worker: WorkerLike | null = null;
    try {
      worker = this.spawnWorker();
    } catch {
      worker = null;
    }
    if (!worker) {
      this.workerBroken = true;
      return null;
    }
    const pooled: PooledWorker = { worker, busy: false, resolve: null, id: 0, timer: null };
    worker.onmessage = (event) => pooled.resolve?.(event.data);
    worker.onerror = () => this.markWorkersBroken();
    this.workerPool.push(pooled);
    return pooled;
  }
}
