// Trailer sources shown in the QAM and the Settings > Playlist tab, plus the
// "For you" backlog read from the user's Steam library.

import type { TrailerSource } from "./types";

export const SOURCE_OPTIONS: { data: TrailerSource; label: string }[] = [
  { data: "latest", label: "Latest" },
  { data: "popular", label: "Popular" },
  { data: "trending", label: "Trending" },
  { data: "random", label: "Random" },
  { data: "tags", label: "Tags" },
  { data: "foryou", label: "For you" },
  { data: "wishlist", label: "Wishlist" },
  { data: "dlc", label: "DLC" },
  { data: "wishlisted", label: "Most wishlisted" },
  { data: "gameawards", label: "The Game Awards" },
  { data: "sales", label: "Steam sales" },
];

/** Sources built from client data (library backlog, wishlist) the frontend sends. */
export const CLIENT_SOURCES: TrailerSource[] = ["foryou", "wishlist", "dlc"];

export const MAX_TAGS = 10;

// "Barely played": a game you own but have spent under an hour in.
export const BACKLOG_MAX_MINUTES = 60;
// Steam's app_type for a game (vs tools, demos, DLC, music).
const APP_TYPE_GAME = 1;
// Non-Steam shortcuts get synthetic ids at or above 2^31 and have no trailers.
const SHORTCUT_APPID_MIN = 0x80000000;

// Fields as Steam's collectionStore app overviews expose them (the same ones
// decky-proton-pulse's prefetch reads).
export interface LibraryApp {
  appid?: number;
  app_type?: number;
  minutes_playtime_forever?: number;
}

/** App ids of owned games played under BACKLOG_MAX_MINUTES. Pure, for tests. */
export function backlogFromApps(apps: Iterable<LibraryApp>): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const app of apps) {
    const id = app?.appid;
    if (typeof id !== "number" || id <= 0 || id >= SHORTCUT_APPID_MIN) continue;
    if (app.app_type !== APP_TYPE_GAME) continue;
    const minutes = typeof app.minutes_playtime_forever === "number" ? app.minutes_playtime_forever : 0;
    if (minutes >= BACKLOG_MAX_MINUTES || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Read the live library from collectionStore; [] outside Game Mode. */
export function readBacklog(): { appids: number[]; libraryCount: number; source: string } {
  const collection = (globalThis as any).collectionStore?.allAppsCollection;
  let apps: LibraryApp[] = [];
  let source = "none";
  if (collection && Array.isArray(collection.allApps)) {
    apps = collection.allApps;
    source = "collectionStore.allAppsCollection.allApps";
  } else if (collection?.apps && Symbol.iterator in Object(collection.apps)) {
    apps = Array.from(collection.apps.values ? collection.apps.values() : collection.apps);
    source = "collectionStore.allAppsCollection.apps";
  }
  return { appids: backlogFromApps(apps), libraryCount: apps.length, source };
}

/** Every owned game (no tools, demos or non-Steam shortcuts), for the DLC source. Pure, for tests. */
export function ownedGamesFromApps(apps: Iterable<LibraryApp>): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const app of apps) {
    const id = app?.appid;
    if (typeof id !== "number" || id <= 0 || id >= SHORTCUT_APPID_MIN) continue;
    if (app.app_type !== APP_TYPE_GAME || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Owned games from collectionStore; [] outside Game Mode. */
export function readOwnedGames(): { appids: number[]; played: number[]; source: string } {
  const collection = (globalThis as any).collectionStore?.allAppsCollection;
  let apps: LibraryApp[] | null = null;
  let source = "none";
  if (collection && Array.isArray(collection.allApps)) {
    apps = collection.allApps;
    source = "collectionStore.allAppsCollection.allApps";
  } else if (collection?.apps && Symbol.iterator in Object(collection.apps)) {
    apps = Array.from(collection.apps.values ? collection.apps.values() : collection.apps) as LibraryApp[];
    source = "collectionStore.allAppsCollection.apps";
  }
  if (!apps) return { appids: [], played: [], source };
  return { appids: ownedGamesFromApps(apps), played: playedGamesFromApps(apps), source };
}

/** Owned games you've played, most played first (for "DLC for games I've played first"). Pure, for tests. */
export function playedGamesFromApps(apps: Iterable<LibraryApp>): number[] {
  const rows: { id: number; minutes: number }[] = [];
  const seen = new Set<number>();
  for (const app of apps) {
    const id = app?.appid;
    const minutes = app?.minutes_playtime_forever;
    if (typeof id !== "number" || id <= 0 || id >= SHORTCUT_APPID_MIN || app.app_type !== APP_TYPE_GAME) continue;
    if (typeof minutes !== "number" || minutes <= 0 || seen.has(id)) continue;
    seen.add(id);
    rows.push({ id, minutes });
  }
  return rows.sort((a, b) => b.minutes - a.minutes).map((r) => r.id);
}
