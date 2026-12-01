import { describe, expect, it } from 'vitest';
import { canonicalLayoutKey } from '../../src/kings/engine/board';
import { generatePuzzle } from '../../src/kings/engine/generator';
import type { Puzzle } from '../../src/kings/engine/types';
import type { WorkerReply, WorkerRequest } from '../../src/kings/worker/protocol';
import { CancelledError, PuzzleSource, type WorkerLike } from '../../src/kings/worker/puzzleSource';

const key = (puzzle: Puzzle): string => canonicalLayoutKey(puzzle.n, puzzle.regions);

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
      const puzzle = await source.request(difficulty);
      expect(puzzle.difficulty).toBe(difficulty);
      expect(puzzle.solution.length).toBe(puzzle.n);
    }
    source.dispose();
  });

  it('hands out each prefetched puzzle exactly once', async () => {
    const source = new PuzzleSource(null, () => []);
    source.prefetch('medium');
    const first = await source.request('medium');
    const second = await source.request('medium');
    expect(key(first)).not.toBe(key(second));
    source.dispose();
  });

  it('a difficulty change discards the stale prefetch and nothing leaks', async () => {
    const source = new PuzzleSource(null, () => []);
    source.prefetch('expert');
    const puzzle = await source.request('easy');
    expect(puzzle.difficulty).toBe('easy');
    source.dispose();
  });

  it('delivers a puzzle of exactly the requested size when one is asked for', async () => {
    const source = new PuzzleSource(null, () => []);
    for (const [difficulty, size] of [['expert', 5], ['easy', 10], ['hard', 7]] as const) {
      const puzzle = await source.request(difficulty, size);
      expect(puzzle.n).toBe(size);
      expect(puzzle.difficulty).toBe(difficulty);
    }
    source.dispose();
  });

  it('never hands out a prepared puzzle of a different size', async () => {
    const source = new PuzzleSource(null, () => []);
    source.prefetch('medium', 7);
    const puzzle = await source.request('medium', 9); // same difficulty, different size
    expect(puzzle.n).toBe(9);
    source.prefetch('medium', 6);
    const unsized = await source.request('medium'); // no size: not the 6x6 that was prepared
    expect([6, 7, 8, 9]).toContain(unsized.n);
    source.prefetch('hard', 8);
    const sized = await source.request('hard', 8);
    expect(sized.n).toBe(8);
    source.dispose();
  });

  it('reuses a prepared puzzle when difficulty and size both match', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => []);
    source.prefetch('hard', 6);
    const puzzle = await source.request('hard', 6);
    expect(puzzle.n).toBe(6);
    expect(worker.received.filter((message) => message.type === 'generate').length).toBe(1);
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
    const { hashKey } = await import('../../src/kings/engine/board');
    const avoid = [hashKey(canonicalLayoutKey(first.n, first.regions))];
    const source = new PuzzleSource(null, () => avoid);
    for (let i = 0; i < 5; i++) {
      const puzzle = await source.request('medium');
      expect(hashKey(key(puzzle))).not.toBe(avoid[0]);
    }
    source.dispose();
  });
});

describe('PuzzleSource with a worker', () => {
  it('requests through the worker protocol and returns its puzzle', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => ['abc']);
    const puzzle = await source.request('hard');
    expect(puzzle.difficulty).toBe('hard');
    const req = worker.received.find((message) => message.type === 'generate');
    expect(req).toMatchObject({ type: 'generate', difficulty: 'hard', avoid: ['abc'] });
    source.dispose();
    expect(worker.terminated).toBe(true);
  });

  it('sends the board size to the worker', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => []);
    const puzzle = await source.request('expert', 5);
    expect(puzzle.n).toBe(5);
    expect(worker.received.find((message) => message.type === 'generate')).toMatchObject({ difficulty: 'expert', size: 5 });
    source.dispose();
  });

  it('prefetch then request uses one worker job', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => []);
    source.prefetch('medium');
    await source.request('medium');
    expect(worker.received.filter((message) => message.type === 'generate').length).toBe(1);
    source.dispose();
  });

  it('cancelling tells the worker to stop and rejects the waiter', async () => {
    const worker = new FakeWorker('silent');
    const source = new PuzzleSource(() => worker, () => []);
    const pending = source.request('expert');
    source.cancel();
    await expect(pending).rejects.toBeInstanceOf(CancelledError);
    expect(worker.received.some((message) => message.type === 'cancel')).toBe(true);
    source.dispose();
  });

  it('falls back to the main thread when the worker reports an error', async () => {
    const worker = new FakeWorker('error');
    const source = new PuzzleSource(() => worker, () => []);
    const puzzle = await source.request('medium');
    expect(puzzle.difficulty).toBe('medium');
    source.dispose();
  });

  it('falls back to the main thread when a worker never answers (silent failure)', async () => {
    const worker = new FakeWorker('silent');
    const source = new PuzzleSource(() => worker, () => [], 60); // give up after 60 ms
    const startedAt = Date.now();
    const puzzle = await source.request('medium');
    expect(puzzle.difficulty).toBe('medium');
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(55); // it really waited for the worker first
    expect(worker.received.some((message) => message.type === 'cancel')).toBe(true); // and told it to stop
    // from then on the worker is not used again
    const before = worker.received.length;
    await source.request('easy');
    expect(worker.received.length).toBe(before);
    source.dispose();
  });

  it('does not time out a worker that answers in time', async () => {
    const worker = new FakeWorker('ok');
    const source = new PuzzleSource(() => worker, () => [], 5_000);
    const puzzle = await source.request('hard');
    expect(puzzle.difficulty).toBe('hard');
    expect(worker.received.filter((message) => message.type === 'generate').length).toBe(1);
    source.dispose();
  });

  it('falls back to the main thread when the worker cannot be created', async () => {
    const source = new PuzzleSource(
      () => {
        throw new Error('no workers here');
      },
      () => [],
    );
    const puzzle = await source.request('easy');
    expect(puzzle.difficulty).toBe('easy');
    source.dispose();
  });
});
