// Detects Steam's own screensaver, added to the Steam client in the
// 2026-09-09 beta and the 2026-10-13 stable release (Big Art Mode update).
//
// Verified against Steam's steamui/ui.js (SteamDatabase/SteamTracking,
// 2026-11-28):
//   - screensaver_current_id (string, field 16004) only exists on clients that
//     ship the feature; the default is "steam-gameslideshow" (Game Slideshow).
//   - system_idle_screensaver_{ac,battery}_sec is the "Start screensaver
//     after" timeout under Settings > Power, per power source. 0 = Disabled;
//     the menu offers 60/300/900/1800/3600.
//   - screensaver_while_ingame (bool) = "Show screensavers when playing a game".
// On older clients the same timeout keys existed but turned the screen off;
// that is why steamPower.ts used to call this basis "screen-off".
//
// Both screensavers run off the same idle clock. Trailer TV fires first, then
// Steam's covers it a few seconds later because nothing resets Steam's idle
// timer while a trailer plays. So when Steam's is on, the user has to pick.

// Field names exactly as Steam's settingsStore exposes them.
export interface ScreensaverClientSettings {
  screensaver_current_id?: string;
  screensaver_while_ingame?: boolean;
  system_idle_screensaver_ac_sec?: number;
  system_idle_screensaver_battery_sec?: number;
}

export interface SteamScreensaverState {
  /** The client has Steam's screensaver feature (beta 2026-09-09 / stable 2026-10-13 or later). */
  supported: boolean;
  /** Steam's screensaver will start on AC, on battery, or both. */
  on: boolean;
  currentId: string | null;
  acSec: number;
  batterySec: number;
  whileInGame: boolean;
}

export const STEAM_SCREENSAVER_SINCE = {
  beta: "2026-09-09",
  stable: "2026-10-13",
} as const;

const seconds = (v: unknown): number => (typeof v === "number" && v > 0 ? v : 0);

/** Pure read of Steam's screensaver state from settingsStore.m_ClientSettings. */
export function readSteamScreensaver(
  cs: ScreensaverClientSettings | null | undefined,
): SteamScreensaverState {
  const supported = !!cs && typeof cs.screensaver_current_id === "string";
  const acSec = seconds(cs?.system_idle_screensaver_ac_sec);
  const batterySec = seconds(cs?.system_idle_screensaver_battery_sec);
  return {
    supported,
    on: supported && (acSec > 0 || batterySec > 0),
    currentId: supported ? (cs!.screensaver_current_id ?? null) : null,
    acSec,
    batterySec,
    whileInGame: !!cs?.screensaver_while_ingame,
  };
}

/** Live state from Steam's settingsStore (null-safe outside Game Mode). */
export function steamScreensaverState(): SteamScreensaverState {
  try {
    return readSteamScreensaver((window as any).settingsStore?.m_ClientSettings);
  } catch {
    return readSteamScreensaver(null);
  }
}

/** "1 min", "15 min", "1 hr" -- matches how Steam labels the timeout. */
export function formatTimeout(sec: number): string {
  if (sec <= 0) return "Disabled";
  if (sec % 3600 === 0) return `${sec / 3600} hr`;
  if (sec % 60 === 0) return `${sec / 60} min`;
  return `${sec} sec`;
}

/** Which power sources still start Steam's screensaver, e.g. "plugged in (5 min)". */
export function stillOnLabel(state: SteamScreensaverState): string {
  const parts: string[] = [];
  if (state.batterySec > 0) parts.push(`on battery (${formatTimeout(state.batterySec)})`);
  if (state.acSec > 0) parts.push(`plugged in (${formatTimeout(state.acSec)})`);
  return parts.join(" and ");
}
