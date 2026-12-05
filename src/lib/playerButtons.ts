// Controller hotkeys on the player. The mapping is configurable (Settings >
// Player > Button shortcuts > Customize hotkeys); the defaults are L1
// previous, R1 next, L2 / R2 jump back / forward (SEEK_STEP_SECONDS), X pause
// or play, R3 mute and Y wishlist on or off. Everything except mute needs Button
// shortcuts on; with them off X and Y keep closing the screensaver like B.
// Mute works either way, since clicking a stick does nothing else on the
// player. Pure so it can be tested. D-pad up/down change the volume (see
// TrailerPlayer).

import { GamepadButton } from "@decky/ui";

export type ShortcutAction = "prev" | "next" | "rewind" | "forward" | "pause" | "mute" | "wishlist";
export type HotkeyButton =
  | "L1" | "R1" | "L2" | "R2" | "X" | "Y" | "L3" | "R3"
  | "L4" | "L5" | "R4" | "R5" | "LPAD" | "RPAD" | "VIEW" | "MENU" | "none";
export type Hotkeys = Record<ShortcutAction, HotkeyButton>;

export const SHORTCUT_ACTIONS: ShortcutAction[] = ["prev", "next", "rewind", "forward", "pause", "mute", "wishlist"];
// Every controller button a plugin can see that isn't already the player's
// own (A selects, B goes back, the D-pad moves and changes the volume, and
// Steam keeps the Steam and Quick Access buttons).
export const HOTKEY_BUTTONS: HotkeyButton[] = [
  "L1", "R1", "L2", "R2", "X", "Y", "L3", "R3", "L4", "L5", "R4", "R5", "LPAD", "RPAD", "VIEW", "MENU", "none",
];

export const DEFAULT_HOTKEYS: Hotkeys = {
  prev: "L1",
  next: "R1",
  rewind: "L2",
  forward: "R2",
  pause: "X",
  mute: "R3",
  wishlist: "Y",
};

export const ACTION_LABELS: Record<ShortcutAction, string> = {
  prev: "Previous trailer",
  next: "Next trailer",
  rewind: "Back 10 seconds",
  forward: "Forward 10 seconds",
  pause: "Pause or play",
  mute: "Mute or unmute",
  wishlist: "Wishlist on or off",
};

export const BUTTON_LABELS: Record<HotkeyButton, string> = {
  L1: "L1",
  R1: "R1",
  L2: "L2",
  R2: "R2",
  X: "X",
  Y: "Y",
  L3: "L3 (click left stick)",
  R3: "R3 (click right stick)",
  L4: "L4 (back grip)",
  L5: "L5 (back grip)",
  R4: "R4 (back grip)",
  R5: "R5 (back grip)",
  LPAD: "Left trackpad click",
  RPAD: "Right trackpad click",
  VIEW: "View",
  MENU: "Menu",
  none: "None",
};

/** Steam's GamepadButton id for each assignable button. */
export function buttonId(button: HotkeyButton): number | null {
  switch (button) {
    case "L1":
      return GamepadButton.BUMPER_LEFT;
    case "R1":
      return GamepadButton.BUMPER_RIGHT;
    case "L2":
      return GamepadButton.TRIGGER_LEFT;
    case "R2":
      return GamepadButton.TRIGGER_RIGHT;
    case "X":
      return GamepadButton.SECONDARY;
    case "Y":
      return GamepadButton.OPTIONS;
    case "L3":
      return GamepadButton.LSTICK_CLICK;
    case "R3":
      return GamepadButton.RSTICK_CLICK;
    case "L4":
      return GamepadButton.REAR_LEFT_UPPER;
    case "L5":
      return GamepadButton.REAR_LEFT_LOWER;
    case "R4":
      return GamepadButton.REAR_RIGHT_UPPER;
    case "R5":
      return GamepadButton.REAR_RIGHT_LOWER;
    case "LPAD":
      return GamepadButton.LPAD_CLICK;
    case "RPAD":
      return GamepadButton.RPAD_CLICK;
    case "VIEW":
      return GamepadButton.SELECT;
    case "MENU":
      return GamepadButton.START;
    default:
      return null;
  }
}

function isAction(v: unknown): v is ShortcutAction {
  return typeof v === "string" && (SHORTCUT_ACTIONS as string[]).includes(v);
}

function isButton(v: unknown): v is HotkeyButton {
  return typeof v === "string" && (HOTKEY_BUTTONS as string[]).includes(v);
}

/** Saved hotkeys made safe: unknown actions dropped, junk falls back to the default, each button used once. */
export function cleanHotkeys(value: unknown): Hotkeys {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = { ...DEFAULT_HOTKEYS };
  for (const action of SHORTCUT_ACTIONS) {
    if (action in raw && isButton(raw[action])) out[action] = raw[action] as HotkeyButton;
  }
  const used = new Set<HotkeyButton>();
  for (const action of SHORTCUT_ACTIONS) {
    const b = out[action];
    if (b === "none") continue;
    if (used.has(b)) out[action] = "none";
    else used.add(b);
  }
  return out;
}

/** Give `action` that button; whichever action had it before is left with none. */
export function assignHotkey(hotkeys: Hotkeys, action: ShortcutAction, button: HotkeyButton): Hotkeys {
  const out = { ...hotkeys };
  if (!isAction(action)) return out;
  if (button !== "none") {
    for (const a of SHORTCUT_ACTIONS) if (a !== action && out[a] === button) out[a] = "none";
  }
  out[action] = button;
  return out;
}

/** The action a button press runs, or null. Only mute works with shortcuts off. */
export function shortcutAction(
  button: number,
  enabled: boolean,
  hotkeys: Hotkeys = DEFAULT_HOTKEYS,
): ShortcutAction | null {
  for (const action of SHORTCUT_ACTIONS) {
    if (buttonId(hotkeys[action]) !== button) continue;
    return action === "mute" || enabled ? action : null;
  }
  return null;
}

// Hotkeys and D-pad volume presses don't bring up the control bar. Steam's
// controller activity signal (no button id) arrives with them, so a reveal
// from it waits this long and is dropped if a quiet press landed meanwhile.
export const CONTROLLER_REVEAL_DELAY_MS = 150;
export const QUIET_INPUT_MS = 400;

export function isQuietInput(lastQuietMs: number | null, nowMs: number, windowMs = QUIET_INPUT_MS): boolean {
  return lastQuietMs !== null && nowMs >= lastQuietMs && nowMs - lastQuietMs <= windowMs;
}

// B closes the screensaver in two presses: the first shows "Press B again to
// exit" in the top right (and puts the controls away if they're up), and a
// second press within this window exits.
export const EXIT_CONFIRM_MS = 3000;

export function confirmsExit(armedAtMs: number | null, nowMs: number, windowMs = EXIT_CONFIRM_MS): boolean {
  return armedAtMs !== null && nowMs >= armedAtMs && nowMs - armedAtMs <= windowMs;
}
