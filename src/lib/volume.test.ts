import { describe, expect, it } from "vitest";
import { clampVolume, stepVolume, volumePopupView } from "./volume";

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

describe("volumePopupView", () => {
  it("shows the trailer's volume with the film icon", () => {
    expect(volumePopupView({ volume: 40, muted: false, systemMode: false, systemLevel: null })).toEqual({
      system: false, level: 40, label: "40%", dimmed: false,
    });
  });
  it("says Muted and greys the bar when the trailer is muted", () => {
    expect(volumePopupView({ volume: 40, muted: true, systemMode: false, systemLevel: null })).toMatchObject({
      label: "Muted", dimmed: true,
    });
  });
  it("uses the speaker icon when the slider drives system volume", () => {
    expect(volumePopupView({ volume: 70, muted: false, systemMode: true, systemLevel: null }).system).toBe(true);
  });
  it("shows an outside system volume change (Deck buttons) over the trailer's own", () => {
    expect(volumePopupView({ volume: 40, muted: true, systemMode: false, systemLevel: 85 })).toEqual({
      system: true, level: 85, label: "85%", dimmed: false,
    });
  });
});
