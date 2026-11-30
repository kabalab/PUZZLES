import { mountKitGame } from '../../kit/mount';
import type { GameModule, ShellApi } from '../../shell/types';
import { parseInkExtra } from './extra';
import { inkflowUi, recordDrawing } from './ui/gameUi';
import './ui/inkflow.css';
import './ui/palette';
import { spawnInkWorker } from './worker/spawn';

/** Mount Inkflow into the host element the shell provides. */
async function mount(host: HTMLElement, shell: ShellApi) {
  const instance = await mountKitGame(host, shell, {
    ui: inkflowUi,
    spawn: spawnInkWorker,
    parseExtra: parseInkExtra,
    onSolved: (session, store) => recordDrawing(session, store),
  });
  if (import.meta.env.DEV) {
    const { installInkDevTools } = await import('./dev');
    installInkDevTools();
  }
  return instance;
}

export const gameModule: GameModule = { mount };
export { mount };
