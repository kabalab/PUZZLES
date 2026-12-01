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
  const message = event.data;
  if (message.type === 'cancel') {
    const control = jobs.get(message.id);
    if (control) control.cancelled = true;
    return;
  }
  const control: AsyncControl = { cancelled: false };
  jobs.set(message.id, control);
  generatePuzzleAsync(
    { difficulty: message.difficulty, size: message.size, seed: message.seed, avoid: new Set(message.avoid) },
    control,
    6,
  )
    .then((puzzle) => {
      jobs.delete(message.id);
      if (puzzle) scope.postMessage({ type: 'done', id: message.id, puzzle });
      else scope.postMessage({ type: 'cancelled', id: message.id });
    })
    .catch((error: unknown) => {
      jobs.delete(message.id);
      scope.postMessage({ type: 'error', id: message.id, message: error instanceof Error ? error.message : String(error) });
    });
};
