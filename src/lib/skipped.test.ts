import { describe, expect, it } from "vitest";
import {
  MAX_SKIPPED,
  addSkipped,
  isSkipped,
  removeSkipped,
  skipSets,
  skippedLabel,
  withoutSkipped,
} from "./skipped";

const a = { appid: 1, name: "A" };
const b = { appid: 2, name: "B" };
const aDlc = { appid: 1, name: "A", dlc: true };

describe("addSkipped / removeSkipped", () => {
  it("adds newest first and moves a repeat to the front", () => {
    expect(addSkipped([a], b)).toEqual([b, a]);
    expect(addSkipped([b, a], a)).toEqual([a, b]);
  });
  it("keeps a game and its DLC as separate entries", () => {
    expect(addSkipped([a], aDlc)).toEqual([aDlc, a]);
    expect(removeSkipped([aDlc, a], 1, true)).toEqual([a]);
    expect(removeSkipped([aDlc, a], 1)).toEqual([aDlc]);
  });
  it("keeps at most MAX_SKIPPED, dropping the oldest", () => {
    const many = Array.from({ length: MAX_SKIPPED }, (_, i) => ({ appid: i + 10, name: `g${i}` }));
    const out = addSkipped(many, a);
    expect(out).toHaveLength(MAX_SKIPPED);
    expect(out[0]).toEqual(a);
  });
  it("removes by appid", () => {
    expect(removeSkipped([a, b], 1)).toEqual([b]);
    expect(removeSkipped([a], 99)).toEqual([a]);
  });
});

describe("withoutSkipped", () => {
  const clips = [
    { appid: 1 },
    { appid: 2 },
    { appid: 3 },
    { appid: 11, dlc: true, parent_appid: 1 },
    { appid: 21, dlc: true, parent_appid: 2 },
    { appid: 31, dlc: true },
  ];
  it("drops skipped games", () => {
    expect(withoutSkipped(clips, skipSets([b])).map((c) => c.appid)).toEqual([1, 3, 11, 21, 31]);
  });
  it("drops all DLC for a base game whose DLC is skipped, but keeps the game", () => {
    expect(withoutSkipped(clips, skipSets([aDlc])).map((c) => c.appid)).toEqual([1, 2, 3, 21, 31]);
  });
  it("returns the same list when nothing is skipped", () => {
    expect(withoutSkipped(clips, skipSets([]))).toBe(clips);
  });
  it("isSkipped ignores DLC with no known base game", () => {
    expect(isSkipped({ appid: 31, dlc: true }, skipSets([aDlc]))).toBe(false);
  });
});

describe("skippedLabel", () => {
  it("says DLC for DLC entries", () => {
    expect(skippedLabel(a)).toBe("A");
    expect(skippedLabel(aDlc)).toBe("DLC for A");
  });
});
