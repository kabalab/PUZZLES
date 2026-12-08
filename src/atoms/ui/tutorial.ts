/** Atoms warm-up: three tiny boards, one rule each. */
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

export function atomsTutorial(): KitTutorialStep<AtomsPuzzle, AtomsBoard>[] {
  const square = puzzleFrom(
    5,
    [cellAt(1, 1, 5), cellAt(1, 3, 5), cellAt(3, 1, 5), cellAt(3, 3, 5)],
    new Set(['0-1', '0-2', '1-3', '2-3']),
  );

  const pair = puzzleFrom(4, [cellAt(1, 0, 4), cellAt(1, 3, 4)], new Set(), new Set(['0-1']));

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
      title: 'Match each atom’s number',
      stage: { puzzle: square },
    },
    {
      title: 'Links can be double',
      stage: {
        puzzle: pair,
        goal: (board) => board.bridges.some((value) => value === 2),
      },
    },
    {
      title: 'Bridges never cross',
      stage: {
        puzzle: plus,
        board: crossBoard,
        goal: (board, puzzle) => {
          if (crossVertical >= 0 && board.bridges[crossVertical]! > 0) return false;
          if (crossHorizontal >= 0 && board.bridges[crossHorizontal]! > 0) return false;
          return atomsDefinition.isSolved(puzzle, board);
        },
      },
    },
  ];
}
