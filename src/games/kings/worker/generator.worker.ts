/**
 * Runs puzzle generation off the main thread, so the interface never stutters while an
 * Expert board is being searched for. Speaks the small protocol in protocol.ts.
 */
import { generatePuzzleAsync, type AsyncControl } from '../engine/generator';
import type { WorkerReply, WorkerRequest } from './protocol';

interface WorkerScope {
  postMessage(message: WorkerReply): void;
  onmessage: ((event: { data: WorkerRequest }) => void) | null;
}

const scope = self as unknown as WorkerScope;
const jobs = new Map<number, AsyncControl>();

scope.onmessage = (event) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    const control = jobs.get(msg.id);
    if (control) control.cancelled = true;
    return;
  }
  const control: AsyncControl = { cancelled: false };
  jobs.set(msg.id, control);
  generatePuzzleAsync(
    { difficulty: msg.difficulty, size: msg.size, seed: msg.seed, avoid: new Set(msg.avoid) },
    control,
    6,
  )
    .then((puzzle) => {
      jobs.delete(msg.id);
      if (puzzle) scope.postMessage({ type: 'done', id: msg.id, puzzle });
      else scope.postMessage({ type: 'cancelled', id: msg.id });
    })
    .catch((error: unknown) => {
      jobs.delete(msg.id);
      scope.postMessage({ type: 'error', id: msg.id, message: error instanceof Error ? error.message : String(error) });
    });
};
