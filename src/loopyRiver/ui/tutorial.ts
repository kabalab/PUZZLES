/** Loopy River warm-up: three tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { boardGeometry, edgeBetween } from '../engine/geometry';
import { LINE, type LoopyBoard, type LoopyPuzzle } from '../engine/types';

/** A puzzle whose answer is the loop through `loop` (cells in order), with some cells blocked and walls between some neighbours. */
function sketch(n: number, loop: readonly number[], blocked: readonly number[] = [], walls: readonly [number, number][] = []): LoopyPuzzle {
  const geometry = boardGeometry(n);
  const solution = new Array<number>(geometry.edgeCount).fill(0);
  loop.forEach((cell, i) => (solution[edgeBetween(geometry, cell, loop[(i + 1) % loop.length] as number)] = 1));
  const wallEdges = new Array<number>(geometry.edgeCount).fill(0);
  for (const [first, second] of walls) wallEdges[edgeBetween(geometry, first, second)] = 1;
  return {
    v: 1,
    seed: 0,
    difficulty: 'easy',
    variant: '',
    n,
    blocked: Array.from({ length: n * n }, (_, cell) => (blocked.includes(cell) ? 1 : 0)),
    walls: wallEdges,
    solution,
    score: 0,
  };
}

function withLines(puzzle: LoopyPuzzle, lines: readonly [number, number][]): LoopyBoard {
  const geometry = boardGeometry(puzzle.n);
  const edges = new Array<number>(geometry.edgeCount).fill(0);
  for (const [first, second] of lines) edges[edgeBetween(geometry, first, second)] = LINE;
  return { edges };
}

export function loopyTutorial(): KitTutorialStep<LoopyPuzzle, LoopyBoard>[] {
  const square = sketch(2, [0, 1, 3, 2]);
  const ring = sketch(3, [0, 1, 2, 5, 8, 7, 6, 3], [4]);
  const walled = sketch(4, [0, 1, 2, 3, 7, 6, 5, 9, 10, 11, 15, 14, 13, 12, 8, 4], [], [
    [4, 5],
    [8, 9],
    [6, 10],
  ]);

  return [
    {
      title: 'One loop through every cell',
      stage: { puzzle: square },
    },
    {
      title: 'Blocked cells are skipped',
      stage: {
        puzzle: ring,
        board: withLines(ring, [
          [3, 0],
          [0, 1],
          [1, 2],
          [8, 7],
          [7, 6],
        ]),
      },
    },
    {
      title: 'Walls cannot be crossed',
      stage: {
        puzzle: walled,
        board: withLines(walled, [
          [5, 6],
          [5, 9],
          [4, 8],
        ]),
      },
    },
  ];
}
