import { createTutorialScreen, type TutorialPlayer, type TutorialStep } from '../../tutorial/tutorialScreen';
import type { BoardHost, PuzzleBase } from '../gameDefinition';
import type { Screen, ScreenContext } from './types';

/** The little board of one tutorial step. */
export interface KitTutorialStage<TPuzzle extends PuzzleBase, TBoard> {
  puzzle: TPuzzle;
  /** The starting board (an empty one when left out). */
  board?: TBoard;
  /** Cells to outline until the task is done. */
  highlight?: number[];
  /** Cells kept bright beside the outlined ones (the number they are about). */
  related?: number[];
  /** Has the player done the task? Defaults to "the board is solved". */
  goal?(board: TBoard, puzzle: TPuzzle): boolean;
  /** Settings this step plays with (Auto-X on, say); every other switch of the game is off. */
  settings?: Record<string, string | number | boolean>;
  /** Only a picture: the board cannot be changed. */
  readOnly?: boolean;
}

export type KitTutorialStep<TPuzzle extends PuzzleBase, TBoard> = TutorialStep<KitTutorialStage<TPuzzle, TBoard>>;

function createKitPlayer<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>, changed: () => void): TutorialPlayer<KitTutorialStage<TPuzzle, TBoard>> {
  const { definition } = context.ui;
  let stage: KitTutorialStage<TPuzzle, TBoard> | null = null;
  let board: TBoard | null = null;

  const goalMet = (): boolean => {
    if (!stage || !board || stage.readOnly) return false;
    return stage.goal ? stage.goal(board, stage.puzzle) : definition.isSolved(stage.puzzle, board);
  };

  const withAutoMarks = (next: TBoard): TBoard => {
    const autoMarks = definition.autoMarks;
    if (!stage || !autoMarks) return next;
    return autoMarks.apply(stage.puzzle, next, stage.settings?.[autoMarks.setting] === true);
  };

  const render = (): void => {
    if (!stage || !board) return;
    const met = goalMet();
    view.render({
      puzzle: stage.puzzle,
      board,
      hint: stage.highlight && !met ? { text: '', tone: 'info', targets: stage.highlight, related: stage.related ?? [] } : null,
      conflicts: definition.conflicts(stage.puzzle, board),
      wrong: [],
      solved: !!stage.readOnly || met,
      revealedCells: [],
    });
  };

  const set = (next: TBoard): void => {
    if (!stage || stage.readOnly) return;
    board = withAutoMarks(next);
    render();
    changed();
  };

  const host: BoardHost<TPuzzle, TBoard> = {
    puzzle: () => (stage as KitTutorialStage<TPuzzle, TBoard>).puzzle,
    board: () => board as TBoard,
    commit: set,
    beginStroke() {},
    setBoard: set,
    endStroke() {},
    setting<T extends string | number | boolean>(key: string, fallback: T): T {
      const own = stage?.settings?.[key];
      if (own !== undefined) return own as T;
      // looks (palette, ink style) follow the player's settings; helpers stay off
      return typeof fallback === 'boolean' ? fallback : context.store.setting(key, fallback);
    },
    notice() {},
  };
  const view = context.ui.createBoardView(host);

  return {
    element: view.element,
    load(next) {
      stage = next;
      board = withAutoMarks(next.board ?? definition.newBoard(next.puzzle));
      render();
    },
    resize: (width, height) => view.resize(width, height),
    done: () => goalMet(),
  };
}

export function createKitTutorialScreen<TPuzzle extends PuzzleBase, TBoard>(context: ScreenContext<TPuzzle, TBoard>): Screen {
  return createTutorialScreen<KitTutorialStage<TPuzzle, TBoard>>({
    gameName: context.ui.definition.name,
    steps: () => context.ui.tutorial?.() ?? [],
    createPlayer: (changed) => createKitPlayer(context, changed),
    onOpen: () => context.store.markTutorialSeen(),
    close: () => context.navigate('home'),
  });
}
