/**
 * Developer tools for automated and manual QA. Loaded only by `vite dev` (see main.ts);
 * the production build contains none of this.
 *
 *   __kings.solution()            the current puzzle's king cells
 *   __kings.solve()               place every correct king by tapping
 *   __kings.start('hard', 42)     begin the puzzle generated from a seed
 *   __kings.startCustom('hard', 7, 42)   the same, as a custom puzzle of a chosen size
 *   __kings.store / __kings.app   the live objects
 */
import { solutionCells } from './engine/board';
import { generatePuzzle } from './engine/generator';
import type { Difficulty } from './engine/types';
import { KING } from './state/game';
import type { Store } from './state/store';
import type { App } from './ui/app';

export function installDevTools(store: Store, app: App): void {
  /** Tap a cell until it holds a king (a locked revealed king already counts). */
  const placeKing = (cell: number): void => {
    for (let i = 0; i < 3 && store.game && store.game.cells[cell] !== KING; i++) store.tap(cell);
  };
  const tools = {
    store,
    app,
    solution(): number[] {
      const g = store.game;
      return g ? solutionCells(g.puzzle.n, g.puzzle.solution) : [];
    },
    /** Put a king on every solution cell, whatever state each cell is in. */
    solve(): void {
      for (const cell of tools.solution()) placeKing(cell);
    },
    /** Place all but the last correct king, leaving the board one move from solved. */
    almostSolve(): number {
      const cells = tools.solution();
      for (const cell of cells.slice(0, -1)) placeKing(cell);
      return cells[cells.length - 1] as number;
    },
    placeKing,
    start(difficulty: Difficulty, seed: number): void {
      store.setDifficulty(difficulty);
      store.beginWith(generatePuzzle({ difficulty, seed }));
      app.navigate('game');
    },
    /** Begin a custom puzzle (no level number, never counted) from a seed. */
    startCustom(difficulty: Difficulty, size: number, seed: number): void {
      store.beginWith(generatePuzzle({ difficulty, size, seed }), 'custom');
      app.navigate('game');
    },
  };
  (window as unknown as { __kings: typeof tools }).__kings = tools;
}
