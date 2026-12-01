/** Makes Inkflow puzzles off the main thread. */
import { serveGenerator } from '../../common/gameKit/workerHost';
import { generateInkPuzzle } from '../engine/generator';

serveGenerator(generateInkPuzzle);
