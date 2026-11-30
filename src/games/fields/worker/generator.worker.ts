/** Makes Fields puzzles off the main thread. */
import { serveGenerator } from '../../../kit/worker';
import { generateFieldsPuzzle } from '../engine/generator';

serveGenerator(generateFieldsPuzzle);
