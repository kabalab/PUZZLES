import type { SpawnWorker, WorkerLike } from '../../common/gameKit/puzzleSource';
import GeneratorWorker from './generator.worker?worker';

export const spawnMamboWorker: SpawnWorker = () => {
  if (typeof Worker === 'undefined') return null;
  return new GeneratorWorker() as unknown as WorkerLike;
};
