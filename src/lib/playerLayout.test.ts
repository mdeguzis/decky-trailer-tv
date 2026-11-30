import { describe, expect, it } from "vitest";
import {
  barOffsets,
  debugOverlayTop,
  isControlsPosition,
  noteOffsets,
  titleMaxChars,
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
  it("only shortens the title when the bar shares its bottom row", () => {
    expect(titleMaxChars("bottom-right", true)).toBeLessThan(titleMaxChars("top-right", true));
    expect(titleMaxChars("bottom-right", false)).toBe(titleMaxChars("top-left", true));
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
