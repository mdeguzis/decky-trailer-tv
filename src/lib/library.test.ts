import { afterEach, describe, expect, it, vi } from "vitest";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@decky/ui", () => ({ Navigation: { Navigate: navigate } }));
vi.mock("./backend", () => ({ logEvent: vi.fn() }));

import { isInLibrary, openLibraryPage } from "./library";

afterEach(() => {
  delete (globalThis as any).collectionStore;
  delete (globalThis as any).appStore;
});

describe("isInLibrary", () => {
  it("reads Steam's library collection", () => {
    (globalThis as any).collectionStore = { allAppsCollection: { apps: new Map([[1091500, {}]]) } };
    expect(isInLibrary(1091500)).toBe(true);
    expect(isInLibrary(1086940)).toBe(false);
  });

  it("falls back to the app overview's owned flag", () => {
    (globalThis as any).appStore = {
      GetAppOverviewByAppID: (id: number) => (id === 570 ? { BIsOwned: () => true } : id === 10 ? { BIsOwned: () => false } : null),
    };
    expect(isInLibrary(570)).toBe(true);
    expect(isInLibrary(10)).toBe(false);
    expect(isInLibrary(99)).toBe(false);
  });

  it("is null when Steam's stores aren't there", () => {
    expect(isInLibrary(1)).toBeNull();
  });
});

describe("openLibraryPage", () => {
  it("goes to the game's library page", () => {
    openLibraryPage(1091500);
    expect(navigate).toHaveBeenCalledWith("/library/app/1091500");
  });
});
