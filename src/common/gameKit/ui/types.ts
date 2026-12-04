import type { ConfirmOptions, SheetHandle } from '../../ui/components';
import type { SettingsGroup } from '../../ui/settingsLayout';
import type { BoardHost, BoardView, GameDefinition, PuzzleBase } from '../gameDefinition';
import type { Session } from '../session';
import type { GameStore, PuzzleSource } from '../gameStore';
import type { KitTutorialStep } from './tutorialScreen';

export interface Screen {
  element: HTMLElement;
  /** Re-render from the store. Cheap; called on every store change while the screen is visible. */
  update(): void;
  /** Called when the screen becomes the visible one. */
  onShow?(): void;
  /** Called when the screen stops being the visible one. */
  onHide?(): void;
}

export type RestPosition = 'under' | 'right' | 'below';

export interface ScreenRegistration {
  screen: Screen;
  /** Where the screen waits while it is not the current one. */
  rest: RestPosition;
}

/** What every screen is allowed to ask of the app. */
export interface ScreenContext<TPuzzle extends PuzzleBase, TBoard> {
  readonly store: GameStore<TPuzzle, TBoard>;
  readonly source: PuzzleSource<TPuzzle>;
  readonly ui: GameUi<TPuzzle, TBoard>;
  readonly root: HTMLElement;
  navigate(to: string): void;
  /** Return to the screen we came from (home if there is none). */
  back(): void;
  /** Leave the game for the site hub. */
  exit(): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
  sheet(content: HTMLElement[], onClose?: () => void): SheetHandle;
  /** The name of the screen on show. */
  current(): string;
  /** Re-render the visible screen (and any opening-state feedback). */
  update(): void;
}

/** Everything about a game that the kit's screens cannot know. */
export interface GameUi<TPuzzle extends PuzzleBase, TBoard> {
  definition: GameDefinition<TPuzzle, TBoard>;
  tagline: string;
  /** The picture on the Home tile (inline SVG). */
  logo: string;
  rules: { title: string; body: string }[];
  /** The hands-on tutorial, step by step. It opens by itself on a first visit. */
  tutorial?(): KitTutorialStep<TPuzzle, TBoard>[];
  createBoardView(host: BoardHost<TPuzzle, TBoard>): BoardView<TPuzzle, TBoard>;
  /** Wording of the three hint switches and the assist switch. */
  assist: { name: string; description: string } | null;
  hintDescription?: string;
  revealDescription?: string;
  /** The game's own Settings groups (ink style, palette...). */
  settingsGroups(store: GameStore<TPuzzle, TBoard>): SettingsGroup[];
  /** What "Delete all data" lists. */
  deleteSummary: string;
  /** Text under the statistics table. */
  statsNote: string;
  /** Extra entries on Home under Daily (Ribbon, Drawings). */
  homeEntries?(context: ScreenContext<TPuzzle, TBoard>): HTMLElement[];
  /** Extra screens. */
  screens?(context: ScreenContext<TPuzzle, TBoard>): Record<string, ScreenRegistration>;
  /** The picture in the "puzzle complete" card (inline SVG or HTML). */
  completionBadge?(session: Session<TPuzzle, TBoard>): string;
  /** A short line for a daily in the list ("6×6"). */
  dailyDetail?(difficulty: string): string;
  /** Called once the screens exist, so a game can hook into them (for example to apply its palette). */
  onMount?(context: ScreenContext<TPuzzle, TBoard>): void;
}
