import { mountGame } from '../common/gameKit/mountGame';
import type { GameModule, ShellApi } from '../common/hub/gameModule';
import { atomsUi } from './ui/gameUi';
import './ui/atoms.css';
import './ui/palette';
import { spawnAtomsWorker } from './worker/spawnWorker';

async function mount(host: HTMLElement, shell: ShellApi) {
  return mountGame(host, shell, { ui: atomsUi, spawnWorker: spawnAtomsWorker });
}

export const gameModule: GameModule = { mount };
export { mount };
