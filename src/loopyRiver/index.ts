import { mountGame } from '../common/gameKit/mountGame';
import type { GameModule, ShellApi } from '../common/hub/gameModule';
import { loopyUi } from './ui/gameUi';
import './ui/loopyRiver.css';
import './ui/palette';
import { spawnLoopyWorker } from './worker/spawnWorker';

/** Mount Loopy River into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi) {
  return mountGame(host, shell, { ui: loopyUi, spawnWorker: spawnLoopyWorker });
}

export const gameModule: GameModule = { mount };
export { mount };
