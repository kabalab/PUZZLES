/** Hands-on Mambo tutorial: tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { BLANK, COLOUR_A, COLOUR_B, type MamboBoard, type MamboPuzzle } from '../engine/types';
import { mamboDefinition } from '../gameDefinition';

/**
 * A verified valid 6×6 solution (balanced, no three-in-a-row, unique rows and columns).
 * AABABB / AABBAB / BBAABA / ABAABB / BABBAA / BBABAA
 */
const BOARD = ['AABABB', 'AABBAB', 'BBAABA', 'ABAABB', 'BABBAA', 'BBABAA'] as const;

function puzzleWithOpen(open: ReadonlySet<number>): MamboPuzzle {
  const n = 6;
  const solution = BOARD.join('')
    .split('')
    .map((ch) => (ch === 'A' ? COLOUR_A : COLOUR_B));
  const given = solution.map((colour, i) => (open.has(i) ? 0 : colour));
  return { v: 2, seed: 0, difficulty: 'easy', variant: 'classic', n, given, solution, edges: [], score: 0 };
}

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
  // Top row AABABB: cells 2,3 are B,A → open those for paint practice
  const paint = puzzleWithOpen(new Set([2, 3]));
  // No-three: top starts AA…. cell 2 must be B
  const three = puzzleWithOpen(new Set([2]));
  // Half-and-half on row 1 AABBAB: open cells 8,9 (B,A in solution... wait row1=AABBAB → 6=A,7=A,8=B,9=B,10=A,11=B)
  const balance = puzzleWithOpen(new Set([8, 9]));
  const finish = puzzleWithOpen(new Set([2, 3, 8, 9, 14, 15]));

  return [
    {
      title: 'Two colours',
      text: 'Every cell ends up one of two colours. Tap once for the first colour, again for the second, and again to clear. Drag across blank cells to paint the same colour.',
      task: 'Colour the two outlined cells: second colour, then first colour (two taps, then one tap).',
      doneText: 'The top row is balanced and has no three in a line.',
      stage: {
        puzzle: paint,
        highlight: [2, 3],
        goal: (board) => board.cells[2] === COLOUR_B && board.cells[3] === COLOUR_A,
      },
    },
    {
      title: 'No three in a line',
      text: 'Never put three cells of the same colour next to each other in a row or a column. When two of one colour already sit together, the next cell must flip.',
      task: 'The top row starts AA…. Fill the outlined cell with the other colour.',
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
      task: 'Finish the second row. Fill both outlined blanks with the second colour so the row has three of each.',
      doneText: 'Three and three: the row is balanced. Columns follow the same rule.',
      stage: {
        puzzle: balance,
        highlight: [8, 9],
        goal: (board) => board.cells[8] === COLOUR_B && board.cells[9] === COLOUR_B,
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
      text: 'Bigger Mambo boards use the same rules, plus = and ≠ on some borders (same colour / different colours). Fixed cells show corner marks; a circle means the first colour and a square means the second. Hint names a sure cell if you get stuck.',
    },
  ];
}
