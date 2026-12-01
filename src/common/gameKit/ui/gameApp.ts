import { confirmSheet, openSheet, type ConfirmOptions, type SheetHandle } from '../../ui/components';
import type { ShellApi } from '../../hub/gameModule';
import type { PuzzleBase } from '../gameDefinition';
import type { GameStore, PuzzleSource } from '../gameStore';
import { createDailyScreen } from './dailyScreen';
import { createGameScreen } from './gameScreen';
import { createHomeScreen } from './homeScreen';
import { createRulesScreen } from './rulesScreen';
import { createSettingsScreen } from './settingsScreen';
import { createStatsScreen } from './statsScreen';
import { createKitTutorialScreen } from './tutorialScreen';
import type { GameUi, ScreenContext, Screen, RestPosition } from './types';

type ScreenPosition = 'active' | RestPosition;

/** The screens of a kit game and how they slide in and out. */
export class GameApp<TPuzzle extends PuzzleBase, TBoard> implements ScreenContext<TPuzzle, TBoard> {
  readonly screens: Record<string, Screen> = {};
  private readonly restPositions: Record<string, RestPosition> = {};
  private currentScreen = 'home';
  /** The screen we navigated away from, so back() can return to it. */
  private previousScreen = 'home';

  constructor(
    readonly root: HTMLElement,
    readonly store: GameStore<TPuzzle, TBoard>,
    readonly source: PuzzleSource<TPuzzle>,
    readonly ui: GameUi<TPuzzle, TBoard>,
    private readonly shell: ShellApi,
  ) {
    const addScreen = (name: string, screen: Screen, rest: RestPosition): void => {
      this.screens[name] = screen;
      this.restPositions[name] = rest;
    };
    addScreen('home', createHomeScreen(this), 'under');
    addScreen('game', createGameScreen(this), 'right');
    addScreen('settings', createSettingsScreen(this), 'below');
    addScreen('stats', createStatsScreen(this), 'below');
    addScreen('rules', createRulesScreen(this), 'below');
    addScreen('daily', createDailyScreen(this), 'below');
    if (ui.tutorial) addScreen('tutorial', createKitTutorialScreen(this), 'below');
    for (const [name, spec] of Object.entries(ui.screens?.(this) ?? {})) addScreen(name, spec.screen, spec.rest);
    for (const screen of Object.values(this.screens)) {
      screen.element.classList.add('screen');
      root.append(screen.element);
    }
    this.applyPositions();
    store.subscribe(() => this.update());
    for (const screen of Object.values(this.screens)) screen.update();
    // a first visit starts with the tutorial
    if (ui.tutorial && !store.data.tutorialSeen) this.navigate('tutorial');
  }

  current(): string {
    return this.currentScreen;
  }

  navigate(to: string): void {
    if (to === this.currentScreen || !this.screens[to]) return;
    const leaving = this.currentScreen;
    this.previousScreen = leaving;
    this.currentScreen = to;
    this.applyPositions();
    // the stopwatch of the puzzle on screen runs only while the game screen is the visible one
    if (leaving === 'game') this.store.pauseClock();
    this.screens[leaving]?.onHide?.();
    this.screens[leaving]?.update();
    this.screens[to]?.update();
    if (to === 'game') this.store.resumeClock();
    this.screens[to]?.onShow?.();
  }

  back(): void {
    this.navigate(this.previousScreen === this.currentScreen ? 'home' : this.previousScreen);
  }

  exit(): void {
    this.shell.exit();
  }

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
    this.screens[this.currentScreen]?.update();
  }

  private applyPositions(): void {
    for (const name of Object.keys(this.screens)) {
      let position: ScreenPosition;
      if (name === this.currentScreen) position = 'active';
      else position = this.restPositions[name] ?? 'below';
      const element = (this.screens[name] as Screen).element;
      element.dataset.pos = position;
      const visible = name === this.currentScreen;
      element.toggleAttribute('inert', !visible);
      element.setAttribute('aria-hidden', visible ? 'false' : 'true');
    }
  }
}
