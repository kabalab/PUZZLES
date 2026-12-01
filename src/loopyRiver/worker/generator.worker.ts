/** Makes Loopy River puzzles off the main thread. */
import { serveGenerator } from '../../common/gameKit/workerHost';
import { generateLoopyPuzzle } from '../engine/generator';

serveGenerator(generateLoopyPuzzle);
