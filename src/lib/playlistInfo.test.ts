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
      "Tags: Horror, Racing: 78 trailers from 99 games (done)",
      "trailer 5 of 78 | from Racing",
    ]);
  });

  it("flags an empty tag pick, a running build and a cached list", () => {
    const lines = playlistInfoLines(info({ tags: [], building: true, checked: 40 }), clip(), 0, 3);
    expect(lines[0]).toBe("Tags: no tags picked: 78 trailers from 99 games, checking 40/99...");
    expect(lines[1]).toBe("trailer 1 of 3");
  });

  it("shows For you counts and warns when no backlog arrived", () => {
    const fy = info({ source: "foryou", tags: [], foryou: { wishlist: 12, backlog: 0 }, backlog_sent: 0 });
    expect(playlistInfoLines(fy, clip("wishlist"), 0, 12)).toEqual([
      "For you (wishlist 12, backlog 0, no backlog sent): 78 trailers from 99 games (done)",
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
    expect(playlistInfoLines(wl, clip("wishlist"), 0, 78)[0]).toBe("Wishlist (1078 games): 78 trailers from 99 games (done)");
    expect(waitingText("wishlist", false, { building: true, count: 0, total: 0 })).toEqual({
      spinner: true, title: "Building your wishlist playlist...", detail: "Reading your wishlist",
    });
  });
});

import { formatAge, preloadLines } from "./playlistInfo";

describe("cache line", () => {
  it("shows the cached list age or a fresh fetch", () => {
    const cached = info({ cache: { list_from_cache: true, list_age_s: 7500, list_ttl_s: 21600, tags_cached: 429, preloaded_sources: 4 } });
    expect(playlistInfoLines(cached, clip(), 0, 1)[2]).toBe(
      "cache: game list 2h 5m old (refreshes after 6h 0m) | 429 tags cached",
    );
    const fresh = info({ cache: { list_from_cache: false, list_age_s: null, list_ttl_s: 21600, tags_cached: 0, preloaded_sources: 0 } });
    expect(playlistInfoLines(fresh, clip(), 0, 1)[2]).toMatch(/^cache: game list fetched fresh/);
  });

  it("formats ages", () => {
    expect(formatAge(30)).toBe("30s");
    expect(formatAge(2700)).toBe("45m");
  });
});

describe("preloadLines", () => {
  it("describes every state, most played first as given", () => {
    expect(
      preloadLines([
        { source: "wishlist", uses: 12, state: "ready", clips: 33, candidates: 1077 },
        { source: "foryou", uses: 0, state: "playing" },
        { source: "tags", uses: 0, state: "skipped", reason: "no tags picked" },
        { source: "latest", uses: 0, state: "failed", reason: "HTTP 503" },
        { source: "random", uses: 2, state: "loading" },
      ]),
    ).toEqual([
      "Wishlist: ready, 33 trailers from 1077 games (12 plays)",
      "For you: playing now",
      "Tags: skipped (no tags picked)",
      "Latest: failed (HTTP 503)",
      "Random: loading... (2 plays)",
    ]);
    expect(preloadLines(undefined)).toEqual(["preload: nothing yet"]);
  });
});

import { reviewText } from "./playlistInfo";

describe("reviewText", () => {
  it("shows the label with the percentage", () => {
    expect(reviewText({ label: "Very Positive", percent: 92 })).toBe("Very Positive (92%)");
  });
  it("shows just the label without a percentage", () => {
    expect(reviewText({ label: "Mixed", percent: null })).toBe("Mixed");
  });
});

import { UP_NEXT_MAX_CHARS, upNextText } from "./playlistInfo";

describe("upNextText", () => {
  it("names the next game", () => {
    expect(upNextText(["A", "B", "C"], 0)).toBe("Up next: B");
  });
  it("wraps from the last clip to the first", () => {
    expect(upNextText(["A", "B", "C"], 2)).toBe("Up next: A");
  });
  it("is null with fewer than two clips", () => {
    expect(upNextText(["A"], 0)).toBeNull();
    expect(upNextText([], 0)).toBeNull();
  });
  it("cuts long names", () => {
    const line = upNextText(["A", "x".repeat(80)], 0)!;
    expect(line.endsWith("...")).toBe(true);
    expect(line.length).toBeLessThanOrEqual("Up next: ".length + UP_NEXT_MAX_CHARS);
  });
});

describe("originLabel for store pages", () => {
  it("names the sale or event a game came from", () => {
    expect(originLabel("sale:BioShockFranchiseSale", null)).toBe("Steam sale: BioShockFranchiseSale");
    expect(originLabel("event:thegameawards2026", null)).toBe("Steam event: thegameawards2026");
    expect(originLabel("wishlisted", null)).toBe("most wishlisted");
  });
});

import { networkLine } from "./playlistInfo";

describe("failed build screen", () => {
  const failed = { building: false, count: 0, total: 0, error: "Could not resolve host: steamspy.com", retry_in_s: 12 };

  it("says it is retrying instead of giving up", () => {
    const w = waitingText("trending", false, { ...failed, network: { online: true, detail: "ok", checked_at: 1 } });
    expect(w).toEqual({
      spinner: true,
      title: "Couldn't load trailers yet.",
      detail: "Could not resolve host: steamspy.com. Trying again in 12s.",
    });
  });

  it("waits for the network when the check says offline", () => {
    const w = waitingText("trending", false, { ...failed, retry_in_s: 0, network: { online: false, detail: "dns", checked_at: 1 } });
    expect(w.title).toBe("Waiting for the network...");
    expect(w.detail).toMatch(/Trying again now\.\.\.$/);
  });

  it("names the network state", () => {
    expect(networkLine(null)).toEqual({ text: "Network: checking...", ok: null });
    expect(networkLine({ online: true, detail: "reached", checked_at: 1 })).toEqual({ text: "Network: connected to Steam", ok: true });
    expect(networkLine({ online: false, detail: "can't resolve store.steampowered.com", checked_at: 1 })).toEqual({
      text: "Network: offline, can't resolve store.steampowered.com",
      ok: false,
    });
  });
});
