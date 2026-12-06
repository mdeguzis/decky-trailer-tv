// Sends client-side data the backend can't get on its own: the library backlog
// (owned games played under an hour) for For you, and the wishlist for For you
// and Wishlist. The backend keeps both in memory for this session's builds.

import { getSettings, logEvent, setBacklog, setOwned, setSettings, setWishlist } from "./backend";
import { readSteamExcludedDescriptors } from "./contentControls";
import { readBacklog, readOwnedGames } from "./sources";
import { getStoreOwnedApps } from "./wishlist";

export async function sendBacklog(reason: string): Promise<void> {
  const { appids, libraryCount, source } = readBacklog();
  try {
    const stored = await setBacklog(appids);
    logEvent(libraryCount === 0 ? "WARNING" : "INFO", "backlog sent", {
      reason,
      backlog: stored,
      libraryCount,
      source,
      field: "minutes_playtime_forever",
    });
  } catch (e) {
    logEvent("WARNING", "backlog send failed", { reason, error: String(e), backlog: appids.length });
  }
}

/**
 * Read the wishlist from the logged-in store data and send it. This works for
 * a private wishlist (the public IWishlistService only sees public ones);
 * verified on the Deck 2026-11-29 (1,078 games). On failure nothing is sent
 * and the backend falls back to the public API.
 */
export async function sendWishlist(reason: string): Promise<void> {
  let appids: number[];
  try {
    const res = await fetch(`https://store.steampowered.com/dynamicstore/userdata/?t=${Date.now()}`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data?.rgWishlist)) throw new Error("no rgWishlist in the store data (logged out?)");
    appids = data.rgWishlist.filter((a: unknown): a is number => typeof a === "number" && a > 0);
  } catch (e) {
    logEvent("WARNING", "wishlist read failed; backend will try the public API", { reason, error: String(e) });
    return;
  }
  try {
    const stored = await setWishlist(appids);
    logEvent("INFO", "wishlist sent", { reason, wishlist: stored, source: "store dynamicstore/userdata" });
  } catch (e) {
    logEvent("WARNING", "wishlist send failed", { reason, error: String(e), wishlist: appids.length });
  }
}

/**
 * First run only: copy the content boxes from the user's Steam store
 * preferences (Mature Content). Until it succeeds the flag stays false and it
 * is retried on the next start; the defaults (Steam's own) apply meanwhile.
 */
export async function importSteamContentPrefs(reason: string): Promise<void> {
  const s = await getSettings();
  if (s.contentFromSteamDone) return;
  const blocked = await readSteamExcludedDescriptors();
  if (blocked == null) {
    logEvent("WARNING", "content controls: Steam preferences unreadable, keeping defaults", { reason });
    return;
  }
  await setSettings({ blockedDescriptors: blocked, contentFromSteamDone: true, contentSource: "steam" });
  logEvent("INFO", "content controls: copied from Steam on first run", { reason, blocked });
}

/**
 * For the DLC source: the owned games (Steam's library) and every owned
 * app (the store's rgOwnedApps, which includes DLC, so DLC you already have
 * is left out). Not sent when the store can't be read: without the owned
 * apps the playlist would fill with DLC you already have.
 */
export async function sendOwned(reason: string): Promise<void> {
  const { appids: libraryGames, played: libraryPlayed, source } = readOwnedGames();
  const apps = await getStoreOwnedApps();
  if (!apps) {
    logEvent("WARNING", "owned apps unreadable; the DLC source waits", { reason, games: libraryGames.length, source });
    return;
  }
  // Steam's library collection also lists games you don't own (755 there vs
  // about 147 owned on the Deck, 2026-12-06), so only those the store says
  // you own count; otherwise the DLC source showed DLC for games you don't have.
  const games = libraryGames.filter((g) => apps.has(g));
  // Most played first, for "DLC for games I've played first".
  const played = libraryPlayed.filter((g) => apps.has(g));
  try {
    const stored = await setOwned(games, [...apps], played);
    logEvent(games.length ? "INFO" : "WARNING", "owned games sent", {
      reason, games: stored, libraryGames: libraryGames.length, played: played.length, ownedApps: apps.size, source,
      appsSource: "store dynamicstore/userdata rgOwnedApps",
    });
  } catch (e) {
    logEvent("WARNING", "owned games send failed", { reason, error: String(e), games: games.length });
  }
}

/** Everything client-side the sources need, for them and for the preload. */
export async function sendClientData(reason: string): Promise<void> {
  await Promise.all([sendBacklog(reason), sendWishlist(reason), sendOwned(reason)]);
}
