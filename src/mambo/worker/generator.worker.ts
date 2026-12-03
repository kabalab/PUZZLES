/** Makes Mambo puzzles off the main thread. */
import { serveGenerator } from '../../common/gameKit/workerHost';
import { generateMamboPuzzle } from '../engine/generator';

serveGenerator(generateMamboPuzzle);
