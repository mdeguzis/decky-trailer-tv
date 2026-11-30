import { describe, expect, it } from "vitest";
import { originLabel, playlistInfoLines } from "./playlistInfo";
import type { PlaylistInfo } from "./backend";

const info = (over: Partial<PlaylistInfo> = {}): PlaylistInfo => ({
  source: "tags",
  built_for: "tags-699-1667",
  tags: [{ tagid: 1667, name: "Horror" }, { tagid: 699, name: "Racing" }],
  count: 78,
  candidates: 99,
  building: false,
  built_at: 0,
  from_cache: false,
  foryou: {},
  backlog_sent: 0,
  ...over,
});
const clip = (origin?: string) => ({ appid: 1, name: "G", hls_url: "u", thumbnail: null, origin });

describe("playlistInfoLines", () => {
  it("names the tags and which tag found this game", () => {
    expect(playlistInfoLines(info(), clip("tag:699"), 4, 78)).toEqual([
      "Tags: Horror, Racing | 78/99 loaded",
      "trailer 5 of 78 | from Racing",
    ]);
  });

  it("flags an empty tag pick, a running build and a cached list", () => {
    const lines = playlistInfoLines(info({ tags: [], building: true, from_cache: true }), clip(), 0, 3);
    expect(lines[0]).toBe("Tags: no tags picked | 78/99 loaded, still loading, cached list");
    expect(lines[1]).toBe("trailer 1 of 3");
  });

  it("shows For you counts and warns when no backlog arrived", () => {
    const fy = info({ source: "foryou", tags: [], foryou: { wishlist: 12, backlog: 0 }, backlog_sent: 0 });
    expect(playlistInfoLines(fy, clip("wishlist"), 0, 12)).toEqual([
      "For you (wishlist 12, backlog 0, no backlog sent) | 78/99 loaded",
      "trailer 1 of 12 | from wishlist",
    ]);
  });

  it("handles the plain sources and a missing info", () => {
    expect(playlistInfoLines(info({ source: "popular", tags: [] }), clip(), 0, 0)[1]).toBe("trailer 0 of 0");
    expect(playlistInfoLines(null, clip(), 0, 1)).toEqual(["Playlist info loading..."]);
  });
});

describe("originLabel", () => {
  it("falls back to the tag id when the name is unknown", () => {
    expect(originLabel("tag:5", info())).toBe("tag 5");
    expect(originLabel(undefined, info())).toBeNull();
  });
});

import { waitingText } from "./playlistInfo";

describe("waitingText", () => {
  it("spins while the first load or a build is running", () => {
    expect(waitingText("foryou", true, null)).toEqual({ spinner: true, title: "Loading trailers...", detail: null });
    expect(waitingText("foryou", false, { building: true, count: 0, total: 0 })).toEqual({
      spinner: true, title: "Building your For you playlist...", detail: "Reading your wishlist and library",
    });
    expect(waitingText("tags", false, { building: true, count: 100, total: 1628 }).detail).toBe(
      "100 of 1628 games checked so far",
    );
  });

  it("only says nothing is available once the build has finished empty", () => {
    const w = waitingText("tags", false, { building: false, count: 0, total: 0 });
    expect(w.spinner).toBe(false);
    expect(w.title).toBe("No trailers available right now.");
    expect(w.detail).toContain("Tags");
  });
});

describe("wishlist source labels", () => {
  it("names the wishlist and its size", () => {
    const wl = info({ source: "wishlist", tags: [], foryou: { wishlist: 1078, backlog: 0 } });
    expect(playlistInfoLines(wl, clip("wishlist"), 0, 78)[0]).toBe("Wishlist (1078 games) | 78/99 loaded");
    expect(waitingText("wishlist", false, { building: true, count: 0, total: 0 })).toEqual({
      spinner: true, title: "Building your wishlist playlist...", detail: "Reading your wishlist",
    });
  });
});
