import { describe, expect, it } from "vitest";
import { BACKLOG_MAX_MINUTES, CLIENT_SOURCES, SOURCE_OPTIONS, backlogFromApps, ownedGamesFromApps, playedGamesFromApps, readOwnedGames } from "./sources";

describe("backlogFromApps", () => {
  it("keeps owned games played under an hour", () => {
    expect(
      backlogFromApps([
        { appid: 10, app_type: 1, minutes_playtime_forever: 0 },
        { appid: 20, app_type: 1, minutes_playtime_forever: BACKLOG_MAX_MINUTES - 1 },
        { appid: 30, app_type: 1 }, // never played: no playtime field
      ]),
    ).toEqual([10, 20, 30]);
  });

  it("drops played games, non-games, shortcuts, junk and duplicates", () => {
    expect(
      backlogFromApps([
        { appid: 10, app_type: 1, minutes_playtime_forever: BACKLOG_MAX_MINUTES },
        { appid: 11, app_type: 4, minutes_playtime_forever: 0 }, // tool
        { appid: 0x80000001, app_type: 1, minutes_playtime_forever: 0 }, // non-Steam shortcut
        { app_type: 1 },
        { appid: -5, app_type: 1 },
        { appid: 12, app_type: 1, minutes_playtime_forever: 3 },
        { appid: 12, app_type: 1, minutes_playtime_forever: 3 },
      ]),
    ).toEqual([12]);
  });
});

describe("SOURCE_OPTIONS", () => {
  it("lists the new sources once each", () => {
    const ids = SOURCE_OPTIONS.map((o) => o.data);
    expect(ids).toContain("tags");
    expect(ids).toContain("foryou");
    expect(ids).toContain("wishlist");
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("ownedGamesFromApps", () => {
  it("keeps every owned game, whatever its playtime", () => {
    expect(
      ownedGamesFromApps([
        { appid: 10, app_type: 1, minutes_playtime_forever: 5000 },
        { appid: 11, app_type: 4 }, // tool
        { appid: 0x80000001, app_type: 1 }, // shortcut
        { appid: 12, app_type: 1 },
        { appid: 12, app_type: 1 },
        { app_type: 1 },
      ]),
    ).toEqual([10, 12]);
  });
});

describe("readOwnedGames", () => {
  it("reads collectionStore, either shape, and is empty outside Game Mode", () => {
    const g = globalThis as any;
    g.collectionStore = { allAppsCollection: { allApps: [{ appid: 5, app_type: 1 }] } };
    expect(readOwnedGames()).toEqual({ appids: [5], played: [], source: "collectionStore.allAppsCollection.allApps" });
    g.collectionStore = { allAppsCollection: { apps: new Map([[6, { appid: 6, app_type: 1 }]]) } };
    expect(readOwnedGames().appids).toEqual([6]);
    delete g.collectionStore;
    expect(readOwnedGames()).toEqual({ appids: [], played: [], source: "none" });
  });
});

describe("store page sources", () => {
  it("offers Most wishlisted, The Game Awards and Steam sales", () => {
    const ids = SOURCE_OPTIONS.map((o) => o.data);
    expect(ids).toEqual(expect.arrayContaining(["wishlisted", "gameawards", "sales"]));
    expect(CLIENT_SOURCES).not.toContain("sales");
  });
});

describe("DLC source", () => {
  it("is offered and needs client data", () => {
    expect(SOURCE_OPTIONS.map((o) => o.data)).toContain("dlc");
    expect(CLIENT_SOURCES).toContain("dlc");
  });
});

describe("playedGamesFromApps", () => {
  it("lists played games, most played first, and skips the unplayed", () => {
    expect(
      playedGamesFromApps([
        { appid: 1, app_type: 1, minutes_playtime_forever: 10 },
        { appid: 2, app_type: 1, minutes_playtime_forever: 500 },
        { appid: 3, app_type: 1, minutes_playtime_forever: 0 },
        { appid: 4, app_type: 1 },
        { appid: 5, app_type: 4, minutes_playtime_forever: 900 }, // tool
        { appid: 2, app_type: 1, minutes_playtime_forever: 500 },
        { appid: 0x80000002, app_type: 1, minutes_playtime_forever: 99 },
      ]),
    ).toEqual([2, 1]);
  });
});
