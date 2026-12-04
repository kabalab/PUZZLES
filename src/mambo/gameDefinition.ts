/** Mambo described to the kit: colour Takuzu puzzle and board shapes. */
import { isDifficulty, type GameDefinition } from '../common/gameKit/gameDefinition';
import { isIntegerInRange, isPlainObject } from '../common/utils/storage';
import { generateMamboPuzzle } from './engine/generator';
import { mamboHint, mamboReveal } from './engine/hints';
import { BLANK, COLOUR_A, COLOUR_B, type MamboBoard, type MamboEdge, type MamboPuzzle } from './engine/types';
import { findConflicts, findWrongCells, isSolved, satisfiesRules } from './engine/validate';

const parseNumberArray = (value: unknown, length: number, min: number, max: number): number[] | null => {
  if (!Array.isArray(value) || value.length !== length) return null;
  for (const item of value) if (!isIntegerInRange(item, min, max)) return null;
  return value as number[];
};

function parseEdges(raw: unknown, cellCount: number): MamboEdge[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const edges: MamboEdge[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    if (!isIntegerInRange(item.a, 0, cellCount - 1) || !isIntegerInRange(item.b, 0, cellCount - 1)) return null;
    if (item.a === item.b) return null;
    if (item.kind !== 'eq' && item.kind !== 'neq') return null;
    const a = Math.min(item.a, item.b);
    const b = Math.max(item.a, item.b);
    const key = `${a}|${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ a, b, kind: item.kind });
  }
  return edges;
}

export function parseMamboPuzzle(raw: unknown): MamboPuzzle | null {
  if (!isPlainObject(raw) || (raw.v !== 1 && raw.v !== 2)) return null;
  const size = raw.n;
  if (!isIntegerInRange(size, 4, 14) || size % 2 !== 0) return null;
  const cellCount = size * size;
  if (!isIntegerInRange(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== 'classic') return null;
  const given = parseNumberArray(raw.given, cellCount, 0, 2);
  const solution = parseNumberArray(raw.solution, cellCount, 1, 2);
  if (!given || !solution) return null;
  for (let i = 0; i < cellCount; i++) if (given[i]! !== 0 && given[i] !== solution[i]) return null;
  const edges = parseEdges(raw.edges, cellCount);
  if (!edges) return null;
  // v1 boards had no edges; v2 may include them
  if (raw.v === 1 && edges.length > 0) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: MamboPuzzle = {
    v: raw.v === 1 ? 1 : 2,
    n: size,
    seed: raw.seed,
    difficulty: raw.difficulty,
    variant: 'classic',
    given,
    solution,
    edges,
    score,
  };
  return satisfiesRules(puzzle, solution) ? puzzle : null;
}

export function newMamboBoard(puzzle: MamboPuzzle): MamboBoard {
  return { cells: puzzle.given.slice() };
}

export function parseMamboBoard(puzzle: MamboPuzzle, raw: unknown): MamboBoard | null {
  if (!isPlainObject(raw)) return null;
  const cells = parseNumberArray(raw.cells, puzzle.n * puzzle.n, 0, 2);
  if (!cells) return null;
  return { cells: cells.map((value, i) => ((puzzle.given[i] as number) !== 0 ? (puzzle.given[i] as number) : value)) };
}

export const boardsEqual = (first: MamboBoard, second: MamboBoard): boolean =>
  first.cells.length === second.cells.length && first.cells.every((value, i) => value === second.cells[i]);

export const mamboSolution = (puzzle: MamboPuzzle): MamboBoard => ({ cells: puzzle.solution.slice() });

export const mamboDefinition: GameDefinition<MamboPuzzle, MamboBoard> = {
  id: 'mambo',
  name: 'Mambo',
  storageKey: 'mambo.save.v1',
  variants: [{ id: 'classic', label: 'Classic' }],
  variantTitle: 'Style',
  generate: (difficulty, seed, variant) => generateMamboPuzzle(difficulty, seed, variant),
  parsePuzzle: parseMamboPuzzle,
  newBoard: newMamboBoard,
  parseBoard: parseMamboBoard,
  boardsEqual,
  solution: mamboSolution,
  isSolved,
  hasProgress: (puzzle, board) => board.cells.some((value, i) => puzzle.given[i] === 0 && value !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrongCells,
  hint: mamboHint,
  reveal: mamboReveal,
  sizeLabel: (puzzle) => `${puzzle.n}\u00d7${puzzle.n}`,
  cellCount: (puzzle) => puzzle.n * puzzle.n,
};

export function nextValue(current: number): number {
  if (current === BLANK) return COLOUR_A;
  if (current === COLOUR_A) return COLOUR_B;
  return BLANK;
}
