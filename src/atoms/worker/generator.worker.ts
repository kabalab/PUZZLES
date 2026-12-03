import { serveGenerator } from '../../common/gameKit/workerHost';
import { generateAtomsPuzzle } from '../engine/generator';

serveGenerator(generateAtomsPuzzle);
