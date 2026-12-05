import { describe, expect, it } from "vitest";
import { formatTime, progressFraction, seekTarget } from "./timecode";

describe("formatTime", () => {
  it("formats minutes and hours", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(75.9)).toBe("1:15");
    expect(formatTime(3725)).toBe("1:02:05");
  });
  it("treats bad input as zero", () => {
    expect(formatTime(Number.NaN)).toBe("0:00");
    expect(formatTime(-4)).toBe("0:00");
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});

describe("seekTarget", () => {
  it("jumps by the step and clamps at the start", () => {
    expect(seekTarget(30, 120, 10)).toBe(40);
    expect(seekTarget(4, 120, -10)).toBe(0);
  });
  it("stops just short of the end", () => {
    expect(seekTarget(115, 120, 10)).toBe(119.5);
  });
  it("only clamps at 0 when the duration is unknown", () => {
    expect(seekTarget(30, Number.NaN, 10)).toBe(40);
  });
});

describe("progressFraction", () => {
  it("is current over duration, clamped", () => {
    expect(progressFraction(30, 120)).toBe(0.25);
    expect(progressFraction(200, 120)).toBe(1);
    expect(progressFraction(30, 0)).toBe(0);
  });
});
