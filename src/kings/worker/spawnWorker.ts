import GeneratorWorker from './generator.worker?worker';
import type { SpawnWorker, WorkerLike } from './puzzleSource';

/** Real Web Worker for the app. Kept apart so tests (which have no Worker) never import it. */
export const spawnGeneratorWorker: SpawnWorker = () => {
  if (typeof Worker === 'undefined') return null;
  return new GeneratorWorker() as unknown as WorkerLike;
};
