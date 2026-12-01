import { randomSeed } from '../common/utils/random';
import { applyTheme, siteTheme } from '../common/ui/theme';
import { webStorage } from '../common/utils/webStorage';
import type { GameInstance, GameModule, ShellApi } from '../common/hub/gameModule';
import { Store } from './state/gameStore';
import { assignColors, regionName } from './ui/palette';
import './ui/kings.css';
import './ui/kingsTheme';
import { App } from './ui/kingsApp';
import { PuzzleSource } from './worker/puzzleSource';
import { spawnGeneratorWorker } from './worker/spawnWorker';

/** Mount Kings into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi): Promise<GameInstance> {
  let storeRef: Store | null = null;
  // Puzzles are made on a background thread; recent layouts are passed along so they are not repeated.
  const source = new PuzzleSource(spawnGeneratorWorker, () => storeRef?.data.recent ?? []);
  const store = await Store.create({
    storage: webStorage,
    source,
    assignColors: (size, regions) => assignColors(size, regions, randomSeed()),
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
