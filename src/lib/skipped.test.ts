import { describe, expect, it } from "vitest";
import { MAX_SKIPPED, addSkipped, removeSkipped, withoutSkipped } from "./skipped";

const a = { appid: 1, name: "A" };
const b = { appid: 2, name: "B" };

describe("addSkipped / removeSkipped", () => {
  it("adds newest first and moves a repeat to the front", () => {
    expect(addSkipped([a], b)).toEqual([b, a]);
    expect(addSkipped([b, a], a)).toEqual([a, b]);
  });
  it("keeps at most MAX_SKIPPED, dropping the oldest", () => {
    const many = Array.from({ length: MAX_SKIPPED }, (_, i) => ({ appid: i + 10, name: `g${i}` }));
    const out = addSkipped(many, a);
    expect(out).toHaveLength(MAX_SKIPPED);
    expect(out[0]).toEqual(a);
    expect(out.some((g) => g.appid === MAX_SKIPPED + 9)).toBe(false);
  });
  it("removes by appid", () => {
    expect(removeSkipped([a, b], 1)).toEqual([b]);
    expect(removeSkipped([a], 99)).toEqual([a]);
  });
});

describe("withoutSkipped", () => {
  const clips = [{ appid: 1 }, { appid: 2 }, { appid: 3 }];
  it("drops skipped games, from a set or a list", () => {
    expect(withoutSkipped(clips, new Set([2]))).toEqual([{ appid: 1 }, { appid: 3 }]);
    expect(withoutSkipped(clips, [1, 3])).toEqual([{ appid: 2 }]);
  });
  it("returns the same list when nothing is skipped", () => {
    expect(withoutSkipped(clips, [])).toBe(clips);
  });
});
