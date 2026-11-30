/** Tools for the browser QA scripts (development builds only). */
import type { KitApp } from '../../kit/ui/app';
import { inkSolution } from './game';
import type { InkBoard, InkPuzzle } from './engine/types';
import type { InkKind } from './ribbon/controller';
import { ribbonOf } from './ui/gameUi';

export function installInkDevTools(): void {
  const tools = (window as unknown as { __inkflow?: { app: KitApp<InkPuzzle, InkBoard> } & Record<string, unknown> }).__inkflow;
  if (!tools) return;
  const controller = ribbonOf(tools.app);
  tools.ribbon = {
    controller,
    /** Start a ribbon with a fixed seed and open the screen. */
    async begin(kind: InkKind, difficulty: 'easy' | 'medium' | 'hard' | 'expert' = 'easy'): Promise<void> {
      controller.start(kind, difficulty);
      tools.app.store.setVariant(kind);
      tools.app.navigate('ribbon');
      await controller.open(kind);
    },
    /** Solve the board being played, in one step. */
    async solveActive(kind: InkKind): Promise<void> {
      await controller.open(kind);
      const s = controller.active(kind);
      if (s) controller.host(kind).commit(inkSolution(s.puzzle));
    },
  };
}
