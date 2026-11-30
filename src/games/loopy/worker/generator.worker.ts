/** Makes Loopy River puzzles off the main thread. */
import { serveGenerator } from '../../../kit/worker';
import { generateLoopyPuzzle } from '../engine/generator';

serveGenerator(generateLoopyPuzzle);
