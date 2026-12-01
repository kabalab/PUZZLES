import { mountGame } from '../common/gameKit/mountGame';
import type { GameModule, ShellApi } from '../common/hub/gameModule';
import { parseInkExtra } from './saveData';
import { inkflowUi, recordDrawing } from './ui/gameUi';
import './ui/inkflow.css';
import './ui/palette';
import { spawnInkWorker } from './worker/spawnWorker';

/** Mount Inkflow into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi) {
  return mountGame(host, shell, {
    ui: inkflowUi,
    spawnWorker: spawnInkWorker,
    parseExtra: parseInkExtra,
    onSolved: (session, store) => recordDrawing(session, store),
  });
}

export const gameModule: GameModule = { mount };
export { mount };
