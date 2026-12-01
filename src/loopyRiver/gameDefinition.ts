/** Loopy River described to the kit: puzzle and board shapes, validation and the rules of play. */
import { isDifficulty, type GameDefinition } from '../common/gameKit/gameDefinition';
import { isIntegerInRange, isPlainObject } from '../common/utils/storage';
import { generateLoopyPuzzle } from './engine/generator';
import { boardGeometry } from './engine/geometry';
import { assistCrosses, loopyHint, loopyReveal } from './engine/hints';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from './engine/types';
import { findConflicts, findWrongMarks, isSolved, solutionIsLoop } from './engine/validate';
import { initialState, UNKNOWN } from './engine/rules';

const parseNumberArray = (value: unknown, length: number, min: number, max: number): number[] | null => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value as number[];
};

export function parseLoopyPuzzle(raw: unknown): LoopyPuzzle | null {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 3, 14)) return null;
  if (!isIntegerInRange(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== 'classic') return null;
  const geometry = boardGeometry(size);
  const blocked = parseNumberArray(raw.blocked, geometry.cellCount, 0, 1);
  const walls = parseNumberArray(raw.walls, geometry.edgeCount, 0, 1);
  const solution = parseNumberArray(raw.solution, geometry.edgeCount, 0, 1);
  if (!blocked || !walls || !solution) return null;
  // a wall never stands next to a blocked cell
  for (let edge = 0; edge < geometry.edgeCount; edge++) if (walls[edge] === 1 && (blocked[geometry.firstCellOf[edge] as number] === 1 || blocked[geometry.secondCellOf[edge] as number] === 1)) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: LoopyPuzzle = { v: 1, n: size, seed: raw.seed, difficulty: raw.difficulty, variant: 'classic', blocked, walls, solution, score };
  // the stored solution has to obey the stored rules
  return solutionIsLoop(puzzle, solution) ? puzzle : null;
}

export const newLoopyBoard = (puzzle: LoopyPuzzle): LoopyBoard => ({ edges: new Array<number>(boardGeometry(puzzle.n).edgeCount).fill(BLANK) });

export function parseLoopyBoard(puzzle: LoopyPuzzle, raw: unknown): LoopyBoard | null {
  if (!isPlainObject(raw)) return null;
  const geometry = boardGeometry(puzzle.n);
  const edges = parseNumberArray(raw.edges, geometry.edgeCount, 0, 2);
  if (!edges) return null;
  // edges the loop can never use hold nothing
  const state = initialState(puzzle);
  return { edges: edges.map((value, edge) => (state.edgeValues[edge] === UNKNOWN ? value : BLANK)) };
}

export const boardsEqual = (first: LoopyBoard, second: LoopyBoard): boolean => first.edges.length === second.edges.length && first.edges.every((value, i) => value === second.edges[i]);

export const loopySolution = (puzzle: LoopyPuzzle): LoopyBoard => ({ edges: puzzle.solution.map((value) => (value === 1 ? LINE : BLANK)) });

export const loopyDefinition: GameDefinition<LoopyPuzzle, LoopyBoard> = {
  id: 'loopy',
  name: 'Loopy River',
  storageKey: 'loopy.save.v1',
  variants: [{ id: 'classic', label: 'Classic' }],
  variantTitle: 'Style',
  generate: (difficulty, seed, variant) => generateLoopyPuzzle(difficulty, seed, variant),
  parsePuzzle: parseLoopyPuzzle,
  newBoard: newLoopyBoard,
  parseBoard: parseLoopyBoard,
  boardsEqual,
  solution: loopySolution,
  isSolved,
  hasProgress: (_puzzle, board) => board.edges.some((value) => value !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrongMarks,
  hint: loopyHint,
  reveal: loopyReveal,
  sizeLabel: (puzzle) => `${puzzle.n}\u00d7${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n,
};

/** What a tap on an edge does: blank, then cross, then blank again. */
export const nextMark = (current: number): number => (current === CROSS ? BLANK : CROSS);

/** Apply the optional assist: cross the open sides of every cell that already has two lines. */
export function withAssist(puzzle: LoopyPuzzle, board: LoopyBoard): LoopyBoard {
  const crossEdges = assistCrosses(puzzle, board);
  if (crossEdges.length === 0) return board;
  const edges = board.edges.slice();
  for (const edge of crossEdges) edges[edge] = CROSS;
  return { edges };
}
