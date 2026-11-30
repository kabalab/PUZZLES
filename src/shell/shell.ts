import { siteTheme } from '../shared/theme';
import { h } from '../shared/ui/dom';
import { createHub } from './hub';
import { gameById } from './registry';
import type { GameInfo, GameInstance, ShellApi } from './types';

/** The route is the first path segment after "#/": "" is the hub, "kings" is Kings, and so on. */
export function routeOf(hash: string): string {
  return hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
}

export function startShell(root: HTMLElement): void {
  siteTheme.init();

  const hub = createHub(root);
  hub.el.classList.add('hub-screen');
  root.append(hub.el);
  hub.refresh();

  const shell: ShellApi = {
    exit: () => {
      if (routeOf(location.hash) === '') return;
      location.hash = '#/';
    },
  };

  let active: { info: GameInfo; host: HTMLElement; instance: GameInstance | null; token: number } | null = null;
  let tokenSeq = 0;

  const showHub = (visible: boolean): void => {
    hub.el.toggleAttribute('inert', !visible);
    hub.el.setAttribute('aria-hidden', visible ? 'false' : 'true');
    hub.el.dataset.pos = visible ? 'active' : 'under';
  };

  async function leave(): Promise<void> {
    const current = active;
    if (!current) return;
    active = null;
    const { host, instance } = current;
    host.dataset.pos = 'right';
    try {
      await instance?.destroy();
    } catch {
      /* a game that fails to close must not trap the player */
    }
    setTimeout(() => host.remove(), 400);
  }

  async function enter(info: GameInfo): Promise<void> {
    const token = ++tokenSeq;
    const host = h('div', { class: 'game-host', 'data-game': info.id, 'data-pos': 'right' });
    const loading = h('div', { class: 'game-loading', role: 'status', 'aria-label': `Loading ${info.name}` }, h('span', { class: 'spinner' }));
    host.append(loading);
    root.append(host);
    active = { info, host, instance: null, token };
    requestAnimationFrame(() => requestAnimationFrame(() => (host.dataset.pos = 'active')));
    try {
      const module = await info.load();
      if (active?.token !== token) return; // the player moved on while it was loading
      const instance = await module.mount(host, shell);
      if (active?.token !== token) {
        await instance.destroy();
        return;
      }
      active.instance = instance;
      loading.remove();
    } catch (error) {
      if (active?.token !== token) return;
      loading.replaceChildren(
        h('p', { class: 'game-error' }, `${info.name} could not start: ${error instanceof Error ? error.message : String(error)}`),
        h('a', { class: 'btn-quiet', href: '#/' }, 'Back'),
      );
    }
  }

  async function onRoute(): Promise<void> {
    const id = routeOf(location.hash);
    const info = id ? gameById(id) : undefined;
    if (!info) {
      if (id) {
        location.replace('#/');
        return;
      }
      showHub(true);
      hub.refresh();
      await leave();
      return;
    }
    if (active?.info.id === info.id) return;
    await leave();
    showHub(false);
    await enter(info);
  }

  window.addEventListener('hashchange', () => void onRoute());
  void onRoute();

  // save a game when the tab goes to the background or closes
  const flush = (): void => {
    document.dispatchEvent(new CustomEvent('puzzles:flush'));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
}
