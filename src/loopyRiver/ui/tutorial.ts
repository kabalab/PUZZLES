/** The hands-on Loopy River tutorial: tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { boardGeometry, edgeBetween } from '../engine/geometry';
import { CROSS, LINE, type LoopyBoard, type LoopyPuzzle } from '../engine/types';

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

/** A board with lines already drawn between these pairs of cells. */
function withLines(puzzle: LoopyPuzzle, lines: readonly [number, number][]): LoopyBoard {
  const geometry = boardGeometry(puzzle.n);
  const edges = new Array<number>(geometry.edgeCount).fill(0);
  for (const [first, second] of lines) edges[edgeBetween(geometry, first, second)] = LINE;
  return { edges };
}

export function loopyTutorial(): KitTutorialStep<LoopyPuzzle, LoopyBoard>[] {
  const square = sketch(2, [0, 1, 3, 2]);
  const ring = sketch(3, [0, 1, 2, 5, 8, 7, 6, 3], [4]);
  // 4x4: across the top, a zigzag through the middle, back along the bottom and up the left side
  const walled = sketch(4, [0, 1, 2, 3, 7, 6, 5, 9, 10, 11, 15, 14, 13, 12, 8, 4], [], [
    [4, 5],
    [8, 9],
    [6, 10],
  ]);
  const crossEdge = edgeBetween(boardGeometry(4), 1, 5);

  return [
    {
      title: 'Draw the river',
      text: 'The river is one closed loop. It runs from the middle of a cell to the middle of a neighbour, up, down, left or right, and passes through every open cell exactly once. Drag from cell to cell to draw it, and drag back over a line to take it away.',
      task: 'Draw a loop through all four cells.',
      doneText: 'A closed loop through every cell: solved.',
      stage: { puzzle: square },
    },
    {
      title: 'Blocked cells',
      text: 'A blocked cell is left out: the river never enters it. Every other cell is on the loop, so each open cell has exactly two lines, one in and one out.',
      task: 'Finish the river around the blocked cell in the middle.',
      doneText: 'Every open cell has its two lines.',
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
      title: 'Walls and crosses',
      text: 'The river never crosses a wall, the thick bars between cells. When you know the river cannot use a side of a cell, tap near that side to put a cross on it; tap it again to clear it.',
      task: 'The highlighted cell already has its two lines, so the river cannot leave through its top. Tap near its top side to cross it.',
      doneText: 'Crossed: that side is ruled out.',
      stage: {
        puzzle: walled,
        board: withLines(walled, [
          [5, 6],
          [5, 9],
        ]),
        highlight: [5],
        goal: (board) => board.edges[crossEdge] === CROSS,
      },
    },
    {
      title: 'One loop',
      text: 'The lines must make one single loop. A small closed loop that leaves cells out turns red, and so does a cell with three lines. Corners are a good start: a corner cell has only two sides, so the river uses both.',
      task: 'Finish the river on this board.',
      doneText: 'One loop through every cell: that is a solved board.',
      stage: {
        puzzle: walled,
        board: withLines(walled, [
          [5, 6],
          [5, 9],
          [4, 8],
        ]),
      },
    },
    {
      title: 'Ready',
      text: 'Bigger boards work the same way. If you get stuck, Hint shows where the next line goes and explains why, and warns you first if something on the board is wrong.',
    },
  ];
}
