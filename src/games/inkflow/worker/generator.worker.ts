/** Makes Inkflow puzzles off the main thread. */
import { serveGenerator } from '../../../kit/worker';
import { generateInkPuzzle } from '../engine/generator';

serveGenerator(generateInkPuzzle);
