import { describe, expect, it } from "vitest";
import { formatTimeout, readSteamScreensaver, stillOnLabel } from "./steamScreensaver";

describe("readSteamScreensaver", () => {
  it("is on when the client has the feature and a timeout is set", () => {
    const s = readSteamScreensaver({
      screensaver_current_id: "steam-gameslideshow",
      system_idle_screensaver_ac_sec: 300,
      system_idle_screensaver_battery_sec: 0,
      screensaver_while_ingame: true,
    });
    expect(s).toEqual({
      supported: true,
      on: true,
      currentId: "steam-gameslideshow",
      acSec: 300,
      batterySec: 0,
      whileInGame: true,
    });
  });

  it("is on when only the battery timeout is set", () => {
    const s = readSteamScreensaver({
      screensaver_current_id: "steam-bouncinglogo",
      system_idle_screensaver_ac_sec: 0,
      system_idle_screensaver_battery_sec: 60,
    });
    expect(s.on).toBe(true);
    expect(s.batterySec).toBe(60);
  });

  it("is off when both timeouts are Disabled (0)", () => {
    const s = readSteamScreensaver({
      screensaver_current_id: "steam-gameslideshow",
      system_idle_screensaver_ac_sec: 0,
      system_idle_screensaver_battery_sec: 0,
    });
    expect(s.supported).toBe(true);
    expect(s.on).toBe(false);
  });

  it("is never on for a pre-screensaver client, whose same keys meant screen-off", () => {
    const s = readSteamScreensaver({
      system_idle_screensaver_ac_sec: 300,
      system_idle_screensaver_battery_sec: 300,
    });
    expect(s.supported).toBe(false);
    expect(s.on).toBe(false);
    expect(s.currentId).toBeNull();
  });

  it("handles a missing settingsStore and junk values", () => {
    expect(readSteamScreensaver(null).on).toBe(false);
    expect(readSteamScreensaver(undefined).supported).toBe(false);
    const s = readSteamScreensaver({
      screensaver_current_id: "steam-gameslideshow",
      system_idle_screensaver_ac_sec: -1 as number,
      system_idle_screensaver_battery_sec: "300" as unknown as number,
    });
    expect(s.on).toBe(false);
  });
});

describe("formatTimeout", () => {
  it("labels values the way Steam's menu does", () => {
    expect(formatTimeout(0)).toBe("Disabled");
    expect(formatTimeout(60)).toBe("1 min");
    expect(formatTimeout(900)).toBe("15 min");
    expect(formatTimeout(3600)).toBe("1 hr");
    expect(formatTimeout(45)).toBe("45 sec");
  });
});

describe("stillOnLabel", () => {
  const base = { supported: true, on: true, currentId: "", whileInGame: true };
  it("names only the power sources that are still on", () => {
    // Live Deck 2026-11-29: battery turned off, plugged in left at 5 min.
    expect(stillOnLabel({ ...base, acSec: 300, batterySec: 0 })).toBe("plugged in (5 min)");
    expect(stillOnLabel({ ...base, acSec: 0, batterySec: 900 })).toBe("on battery (15 min)");
    expect(stillOnLabel({ ...base, acSec: 60, batterySec: 3600 })).toBe("on battery (1 hr) and plugged in (1 min)");
  });
  it("treats an empty current id as supported (the Deck reports \"\" for the default)", () => {
    const s = readSteamScreensaver({ screensaver_current_id: "", system_idle_screensaver_ac_sec: 300 });
    expect(s.supported).toBe(true);
    expect(s.on).toBe(true);
  });
});
