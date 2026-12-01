/**
 * Making puzzles off the main thread, so the interface never stutters while an Expert board is
 * being searched for. Speaks the small protocol below to a worker script that calls
 * `serveGenerator(generate)` (see workerHost.ts). Without Worker support (or in tests) the puzzle is
 * made on the calling thread instead.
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
}

const MAX_WORKERS = 3;

export class WorkerPuzzleSource<TPuzzle extends PuzzleBase> implements PuzzleSource<TPuzzle> {
  private readonly workerPool: PooledWorker[] = [];
  private nextId = 1;
  private readonly prefetched = new Map<string, Promise<TPuzzle>>();
  private disposed = false;

  constructor(
    private readonly spawnWorker: SpawnWorker,
    private readonly generate: (difficulty: Difficulty, seed: number, variant: string) => TPuzzle,
    private readonly parsePuzzle: (raw: unknown) => TPuzzle | null,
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
    if (this.disposed) return;
    const key = `${variant}|${difficulty}`;
    if (this.prefetched.has(key)) return;
    const job = this.makePuzzle(difficulty, randomSeed(), variant);
    job.catch(() => this.prefetched.delete(key));
    this.prefetched.set(key, job);
  }

  dispose(): void {
    this.disposed = true;
    for (const pooled of this.workerPool) pooled.worker.terminate();
    this.workerPool.length = 0;
    this.prefetched.clear();
  }

  private makePuzzle(difficulty: Difficulty, seed: number, variant: string): Promise<TPuzzle> {
    const slot = this.acquireIdleWorker();
    if (!slot) return this.makeOnMainThread(difficulty, seed, variant);
    return new Promise<TPuzzle>((resolve) => {
      const id = this.nextId++;
      slot.busy = true;
      slot.id = id;
      slot.resolve = (reply) => {
        slot.busy = false;
        slot.resolve = null;
        if ('puzzle' in reply) {
          const puzzle = this.parsePuzzle(reply.puzzle);
          if (puzzle) {
            resolve(puzzle);
            return;
          }
        }
        // the worker failed: do it here, so the player never waits for nothing
        resolve(this.generate(difficulty, seed, variant));
      };
      slot.worker.postMessage({ id, difficulty, seed, variant });
    });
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

  private acquireIdleWorker(): PooledWorker | null {
    if (this.disposed) return null;
    const idle = this.workerPool.find((pooled) => !pooled.busy);
    if (idle) return idle;
    if (this.workerPool.length >= MAX_WORKERS) return null;
    let worker: WorkerLike | null = null;
    try {
      worker = this.spawnWorker();
    } catch {
      worker = null;
    }
    if (!worker) return null;
    const pooled: PooledWorker = { worker, busy: false, resolve: null, id: 0 };
    worker.onmessage = (event) => pooled.resolve?.(event.data);
    worker.onerror = () => pooled.resolve?.({ id: pooled.id, error: 'worker failed' });
    this.workerPool.push(pooled);
    return pooled;
  }
}
