/** Mount a kit game into the host element the shell provides. */
import { applyTheme, siteTheme } from '../shared/theme';
import { webStorage } from '../shared/webStorage';
import type { GameInstance, ShellApi } from '../shell/types';
import type { PuzzleBase, Difficulty } from './def';
import type { Session } from './session';
import { WorkerSource, type SpawnWorker } from './source';
import { KitStore } from './store';
import { KitApp } from './ui/app';
import type { GameUi } from './ui/types';

export interface MountOptions<P extends PuzzleBase, B> {
  ui: GameUi<P, B>;
  spawn: SpawnWorker;
  parseExtra?: (raw: unknown) => Record<string, unknown>;
  onSolved?: (session: Session<P, B>, store: KitStore<P, B>) => void;
}

export async function mountKitGame<P extends PuzzleBase, B>(host: HTMLElement, shell: ShellApi, opts: MountOptions<P, B>): Promise<GameInstance> {
  const { ui } = opts;
  const { def } = ui;
  const source = new WorkerSource<P>(opts.spawn, def.generate, def.parsePuzzle);
  let storeRef: KitStore<P, B> | null = null;
  const store = await KitStore.create<P, B>({
    def,
    kv: webStorage,
    source,
    parseExtra: opts.parseExtra,
    onSolved: (session) => opts.onSolved?.(session, storeRef as KitStore<P, B>),
  });
  storeRef = store;

  // the game's own colour variables are registered by now: paint with them
  applyTheme(siteTheme.get());

  const app = new KitApp<P, B>(host, store, source, ui, shell);
  ui.onMount?.(app);
  store.warmUp();

  // the stopwatch stops while the tab is in the background; the game is saved at once
  const flush = (): void => {
    store.pauseClock();
    void store.flush();
  };
  const onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (app.current() === 'game') store.resumeClock();
    else app.screens[app.current()]?.onShow?.();
  };
  document.addEventListener('puzzles:flush', flush);
  document.addEventListener('visibilitychange', onVisible);

  if (import.meta.env.DEV) {
    // tools for the browser QA scripts: start a seeded puzzle, read its solution, fill it in
    const tools = {
      store,
      app,
      async start(difficulty: Difficulty, seed: number, variant?: string): Promise<void> {
        await store.startSeeded(difficulty, seed, variant ?? store.variant);
        app.navigate('game');
      },
      solution: (): B | null => (store.game ? def.solution(store.game.puzzle) : null),
      /** Put the solution on the board in one step. */
      solve(): void {
        if (store.game) store.commit(def.solution(store.game.puzzle));
      },
    };
    (window as unknown as Record<string, unknown>).__kit = tools;
    (window as unknown as Record<string, unknown>)[`__${def.id}`] = tools;
  }

  return {
    async destroy() {
      store.pauseClock();
      document.removeEventListener('puzzles:flush', flush);
      document.removeEventListener('visibilitychange', onVisible);
      app.dispose();
      source.dispose();
      await store.flush();
    },
  };
}
