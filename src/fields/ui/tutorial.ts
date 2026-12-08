/** Fields warm-up: three tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { BLANK, LIGHT, SHADOW, type FieldsBoard, type FieldsPuzzle } from '../engine/types';
import { fieldsOf } from '../engine/validate';
import { fieldsDefinition } from '../gameDefinition';

/**
 * A puzzle drawn as text, one string per row: `l` light, `s` shadow, and capitals for the cells
 * that hold a number (worked out as the size of their field in this answer).
 */
function sketch(rows: readonly string[]): FieldsPuzzle {
  const n = rows.length;
  const text = [...rows.join('')];
  const solution = text.map((char) => (char.toLowerCase() === 'l' ? LIGHT : SHADOW));
  const numbered = text.map((char) => char === 'L' || char === 'S');
  const clues = text.map(() => -1);
  for (const field of fieldsOf(n, solution, clues)) for (const cell of field.cells) if (numbered[cell]) clues[cell] = field.cells.length;
  return {
    v: 1,
    seed: 0,
    difficulty: 'easy',
    variant: '',
    n,
    clues,
    given: solution.map((colour, i) => (numbered[i] ? colour : 0)),
    solution,
    score: 0,
  };
}

function start(puzzle: FieldsPuzzle, rows: readonly string[]): FieldsBoard {
  const text = [...rows.join('')];
  const board = fieldsDefinition.newBoard(puzzle);
  return { cells: board.cells.map((value, i) => (puzzle.given[i] ? value : text[i] === 'l' ? LIGHT : text[i] === 's' ? SHADOW : BLANK)) };
}

export function fieldsTutorial(): KitTutorialStep<FieldsPuzzle, FieldsBoard>[] {
  const first = sketch(['Lls', 'lss', 'ssS']);
  const second = sketch(['Lls', 'ssS', 'llL']);

  return [
    {
      title: 'Light and shadow fields',
      stage: { puzzle: first, board: start(first, ['..s', 'l.s', 'ss.']) },
    },
    {
      title: 'A number is the field’s size',
      stage: { puzzle: second },
    },
    {
      title: 'Same colour fields stay apart',
      stage: { puzzle: second, board: start(second, ['lls', 'sls', 'lll']) },
    },
  ];
}
