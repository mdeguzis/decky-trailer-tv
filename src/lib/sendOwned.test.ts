import { afterEach, describe, expect, it, vi } from "vitest";

const setOwned = vi.fn();
const logEvent = vi.fn();
vi.mock("./backend", () => ({
  getSettings: vi.fn(),
  logEvent: (...a: unknown[]) => logEvent(...a),
  setBacklog: vi.fn(),
  setOwned: (...a: unknown[]) => setOwned(...a),
  setSettings: vi.fn(),
  setWishlist: vi.fn(),
}));
const getStoreOwnedApps = vi.fn();
vi.mock("./wishlist", () => ({ getStoreOwnedApps: () => getStoreOwnedApps() }));
vi.mock("./contentControls", () => ({ readSteamExcludedDescriptors: vi.fn() }));

import { sendOwned } from "./backlog";

afterEach(() => {
  vi.clearAllMocks();
  delete (globalThis as any).collectionStore;
});

describe("sendOwned", () => {
  it("sends the games you own and every owned app", async () => {
    (globalThis as any).collectionStore = {
      allAppsCollection: { allApps: [{ appid: 250900, app_type: 1 }, { appid: 730, app_type: 1 }] },
    };
    getStoreOwnedApps.mockResolvedValue(new Set([250900, 570660]));
    setOwned.mockResolvedValue(1);
    await sendOwned("test");
    // 730 is in the library collection but not owned, so it isn't sent.
    expect(setOwned).toHaveBeenCalledWith([250900], [250900, 570660]);
    expect(logEvent).toHaveBeenCalledWith("INFO", "owned games sent", expect.objectContaining({ games: 1, ownedApps: 2 }));
  });

  it("waits, and says so, when the store can't be read", async () => {
    getStoreOwnedApps.mockResolvedValue(null);
    await sendOwned("test");
    expect(setOwned).not.toHaveBeenCalled();
    expect(logEvent).toHaveBeenCalledWith("WARNING", expect.stringContaining("waits"), expect.anything());
  });

  it("logs a failed send", async () => {
    getStoreOwnedApps.mockResolvedValue(new Set([1]));
    setOwned.mockRejectedValue(new Error("backend gone"));
    await sendOwned("test");
    expect(logEvent).toHaveBeenCalledWith("WARNING", "owned games send failed", expect.objectContaining({ error: "Error: backend gone" }));
  });
});
