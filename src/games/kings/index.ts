import { randomSeed } from '../../shared/rng';
import { applyTheme, siteTheme } from '../../shared/theme';
import { webStorage } from '../../shared/webStorage';
import type { GameInstance, GameModule, ShellApi } from '../../shell/types';
import { Store } from './state/store';
import { assignColors, regionName } from './theme/palette';
import './theme/theme';
import { App } from './ui/app';
import { PuzzleSource } from './worker/puzzleSource';
import { spawnGeneratorWorker } from './worker/spawn';

/** Mount Kings into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi): Promise<GameInstance> {
  let storeRef: Store | null = null;
  // Puzzles are made on a background thread; recent layouts are passed along so they are not repeated.
  const source = new PuzzleSource(spawnGeneratorWorker, () => storeRef?.data.recent ?? []);
  const store = await Store.create({
    kv: webStorage,
    source,
    assignColors: (n, regions) => assignColors(n, regions, randomSeed()),
    regionName,
  });
  storeRef = store;

  // The theme is one site-wide choice: Kings' setting follows it, and changes made here are shared.
  applyTheme(siteTheme.get()); // now that Kings' own colour variables are registered
  store.setTheme(siteTheme.get());
  const offTheme = siteTheme.subscribe((theme) => store.setTheme(theme));
  const offStore = store.subscribe(() => {
    if (store.data.settings.theme !== siteTheme.get()) siteTheme.set(store.data.settings.theme);
  });

  const app = new App(host, store, shell);
  store.warmUp();

  // the stopwatch stops while the tab is in the background; the game is saved at once
  const flush = (): void => {
    store.pauseClock();
    void store.flush();
  };
  const onVisible = (): void => {
    if (document.visibilityState === 'visible' && app.current === 'game') store.resumeClock();
  };
  document.addEventListener('puzzles:flush', flush);
  document.addEventListener('visibilitychange', onVisible);

  if (import.meta.env.DEV) {
    const { installDevTools } = await import('./dev');
    installDevTools(store, app);
  }

  return {
    async destroy() {
      store.pauseClock();
      document.removeEventListener('puzzles:flush', flush);
      document.removeEventListener('visibilitychange', onVisible);
      offTheme();
      offStore();
      app.dispose();
      source.dispose();
      await store.flush();
    },
  };
}

/** The shell loads this module on demand and calls `mount`. */
export const gameModule: GameModule = { mount };
export { mount };
