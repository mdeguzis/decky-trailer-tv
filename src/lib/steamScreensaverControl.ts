// Hands the screensaver back and forth between Trailer TV and Steam's own.
//
// Steam's screensaver (2026-10-13 client) runs off the same idle clock, so the
// two can't both be on (see steamScreensaver.ts). While Trailer TV is on it
// turns Steam's off and keeps the old timeouts in settings; switching Trailer
// TV off (QAM or Settings) puts them back, so Steam's screensaver runs again.
//
// Writing the setting, verified in Steam's UI code (chunk~5ad53110ba.js,
// Bazzite 2026-12-24): the Power page calls
//   J9(name, value) { msg = CMsgClientSettings.fromObject({[name]: value});
//                     SteamClient.Settings.SetSetting(base64(serialize(msg))) }
// one field per call. The fields are int32 seconds, 0 = Disabled:
//   system_idle_screensaver_battery_sec = 24008
//   system_idle_screensaver_ac_sec      = 24009

import type { SteamScreensaverState } from "./steamScreensaver";

export const SCREENSAVER_FIELDS = { battery: 24008, ac: 24009 } as const;
/** The choices Steam's "Start screensaver after" menu offers. */
export const STEAM_SCREENSAVER_CHOICES = [60, 300, 900, 1800, 3600] as const;

export interface Timeouts {
  ac: number;
  battery: number;
}

function varint(n: number, out: number[]): void {
  let v = Math.floor(n);
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
}

/** Base64 of a CMsgClientSettings holding one int32 field, as SetSetting takes it. */
export function encodeIntSetting(field: number, value: number): string {
  if (!Number.isInteger(value) || value < 0) throw new RangeError(`bad setting value ${value}`);
  const bytes: number[] = [];
  varint(field * 8, bytes); // wire type 0 (varint)
  varint(value, bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** Nearest choice in Steam's menu, so its Power page shows a real option. */
export function snapToSteamChoice(sec: number): number {
  return STEAM_SCREENSAVER_CHOICES.reduce((best, c) => (Math.abs(c - sec) < Math.abs(best - sec) ? c : best));
}

export type Handover =
  | { action: "none"; reason: string }
  | { action: "takeover"; backup: Timeouts }
  | { action: "restore"; write: Timeouts; from: "backup" | "trailer-tv-timeout" };

/**
 * What to do with Steam's screensaver for this Trailer TV state.
 *
 * - On, and Steam's is on: save its timeouts and turn it off.
 * - Off with saved timeouts: put them back.
 * - Just switched off, nothing saved and Steam's already off (it was turned
 *   off by hand before this existed): start it after Trailer TV's own wait,
 *   so a screensaver still runs. Only on that switch, so a Steam screensaver
 *   someone turned off on purpose stays off across restarts.
 */
export function planHandover(
  ss: SteamScreensaverState,
  enabled: boolean,
  backup: Timeouts | null | undefined,
  justDisabled: boolean,
  trailerTvSeconds: number,
): Handover {
  if (!ss.supported) return { action: "none", reason: "client has no Steam screensaver" };
  if (enabled) {
    if (ss.acSec > 0 || ss.batterySec > 0) return { action: "takeover", backup: { ac: ss.acSec, battery: ss.batterySec } };
    return { action: "none", reason: "Steam's screensaver already off" };
  }
  if (backup) return { action: "restore", write: backup, from: "backup" };
  if (justDisabled && ss.acSec === 0 && ss.batterySec === 0) {
    const sec = snapToSteamChoice(trailerTvSeconds);
    return { action: "restore", write: { ac: sec, battery: sec }, from: "trailer-tv-timeout" };
  }
  return { action: "none", reason: backup === undefined ? "settings not loaded" : "nothing saved to restore" };
}

/** Write both timeouts the way Steam's Power page does. Throws if the client lacks SetSetting. */
export async function setSteamScreensaverTimeouts(t: Timeouts): Promise<void> {
  const set = (globalThis as any).SteamClient?.Settings?.SetSetting;
  if (typeof set !== "function") throw new Error("SteamClient.Settings.SetSetting not available");
  await set.call((globalThis as any).SteamClient.Settings, encodeIntSetting(SCREENSAVER_FIELDS.ac, t.ac));
  await set.call((globalThis as any).SteamClient.Settings, encodeIntSetting(SCREENSAVER_FIELDS.battery, t.battery));
}
