/** Mount a kit game into the host element the shell provides. */
import { applyTheme, siteTheme } from '../ui/theme';
import { webStorage } from '../utils/webStorage';
import type { GameInstance, ShellApi } from '../hub/gameModule';
import type { PuzzleBase } from './gameDefinition';
import type { Session } from './session';
import { WorkerPuzzleSource, type SpawnWorker } from './puzzleSource';
import { GameStore } from './gameStore';
import { GameApp } from './ui/gameApp';
import type { GameUi } from './ui/types';

export interface MountOptions<TPuzzle extends PuzzleBase, TBoard> {
  ui: GameUi<TPuzzle, TBoard>;
  spawnWorker: SpawnWorker;
  parseExtra?: (raw: unknown) => Record<string, unknown>;
  onSolved?: (session: Session<TPuzzle, TBoard>, store: GameStore<TPuzzle, TBoard>) => void;
}

export async function mountGame<TPuzzle extends PuzzleBase, TBoard>(host: HTMLElement, shell: ShellApi, options: MountOptions<TPuzzle, TBoard>): Promise<GameInstance> {
  const { ui } = options;
  const { definition } = ui;
  const puzzleSource = new WorkerPuzzleSource<TPuzzle>(options.spawnWorker, definition.generate, definition.parsePuzzle);
  let storeRef: GameStore<TPuzzle, TBoard> | null = null;
  const store = await GameStore.create<TPuzzle, TBoard>({
    definition,
    storage: webStorage,
    source: puzzleSource,
    parseExtra: options.parseExtra,
    onSolved: (session) => options.onSolved?.(session, storeRef as GameStore<TPuzzle, TBoard>),
  });
  storeRef = store;

  // the game's own colour variables are registered by now: paint with them
  applyTheme(siteTheme.get());

  const app = new GameApp<TPuzzle, TBoard>(host, store, puzzleSource, ui, shell);
  ui.onMount?.(app);
  store.warmUp();

  // the stopwatch stops while the tab is in the background; the game is saved at once
  const saveNow = (): void => {
    store.pauseClock();
    void store.flush();
  };
  const onVisibilityChange = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (app.current() === 'game') store.resumeClock();
    else app.screens[app.current()]?.onShow?.();
  };
  document.addEventListener('puzzles:flush', saveNow);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    async destroy() {
      store.pauseClock();
      document.removeEventListener('puzzles:flush', saveNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      app.dispose();
      puzzleSource.dispose();
      await store.flush();
    },
  };
}
