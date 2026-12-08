/** Mambo warm-up: three tiny boards, one rule each. */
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
  const three = puzzleWithOpen(new Set([2]));
  const balance = puzzleWithOpen(new Set([8, 9]));
  const finish = puzzleWithOpen(new Set([2, 3, 8, 9, 14, 15]));

  return [
    {
      title: 'No three alike in a line',
      stage: {
        puzzle: three,
        board: start(three, ['AA....', '......', '......', '......', '......', '......']),
        goal: (board) => board.cells[2] === COLOUR_B,
      },
    },
    {
      title: 'Half of each colour per line',
      stage: {
        puzzle: balance,
        goal: (board) => board.cells[8] === COLOUR_B && board.cells[9] === COLOUR_B,
      },
    },
    {
      title: 'Every row and column unique',
      stage: { puzzle: finish },
    },
  ];
}
