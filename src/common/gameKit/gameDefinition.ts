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

export const isDifficulty = (value: unknown): value is Difficulty => typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value);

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

export interface GameDefinition<TPuzzle extends PuzzleBase, TBoard> {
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
  generate(difficulty: Difficulty, seed: number, variant: string): TPuzzle;
  /** Validate a puzzle read from storage (or from a worker). */
  parsePuzzle(raw: unknown): TPuzzle | null;
  newBoard(puzzle: TPuzzle): TBoard;
  /** Validate a board read from storage against its puzzle. */
  parseBoard(puzzle: TPuzzle, raw: unknown): TBoard | null;
  boardsEqual(first: TBoard, second: TBoard): boolean;
  /** The finished board (to show a solved daily again). */
  solution(puzzle: TPuzzle): TBoard;
  /** Has the player filled in the board correctly? */
  isSolved(puzzle: TPuzzle, board: TBoard): boolean;
  /** Has the player done anything to this board? */
  hasProgress(puzzle: TPuzzle, board: TBoard): boolean;
  /** Cells that already break a rule (shown at once, like Kings). */
  conflicts(puzzle: TPuzzle, board: TBoard): number[];
  /** Cells that disagree with the one solution (shown only when "warn wrong" is on). */
  wrongCells(puzzle: TPuzzle, board: TBoard): number[];
  /** The next logical step as an explanation, or a warning if a move is wrong. Null when there is nothing to say. */
  hint(puzzle: TPuzzle, board: TBoard): HintInfo | null;
  /** Fill in one thing for the player: the new board and the cells that changed. */
  reveal(puzzle: TPuzzle, board: TBoard): { board: TBoard; cells: number[] } | null;
  /** "6x6" and the like, shown under the title. */
  sizeLabel(puzzle: TPuzzle): string;
  /** Number of cells that the board view draws (for sizing helpers). */
  cellCount(puzzle: TPuzzle): number;
  /**
   * Marks the game keeps up to date by itself (Inkflow's Auto-X), switched by a Playing setting.
   * `apply` returns the board with them redrawn; it runs after every change and never becomes
   * a step of the undo history.
   */
  autoMarks?: {
    setting: string;
    name: string;
    description: string;
    apply(puzzle: TPuzzle, board: TBoard, enabled: boolean): TBoard;
  };
}

/** What a board view is allowed to do to the game in front of it. */
export interface BoardHost<TPuzzle extends PuzzleBase, TBoard> {
  puzzle(): TPuzzle;
  board(): TBoard;
  /** Replace the board in one undoable step. */
  commit(board: TBoard): void;
  /** Group several quick changes (a drag) into one undoable step. */
  beginStroke(): void;
  setBoard(board: TBoard): void;
  endStroke(): void;
  setting<T extends string | number | boolean>(key: string, fallback: T): T;
  /** Tell the player something short ("That cell is locked"). */
  notice(text: string): void;
}

export interface BoardRender<TPuzzle extends PuzzleBase, TBoard> {
  puzzle: TPuzzle;
  board: TBoard;
  hint: HintInfo | null;
  conflicts: number[];
  wrong: number[];
  solved: boolean;
  /** A cell the player was just given (reveal). */
  revealedCells: number[];
}

/** The picture of a board and how it is touched. */
export interface BoardView<TPuzzle extends PuzzleBase, TBoard> {
  /** The element to put on screen. */
  element: HTMLElement;
  /** Width divided by height of the board. */
  aspect(puzzle: TPuzzle): number;
  /** Fit the board into this many pixels (the view keeps its own aspect). */
  resize(width: number, height: number): void;
  render(state: BoardRender<TPuzzle, TBoard>): void;
}
