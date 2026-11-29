import { describe, expect, it, vi } from "vitest";

vi.mock("./steamPower", () => ({ isOnAC: () => true }));

import { formatTimeout, otherSourceLabel, readSteamScreensaver, stillOnLabel } from "./steamScreensaver";

describe("readSteamScreensaver", () => {
  it("is on when the client has the feature and the current source has a timeout", () => {
    const s = readSteamScreensaver(
      {
        screensaver_current_id: "steam-gameslideshow",
        system_idle_screensaver_ac_sec: 300,
        system_idle_screensaver_battery_sec: 0,
        screensaver_while_ingame: true,
      },
      true,
    );
    expect(s).toEqual({
      supported: true,
      on: true,
      onAC: true,
      activeSec: 300,
      currentId: "steam-gameslideshow",
      acSec: 300,
      batterySec: 0,
      whileInGame: true,
    });
  });

  it("is off when both timeouts are Disabled (0)", () => {
    const cs = {
      screensaver_current_id: "steam-gameslideshow",
      system_idle_screensaver_ac_sec: 0,
      system_idle_screensaver_battery_sec: 0,
    };
    expect(readSteamScreensaver(cs, true).on).toBe(false);
    expect(readSteamScreensaver(cs, false).on).toBe(false);
    expect(readSteamScreensaver(cs, false).supported).toBe(true);
  });

  it("is never on for a pre-screensaver client, whose same keys meant screen-off", () => {
    const s = readSteamScreensaver(
      { system_idle_screensaver_ac_sec: 300, system_idle_screensaver_battery_sec: 300 },
      true,
    );
    expect(s.supported).toBe(false);
    expect(s.on).toBe(false);
    expect(s.currentId).toBeNull();
  });

  it("handles a missing settingsStore and junk values", () => {
    expect(readSteamScreensaver(null, true).on).toBe(false);
    expect(readSteamScreensaver(undefined, false).supported).toBe(false);
    const s = readSteamScreensaver(
      {
        screensaver_current_id: "steam-gameslideshow",
        system_idle_screensaver_ac_sec: -1 as number,
        system_idle_screensaver_battery_sec: "300" as unknown as number,
      },
      true,
    );
    expect(s.on).toBe(false);
  });

  it("treats an empty current id as supported (the Deck reports \"\" for the default)", () => {
    const s = readSteamScreensaver({ screensaver_current_id: "", system_idle_screensaver_ac_sec: 300 }, true);
    expect(s.supported).toBe(true);
    expect(s.on).toBe(true);
  });
});

describe("current power source only", () => {
  // Live Deck 2026-11-29: on battery, battery Disabled, plugged in 5 min.
  // The first version flagged this as on because either source counted.
  const deck = {
    screensaver_current_id: "",
    system_idle_screensaver_ac_sec: 300,
    system_idle_screensaver_battery_sec: 0,
  };

  it("is off on battery when only the plugged-in timeout is set", () => {
    const s = readSteamScreensaver(deck, false);
    expect(s.on).toBe(false);
    expect(s.activeSec).toBe(0);
  });

  it("is on once plugged in, and names that source", () => {
    const s = readSteamScreensaver(deck, true);
    expect(s.on).toBe(true);
    expect(stillOnLabel(s)).toBe("plugged in (5 min)");
    expect(otherSourceLabel(s)).toBe("");
  });

  it("mentions the other source when it is also on", () => {
    const s = readSteamScreensaver({ ...deck, system_idle_screensaver_battery_sec: 900 }, false);
    expect(stillOnLabel(s)).toBe("on battery (15 min)");
    expect(otherSourceLabel(s)).toBe("plugged in (5 min)");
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
