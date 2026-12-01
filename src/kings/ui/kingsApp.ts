import type { ShellApi } from '../../common/hub/gameModule';
import type { Store } from '../state/gameStore';
import { confirmSheet, openSheet, type ConfirmOptions, type SheetHandle } from '../../common/ui/components';
import { createCustomScreen } from './customGameScreen';
import { createDailyScreen } from './dailyScreen';
import { createGameScreen } from './gameScreen';
import { createHomeScreen } from './homeScreen';
import { createRulesScreen } from './rulesScreen';
import { createSettingsScreen } from './settingsScreen';
import type { Screen, ScreenName } from './screen';
import { createStatsScreen } from './statsScreen';
import { createTutorialScreenForKings } from './tutorialScreen';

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
  tutorial: 'below',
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
      tutorial: createTutorialScreenForKings(this),
    };
    for (const screen of Object.values(this.screens)) {
      screen.element.classList.add('screen');
      root.append(screen.element);
    }
    this.applyPositions();
    store.subscribe(() => this.update());
    for (const screen of Object.values(this.screens)) screen.update(); // first paint of every screen
    // a first visit starts with the tutorial
    if (!store.data.tutorialSeen) this.navigate('tutorial');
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
    this.screens[leaving].onHide?.();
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
    for (const screen of Object.values(this.screens)) screen.element.remove();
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
      let position: Position;
      if (name === this.current) position = 'active';
      // the custom screen opened from a game slides over it, so the game fades back rather than off to the side
      else if (name === 'game' && this.current === 'custom' && this.previous === 'game') position = 'under';
      else position = REST[name];
      const element = this.screens[name].element;
      element.dataset.pos = position;
      const visible = name === this.current;
      element.toggleAttribute('inert', !visible);
      element.setAttribute('aria-hidden', visible ? 'false' : 'true');
    }
  }
}
