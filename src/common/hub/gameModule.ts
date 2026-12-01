/**
 * What the shell and a game promise each other. The "shell" is the site around the games: the hub
 * screen and the hash router (common/hub/router.ts) that mounts a game and takes it down again.
 */

export interface GameInstance {
  /** Leave the game: save, stop timers, remove listeners. The shell removes the host element. */
  destroy(): void | Promise<void>;
}

export interface ShellApi {
  /** Go back to the hub. */
  exit(): void;
}

export interface GameModule {
  mount(host: HTMLElement, shell: ShellApi): Promise<GameInstance>;
}

export interface GameInfo {
  /** URL slug and storage prefix. */
  id: string;
  name: string;
  tagline: string;
  /** Inline SVG shown on the hub card. */
  icon: string;
  /** localStorage key of the game's save document (the hub peeks at it for daily badges). */
  storageKey: string;
  /** Code-split loader: the game is only downloaded when it is opened. */
  load: () => Promise<GameModule>;
  /** How many dailies a day holds (four, or four per variant). Defaults to four. */
  dailyCount?: number;
}
