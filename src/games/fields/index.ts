import { mountKitGame } from '../../kit/mount';
import type { GameModule, ShellApi } from '../../shell/types';
import { fieldsUi } from './ui/gameUi';
import './ui/fields.css';
import './ui/palette';
import { spawnFieldsWorker } from './worker/spawn';

/** Mount Fields into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi) {
  return mountKitGame(host, shell, { ui: fieldsUi, spawn: spawnFieldsWorker });
}

export const gameModule: GameModule = { mount };
export { mount };
