import { describe, expect, it } from "vitest";
import {
  TITLE_MAX_CHARS,
  idleOpacity,
  barOffsets,
  debugOverlayTop,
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
  it("only narrows the title when the bar shares its bottom row", () => {
    expect(titleMaxWidth("bottom-right", true)).toBe("calc(100% - 340px)");
    expect(titleMaxWidth("top-right", true)).toBe("calc(100% - 80px)");
    expect(titleMaxWidth("bottom-right", false)).toBe("calc(100% - 80px)");
  });

  it("keeps the longest real title seen on the Deck whole (it wraps instead)", () => {
    const t = "Tiny Tina's Assault on Dragon Keep: A Wonderlands One-shot Adventure"; // 68 chars
    expect(truncateTitle(t, TITLE_MAX_CHARS)).toBe(t);
  });

  it("places the bar and keeps the note next to it", () => {
    expect(barOffsets("bottom-right")).toEqual({ bottom: 36, right: 40 });
    expect(barOffsets("top-left")).toEqual({ top: 56, left: 40 });
    expect(noteOffsets("top-right").top).toBeGreaterThan(barOffsets("top-right").top);
    expect(noteOffsets("bottom-right").bottom).toBeGreaterThan(barOffsets("bottom-right").bottom);
  });

  it("moves the debug overlay out of the way of a top-left bar", () => {
    expect(debugOverlayTop("top-left", true)).toBeGreaterThan(16);
    expect(debugOverlayTop("top-left", false)).toBe(16);
    expect(debugOverlayTop("top-right", true)).toBe(16);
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
