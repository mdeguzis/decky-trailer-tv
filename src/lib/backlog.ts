// Sends client-side data the backend can't get on its own: the library backlog
// (owned games played under an hour) for For you, and the wishlist for For you
// and Wishlist. The backend keeps both in memory for this session's builds.

import { logEvent, setBacklog, setWishlist } from "./backend";
import { readBacklog } from "./sources";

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

/** Both, for For you / Wishlist and for the preload. */
export async function sendClientData(reason: string): Promise<void> {
  await Promise.all([sendBacklog(reason), sendWishlist(reason)]);
}
