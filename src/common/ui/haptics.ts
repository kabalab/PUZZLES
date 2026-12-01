/** Light tap feedback when the player places or clears an X. No-op where unsupported (e.g. iOS). */
export function hapticTap(): void {
  try {
    navigator.vibrate?.(10);
  } catch {
    /* Vibration API missing or blocked */
  }
}
