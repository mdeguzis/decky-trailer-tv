// Optional controller shortcuts on the player (Settings > Player > Button
// shortcuts): L1 previous trailer, R1 next, L2 / R2 jump back / forward
// (SEEK_STEP_SECONDS), X pause or play. With them
// off, X keeps closing the screensaver like B and Y. Clicking the right stick
// (R3) mutes or unmutes whether or not shortcuts are on, since R3 does nothing
// else on the player. Pure so it can be tested. D-pad up/down change the
// volume (see TrailerPlayer).

import { GamepadButton } from "@decky/ui";

export type ShortcutAction = "prev" | "next" | "rewind" | "forward" | "pause" | "mute";

export function shortcutAction(button: number, enabled: boolean): ShortcutAction | null {
  if (button === GamepadButton.RSTICK_CLICK) return "mute";
  if (!enabled) return null;
  switch (button) {
    case GamepadButton.BUMPER_LEFT:
      return "prev";
    case GamepadButton.BUMPER_RIGHT:
      return "next";
    case GamepadButton.TRIGGER_LEFT:
      return "rewind";
    case GamepadButton.TRIGGER_RIGHT:
      return "forward";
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
