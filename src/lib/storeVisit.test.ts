import { describe, expect, it } from "vitest";
import {
  EXIT_HOP_MS,
  STORE_VISIT_TTL_MS,
  beginStoreVisit,
  discardStoreVisit,
  hasStoreVisit,
  justExited,
  markExited,
  resumeIndex,
  takeStoreVisit,
} from "./storeVisit";

const visit = { appid: 1091500, hlsUrl: "https://x/b.m3u8", time: 42, at: 1_000_000 };

describe("takeStoreVisit", () => {
  it("returns the visit once", () => {
    beginStoreVisit(visit);
    expect(takeStoreVisit(1_000_500)).toEqual(visit);
    expect(takeStoreVisit(1_000_600)).toBeNull();
  });
  it("drops a visit older than the TTL", () => {
    beginStoreVisit(visit);
    expect(takeStoreVisit(visit.at + STORE_VISIT_TTL_MS + 1)).toBeNull();
  });
  it("is null when nothing was saved", () => {
    expect(takeStoreVisit(1)).toBeNull();
  });
});

describe("resumeIndex", () => {
  it("prefers the same video, then the same game", () => {
    const clips = [
      { appid: 1091500, hls_url: "https://x/a.m3u8" },
      { appid: 1091500, hls_url: "https://x/b.m3u8" },
      { appid: 220, hls_url: "https://x/c.m3u8" },
    ];
    expect(resumeIndex(clips, visit)).toBe(1);
    expect(resumeIndex(clips.slice(0, 1), visit)).toBe(0);
  });
  it("is -1 when the game left the playlist", () => {
    expect(resumeIndex([{ appid: 220 }], visit)).toBe(-1);
  });
});

describe("hasStoreVisit / discardStoreVisit", () => {
  it("sees an open trip without taking it, until it expires or is discarded", () => {
    beginStoreVisit(visit);
    expect(hasStoreVisit(visit.at + 1000)).toBe(true);
    expect(hasStoreVisit(visit.at + STORE_VISIT_TTL_MS + 1)).toBe(false);
    discardStoreVisit();
    expect(hasStoreVisit(visit.at + 1000)).toBe(false);
    expect(takeStoreVisit(visit.at + 1000)).toBeNull();
  });
});

describe("justExited", () => {
  it("is true only shortly after an exit", () => {
    markExited(5000);
    expect(justExited(5000 + EXIT_HOP_MS)).toBe(true);
    expect(justExited(5001 + EXIT_HOP_MS)).toBe(false);
    expect(justExited(4000)).toBe(false);
  });
});
