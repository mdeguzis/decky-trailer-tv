import { describe, expect, it } from "vitest";
import { BACKLOG_MAX_MINUTES, SOURCE_OPTIONS, backlogFromApps } from "./sources";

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
