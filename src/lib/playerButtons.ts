// Optional controller shortcuts on the player (Settings > Player > Button
// shortcuts): L1/L2 previous trailer, R1/R2 next, X pause or play. With them
// off, X keeps closing the screensaver like B and Y. Pure so it can be tested.
// D-pad up/down change the volume (see TrailerPlayer).

import { GamepadButton } from "@decky/ui";

export type ShortcutAction = "prev" | "next" | "pause";

export function shortcutAction(button: number, enabled: boolean): ShortcutAction | null {
  if (!enabled) return null;
  switch (button) {
    case GamepadButton.BUMPER_LEFT:
    case GamepadButton.TRIGGER_LEFT:
      return "prev";
    case GamepadButton.BUMPER_RIGHT:
    case GamepadButton.TRIGGER_RIGHT:
      return "next";
    case GamepadButton.SECONDARY:
      return "pause";
    default:
      return null;
  }
}

// Hotkeys and D-pad volume presses don't bring up the control bar. Steam's
// controller activity signal (no button id) arrives with them, so a reveal
// from it waits this long and is dropped if a quiet press landed meanwhile.
export const CONTROLLER_REVEAL_DELAY_MS = 150;
export const QUIET_INPUT_MS = 400;

export function isQuietInput(lastQuietMs: number | null, nowMs: number, windowMs = QUIET_INPUT_MS): boolean {
  return lastQuietMs !== null && nowMs >= lastQuietMs && nowMs - lastQuietMs <= windowMs;
}
