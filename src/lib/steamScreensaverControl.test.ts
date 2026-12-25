import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./steamPower", () => ({ isOnAC: () => true }));
import { readSteamScreensaver } from "./steamScreensaver";
import {
  SCREENSAVER_FIELDS,
  encodeIntSetting,
  planHandover,
  setSteamScreensaverTimeouts,
  snapToSteamChoice,
} from "./steamScreensaverControl";

const ss = (ac: number, battery: number, supported = true) =>
  readSteamScreensaver(
    supported ? { screensaver_current_id: "steam-gameslideshow", system_idle_screensaver_ac_sec: ac, system_idle_screensaver_battery_sec: battery } : {},
    true,
  );

const bytes = (b64: string) => [...atob(b64)].map((c) => c.charCodeAt(0));

describe("encodeIntSetting", () => {
  it("writes one varint field the way Steam's CMsgClientSettings does", () => {
    // field 24009, wire type 0: tag 192072 = c8 dc 0b; 300 = ac 02
    expect(bytes(encodeIntSetting(SCREENSAVER_FIELDS.ac, 300))).toEqual([0xc8, 0xdc, 0x0b, 0xac, 0x02]);
    // field 24008: tag 192064 = c0 dc 0b; 0 still written so Disabled sticks
    expect(bytes(encodeIntSetting(SCREENSAVER_FIELDS.battery, 0))).toEqual([0xc0, 0xdc, 0x0b, 0x00]);
  });

  it("refuses negative or fractional values", () => {
    expect(() => encodeIntSetting(1, -1)).toThrow(RangeError);
    expect(() => encodeIntSetting(1, 1.5)).toThrow(RangeError);
  });
});

describe("snapToSteamChoice", () => {
  it("picks the nearest menu option", () => {
    expect(snapToSteamChoice(120)).toBe(60);
    expect(snapToSteamChoice(200)).toBe(300);
    expect(snapToSteamChoice(100000)).toBe(3600);
  });
});

describe("planHandover", () => {
  it("does nothing on clients without Steam's screensaver", () => {
    expect(planHandover(ss(300, 60, false), true, null, false, 120).action).toBe("none");
  });

  it("turns Steam's off and saves it while Trailer TV is on", () => {
    expect(planHandover(ss(300, 60), true, null, false, 120)).toEqual({ action: "takeover", backup: { ac: 300, battery: 60 } });
    expect(planHandover(ss(0, 0), true, { ac: 300, battery: 60 }, false, 120).action).toBe("none");
  });

  it("puts the saved timeouts back when Trailer TV is off", () => {
    expect(planHandover(ss(0, 0), false, { ac: 300, battery: 60 }, false, 120)).toEqual({
      action: "restore", write: { ac: 300, battery: 60 }, from: "backup",
    });
  });

  it("with nothing saved, starts Steam's after Trailer TV's wait, but only on the switch", () => {
    expect(planHandover(ss(0, 0), false, null, true, 290)).toEqual({
      action: "restore", write: { ac: 300, battery: 300 }, from: "trailer-tv-timeout",
    });
    expect(planHandover(ss(0, 0), false, null, false, 290).action).toBe("none");
    expect(planHandover(ss(900, 0), false, null, true, 290).action).toBe("none");
  });
});

describe("setSteamScreensaverTimeouts", () => {
  afterEach(() => {
    delete (globalThis as any).SteamClient;
  });

  it("sends one SetSetting per field", async () => {
    const SetSetting = vi.fn().mockResolvedValue(undefined);
    (globalThis as any).SteamClient = { Settings: { SetSetting } };
    await setSteamScreensaverTimeouts({ ac: 300, battery: 0 });
    expect(SetSetting.mock.calls.map((c) => c[0])).toEqual([
      encodeIntSetting(SCREENSAVER_FIELDS.ac, 300),
      encodeIntSetting(SCREENSAVER_FIELDS.battery, 0),
    ]);
  });

  it("throws when the client can't set settings", async () => {
    (globalThis as any).SteamClient = {};
    await expect(setSteamScreensaverTimeouts({ ac: 0, battery: 0 })).rejects.toThrow(/SetSetting/);
  });
});
