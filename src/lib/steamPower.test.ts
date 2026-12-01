import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@decky/ui", () => ({ findModuleExport: vi.fn() }));
vi.mock("./backend", () => ({ logEvent: vi.fn() }));

import { startControllerChanges } from "./steamPower";

afterEach(() => {
  delete (globalThis as any).SteamClient;
});

describe("startControllerChanges", () => {
  it("reports active-controller and controller-list changes, then unregisters both", () => {
    const cbs: Record<string, () => void> = {};
    const unregA = vi.fn();
    const unregB = vi.fn();
    (globalThis as any).SteamClient = {
      Input: {
        RegisterForActiveControllerChanges: (cb: () => void) => { cbs.active = cb; return { unregister: unregA }; },
        RegisterForUnboundControllerListChanges: (cb: () => void) => { cbs.list = cb; return { unregister: unregB }; },
      },
    };
    const onChange = vi.fn();
    const stop = startControllerChanges(onChange);
    cbs.active();
    cbs.list();
    expect(onChange.mock.calls).toEqual([["active-controller"], ["controller-list"]]);
    stop();
    expect(unregA).toHaveBeenCalledOnce();
    expect(unregB).toHaveBeenCalledOnce();
  });

  it("does nothing on a client without those events", () => {
    (globalThis as any).SteamClient = { Input: {} };
    const stop = startControllerChanges(vi.fn());
    expect(() => stop()).not.toThrow();
  });

  it("survives a registration that throws", () => {
    (globalThis as any).SteamClient = {
      Input: { RegisterForActiveControllerChanges: () => { throw new Error("nope"); } },
    };
    expect(() => startControllerChanges(vi.fn())()).not.toThrow();
  });
});
