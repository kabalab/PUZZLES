/** The hands-on Inkflow tutorial: tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { boardGeometry, runCodeAround } from '../engine/geometry';
import { countComponents, findConflicts } from '../engine/validate';
import { AUTO_MARK, DOT, FREE, INK_A, INK_B, isInk, PUZZLE_FORMAT, type InkBoard, type InkPuzzle } from '../engine/types';
import { inkflowDefinition, SETTING_AUTO_X } from '../gameDefinition';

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

/** The board the step starts from, drawn like the puzzle: `a`, `b` ink, `x` a cell marked empty. */
function start(puzzle: InkPuzzle, rows: readonly string[]): InkBoard {
  const board = inkflowDefinition.newBoard(puzzle);
  const text = [...rows.join('')];
  return { cells: board.cells.map((value, i) => ({ a: INK_A, b: INK_B, x: DOT })[text[i] as string] ?? value) };
}

/** The eight cells around a cell. */
function ringOf(size: number, centre: number): number[] {
  const row = Math.floor(centre / size);
  const col = centre % size;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr;
      const c = col + dc;
      if ((dr !== 0 || dc !== 0) && r >= 0 && r < size && c >= 0 && c < size) out.push(r * size + c);
    }
  }
  return out;
}

const oneShape = (puzzle: InkPuzzle, board: InkBoard): boolean => countComponents(puzzle.n, (i) => isInk(board.cells[i] as number)) === 1;
const noBlocks = (puzzle: InkPuzzle, board: InkBoard): boolean => findConflicts(puzzle, board).length === 0;

export function inkflowTutorial(): KitTutorialStep<InkPuzzle, InkBoard>[] {
  const shape = sketch(['aa..', '....', '....', '..aa']);
  const three = sketch(['aaa', '.o.', '...']);
  const threeOne = sketch(['aaaa', '.o.a', '.a.a', '.aaa']);
  const block = sketch(['aa.', 'a.a', '..a']);
  const twoInks = sketch(['aa..', '.o..', '..bb', '....']);
  const autoX = sketch(['a..', '.o.', '...']);

  return [
    {
      title: 'One shape of ink',
      text: 'Ink some of the cells so that all the ink makes one single shape. Cells join along their sides, so there are no loose pieces. Tap a cell to ink it, or drag across empty cells to paint several. Drag across ink to wipe it away.',
      task: 'Join the two pieces of ink into one shape.',
      doneText: 'That is one shape. Every puzzle ends as one shape like this.',
      stage: {
        puzzle: shape,
        board: start(shape, ['aa..', '....', '....', '..aa']),
        goal: (board, puzzle) => [0, 1, 14, 15].every((cell) => isInk(board.cells[cell] as number)) && oneShape(puzzle, board) && noBlocks(puzzle, board),
      },
    },
    {
      title: 'Numbers count the ink',
      text: 'A number counts the ink in the eight cells around it, corners included, read in a circle. A 3 means three inked cells in one unbroken run.',
      task: 'Ink three cells in a row around the 3.',
      doneText: 'Right: three cells in one run.',
      stage: { puzzle: three, highlight: ringOf(3, 4), related: [4] },
    },
    {
      title: 'Several runs',
      text: 'A number can have several digits, one for each separate run. "3 1" means a run of three and, apart from it, a single cell, with empty cells between them.',
      task: 'The run of three is there. Ink the single cell this 3 1 still needs.',
      doneText: 'A run of three and a run of one: 3 1.',
      stage: { puzzle: threeOne, board: start(threeOne, ['aaaa', '...a', '...a', '.aaa']), highlight: ringOf(4, 5), related: [5] },
    },
    {
      title: 'No thick patches',
      text: 'Ink may never fill a whole 2\u00d72 square. Shapes are paths and branches, never blobs. A block that breaks a rule turns red.',
      task: 'Break up the 2\u00d72 block: tap one of its cells, or drag across it, to wipe the ink away.',
      doneText: 'No blocks left.',
      stage: { puzzle: block, board: start(block, ['aa.', 'aaa', '..a']), goal: (board, puzzle) => noBlocks(puzzle, board) },
    },
    {
      title: 'Dots mark empty cells',
      text: 'Double-click (or double-tap) a cell to put a dot on it — that marks it empty on purpose. Double-click again to clear the dot. A single tap only adds or removes ink.',
      task: 'Double-click two empty cells to mark them with dots.',
      doneText: 'Dots are your notes for cells that must stay empty. With two inks, a dot comes from tapping the second colour once.',
      stage: {
        puzzle: autoX,
        goal: (board, puzzle) => {
          let marked = 0;
          for (let cell = 0; cell < board.cells.length; cell++) {
            if (puzzle.clues[cell]! < 0 && board.cells[cell] === DOT) marked++;
          }
          return marked >= 2;
        },
      },
    },
    {
      title: 'Two inks',
      text: 'With two inks you draw two shapes, one in each colour. The two shapes may touch each other. A number\u2019s digits are coloured: each colour counts only its own ink. A colour that is not shown counts 0. Tap for the first ink; double-click or hold for the second (redder) ink; tap that cell again for a dot.',
      task: 'Double-click or hold the cell the second colour\u2019s 1 still needs.',
      doneText: 'Each colour is one shape, and the number counts both.',
      stage: { puzzle: twoInks, board: start(twoInks, ['aa..', '....', '...b', '....']), highlight: ringOf(4, 5), related: [5] },
    },
    {
      title: 'Auto-X',
      text: 'With Auto-X on (in Settings), a number that is finished crosses out the cells around it that must stay empty. A 0 crosses out all eight at once. Take the ink away and its crosses go too.',
      task: 'Ink one cell next to the 1 and watch the others get crossed out.',
      doneText: 'The 1 is finished, so the rest of its ring is crossed out.',
      stage: {
        puzzle: autoX,
        highlight: ringOf(3, 4),
        related: [4],
        settings: { [SETTING_AUTO_X]: true },
        goal: (board) => board.cells.filter((value) => value === AUTO_MARK).length >= 7,
      },
    },
    {
      title: 'Ribbon',
      text: 'Ribbon, on the home screen, is an endless strip of 6\u00d76 boards. The ink along the bottom of one board carries on into the top of the next, which waits below with its numbers hidden until you finish the one above. Have fun!',
    },
  ];
}
