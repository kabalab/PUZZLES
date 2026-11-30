/**
 * What a game plugs into the kit. A game is described once, as pure functions over two plain
 * JSON values: the puzzle (what the generator makes) and the board (what the player has done).
 * The kit supplies everything else: the store, saves, daily puzzles, the clock, undo and redo,
 * statistics, and the Home, Game, Stats, Settings and Rules screens.
 *
 * Boards are immutable: a game never edits a board in place, it returns a new one.
 */
export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const isDifficulty = (v: unknown): v is Difficulty => typeof v === 'string' && (DIFFICULTIES as readonly string[]).includes(v);

export interface PuzzleBase {
  seed: number;
  difficulty: Difficulty;
  /** The game's variant (for example the number of inks); '' when a game has none. */
  variant: string;
}

/** An explanation shown over the board. It never changes the board. */
export interface HintInfo {
  text: string;
  /** `warn` is for "one of your moves is wrong". */
  tone: 'info' | 'warn';
  /** Cells the hint is about (outlined). */
  targets: number[];
  /** Cells that explain it (lightly marked). */
  related: number[];
  /** What the hint settles about its one target cell, when it settles one (tests check this against the solution). */
  answer?: { cell: number; value: 'ink' | 'empty' | 'light' | 'shadow' };
}

export interface Variant {
  id: string;
  label: string;
}

export interface GameDef<P extends PuzzleBase, B> {
  /** URL slug and storage prefix ("inkflow"). */
  id: string;
  name: string;
  /** localStorage key of the save document. */
  storageKey: string;
  /** At least one; a game without variants has the single variant with the empty id. */
  variants: readonly Variant[];
  /** Heading for the variant control on Home ("Ink"). Only used when there are several variants. */
  variantTitle: string;

  /** Make the puzzle for a seed. Pure and deterministic: the same arguments give the same puzzle. */
  generate(difficulty: Difficulty, seed: number, variant: string): P;
  /** Validate a puzzle read from storage (or from a worker). */
  parsePuzzle(raw: unknown): P | null;
  newBoard(puzzle: P): B;
  /** Validate a board read from storage against its puzzle. */
  parseBoard(puzzle: P, raw: unknown): B | null;
  boardsEqual(a: B, b: B): boolean;
  /** The finished board (to show a solved daily again). */
  solution(puzzle: P): B;
  /** Has the player filled in the board correctly? */
  isSolved(puzzle: P, board: B): boolean;
  /** Has the player done anything to this board? */
  hasProgress(puzzle: P, board: B): boolean;
  /** Cells that already break a rule (shown at once, like Kings). */
  conflicts(puzzle: P, board: B): number[];
  /** Cells that disagree with the one solution (shown only when "warn wrong" is on). */
  wrongCells(puzzle: P, board: B): number[];
  /** The next logical step as an explanation, or a warning if a move is wrong. Null when there is nothing to say. */
  hint(puzzle: P, board: B): HintInfo | null;
  /** Fill in one thing for the player: the new board and the cells that changed. */
  reveal(puzzle: P, board: B): { board: B; cells: number[] } | null;
  /** "6x6" and the like, shown under the title. */
  sizeLabel(puzzle: P): string;
  /** Number of cells that the board view draws (for sizing helpers). */
  cellCount(puzzle: P): number;
}

/** What a board view is allowed to do to the game in front of it. */
export interface BoardHost<P extends PuzzleBase, B> {
  puzzle(): P;
  board(): B;
  /** Replace the board in one undoable step. */
  commit(board: B): void;
  /** Group several quick changes (a drag) into one undoable step. */
  beginStroke(): void;
  setBoard(board: B): void;
  endStroke(): void;
  setting<T extends string | number | boolean>(key: string, fallback: T): T;
  /** Tell the player something short ("That cell is locked"). */
  notice(text: string): void;
}

export interface BoardRender<P extends PuzzleBase, B> {
  puzzle: P;
  board: B;
  hint: HintInfo | null;
  conflicts: number[];
  wrong: number[];
  solved: boolean;
  /** A cell the player was just given (reveal). */
  flash: number[];
}

/** The picture of a board and how it is touched. */
export interface BoardView<P extends PuzzleBase, B> {
  /** The element to put on screen. */
  el: HTMLElement;
  /** Width divided by height of the board. */
  aspect(puzzle: P): number;
  /** Fit the board into this many pixels (the view keeps its own aspect). */
  resize(width: number, height: number): void;
  render(state: BoardRender<P, B>): void;
}
