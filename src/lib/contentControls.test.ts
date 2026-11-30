import { describe, expect, it } from "vitest";
import {
  ADULT_TAG_IDS,
  CONTENT_DEFAULTS,
  blockedFromSteam,
  contentStatus,
  effectiveDescriptors,
  pickerTags,
  toggleDescriptor,
} from "./contentControls";

describe("content controls", () => {
  it("family-friendly blocks every descriptor", () => {
    expect(effectiveDescriptors(true, [])).toEqual([1, 2, 3, 4, 5]);
    expect(effectiveDescriptors(false, [4, 1, 1])).toEqual([1, 4]);
  });

  it("toggles one descriptor at a time", () => {
    expect(toggleDescriptor([1, 3, 4], 2, true)).toEqual([1, 2, 3, 4]);
    expect(toggleDescriptor([1, 3, 4], 3, false)).toEqual([1, 4]);
  });

  it("hides adult tags from the picker unless already picked or allowed", () => {
    const tags = [{ tagid: 19 }, { tagid: 12095 }, { tagid: 6650 }, { tagid: 9130 }];
    expect(pickerTags(tags, true, []).map((t) => t.tagid)).toEqual([19]);
    expect(pickerTags(tags, true, [6650]).map((t) => t.tagid)).toEqual([19, 6650]);
    expect(pickerTags(tags, false, []).length).toBe(4);
    expect(ADULT_TAG_IDS.size).toBe(3);
  });
});

describe("blockedFromSteam", () => {
  it("copies Steam's excluded descriptors, dropping junk", () => {
    expect(blockedFromSteam([])).toEqual([]); // the Deck account: shows everything
    expect(blockedFromSteam([4, 1, 1, 9, "3"])).toEqual([1, 4]);
    expect(blockedFromSteam(undefined)).toBeNull();
  });
});

describe("contentStatus and defaults", () => {
  it("says where the boxes came from", () => {
    expect(contentStatus("steam", false)).toMatch(/Steam store preferences/);
    expect(contentStatus("user", false)).toMatch(/Your own choices/);
    expect(contentStatus("default", false)).toMatch(/only General Mature Content/);
    expect(contentStatus("steam", true)).toMatch(/Family-friendly/);
  });

  it("resets to Steam's defaults", () => {
    expect(CONTENT_DEFAULTS).toEqual({
      familyFriendly: false,
      blockedDescriptors: [1, 2, 3, 4],
      blockAdultTags: true,
      contentSource: "default",
    });
  });
});
