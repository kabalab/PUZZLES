/** Loopy River described to the kit: puzzle and board shapes, validation and the rules of play. */
import { isDifficulty, type GameDef } from '../../kit/def';
import { isInt, isObject } from '../../shared/storage';
import { generateLoopyPuzzle } from './engine/generator';
import { geometry } from './engine/geometry';
import { assistCrosses, loopyHint, loopyReveal } from './engine/hints';
import { BLANK, CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from './engine/types';
import { findConflicts, findWrong, isSolved, solutionIsLoop } from './engine/validate';
import { initialState, UNKNOWN } from './engine/rules';

const numberArray = (v: unknown, length: number, lo: number, hi: number): number[] | null => {
  if (!Array.isArray(v) || v.length !== length) return null;
  for (const x of v) if (!isInt(x, lo, hi)) return null;
  return v as number[];
};

export function parseLoopyPuzzle(raw: unknown): LoopyPuzzle | null {
  if (!isObject(raw) || raw.v !== 1) return null;
  const n = raw.n;
  if (!isInt(n, 3, 14)) return null;
  if (!isInt(raw.seed, 0, 0xffffffff) || !isDifficulty(raw.difficulty)) return null;
  if (raw.variant !== 'classic') return null;
  const g = geometry(n);
  const blocked = numberArray(raw.blocked, g.cells, 0, 1);
  const walls = numberArray(raw.walls, g.edges, 0, 1);
  const solution = numberArray(raw.solution, g.edges, 0, 1);
  if (!blocked || !walls || !solution) return null;
  // a wall never stands next to a blocked cell
  for (let e = 0; e < g.edges; e++) if (walls[e] === 1 && (blocked[g.a[e] as number] === 1 || blocked[g.b[e] as number] === 1)) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
  const puzzle: LoopyPuzzle = { v: 1, n, seed: raw.seed, difficulty: raw.difficulty, variant: 'classic', blocked, walls, solution, score };
  // the stored solution has to obey the stored rules
  return solutionIsLoop(puzzle, solution) ? puzzle : null;
}

export const newLoopyBoard = (p: LoopyPuzzle): LoopyBoard => ({ edges: new Array<number>(geometry(p.n).edges).fill(BLANK) });

export function parseLoopyBoard(p: LoopyPuzzle, raw: unknown): LoopyBoard | null {
  if (!isObject(raw)) return null;
  const g = geometry(p.n);
  const edges = numberArray(raw.edges, g.edges, 0, 2);
  if (!edges) return null;
  // edges the loop can never use hold nothing
  const s = initialState(p);
  return { edges: edges.map((v, e) => (s.val[e] === UNKNOWN ? v : BLANK)) };
}

export const boardsEqual = (a: LoopyBoard, b: LoopyBoard): boolean => a.edges.length === b.edges.length && a.edges.every((v, i) => v === b.edges[i]);

export const loopySolution = (p: LoopyPuzzle): LoopyBoard => ({ edges: p.solution.map((v) => (v === 1 ? LINE : BLANK)) });

export const loopyDef: GameDef<LoopyPuzzle, LoopyBoard> = {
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
  hasProgress: (_p, b) => b.edges.some((v) => v !== BLANK),
  conflicts: findConflicts,
  wrongCells: findWrong,
  hint: loopyHint,
  reveal: loopyReveal,
  sizeLabel: (p) => `${p.n}\u00d7${p.n}`,
  cellCount: (p) => p.n * p.n,
};

/** What a tap on an edge does: blank, then cross, then blank again. */
export const nextMark = (current: number): number => (current === CROSS ? BLANK : CROSS);

/** Apply the optional assist: cross the open sides of every cell that already has two lines. */
export function withAssist(p: LoopyPuzzle, board: LoopyBoard): LoopyBoard {
  const fill = assistCrosses(p, board);
  if (fill.length === 0) return board;
  const edges = board.edges.slice();
  for (const e of fill) edges[e] = CROSS;
  return { edges };
}
