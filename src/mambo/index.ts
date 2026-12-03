import { mountGame } from '../common/gameKit/mountGame';
import type { GameModule, ShellApi } from '../common/hub/gameModule';
import { mamboUi } from './ui/gameUi';
import './ui/mambo.css';
import './ui/palette';
import { spawnMamboWorker } from './worker/spawnWorker';

async function mount(host: HTMLElement, shell: ShellApi) {
  return mountGame(host, shell, { ui: mamboUi, spawnWorker: spawnMamboWorker });
}

export const gameModule: GameModule = { mount };
export { mount };
