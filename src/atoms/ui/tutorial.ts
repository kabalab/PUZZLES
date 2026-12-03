/** Hands-on Atoms tutorial: tiny boards, one rule each. */
import type { KitTutorialStep } from '../../common/gameKit/ui/tutorialScreen';
import { buildCorridors, cellAt } from '../engine/geometry';
import type { Atom, AtomsBoard, AtomsPuzzle } from '../engine/types';
import { atomsDefinition } from '../gameDefinition';

function puzzleFrom(n: number, cells: number[], bridgesFor: ReadonlySet<string>, doubles: ReadonlySet<string> = new Set()): AtomsPuzzle {
  const stub: Atom[] = cells.map((cell) => ({ cell, need: 1 }));
  const corridors = buildCorridors(n, stub);
  const solution = corridors.map((corridor) => {
    const key = `${Math.min(corridor.a, corridor.b)}-${Math.max(corridor.a, corridor.b)}`;
    if (doubles.has(key)) return 2;
    if (bridgesFor.has(key)) return 1;
    return 0;
  });
  const atoms = cells.map((cell, index) => {
    let need = 0;
    corridors.forEach((corridor, c) => {
      if (corridor.a === index || corridor.b === index) need += solution[c]!;
    });
    return { cell, need };
  });
  return { v: 1, n, seed: 0, difficulty: 'easy', variant: 'classic', atoms, corridors, solution, score: 0 };
}

function corridorIndex(puzzle: AtomsPuzzle, a: number, b: number): number {
  return puzzle.corridors.findIndex(
    (corridor) => (corridor.a === a && corridor.b === b) || (corridor.a === b && corridor.b === a),
  );
}

function withBridges(puzzle: AtomsPuzzle, pairs: readonly [number, number, number][]): AtomsBoard {
  const board = atomsDefinition.newBoard(puzzle);
  const bridges = board.bridges.slice();
  for (const [a, b, value] of pairs) {
    const index = corridorIndex(puzzle, a, b);
    if (index >= 0) bridges[index] = value;
  }
  return { bridges };
}

function corridorHintId(puzzle: AtomsPuzzle, corridor: number): number {
  return puzzle.atoms.length + corridor;
}

export function atomsTutorial(): KitTutorialStep<AtomsPuzzle, AtomsBoard>[] {
  const square = puzzleFrom(
    5,
    [cellAt(1, 1, 5), cellAt(1, 3, 5), cellAt(3, 1, 5), cellAt(3, 3, 5)],
    new Set(['0-1', '0-2', '1-3', '2-3']),
  );
  const firstLink = corridorIndex(square, 0, 1);

  const pair = puzzleFrom(4, [cellAt(1, 0, 4), cellAt(1, 3, 4)], new Set(), new Set(['0-1']));

  // Plus: N=0, W=1, E=2, S=3. Outer ring is the solution; N-S and W-E cross.
  const plus = puzzleFrom(
    5,
    [cellAt(0, 2, 5), cellAt(2, 0, 5), cellAt(2, 4, 5), cellAt(4, 2, 5)],
    new Set(['0-1', '1-3', '2-3', '0-2']),
  );
  const crossVertical = corridorIndex(plus, 0, 3);
  const crossHorizontal = corridorIndex(plus, 1, 2);
  const crossBoard =
    crossVertical >= 0 && crossHorizontal >= 0
      ? withBridges(plus, [
          [0, 3, 1],
          [1, 2, 1],
        ])
      : atomsDefinition.newBoard(plus);

  return [
    {
      title: 'Atoms and bridges',
      text: 'Each circle is an atom. Its number is how many bridge ends must touch it. Bridges run in a straight line between two atoms with empty space between them.',
      task: 'Tap the space between the top two atoms (or drag from one to the other) to place a single bridge.',
      doneText: 'One bridge on that link. Tap again for a double, and again to clear.',
      stage: {
        puzzle: square,
        highlight: firstLink >= 0 ? [corridorHintId(square, firstLink)] : undefined,
        related: [0, 1],
        goal: (board) => firstLink >= 0 && board.bridges[firstLink]! >= 1,
      },
    },
    {
      title: 'Match the numbers',
      text: 'When every atom has exactly as many bridge ends as its number, and the bridges form one connected network, the puzzle is solved.',
      task: 'Finish this square: one single bridge on each of the four sides.',
      doneText: 'Each atom needs 2, and the four sides give them that — one network.',
      stage: {
        puzzle: square,
        board: withBridges(square, [[0, 1, 1]]),
      },
    },
    {
      title: 'Double bridges',
      text: 'Some links need two bridges. Tap a link once for a single, again for a double, and again to clear it. An atom that needs 2 can use one double bridge or two singles.',
      task: 'These two atoms each need 2, and they only connect to each other. Place a double bridge between them.',
      doneText: 'A double bridge counts as two for each atom.',
      stage: {
        puzzle: pair,
        highlight: pair.corridors.length > 0 ? [corridorHintId(pair, 0)] : undefined,
        related: [0, 1],
        goal: (board) => board.bridges.some((value) => value === 2),
      },
    },
    {
      title: 'Bridges never cross',
      text: 'Two bridges that pass through the same empty cell are crossing — that is illegal and those links turn red. The north–south and east–west bridges through the middle already cross.',
      task: 'Clear both red middle bridges (tap each until empty). Then draw the four outer bridges around the centre instead.',
      doneText: 'Around the outside works; through the middle crosses. That is the rule.',
      stage: {
        puzzle: plus,
        board: crossBoard,
        highlight:
          crossVertical >= 0 && crossHorizontal >= 0
            ? [corridorHintId(plus, crossVertical), corridorHintId(plus, crossHorizontal)]
            : undefined,
        related: [0, 1, 2, 3],
        goal: (board, puzzle) => {
          if (crossVertical >= 0 && board.bridges[crossVertical]! > 0) return false;
          if (crossHorizontal >= 0 && board.bridges[crossHorizontal]! > 0) return false;
          return atomsDefinition.isSolved(puzzle, board);
        },
      },
    },
    {
      title: 'Ready',
      text: 'Larger boards use the same ideas: match every number, never cross, keep one network. Hint explains a sure next bridge; Reveal fills one correct link.',
    },
  ];
}
