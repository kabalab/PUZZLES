/** The hands-on Fields tutorial: tiny boards, one rule each. */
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

/** The board the step starts from: `l` light, `s` shadow, `.` blank (numbered cells keep their colour). */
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
      title: 'Light and shadow',
      text: 'Every cell ends up light or shadow. Cells of the same colour that touch along a side make one field. Tap a cell once for light, twice for shadow and a third time to clear it. You can also drag to paint.',
      task: 'Make the top middle cell light (one tap) and the centre cell shadow (two taps).',
      doneText: 'Now there are two fields: a light one of 3 cells and a shadow one of 6.',
      stage: { puzzle: first, board: start(first, ['..s', 'l.s', 'ss.']), highlight: [1, 4] },
    },
    {
      title: 'One number per field',
      text: 'Every field holds exactly one number, and the number is how many cells the field has. Numbered cells start coloured.',
      task: 'Colour the other cells so that every field has as many cells as its number.',
      doneText: 'Every field has one number and the right size.',
      stage: { puzzle: second },
    },
    {
      title: 'Keeping fields apart',
      text: 'Two fields of the same colour never touch along a side: if they did, they would be one field. A field with two numbers, or with too many cells, turns red.',
      task: 'The light 2 and the light 3 have run into each other. Change one cell to split them.',
      doneText: 'Split apart, with shadow between them.',
      stage: { puzzle: second, board: start(second, ['lls', 'sls', 'lll']) },
    },
    {
      title: 'Ready',
      text: 'Bigger boards work the same way. Start from the numbers: a 1 is a field on its own, so every cell beside it takes the other colour. If you get stuck, Hint explains the next step and the reason for it.',
    },
  ];
}
