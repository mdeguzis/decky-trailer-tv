import { describe, expect, it, vi } from "vitest";

vi.mock("@decky/ui", () => ({
  GamepadButton: {
    OK: 1, SECONDARY: 3, OPTIONS: 4, BUMPER_LEFT: 5, BUMPER_RIGHT: 6, TRIGGER_LEFT: 7, TRIGGER_RIGHT: 8,
    DIR_UP: 9, SELECT: 13, START: 14, LSTICK_CLICK: 15, RSTICK_CLICK: 16, LPAD_CLICK: 20, RPAD_CLICK: 22,
    REAR_LEFT_UPPER: 23, REAR_LEFT_LOWER: 24, REAR_RIGHT_UPPER: 25, REAR_RIGHT_LOWER: 26,
  },
}));

import {
  DEFAULT_HOTKEYS,
  EXIT_CONFIRM_MS,
  QUIET_INPUT_MS,
  confirmsExit,
  assignHotkey,
  buttonLabel,
  cleanHotkeys,
  isAssignable,
  isQuietInput,
  shortcutAction,
} from "./playerButtons";

describe("shortcutAction", () => {
  it("maps L1/R1 to prev/next, L2/R2 to rewind/forward and X to pause when enabled", () => {
    expect(shortcutAction(5, true)).toBe("prev");
    expect(shortcutAction(6, true)).toBe("next");
    expect(shortcutAction(7, true)).toBe("rewind");
    expect(shortcutAction(8, true)).toBe("forward");
    expect(shortcutAction(3, true)).toBe("pause");
  });
  it("leaves other buttons alone", () => {
    expect(shortcutAction(1, true)).toBeNull();
    expect(shortcutAction(9, true)).toBeNull();
  });
  it("does nothing when the setting is off", () => {
    expect(shortcutAction(5, false)).toBeNull();
    expect(shortcutAction(3, false)).toBeNull();
  });
  it("mutes on R3 whether or not shortcuts are on", () => {
    expect(shortcutAction(16, true)).toBe("mute");
    expect(shortcutAction(16, false)).toBe("mute");
  });
  it("toggles the wishlist on Y, only with shortcuts on", () => {
    expect(shortcutAction(4, true)).toBe("wishlist");
    expect(shortcutAction(4, false)).toBeNull();
  });
  it("follows a pressed-in mapping, any button id Steam sends", () => {
    let h = assignHotkey(DEFAULT_HOTKEYS, "next", 25); // R4
    h = assignHotkey(h, "pause", 22); // a touchpad click, if a controller sends it
    expect(shortcutAction(25, true, h)).toBe("next");
    expect(shortcutAction(22, true, h)).toBe("pause");
    expect(shortcutAction(3, true, h)).toBeNull(); // X is free now
  });
});

describe("cleanHotkeys", () => {
  it("fills in defaults for missing or junk entries", () => {
    expect(cleanHotkeys(undefined)).toEqual(DEFAULT_HOTKEYS);
    expect(cleanHotkeys({ pause: "B", prev: 2, next: 9, bogus: 5 })).toEqual(DEFAULT_HOTKEYS);
  });
  it("converts names saved by the older build", () => {
    expect(cleanHotkeys({ next: "R4", pause: "RPAD", prev: "L1" })).toMatchObject({ next: 25, pause: 22, prev: 5 });
  });
  it("keeps valid ids and none", () => {
    expect(cleanHotkeys({ wishlist: "none", pause: 15 })).toMatchObject({ wishlist: "none", pause: 15 });
  });
  it("gives each button to one action only", () => {
    const h = cleanHotkeys({ prev: 3, pause: 3 });
    expect(h.prev).toBe(3);
    expect(h.pause).toBe("none");
  });
});

describe("assignHotkey", () => {
  it("moves a button off the action that had it", () => {
    const h = assignHotkey(DEFAULT_HOTKEYS, "wishlist", 3);
    expect(h.wishlist).toBe(3);
    expect(h.pause).toBe("none");
    expect(DEFAULT_HOTKEYS.pause).toBe(3); // not mutated
  });
  it("can clear an action", () => {
    expect(assignHotkey(DEFAULT_HOTKEYS, "mute", "none").mute).toBe("none");
  });
  it("refuses the player's own buttons", () => {
    for (const reserved of [1, 2, 9, 10, 11, 12, 27, 28]) {
      expect(assignHotkey(DEFAULT_HOTKEYS, "next", reserved).next).toBe(6);
      expect(isAssignable(reserved)).toBe(false);
    }
  });
});

describe("buttonLabel", () => {
  it("names known buttons and falls back to the id", () => {
    expect(buttonLabel(6)).toBe("R1");
    expect(buttonLabel(22)).toBe("Right trackpad click");
    expect(buttonLabel(40)).toBe("Button 40");
    expect(buttonLabel("none")).toBe("None");
  });
});

describe("isQuietInput", () => {
  it("is true only shortly after a quiet press", () => {
    expect(isQuietInput(null, 1000)).toBe(false);
    expect(isQuietInput(1000, 1000)).toBe(true);
    expect(isQuietInput(1000, 1000 + QUIET_INPUT_MS)).toBe(true);
    expect(isQuietInput(1000, 1001 + QUIET_INPUT_MS)).toBe(false);
    expect(isQuietInput(2000, 1000)).toBe(false);
  });
});

describe("confirmsExit", () => {
  it("exits only on a second B within the window", () => {
    expect(confirmsExit(null, 5000)).toBe(false);
    expect(confirmsExit(5000, 5000 + EXIT_CONFIRM_MS)).toBe(true);
    expect(confirmsExit(5000, 5001 + EXIT_CONFIRM_MS)).toBe(false);
    expect(confirmsExit(6000, 5000)).toBe(false);
  });
});

describe("assignHotkey guards", () => {
  it("ignores an unknown action", () => {
    expect(assignHotkey(DEFAULT_HOTKEYS, "bogus" as never, 25)).toEqual(DEFAULT_HOTKEYS);
  });
});
