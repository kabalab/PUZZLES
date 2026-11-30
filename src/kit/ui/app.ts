import { confirmSheet, openSheet, type ConfirmOptions, type SheetHandle } from '../../shared/ui/components';
import type { ShellApi } from '../../shell/types';
import type { PuzzleBase } from '../def';
import type { KitStore, PuzzleSource } from '../store';
import { createDailyScreen } from './daily';
import { createGameScreen } from './game';
import { createHomeScreen } from './home';
import { createRulesScreen } from './rules';
import { createSettingsScreen } from './settings';
import { createStatsScreen } from './stats';
import type { GameUi, KitContext, KitScreen, RestPosition } from './types';

type Position = 'active' | RestPosition;

/** The screens of a kit game and how they slide in and out. */
export class KitApp<P extends PuzzleBase, B> implements KitContext<P, B> {
  readonly screens: Record<string, KitScreen> = {};
  private readonly rest: Record<string, RestPosition> = {};
  private name = 'home';
  /** The screen we navigated away from, so back() can return to it. */
  private previous = 'home';

  constructor(
    readonly root: HTMLElement,
    readonly store: KitStore<P, B>,
    readonly source: PuzzleSource<P>,
    readonly ui: GameUi<P, B>,
    private readonly shell: ShellApi,
  ) {
    const add = (name: string, screen: KitScreen, rest: RestPosition): void => {
      this.screens[name] = screen;
      this.rest[name] = rest;
    };
    add('home', createHomeScreen(this), 'under');
    add('game', createGameScreen(this), 'right');
    add('settings', createSettingsScreen(this), 'below');
    add('stats', createStatsScreen(this), 'below');
    add('rules', createRulesScreen(this), 'below');
    add('daily', createDailyScreen(this), 'below');
    for (const [name, spec] of Object.entries(ui.screens?.(this) ?? {})) add(name, spec.screen, spec.rest);
    for (const screen of Object.values(this.screens)) {
      screen.el.classList.add('screen');
      root.append(screen.el);
    }
    this.applyPositions();
    store.subscribe(() => this.update());
    for (const screen of Object.values(this.screens)) screen.update();
  }

  current(): string {
    return this.name;
  }

  navigate(to: string): void {
    if (to === this.name || !this.screens[to]) return;
    const leaving = this.name;
    this.previous = leaving;
    this.name = to;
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
    this.navigate(this.previous === this.name ? 'home' : this.previous);
  }

  exit(): void {
    this.shell.exit();
  }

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
    this.screens[this.name]?.update();
  }

  private applyPositions(): void {
    for (const name of Object.keys(this.screens)) {
      let pos: Position;
      if (name === this.name) pos = 'active';
      else pos = this.rest[name] ?? 'below';
      const el = (this.screens[name] as KitScreen).el;
      el.dataset.pos = pos;
      const visible = name === this.name;
      el.toggleAttribute('inert', !visible);
      el.setAttribute('aria-hidden', visible ? 'false' : 'true');
    }
  }
}
