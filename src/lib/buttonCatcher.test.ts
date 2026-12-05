import { describe, expect, it, vi } from "vitest";
import { B_BUTTON, attachButtonCatcher, createButtonCatcher, type ButtonCatcherDeps } from "./buttonCatcher";

const L1 = 5;
const R1 = 6;
const X = 3;
const Y = 4;
const MENU = 14;
const A = 1;
const DPAD_UP = 9;
const TRACKPAD = 22;

function setup(over: Partial<ButtonCatcherDeps> = {}, hotkeys = new Set([L1, R1, TRACKPAD])) {
  const deps = {
    hasFocus: vi.fn(() => true),
    onCancel: vi.fn(),
    onButton: vi.fn((b: number) => hotkeys.has(b)),
    isHotkey: vi.fn((b: number) => hotkeys.has(b)),
    onExit: vi.fn(),
    onError: vi.fn(),
    ...over,
  };
  return { deps, catcher: createButtonCatcher(deps) };
}

describe("createButtonCatcher", () => {
  it("runs a hotkey and swallows its press and release", () => {
    const { deps, catcher } = setup();
    expect(catcher(TRACKPAD, true, false)).toBe(true);
    expect(deps.onButton).toHaveBeenCalledWith(TRACKPAD);
    expect(catcher(TRACKPAD, false, false)).toBe(true);
    // A second release of the same button isn't ours any more.
    expect(catcher(TRACKPAD, false, false)).toBe(false);
  });

  it("handles B with the exit prompt and swallows it", () => {
    const { deps, catcher } = setup();
    expect(catcher(B_BUTTON, true, false)).toBe(true);
    expect(deps.onCancel).toHaveBeenCalledTimes(1);
    expect(deps.onButton).not.toHaveBeenCalled();
    expect(catcher(B_BUTTON, false, false)).toBe(true);
  });

  it("closes on X, Y and Menu when no hotkey uses them", () => {
    const { deps, catcher } = setup({}, new Set());
    expect(catcher(X, true, false)).toBe(true);
    expect(catcher(Y, true, false)).toBe(true);
    expect(catcher(MENU, true, false)).toBe(true);
    expect(deps.onExit).toHaveBeenNthCalledWith(1, "X");
    expect(deps.onExit).toHaveBeenNthCalledWith(2, "Y");
    expect(deps.onExit).toHaveBeenNthCalledWith(3, "menu");
  });

  it("runs the hotkey instead of closing when X or Y is bound", () => {
    const { deps, catcher } = setup({}, new Set([X, Y]));
    expect(catcher(Y, true, false)).toBe(true);
    expect(deps.onButton).toHaveBeenCalledWith(Y);
    expect(deps.onExit).not.toHaveBeenCalled();
  });

  it("passes A, the D-pad and unbound buttons through to Steam", () => {
    const { deps, catcher } = setup();
    for (const b of [A, DPAD_UP, 40]) {
      expect(catcher(b, true, false)).toBe(false);
      expect(catcher(b, false, false)).toBe(false);
    }
    expect(deps.onExit).not.toHaveBeenCalled();
    expect(deps.onCancel).not.toHaveBeenCalled();
  });

  it("does nothing while the player's window isn't focused (Quick Access menu)", () => {
    const { deps, catcher } = setup({ hasFocus: vi.fn(() => false) });
    expect(catcher(B_BUTTON, true, false)).toBe(false);
    expect(catcher(R1, true, false)).toBe(false);
    expect(catcher(X, true, false)).toBe(false);
    expect(deps.onCancel).not.toHaveBeenCalled();
    expect(deps.onButton).not.toHaveBeenCalled();
    expect(deps.onExit).not.toHaveBeenCalled();
  });

  it("swallows repeats of our buttons without acting again, and passes other repeats on", () => {
    const { deps, catcher } = setup();
    catcher(B_BUTTON, true, false);
    expect(catcher(B_BUTTON, true, true)).toBe(true);
    expect(catcher(R1, true, true)).toBe(true);
    expect(catcher(X, true, true)).toBe(true);
    expect(catcher(DPAD_UP, true, true)).toBe(false);
    // Holding B must not count as the second press that exits.
    expect(deps.onCancel).toHaveBeenCalledTimes(1);
    expect(deps.onButton).not.toHaveBeenCalled();
  });

  it("passes the press on and reports when a handler throws", () => {
    const boom = new Error("boom");
    const { deps, catcher } = setup({
      onButton: vi.fn(() => {
        throw boom;
      }),
    });
    expect(catcher(R1, true, false)).toBe(false);
    expect(deps.onError).toHaveBeenCalledWith(R1, boom);
    // Nothing was swallowed, so its release goes to Steam too.
    expect(catcher(R1, false, false)).toBe(false);
  });

  it("survives a throwing handler with no error reporter", () => {
    const catcher = createButtonCatcher({
      hasFocus: () => {
        throw new Error("no window");
      },
      onCancel: vi.fn(),
      onButton: vi.fn(),
      isHotkey: vi.fn(),
      onExit: vi.fn(),
    });
    expect(catcher(R1, true, false)).toBe(false);
  });
});

describe("attachButtonCatcher", () => {
  it("registers with Steam and unregisters", () => {
    const unregister = vi.fn();
    const host = { SetCatchAllGamepadInput: vi.fn(() => ({ Unregister: unregister })) };
    const catcher = vi.fn(() => false);
    const off = attachButtonCatcher(host, catcher);
    expect(host.SetCatchAllGamepadInput).toHaveBeenCalledWith(catcher);
    off!();
    expect(unregister).toHaveBeenCalled();
  });

  it("returns null when Steam doesn't have the API", () => {
    expect(attachButtonCatcher(undefined, vi.fn())).toBeNull();
    expect(attachButtonCatcher({}, vi.fn())).toBeNull();
  });

  it("copes with a registration that returns nothing", () => {
    const off = attachButtonCatcher({ SetCatchAllGamepadInput: () => undefined }, vi.fn());
    expect(() => off!()).not.toThrow();
  });

  it("lets a failing registration throw for the caller to log", () => {
    const host = {
      SetCatchAllGamepadInput: () => {
        throw new TypeError("Cannot assign to read only property");
      },
    };
    expect(() => attachButtonCatcher(host, vi.fn())).toThrow(/read only/);
  });
});
