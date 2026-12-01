export type ScreenName = 'home' | 'game' | 'settings' | 'stats' | 'custom' | 'rules' | 'daily' | 'tutorial';

export interface Screen {
  element: HTMLElement;
  /** Re-render from the store. Cheap; called on every store change while the screen is visible. */
  update(): void;
  /** Called when the screen becomes the visible one. */
  onShow?(): void;
  /** Called when the screen stops being the visible one. */
  onHide?(): void;
}
