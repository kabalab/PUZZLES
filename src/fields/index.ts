import { mountGame } from '../common/gameKit/mountGame';
import type { GameModule, ShellApi } from '../common/hub/gameModule';
import { fieldsUi } from './ui/gameUi';
import './ui/fields.css';
import './ui/palette';
import { spawnFieldsWorker } from './worker/spawnWorker';

/** Mount Fields into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi) {
  return mountGame(host, shell, { ui: fieldsUi, spawnWorker: spawnFieldsWorker });
}

export const gameModule: GameModule = { mount };
export { mount };
