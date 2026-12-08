/** The hands-on Kings tutorial: one small board, a rule at a time. */
import { createTutorialScreen, type TutorialPlayer, type TutorialStep } from '../../common/tutorial/tutorialScreen';
import { conflictingKings } from '../engine/board';
import type { Puzzle } from '../engine/types';
import { BoardGesture, type GestureOps } from '../state/gesture';
import { conflictsOf, createGame, EMPTY, isComplete, isMarkValue, KING, kingsOf, MARK, refreshAutoMarks, tapCell, type GameState } from '../state/gameState';
import { freshView } from '../state/gameView';
import type { AppContext } from './kingsApp';
import { BoardView, type BoardInput } from './boardView';
import { assignColors } from './palette';
import type { Screen } from './screen';

interface KingsStage {
  puzzle: Puzzle;
  kings?: number[];
  marks?: number[];
  /** Cells to outline until the task is done. */
  highlight?: number[];
  /** Has the player done the task? Defaults to "the puzzle is solved". */
  goal?(game: GameState): boolean;
  /** Auto-X on for this step. */
  autoX?: boolean;
  /** Only a picture: the board cannot be changed. */
  readOnly?: boolean;
}

/** A puzzle drawn as text: one letter per region, one string per row, with the king's column in each row. */
function sketch(rows: readonly string[], solution: readonly number[]): Puzzle {
  const letters: string[] = [];
  const regions = [...rows.join('')].map((letter) => {
    if (!letters.includes(letter)) letters.push(letter);
    return letters.indexOf(letter);
  });
  return { n: rows.length, regions, solution: solution.slice(), difficulty: 'easy', seed: 0, grade: { maxLevel: 0, score: 0, steps: 0 } };
}

function kingsTutorial(): TutorialStep<KingsStage>[] {
  const puzzle = sketch(['AABBB', 'ACCBB', 'ACCCB', 'DDCEE', 'DDEEE'], [0, 2, 4, 1, 3]);
  return [
    {
      title: 'Kings never touch — even at corners',
      stage: { puzzle, kings: [0, 6], goal: (game) => kingsOf(game).length === 1 },
    },
    {
      title: 'One king per row, column, and colour',
      stage: { puzzle, kings: [0, 7], autoX: true },
    },
  ];
}

function createKingsPlayer(context: AppContext, changed: () => void): TutorialPlayer<KingsStage> {
  let stage: KingsStage | null = null;
  let game: GameState | null = null;

  const goalMet = (): boolean => {
    if (!stage || !game || stage.readOnly) return false;
    return stage.goal ? stage.goal(game) : isComplete(game);
  };
  const locked = (): boolean => !game || !!stage?.readOnly || goalMet();

  const render = (): void => {
    if (!stage || !game) return;
    const met = goalMet();
    game.solved = !!stage.readOnly || met;
    const view = { ...freshView(), hint: stage.highlight && !met ? { kind: 'elimination' as const, text: '', targets: stage.highlight, related: [] } : null };
    board.render(game, view, conflictingKings(conflictsOf(game)), context.store.data.settings.glyph);
  };

  const afterMove = (): void => {
    if (game && stage?.autoX) refreshAutoMarks(game, true);
    render();
    changed();
  };

  const ops: GestureOps = {
    stateOf(cell) {
      const value = game?.cells[cell] ?? EMPTY;
      return value === KING ? 'king' : isMarkValue(value) ? 'mark' : 'empty';
    },
    put(cell, to) {
      if (!game) return;
      game.cells[cell] = to === 'king' ? KING : to === 'mark' ? MARK : EMPTY;
      afterMove();
    },
    refused() {},
    finish() {},
  };
  const gesture = new BoardGesture(ops);
  const input: BoardInput = {
    down(cell, now) {
      if (!locked()) gesture.begin(cell, now);
    },
    drag: (cell) => gesture.drag(cell),
    up: () => gesture.end(),
    cancel: () => gesture.cancel(),
    cycle(cell) {
      if (locked() || !game) return;
      tapCell(game, cell);
      afterMove();
    },
  };
  const board = new BoardView(input);

  return {
    element: board.frame,
    load(next) {
      stage = next;
      game = createGame(next.puzzle, 0, assignColors(next.puzzle.n, next.puzzle.regions, 1), 'custom');
      for (const cell of next.kings ?? []) game.cells[cell] = KING;
      for (const cell of next.marks ?? []) game.cells[cell] = MARK;
      if (next.autoX) refreshAutoMarks(game, true);
      gesture.reset();
      render();
    },
    resize: (width, height) => board.resize(Math.min(width, height)),
    done: () => goalMet(),
  };
}

export function createTutorialScreenForKings(context: AppContext): Screen {
  return createTutorialScreen<KingsStage>({
    gameName: 'Kings',
    steps: kingsTutorial,
    createPlayer: (changed) => createKingsPlayer(context, changed),
    onOpen: () => context.store.markTutorialSeen(),
    close: () => context.navigate('home'),
  });
}
