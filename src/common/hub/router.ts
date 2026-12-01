import { siteTheme } from '../ui/theme';
import { createElement } from '../ui/dom';
import { createHubScreen } from './hubScreen';
import { gameById } from './gameRegistry';
import type { GameInfo, GameInstance, ShellApi } from './gameModule';

/** The route is the first path segment after "#/": "" is the hub, "kings" is Kings, and so on. */
export function routeFromHash(hash: string): string {
  return hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
}

export function startRouter(root: HTMLElement): void {
  siteTheme.init();

  const hubScreen = createHubScreen(root);
  hubScreen.element.classList.add('hub-screen');
  root.append(hubScreen.element);
  hubScreen.refresh();

  const shell: ShellApi = {
    exit: () => {
      if (routeFromHash(location.hash) === '') return;
      location.hash = '#/';
    },
  };

  let activeGame: { gameInfo: GameInfo; host: HTMLElement; instance: GameInstance | null; token: number } | null = null;
  let lastLoadToken = 0;

  const showHub = (visible: boolean): void => {
    hubScreen.element.toggleAttribute('inert', !visible);
    hubScreen.element.setAttribute('aria-hidden', visible ? 'false' : 'true');
    hubScreen.element.dataset.pos = visible ? 'active' : 'under';
  };

  async function leaveActiveGame(): Promise<void> {
    const current = activeGame;
    if (!current) return;
    activeGame = null;
    const { host, instance } = current;
    host.dataset.pos = 'right';
    try {
      await instance?.destroy();
    } catch {
      /* a game that fails to close must not trap the player */
    }
    setTimeout(() => host.remove(), 400);
  }

  async function enterGame(gameInfo: GameInfo): Promise<void> {
    const loadToken = ++lastLoadToken;
    const host = createElement('div', { class: 'game-host', 'data-game': gameInfo.id, 'data-pos': 'right' });
    const loading = createElement('div', { class: 'game-loading', role: 'status', 'aria-label': `Loading ${gameInfo.name}` }, createElement('span', { class: 'spinner' }));
    host.append(loading);
    root.append(host);
    activeGame = { gameInfo, host, instance: null, token: loadToken };
    requestAnimationFrame(() => requestAnimationFrame(() => (host.dataset.pos = 'active')));
    try {
      const gameModule = await gameInfo.load();
      if (activeGame?.token !== loadToken) return; // the player moved on while it was loading
      const instance = await gameModule.mount(host, shell);
      if (activeGame?.token !== loadToken) {
        await instance.destroy();
        return;
      }
      activeGame.instance = instance;
      loading.remove();
    } catch (error) {
      if (activeGame?.token !== loadToken) return;
      loading.replaceChildren(
        createElement('p', { class: 'game-error' }, `${gameInfo.name} could not start: ${error instanceof Error ? error.message : String(error)}`),
        createElement('a', { class: 'btn-quiet', href: '#/' }, 'Back'),
      );
    }
  }

  async function onRouteChange(): Promise<void> {
    const id = routeFromHash(location.hash);
    const gameInfo = id ? gameById(id) : undefined;
    if (!gameInfo) {
      if (id) {
        location.replace('#/');
        return;
      }
      showHub(true);
      hubScreen.refresh();
      await leaveActiveGame();
      return;
    }
    if (activeGame?.gameInfo.id === gameInfo.id) return;
    await leaveActiveGame();
    showHub(false);
    await enterGame(gameInfo);
  }

  window.addEventListener('hashchange', () => void onRouteChange());
  void onRouteChange();

  // save a game when the tab goes to the background or closes
  const saveActiveGame = (): void => {
    document.dispatchEvent(new CustomEvent('puzzles:flush'));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveActiveGame();
  });
  window.addEventListener('pagehide', saveActiveGame);
}
