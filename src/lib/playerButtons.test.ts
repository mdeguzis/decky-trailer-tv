import { describe, expect, it, vi } from "vitest";

vi.mock("@decky/ui", () => ({
  GamepadButton: { SECONDARY: 3, BUMPER_LEFT: 5, BUMPER_RIGHT: 6, TRIGGER_LEFT: 7, TRIGGER_RIGHT: 8, OK: 1, DIR_UP: 9 },
}));

import { shortcutAction } from "./playerButtons";

describe("shortcutAction", () => {
  it("maps the shoulder buttons and X when enabled", () => {
    expect(shortcutAction(5, true)).toBe("prev");
    expect(shortcutAction(7, true)).toBe("prev");
    expect(shortcutAction(6, true)).toBe("next");
    expect(shortcutAction(8, true)).toBe("next");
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
});
