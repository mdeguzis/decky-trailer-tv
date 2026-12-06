import { afterEach, describe, expect, it, vi } from "vitest";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@decky/ui", () => ({ Navigation: { Navigate: navigate } }));
vi.mock("./backend", () => ({ logEvent: vi.fn() }));

import { isInLibrary, openLibraryPage, ownershipFor, withoutDlcForUnowned, withoutOwned } from "./library";

afterEach(() => {
  delete (globalThis as any).collectionStore;
  delete (globalThis as any).appStore;
});

describe("withoutOwned", () => {
  const clips = [{ appid: 1 }, { appid: 2 }, { appid: 3 }];
  const owns = (id: number) => (id === 1 ? true : id === 2 ? false : null);
  it("drops owned games when on, and keeps unknown ones", () => {
    expect(withoutOwned(clips, true, owns)).toEqual({ kept: [{ appid: 2 }, { appid: 3 }], skipped: 1 });
  });
  it("leaves the list alone when off", () => {
    expect(withoutOwned(clips, false, owns)).toEqual({ kept: clips, skipped: 0 });
  });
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

describe("isInLibrary fallbacks", () => {
  it("falls back to the overview when the collection throws", () => {
    (globalThis as any).collectionStore = {
      get allAppsCollection() {
        throw new Error("not ready");
      },
    };
    (globalThis as any).appStore = { GetAppOverviewByAppID: () => ({ BIsOwned: () => true }) };
    expect(isInLibrary(10)).toBe(true);
  });
  it("is unknown when the overview throws too", () => {
    (globalThis as any).appStore = {
      GetAppOverviewByAppID: () => {
        throw new Error("boom");
      },
    };
    expect(isInLibrary(10)).toBeNull();
  });
});

describe("ownershipFor (DLC)", () => {
  const clips = [{ appid: 1091500 }, { appid: 2138330, dlc: true }, { appid: 99, dlc: true }];
  const ownsGame = (id: number) => id === 1091500;
  it("keeps DLC you don't own even when you own the game", () => {
    const owns = ownershipFor(clips, new Set([1091500, 99]), ownsGame);
    expect(owns(1091500)).toBe(true);
    expect(owns(2138330)).toBe(false);
    expect(owns(99)).toBe(true);
    expect(withoutOwned(clips, true, owns).kept.map((c) => c.appid)).toEqual([2138330]);
  });
  it("treats DLC as unknown (kept) when the store list can't be read", () => {
    const owns = ownershipFor(clips, null, ownsGame);
    expect(owns(2138330)).toBeNull();
    expect(withoutOwned(clips, true, owns).kept.map((c) => c.appid)).toEqual([2138330, 99]);
  });
});

describe("withoutDlcForUnowned", () => {
  const clips = [
    { appid: 1 },
    { appid: 2, dlc: true, parent_appid: 100 },
    { appid: 3, dlc: true, parent_appid: 200 },
    { appid: 4, dlc: true },
    { appid: 5, dlc: true, parent_appid: 300 },
  ];
  const ownsGame = (id: number) => (id === 100 ? true : id === 200 ? false : null);
  it("keeps games and DLC for games you own, drops DLC for games you don't", () => {
    expect(withoutDlcForUnowned(clips, true, ownsGame).map((c) => c.appid)).toEqual([1, 2, 4, 5]);
  });
  it("does nothing when off", () => {
    expect(withoutDlcForUnowned(clips, false, ownsGame)).toBe(clips);
  });
});
