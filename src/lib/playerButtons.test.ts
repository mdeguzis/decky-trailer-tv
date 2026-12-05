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
  cleanHotkeys,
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
  it("adds to the wishlist on Y, only with shortcuts on", () => {
    expect(shortcutAction(4, true)).toBe("wishlist");
    expect(shortcutAction(4, false)).toBeNull();
  });
  it("maps the back grips, trackpads, View and Menu when assigned", () => {
    let h = assignHotkey(DEFAULT_HOTKEYS, "next", "R4");
    h = assignHotkey(h, "prev", "L4");
    h = assignHotkey(h, "pause", "RPAD");
    h = assignHotkey(h, "wishlist", "VIEW");
    expect(shortcutAction(25, true, h)).toBe("next");
    expect(shortcutAction(23, true, h)).toBe("prev");
    expect(shortcutAction(22, true, h)).toBe("pause");
    expect(shortcutAction(13, true, h)).toBe("wishlist");
    expect(shortcutAction(14, true, h)).toBeNull();
  });
  it("follows a custom mapping", () => {
    const h = assignHotkey(DEFAULT_HOTKEYS, "pause", "L3");
    expect(shortcutAction(15, true, h)).toBe("pause");
    expect(shortcutAction(3, true, h)).toBeNull(); // X is free now
  });
});

describe("cleanHotkeys", () => {
  it("fills in defaults for missing or junk entries", () => {
    expect(cleanHotkeys(undefined)).toEqual(DEFAULT_HOTKEYS);
    expect(cleanHotkeys({ pause: "B", prev: 5, bogus: "X" })).toEqual(DEFAULT_HOTKEYS);
  });
  it("keeps valid choices, including none", () => {
    expect(cleanHotkeys({ wishlist: "none", pause: "L3" })).toMatchObject({ wishlist: "none", pause: "L3" });
  });
  it("gives each button to one action only", () => {
    const h = cleanHotkeys({ prev: "X", pause: "X" });
    expect(h.prev).toBe("X");
    expect(h.pause).toBe("none");
  });
});

describe("assignHotkey", () => {
  it("moves a button off the action that had it", () => {
    const h = assignHotkey(DEFAULT_HOTKEYS, "wishlist", "X");
    expect(h.wishlist).toBe("X");
    expect(h.pause).toBe("none");
    expect(DEFAULT_HOTKEYS.pause).toBe("X"); // not mutated
  });
  it("can clear an action", () => {
    expect(assignHotkey(DEFAULT_HOTKEYS, "mute", "none").mute).toBe("none");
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
