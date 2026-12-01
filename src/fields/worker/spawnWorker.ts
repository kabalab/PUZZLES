import type { SpawnWorker, WorkerLike } from '../../common/gameKit/puzzleSource';
import GeneratorWorker from './generator.worker?worker';

/** Real Web Worker for the app. Kept apart so tests (which have no Worker) never import it. */
export const spawnFieldsWorker: SpawnWorker = () => {
  if (typeof Worker === 'undefined') return null;
  return new GeneratorWorker() as unknown as WorkerLike;
};
