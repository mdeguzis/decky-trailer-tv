import { describe, expect, it } from "vitest";
import {
  TITLE_MAX_CHARS,
  idleOpacity,
  ABOVE_BAR,
  BAR_PADDING_PX,
  BAR_SIDE_PX,
  EDGE,
  BOTTOM_BAR_HEIGHT,
  BOTTOM_BAR_OFFSET,
  isControlsPosition,
  noteOffsets,
  titleMaxWidth,
  truncateTitle,
} from "./playerLayout";

describe("truncateTitle", () => {
  it("leaves short titles alone", () => {
    expect(truncateTitle("Hades", 34)).toBe("Hades");
    expect(truncateTitle("  Hades  ", 34)).toBe("Hades");
  });

  it("cuts long titles to the limit with a plain ... suffix", () => {
    const t = truncateTitle("PARKSIDE: DECAYED SOUL MANIPULATION", 20);
    expect(t).toBe("PARKSIDE: DECAYED...");
    expect(t.length).toBeLessThanOrEqual(20);
  });

  it("drops trailing spaces and punctuation before the suffix", () => {
    expect(truncateTitle("Serious Sam Classics: Revolution", 24)).toBe("Serious Sam Classics...");
  });
});

describe("layout", () => {
  it("stops the title before the Store / wishlist buttons", () => {
    // A review rating on the Deck measured about 110px.
    expect(titleMaxWidth(110)).toBe("calc(100% - 204px)");
  });

  it("uses the full width when there are no buttons beside the title", () => {
    expect(titleMaxWidth(0)).toBe("calc(100% - 70px)");
    expect(titleMaxWidth(Number.NaN)).toBe("calc(100% - 70px)");
  });

  it("keeps the longest real title seen on the Deck whole (it wraps instead)", () => {
    const t = "Tiny Tina's Assault on Dragon Keep: A Wonderlands One-shot Adventure"; // 68 chars
    expect(truncateTitle(t, TITLE_MAX_CHARS)).toBe(t);
  });

  it("stacks the row above the bar and the note above that", () => {
    expect(ABOVE_BAR).toBeGreaterThan(BOTTOM_BAR_OFFSET + BOTTOM_BAR_HEIGHT);
    expect(noteOffsets().bottom).toBeGreaterThan(ABOVE_BAR);
    expect(noteOffsets().right).toBe(EDGE);
    // Lines up with the bottom bar's first and last buttons.
    expect(EDGE).toBe(BAR_SIDE_PX + 1 + BAR_PADDING_PX);
  });

  it("validates stored positions", () => {
    expect(isControlsPosition("top-right")).toBe(true);
    expect(isControlsPosition("middle")).toBe(false);
  });
});

describe("idleOpacity", () => {
  it("hides, fades or keeps the bar", () => {
    expect(idleOpacity("hide")).toBe(0);
    expect(idleOpacity("fade")).toBeGreaterThan(0);
    expect(idleOpacity("fade")).toBeLessThan(1);
    expect(idleOpacity("show")).toBe(1);
  });
});

import { reviewFontSize, TEXT_SIZE_OPTIONS } from "./playerLayout";

describe("reviewFontSize", () => {
  it("is small < medium < large, with medium as the fallback", () => {
    expect(reviewFontSize("small")).toBeLessThan(reviewFontSize("medium"));
    expect(reviewFontSize("medium")).toBeLessThan(reviewFontSize("large"));
    expect(reviewFontSize(undefined)).toBe(reviewFontSize("medium"));
    expect(reviewFontSize("huge")).toBe(reviewFontSize("medium"));
  });
  it("offers all three sizes", () => {
    expect(TEXT_SIZE_OPTIONS.map((o) => o.data)).toEqual(["small", "medium", "large"]);
  });
});
