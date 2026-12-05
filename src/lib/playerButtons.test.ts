import { describe, expect, it, vi } from "vitest";

vi.mock("@decky/ui", () => ({
  GamepadButton: { SECONDARY: 3, BUMPER_LEFT: 5, BUMPER_RIGHT: 6, TRIGGER_LEFT: 7, TRIGGER_RIGHT: 8, OK: 1, DIR_UP: 9, RSTICK_CLICK: 16 },
}));

import { QUIET_INPUT_MS, isQuietInput, shortcutAction } from "./playerButtons";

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
