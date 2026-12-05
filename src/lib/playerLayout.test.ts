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

import {
  RATING_GAP,
  TITLE_BLOCK_MIN_BOTTOM,
  TITLE_LINE_BOTTOM,
  glyphPx,
  reviewFontSize,
  titleBlockBottom,
  titleFontSize,
  TEXT_SIZE_OPTIONS,
} from "./playerLayout";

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

describe("titleFontSize", () => {
  it("scales with the info text size, medium for anything unknown", () => {
    expect(titleFontSize("small")).toBeLessThan(titleFontSize("medium"));
    expect(titleFontSize("large")).toBeGreaterThan(titleFontSize("medium"));
    expect(titleFontSize("huge")).toBe(titleFontSize("medium"));
  });
});

describe("titleBlockBottom", () => {
  it("keeps the title line in place when there is no rating", () => {
    expect(titleBlockBottom(null)).toBe(TITLE_LINE_BOTTOM);
  });

  it("drops the block so the title line stays put while the rating fits under it", () => {
    for (const size of ["small", "medium", "large"]) {
      const px = reviewFontSize(size);
      const bottom = titleBlockBottom(px);
      expect(bottom).toBeGreaterThanOrEqual(TITLE_BLOCK_MIN_BOTTOM);
      expect(bottom + Math.round(px * 1.2) + RATING_GAP).toBe(TITLE_LINE_BOTTOM);
    }
  });

  it("pushes the block up instead of off screen for a big rating", () => {
    expect(titleBlockBottom(40)).toBe(TITLE_BLOCK_MIN_BOTTOM);
  });
});

describe("rating vs title size", () => {
  it("keeps the rating a little smaller than the title at every size", () => {
    for (const size of ["small", "medium", "large"]) {
      expect(titleFontSize(size) - reviewFontSize(size)).toBe(6);
    }
  });
});

describe("icon sizes beside text", () => {
  it("scales glyphs with the text and keeps them cap height", () => {
    expect(glyphPx(20)).toBe(14);
    expect(glyphPx(22)).toBe(16);
    expect(glyphPx(24)).toBeGreaterThan(glyphPx(20));
    expect(glyphPx(16)).toBeLessThan(glyphPx(20));
  });
});

describe("noteOffsets", () => {
  it("sits above the bar while it's up", () => {
    expect(noteOffsets(true)).toEqual({ bottom: ABOVE_BAR + 4, right: EDGE });
  });
  it("drops level with the title block when the bar is hidden", () => {
    expect(noteOffsets(false, 13)).toEqual({ bottom: 13, right: EDGE });
    expect(noteOffsets(false).bottom).toBe(TITLE_LINE_BOTTOM);
  });
});
