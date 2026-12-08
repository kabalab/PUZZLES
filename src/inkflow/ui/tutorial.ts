/** Inkflow warm-up: three tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { boardGeometry, runCodeAround } from '../engine/geometry';
import { countComponents, findConflicts } from '../engine/validate';
import { FREE, INK_A, INK_B, isInk, PUZZLE_FORMAT, type InkBoard, type InkPuzzle } from '../engine/types';
import { inkflowDefinition } from '../gameDefinition';

/**
 * A puzzle drawn as text, one string per row: `a` and `b` are the two inks of the answer, `o` a
 * numbered cell, `.` an empty cell. The numbers are worked out from the answer.
 */
function sketch(rows: readonly string[]): InkPuzzle {
  const n = rows.length;
  const text = [...rows.join('')];
  const solution = text.map((char) => (char === 'a' ? INK_A : char === 'b' ? INK_B : 0));
  const inks = solution.includes(INK_B) ? 2 : 1;
  const geometry = boardGeometry(n);
  const code = (centre: number, ink: number): number => runCodeAround(geometry, centre, (cell) => (inks === 1 ? solution[cell] !== 0 : solution[cell] === ink));
  return {
    v: PUZZLE_FORMAT,
    seed: 0,
    difficulty: 'easy',
    variant: inks === 2 ? 'two' : 'one',
    n,
    inks,
    clues: text.map((char, i) => (char === 'o' ? code(i, INK_A) : -1)),
    cluesB: text.map((char, i) => (char !== 'o' ? -1 : inks === 1 ? 0 : code(i, INK_B))),
    fixed: text.map(() => FREE),
    solution,
    score: 0,
  };
}

function start(puzzle: InkPuzzle, rows: readonly string[]): InkBoard {
  const board = inkflowDefinition.newBoard(puzzle);
  const text = [...rows.join('')];
  return { cells: board.cells.map((value, i) => ({ a: INK_A, b: INK_B })[text[i] as string] ?? value) };
}

const oneShape = (puzzle: InkPuzzle, board: InkBoard): boolean => countComponents(puzzle.n, (i) => isInk(board.cells[i] as number)) === 1;
const noBlocks = (puzzle: InkPuzzle, board: InkBoard): boolean => findConflicts(puzzle, board).length === 0;

export function inkflowTutorial(): KitTutorialStep<InkPuzzle, InkBoard>[] {
  const shape = sketch(['aa..', '....', '....', '..aa']);
  const three = sketch(['aaa', '.o.', '...']);
  const block = sketch(['aa.', 'a.a', '..a']);

  return [
    {
      title: 'All ink is one shape',
      stage: {
        puzzle: shape,
        board: start(shape, ['aa..', '....', '....', '..aa']),
        goal: (board, puzzle) => [0, 1, 14, 15].every((cell) => isInk(board.cells[cell] as number)) && oneShape(puzzle, board) && noBlocks(puzzle, board),
      },
    },
    {
      title: 'Numbers count neighbouring ink',
      stage: { puzzle: three },
    },
    {
      title: 'No 2×2 blocks',
      stage: {
        puzzle: block,
        board: start(block, ['aa.', 'aaa', '..a']),
        goal: (board, puzzle) => noBlocks(puzzle, board),
      },
    },
  ];
}
