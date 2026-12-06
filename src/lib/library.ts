// "Is this game in my library?" for the player's library button, and opening
// its library page. Checked on the Deck 2026-12-05: owned games are in
// collectionStore.allAppsCollection.apps and their appStore overview says
// BIsOwned(); a game you don't own (Baldur's Gate 3 there) has neither.

import { Navigation } from "@decky/ui";
import { logEvent } from "./backend";

/** true / false when Steam's library can be read, null when it can't (outside Game Mode). */
export function isInLibrary(appid: number): boolean | null {
  const g = globalThis as any;
  try {
    const apps = g.collectionStore?.allAppsCollection?.apps;
    if (apps && typeof apps.has === "function") return !!apps.has(appid);
  } catch {
    /* fall through to the overview */
  }
  try {
    const getOverview = g.appStore?.GetAppOverviewByAppID;
    if (typeof getOverview === "function") {
      const overview = getOverview.call(g.appStore, appid);
      if (!overview) return false;
      return typeof overview.BIsOwned === "function" ? !!overview.BIsOwned() : true;
    }
  } catch {
    /* unknown */
  }
  return null;
}

export const LIBRARY_ROUTE = (appid: number) => `/library/app/${appid}`;

export function openLibraryPage(appid: number): void {
  Navigation.Navigate(LIBRARY_ROUTE(appid));
  logEvent("INFO", "library page: opened", { appid, route: LIBRARY_ROUTE(appid) });
}

/**
 * Content controls > Skip games I already own: the clips left once owned games are
 * dropped, and how many went. A game whose ownership can't be read (null)
 * stays, so a library that hasn't loaded doesn't empty the playlist.
 */
export function withoutOwned<T extends { appid: number }>(
  clips: T[],
  enabled: boolean,
  owns: (appid: number) => boolean | null = isInLibrary,
): { kept: T[]; skipped: number } {
  if (!enabled) return { kept: clips, skipped: 0 };
  const kept = clips.filter((c) => owns(c.appid) !== true);
  return { kept, skipped: clips.length - kept.length };
}

/**
 * Ownership for a playlist that may hold DLC. Games come from Steam's library
 * (isInLibrary); DLC isn't in it, so DLC comes from the store's owned-apps
 * list, and is unknown (null, so it stays) when that couldn't be read. Owning
 * a game never counts as owning its DLC: an expansion for a game you own
 * still plays with "Skip games I already own" on (2026-12-06).
 */
export function ownershipFor(
  clips: { appid: number; dlc?: boolean }[],
  storeOwned: Set<number> | null,
  ownsGame: (appid: number) => boolean | null = isInLibrary,
): (appid: number) => boolean | null {
  const dlc = new Set(clips.filter((c) => c.dlc).map((c) => c.appid));
  return (appid) => (dlc.has(appid) ? (storeOwned ? storeOwned.has(appid) : null) : ownsGame(appid));
}

/**
 * Content > Only DLC for games I own: drop DLC whose base game (parent_appid)
 * you don't own. A DLC with no known base game, or a base game whose
 * ownership can't be read, stays.
 */
export function withoutDlcForUnowned<T extends { appid: number; dlc?: boolean; parent_appid?: number }>(
  clips: T[],
  enabled: boolean,
  ownsGame: (appid: number) => boolean | null = isInLibrary,
): T[] {
  if (!enabled) return clips;
  return clips.filter((c) => !c.dlc || c.parent_appid == null || ownsGame(c.parent_appid) !== false);
}
