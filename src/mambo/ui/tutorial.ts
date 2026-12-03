/** Hands-on Mambo tutorial: tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { BLANK, COLOUR_A, COLOUR_B, type MamboBoard, type MamboPuzzle } from '../engine/types';
import { mamboDefinition } from '../gameDefinition';

/** A known valid 6×6 Takuzu solution. */
const BOARD = ['AABBAB', 'BBAABA', 'ABABAB', 'BABABA', 'ABBAAB', 'BAABBA'] as const;

/**
 * Sketch from the shared board. `open` lists cell indices left blank (player-fillable);
 * every other cell is given.
 */
function puzzleWithOpen(open: ReadonlySet<number>): MamboPuzzle {
  const n = 6;
  const solution = BOARD.join('')
    .split('')
    .map((ch) => (ch === 'A' ? COLOUR_A : COLOUR_B));
  const given = solution.map((colour, i) => (open.has(i) ? 0 : colour));
  return { v: 1, seed: 0, difficulty: 'easy', variant: 'classic', n, given, solution, score: 0 };
}

/** Prefill open cells on a puzzle (`a`/`b`/`.'). */
function start(puzzle: MamboPuzzle, rows: readonly string[]): MamboBoard {
  const text = [...rows.join('')];
  const board = mamboDefinition.newBoard(puzzle);
  return {
    cells: board.cells.map((value, i) => {
      if (puzzle.given[i]) return value;
      if (text[i] === 'a') return COLOUR_A;
      if (text[i] === 'b') return COLOUR_B;
      return BLANK;
    }),
  };
}

export function mamboTutorial(): KitTutorialStep<MamboPuzzle, MamboBoard>[] {
  // Top row AABBAB: open cells 2 and 3 → must become B then A
  const paint = puzzleWithOpen(new Set([2, 3]));
  // Only cell 2 open: AA.BAB → must be B (no three A's)
  const three = puzzleWithOpen(new Set([2]));
  // Balance: row 1 has two blanks that must finish half-and-half
  const balance = puzzleWithOpen(new Set([8, 9]));
  // A few blanks left so uniqueness + balance finish the board
  const finish = puzzleWithOpen(new Set([2, 3, 8, 9, 14, 15]));

  return [
    {
      title: 'Two colours',
      text: 'Every cell ends up one of two colours. Tap once for the first colour, again for the second, and again to clear. Drag across blank cells to paint the same colour.',
      task: 'Colour both outlined cells in the top row with the second colour (two taps on a blank cell).',
      doneText: 'The top row is now half and half, with no three in a line.',
      stage: {
        puzzle: paint,
        highlight: [2, 3],
        goal: (board) => board.cells[2] === COLOUR_B && board.cells[3] === COLOUR_B,
      },
    },
    {
      title: 'No three in a line',
      text: 'Never put three cells of the same colour next to each other in a row or a column. When two of one colour already sit together, the next cell must flip.',
      task: 'The top row starts AA…. Fill the outlined cell with the other colour so you do not make three in a row.',
      doneText: 'Two the same forces the third to flip.',
      stage: {
        puzzle: three,
        board: start(three, ['AA....', '......', '......', '......', '......', '......']),
        highlight: [2],
        goal: (board) => board.cells[2] === COLOUR_B,
      },
    },
    {
      title: 'Half and half',
      text: 'Every row and every column must have exactly half of each colour. On a 6×6 board that means three of each.',
      task: 'Finish the second row. Fill the two outlined blanks with the first colour so the row has three of each.',
      doneText: 'Three and three: the row is balanced. Columns follow the same rule.',
      stage: {
        puzzle: balance,
        highlight: [8, 9],
        goal: (board) => board.cells[8] === COLOUR_A && board.cells[9] === COLOUR_A,
      },
    },
    {
      title: 'Unique lines',
      text: 'No two rows may be the same, and no two columns may be the same. That often settles the last open cells when balance and “no three” are not enough by themselves.',
      task: 'Fill every remaining blank so the whole board obeys all three rules.',
      doneText: 'Balanced, no three in a line, and every row and column unique: solved.',
      stage: { puzzle: finish, highlight: [2, 3, 8, 9, 14, 15] },
    },
    {
      title: 'Ready',
      text: 'Bigger Mambo boards use the same three rules. Start from forced flips and half-full lines. If you get stuck, Hint names a sure cell and explains why; Reveal fills one correct cell.',
    },
  ];
}
