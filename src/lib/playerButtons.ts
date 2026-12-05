// Controller hotkeys on the player. Each action is bound to the button id
// Steam's gamepad events carry (GamepadButton), set by pressing the button in
// Settings > Controls > Customize hotkeys, so any button that actually reaches
// the player can be used (a PS4 / PS5 touchpad click if Steam sends one) and
// one that never does can't be picked.
// Defaults: L1 previous, R1 next, L2 / R2 jump back / forward
// (SEEK_STEP_SECONDS), X pause or play, R3 mute, Y wishlist on or off.
// Everything except mute needs Button shortcuts on; with them off X and Y keep
// closing the screensaver like B. Pure so it can be tested.

export type ShortcutAction = "prev" | "next" | "rewind" | "forward" | "pause" | "mute" | "wishlist";
/** A GamepadButton id, or "none". */
export type HotkeyButton = number | "none";
export type Hotkeys = Record<ShortcutAction, HotkeyButton>;

export const SHORTCUT_ACTIONS: ShortcutAction[] = ["prev", "next", "rewind", "forward", "pause", "mute", "wishlist"];

// Steam's GamepadButton ids (stable across clients; @decky/ui mirrors them).
const BTN = {
  OK: 1, CANCEL: 2, X: 3, Y: 4, L1: 5, R1: 6, L2: 7, R2: 8,
  UP: 9, DOWN: 10, LEFT: 11, RIGHT: 12, VIEW: 13, MENU: 14, L3: 15, R3: 16,
  L4: 23, L5: 24, R4: 25, R5: 26, STEAM: 27, QAM: 28,
} as const;

export const DEFAULT_HOTKEYS: Hotkeys = {
  prev: BTN.L1,
  next: BTN.R1,
  rewind: BTN.L2,
  forward: BTN.R2,
  pause: BTN.X,
  mute: BTN.R3,
  wishlist: BTN.Y,
};

/** The player's own buttons (A selects, B goes back, the D-pad moves and sets the volume) and Steam's. */
export const RESERVED_BUTTONS: ReadonlySet<number> = new Set([
  0, BTN.OK, BTN.CANCEL, BTN.UP, BTN.DOWN, BTN.LEFT, BTN.RIGHT, BTN.STEAM, BTN.QAM,
]);

// Names saved before hotkeys were bound by pressing (2026-12-05).
const LEGACY_NAMES: Record<string, number> = {
  L1: 5, R1: 6, L2: 7, R2: 8, X: 3, Y: 4, L3: 15, R3: 16, L4: 23, L5: 24, R4: 25, R5: 26,
  VIEW: 13, MENU: 14, LPAD: 20, RPAD: 22,
};
// PREVIOUSLY BELIEVED (2026-12-05): the Deck's trackpad clicks never reach the
// player. They do; the player just wasn't hearing anything without gamepad
// focus until it listened at Steam's input layer (buttonCatcher.ts).

const LABELS: Record<number, string> = {
  3: "X", 4: "Y", 5: "L1", 6: "R1", 7: "L2", 8: "R2", 13: "View", 14: "Menu",
  15: "L3 (click left stick)", 16: "R3 (click right stick)", 17: "Left stick touch", 18: "Right stick touch",
  19: "Left trackpad touch", 20: "Left trackpad click", 21: "Right trackpad touch", 22: "Right trackpad click",
  23: "L4", 24: "L5", 25: "R4", 26: "R5",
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

export function buttonLabel(button: HotkeyButton): string {
  if (button === "none") return "None";
  return LABELS[button] ?? `Button ${button}`;
}

/** A button id a hotkey may use: a real id that isn't the player's or Steam's own. */
export function isAssignable(button: unknown): button is number {
  return typeof button === "number" && Number.isInteger(button) && button > 0 && button < 64 && !RESERVED_BUTTONS.has(button);
}

function toButton(v: unknown): HotkeyButton | null {
  if (v === "none") return "none";
  if (typeof v === "string" && v in LEGACY_NAMES) return LEGACY_NAMES[v];
  return isAssignable(v) ? v : null;
}

/** Saved hotkeys made safe: old names converted, junk back to the default, each button used once. */
export function cleanHotkeys(value: unknown): Hotkeys {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = { ...DEFAULT_HOTKEYS };
  for (const action of SHORTCUT_ACTIONS) {
    const b = action in raw ? toButton(raw[action]) : null;
    if (b !== null) out[action] = b;
  }
  const used = new Set<number>();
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
  if (!SHORTCUT_ACTIONS.includes(action)) return out;
  if (button !== "none" && !isAssignable(button)) return out;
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
    if (hotkeys[action] !== button) continue;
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
