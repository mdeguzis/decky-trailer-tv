// Optional controller shortcuts on the player (Settings > Player > Button
// shortcuts): L1/L2 previous trailer, R1/R2 next, X pause or play. With them
// off, X keeps closing the screensaver like B and Y. Pure so it can be tested.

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
