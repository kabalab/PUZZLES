import { mountKitGame } from '../../kit/mount';
import type { GameModule, ShellApi } from '../../shell/types';
import { loopyUi } from './ui/gameUi';
import './ui/loopy.css';
import './ui/palette';
import { spawnLoopyWorker } from './worker/spawn';

/** Mount Loopy River into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi) {
  return mountKitGame(host, shell, { ui: loopyUi, spawn: spawnLoopyWorker });
}

export const gameModule: GameModule = { mount };
export { mount };
