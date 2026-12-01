/** Makes Fields puzzles off the main thread. */
import { serveGenerator } from '../../common/gameKit/workerHost';
import { generateFieldsPuzzle } from '../engine/generator';

serveGenerator(generateFieldsPuzzle);
