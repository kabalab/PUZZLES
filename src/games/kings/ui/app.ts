import type { ShellApi } from '../../../shell/types';
import type { Store } from '../state/store';
import { confirmSheet, openSheet, type ConfirmOptions, type SheetHandle } from '../../../shared/ui/components';
import { createCustomScreen } from './custom';
import { createDailyScreen } from './daily';
import { createGameScreen } from './game';
import { createHomeScreen } from './home';
import { createRulesScreen } from './rules';
import { createSettingsScreen } from './settings';
import type { Screen, ScreenName } from './screen';
import { createStatsScreen } from './stats';

/** What every screen is allowed to ask of the shell. */
export interface AppContext {
  readonly store: Store;
  readonly root: HTMLElement;
  navigate(to: ScreenName): void;
  /** Return to the screen we came from (home if there is none). */
  back(): void;
  /** Leave Kings for the site home. */
  exit(): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
  sheet(content: HTMLElement[], onClose?: () => void): SheetHandle;
}

type Position = 'active' | 'under' | 'right' | 'below';

/** Where each screen rests when it is not the current one. */
const REST: Record<ScreenName, Position> = {
  home: 'under',
  game: 'right',
  settings: 'below',
  stats: 'below',
  custom: 'below',
  rules: 'below',
  daily: 'below',
};

export class App implements AppContext {
  readonly screens: Record<ScreenName, Screen>;
  current: ScreenName = 'home';
  /** The screen we navigated away from, so back() can return to it. */
  previous: ScreenName = 'home';

  constructor(
    readonly root: HTMLElement,
    readonly store: Store,
    private readonly shell: ShellApi,
  ) {
    this.screens = {
      home: createHomeScreen(this),
      game: createGameScreen(this),
      settings: createSettingsScreen(this),
      stats: createStatsScreen(this),
      custom: createCustomScreen(this),
      rules: createRulesScreen(this),
      daily: createDailyScreen(this),
    };
    for (const screen of Object.values(this.screens)) {
      screen.el.classList.add('screen');
      root.append(screen.el);
    }
    this.applyPositions();
    store.subscribe(() => this.update());
    for (const screen of Object.values(this.screens)) screen.update(); // first paint of every screen
  }

  navigate(to: ScreenName): void {
    if (to === this.current) return;
    const leaving = this.current;
    this.previous = leaving;
    this.current = to;
    this.applyPositions();
    // the screen sliding away stays visible for a moment, so both get a fresh render
    // the stopwatch of the puzzle on screen runs only while the game screen is the visible one
    if (leaving === 'game') this.store.pauseClock();
    this.screens[leaving].update();
    this.screens[to].update();
    if (to === 'game') this.store.resumeClock();
    this.screens[to].onShow?.();
  }

  back(): void {
    this.navigate(this.previous === this.current ? 'home' : this.previous);
  }

  exit(): void {
    this.shell.exit();
  }

  /** Remove every screen (the shell is leaving Kings). */
  dispose(): void {
    for (const screen of Object.values(this.screens)) screen.el.remove();
  }

  confirm(options: ConfirmOptions): Promise<boolean> {
    return confirmSheet(this.root, options);
  }

  sheet(content: HTMLElement[], onClose?: () => void): SheetHandle {
    return openSheet(this.root, content, onClose);
  }

  /** Re-render what the player can see. Hidden screens catch up when they are navigated to. */
  update(): void {
    this.screens[this.current].update();
  }

  private applyPositions(): void {
    for (const name of Object.keys(this.screens) as ScreenName[]) {
      let pos: Position;
      if (name === this.current) pos = 'active';
      // the custom screen opened from a game slides over it, so the game fades back rather than off to the side
      else if (name === 'game' && this.current === 'custom' && this.previous === 'game') pos = 'under';
      else pos = REST[name];
      const el = this.screens[name].el;
      el.dataset.pos = pos;
      const visible = name === this.current;
      el.toggleAttribute('inert', !visible);
      el.setAttribute('aria-hidden', visible ? 'false' : 'true');
    }
  }
}
