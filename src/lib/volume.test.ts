import { describe, expect, it } from "vitest";
import { clampVolume, stepVolume } from "./volume";

describe("clampVolume", () => {
  it("keeps 0-100 and rounds", () => {
    expect(clampVolume(0)).toBe(0);
    expect(clampVolume(54.6)).toBe(55);
    expect(clampVolume(140)).toBe(100);
    expect(clampVolume(-4)).toBe(0);
  });
  it("falls back to full volume for junk", () => {
    expect(clampVolume(undefined)).toBe(100);
    expect(clampVolume(NaN)).toBe(100);
    expect(clampVolume("50")).toBe(100);
  });
});

describe("stepVolume", () => {
  it("moves one step and stops at the ends", () => {
    expect(stepVolume(50, "up")).toBe(60);
    expect(stepVolume(50, "down")).toBe(40);
    expect(stepVolume(100, "up")).toBe(100);
    expect(stepVolume(0, "down")).toBe(0);
  });
  it("snaps an off-grid value to the next step", () => {
    expect(stepVolume(55, "up")).toBe(60);
    expect(stepVolume(55, "down")).toBe(50);
  });
});
