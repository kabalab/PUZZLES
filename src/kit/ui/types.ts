import type { ConfirmOptions, SheetHandle } from '../../shared/ui/components';
import type { SettingsGroup } from '../../shared/ui/settingsScreen';
import type { BoardHost, BoardView, GameDef, PuzzleBase } from '../def';
import type { Session } from '../session';
import type { KitStore, PuzzleSource } from '../store';

export interface KitScreen {
  el: HTMLElement;
  /** Re-render from the store. Cheap; called on every store change while the screen is visible. */
  update(): void;
  /** Called when the screen becomes the visible one. */
  onShow?(): void;
  /** Called when the screen stops being the visible one. */
  onHide?(): void;
}

export type RestPosition = 'under' | 'right' | 'below';

export interface ScreenSpec {
  screen: KitScreen;
  /** Where the screen waits while it is not the current one. */
  rest: RestPosition;
}

/** What every screen is allowed to ask of the app. */
export interface KitContext<P extends PuzzleBase, B> {
  readonly store: KitStore<P, B>;
  readonly source: PuzzleSource<P>;
  readonly ui: GameUi<P, B>;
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
}

/** Everything about a game that the kit's screens cannot know. */
export interface GameUi<P extends PuzzleBase, B> {
  def: GameDef<P, B>;
  tagline: string;
  /** The picture on the Home tile (inline SVG). */
  logo: string;
  rules: { title: string; body: string }[];
  createBoardView(host: BoardHost<P, B>): BoardView<P, B>;
  /** Wording of the three hint switches and the assist switch. */
  assist: { name: string; description: string } | null;
  hintDescription?: string;
  revealDescription?: string;
  /** The game's own Settings groups (ink style, palette...). */
  settingsGroups(store: KitStore<P, B>): SettingsGroup[];
  /** What "Delete all data" lists. */
  deleteSummary: string;
  /** Text under the statistics table. */
  statsNote: string;
  /** Extra entries on Home under Daily (Ribbon, Drawings). */
  homeEntries?(ctx: KitContext<P, B>): HTMLElement[];
  /** Extra screens. */
  screens?(ctx: KitContext<P, B>): Record<string, ScreenSpec>;
  /** The picture in the "puzzle complete" card (inline SVG or HTML). */
  completionBadge?(session: Session<P, B>): string;
  /** A short line for a daily in the list ("6×6"). */
  dailyDetail?(difficulty: string): string;
  /** Called after every mount so a game can attach dev tools. */
  onMount?(ctx: KitContext<P, B>): void;
}
