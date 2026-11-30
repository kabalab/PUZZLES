import { describe, expect, it } from 'vitest';
import { canonicalLayoutKey } from '../../src/games/kings/engine/board';
import { generatePuzzle } from '../../src/games/kings/engine/generator';
import type { Puzzle } from '../../src/games/kings/engine/types';
import type { WorkerReply, WorkerRequest } from '../../src/games/kings/worker/protocol';
import { CancelledError, PuzzleSource, type WorkerLike } from '../../src/games/kings/worker/puzzleSource';

const key = (p: Puzzle): string => canonicalLayoutKey(p.n, p.regions);

/** A stand-in for the real Worker: same protocol, runs the engine synchronously, replies later. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: WorkerReply }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  received: WorkerRequest[] = [];
  terminated = false;
  constructor(private readonly mode: 'ok' | 'error' | 'silent' = 'ok') {}
  postMessage(message: WorkerRequest): void {
    this.received.push(message);
    if (message.type === 'cancel' || this.mode === 'silent') return;
    setTimeout(() => {
      if (this.mode === 'error') {
        this.onmessage?.({ data: { type: 'error', id: message.id, message: 'boom' } });
        return;
      }
      const puzzle = generatePuzzle({ difficulty: message.difficulty, size: message.size, avoid: new Set(message.avoid) });
      this.onmessage?.({ data: { type: 'done', id: message.id, puzzle } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

describe('PuzzleSource without a worker (main-thread fallback)', () => {
  it('delivers a certified puzzle of the requested difficulty', async () => {
    const source = new PuzzleSource(null, () => []);
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const p = await source.request(difficulty);
      expect(p.difficulty).toBe(difficulty);
      expect(p.solution.length).toBe(p.n);
    }
    source.dispose();
  });

  it('hands out each prefetched puzzle exactly once', async () => {
    const source = new PuzzleSource(null, () => []);
    source.prefetch('medium');
    const a = await source.request('medium');
    const b = await source.request('medium');
    expect(key(a)).not.toBe(key(b));
    source.dispose();
  });

  it('a difficulty change discards the stale prefetch and nothing leaks', async () => {
    const source = new PuzzleSource(null, () => []);
    source.prefetch('expert');
    const p = await source.request('easy');
    expect(p.difficulty).toBe('easy');
    source.dispose();
  });

  it('delivers a puzzle of exactly the requested size when one is asked for', async () => {
    const source = new PuzzleSource(null, () => []);
    for (const [difficulty, size] of [['expert', 5], ['easy', 10], ['hard', 7]] as const) {
      const p = await source.request(difficulty, size);
      expect(p.n).toBe(size);
      expect(p.difficulty).toBe(difficulty);
    }
    source.dispose();
  });

  it('never hands out a prepared puzzle of a different size', async () => {
    const source = new PuzzleSource(null, () => []);
    source.prefetch('medium', 7);
    const p = await source.request('medium', 9); // same difficulty, different size
    expect(p.n).toBe(9);
    source.prefetch('medium', 6);
    const q = await source.request('medium'); // no size: not the 6x6 that was prepared
    expect([6, 7, 8, 9]).toContain(q.n);
    source.prefetch('hard', 8);
    const r = await source.request('hard', 8);
    expect(r.n).toBe(8);
    source.dispose();
  });

  it('reuses a prepared puzzle when difficulty and size both match', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => []);
    source.prefetch('hard', 6);
    const p = await source.request('hard', 6);
    expect(p.n).toBe(6);
    expect(worker.received.filter((m) => m.type === 'generate').length).toBe(1);
    source.dispose();
  });

  it('cancel() makes an in-flight request reject with CancelledError', async () => {
    const source = new PuzzleSource(null, () => []);
    const pending = source.request('expert');
    source.cancel();
    await expect(pending).rejects.toBeInstanceOf(CancelledError);
  });

  it('passes recent layout hashes along so repeats are avoided', async () => {
    const first = generatePuzzle({ difficulty: 'medium', seed: 3, size: 7 });
    const { hashKey } = await import('../../src/games/kings/engine/board');
    const avoid = [hashKey(canonicalLayoutKey(first.n, first.regions))];
    const source = new PuzzleSource(null, () => avoid);
    for (let i = 0; i < 5; i++) {
      const p = await source.request('medium');
      expect(hashKey(key(p))).not.toBe(avoid[0]);
    }
    source.dispose();
  });
});

describe('PuzzleSource with a worker', () => {
  it('requests through the worker protocol and returns its puzzle', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => ['abc']);
    const p = await source.request('hard');
    expect(p.difficulty).toBe('hard');
    const req = worker.received.find((m) => m.type === 'generate');
    expect(req).toMatchObject({ type: 'generate', difficulty: 'hard', avoid: ['abc'] });
    source.dispose();
    expect(worker.terminated).toBe(true);
  });

  it('sends the board size to the worker', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => []);
    const p = await source.request('expert', 5);
    expect(p.n).toBe(5);
    expect(worker.received.find((m) => m.type === 'generate')).toMatchObject({ difficulty: 'expert', size: 5 });
    source.dispose();
  });

  it('prefetch then request uses one worker job', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => []);
    source.prefetch('medium');
    await source.request('medium');
    expect(worker.received.filter((m) => m.type === 'generate').length).toBe(1);
    source.dispose();
  });

  it('cancelling tells the worker to stop and rejects the waiter', async () => {
    const worker = new FakeWorker('silent');
    const source = new PuzzleSource(() => worker, () => []);
    const pending = source.request('expert');
    source.cancel();
    await expect(pending).rejects.toBeInstanceOf(CancelledError);
    expect(worker.received.some((m) => m.type === 'cancel')).toBe(true);
    source.dispose();
  });

  it('falls back to the main thread when the worker reports an error', async () => {
    const worker = new FakeWorker('error');
    const source = new PuzzleSource(() => worker, () => []);
    const p = await source.request('medium');
    expect(p.difficulty).toBe('medium');
    source.dispose();
  });

  it('falls back to the main thread when a worker never answers (silent failure)', async () => {
    const worker = new FakeWorker('silent');
    const source = new PuzzleSource(() => worker, () => [], 60); // give up after 60 ms
    const t0 = Date.now();
    const p = await source.request('medium');
    expect(p.difficulty).toBe('medium');
    expect(Date.now() - t0).toBeGreaterThanOrEqual(55); // it really waited for the worker first
    expect(worker.received.some((m) => m.type === 'cancel')).toBe(true); // and told it to stop
    // from then on the worker is not used again
    const before = worker.received.length;
    await source.request('easy');
    expect(worker.received.length).toBe(before);
    source.dispose();
  });

  it('does not time out a worker that answers in time', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => [], 5_000);
    const p = await source.request('hard');
    expect(p.difficulty).toBe('hard');
    expect(worker.received.filter((m) => m.type === 'generate').length).toBe(1);
    source.dispose();
  });

  it('falls back to the main thread when the worker cannot be created', async () => {
    const source = new PuzzleSource(
      () => {
        throw new Error('no workers here');
      },
      () => [],
    );
    const p = await source.request('easy');
    expect(p.difficulty).toBe('easy');
    source.dispose();
  });
});
