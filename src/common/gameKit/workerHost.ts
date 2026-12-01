import type { Difficulty } from './gameDefinition';
import type { WorkerReply, WorkerRequest } from './puzzleSource';

interface WorkerScope {
  postMessage(message: WorkerReply): void;
  onmessage: ((event: { data: WorkerRequest }) => void) | null;
}

/** The body of a game's generator worker: answer each request with the puzzle for its seed. */
export function serveGenerator(generate: (difficulty: Difficulty, seed: number, variant: string) => unknown): void {
  const scope = self as unknown as WorkerScope;
  scope.onmessage = (event) => {
    const { id, difficulty, seed, variant } = event.data;
    try {
      scope.postMessage({ id, puzzle: generate(difficulty, seed, variant) });
    } catch (error) {
      scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    }
  };
}
