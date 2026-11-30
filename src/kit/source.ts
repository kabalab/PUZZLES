/**
 * Making puzzles off the main thread, so the interface never stutters while an Expert board is
 * being searched for. Speaks the small protocol below to a worker script that calls
 * `serveGenerator(generate)` (see worker.ts). Without Worker support (or in tests) the puzzle is
 * made on the calling thread instead.
 */
import { randomSeed } from '../shared/rng';
import type { Difficulty, PuzzleBase } from './def';
import type { PuzzleSource } from './store';

export type WorkerRequest = { id: number; difficulty: Difficulty; seed: number; variant: string };
export type WorkerReply = { id: number; puzzle: unknown } | { id: number; error: string };

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type SpawnWorker = () => WorkerLike | null;

interface Pooled {
  worker: WorkerLike;
  busy: boolean;
  resolve: ((reply: WorkerReply) => void) | null;
  id: number;
}

const MAX_WORKERS = 3;

export class WorkerSource<P extends PuzzleBase> implements PuzzleSource<P> {
  private readonly pool: Pooled[] = [];
  private nextId = 1;
  private readonly ready = new Map<string, Promise<P>>();
  private disposed = false;

  constructor(
    private readonly spawn: SpawnWorker,
    private readonly generate: (difficulty: Difficulty, seed: number, variant: string) => P,
    private readonly parse: (raw: unknown) => P | null,
  ) {}

  request(difficulty: Difficulty, seed: number | null, variant: string): Promise<P> {
    if (seed === null) {
      const key = `${variant}|${difficulty}`;
      const cached = this.ready.get(key);
      if (cached) {
        this.ready.delete(key);
        return cached;
      }
      return this.make(difficulty, randomSeed(), variant);
    }
    return this.make(difficulty, seed, variant);
  }

  prefetch(difficulty: Difficulty, variant: string): void {
    if (this.disposed) return;
    const key = `${variant}|${difficulty}`;
    if (this.ready.has(key)) return;
    const job = this.make(difficulty, randomSeed(), variant);
    job.catch(() => this.ready.delete(key));
    this.ready.set(key, job);
  }

  dispose(): void {
    this.disposed = true;
    for (const p of this.pool) p.worker.terminate();
    this.pool.length = 0;
    this.ready.clear();
  }

  private make(difficulty: Difficulty, seed: number, variant: string): Promise<P> {
    const slot = this.acquire();
    if (!slot) return this.makeHere(difficulty, seed, variant);
    return new Promise<P>((resolve) => {
      const id = this.nextId++;
      slot.busy = true;
      slot.id = id;
      slot.resolve = (reply) => {
        slot.busy = false;
        slot.resolve = null;
        if ('puzzle' in reply) {
          const puzzle = this.parse(reply.puzzle);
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

  private makeHere(difficulty: Difficulty, seed: number, variant: string): Promise<P> {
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

  private acquire(): Pooled | null {
    if (this.disposed) return null;
    const idle = this.pool.find((p) => !p.busy);
    if (idle) return idle;
    if (this.pool.length >= MAX_WORKERS) return null;
    let worker: WorkerLike | null = null;
    try {
      worker = this.spawn();
    } catch {
      worker = null;
    }
    if (!worker) return null;
    const pooled: Pooled = { worker, busy: false, resolve: null, id: 0 };
    worker.onmessage = (event) => pooled.resolve?.(event.data);
    worker.onerror = () => pooled.resolve?.({ id: pooled.id, error: 'worker failed' });
    this.pool.push(pooled);
    return pooled;
  }
}
