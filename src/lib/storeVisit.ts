// The store button opens the store page on top of the screensaver instead of
// closing it, so B from the store comes back to the trailer that was playing.
// Steam's router unmounts the player route under the store page (checked on
// the Deck 2026-12-04: the video element is gone while /routes/steamweb is up,
// and B mounted a fresh player on a different random trailer). So the player
// saves where it was here, in module state that outlives the route, and picks
// it up when it mounts again.

export interface StoreVisit {
  appid: number;
  hlsUrl: string;
  time: number; // seconds into the trailer
  at: number; // Date.now() when the store opened
}

/** Past this, coming back is a new screensaver session, not a return from the store. */
export const STORE_VISIT_TTL_MS = 30 * 60 * 1000;

let visit: StoreVisit | null = null;

export function beginStoreVisit(v: StoreVisit): void {
  visit = v;
}

/** The pending visit, once (it is cleared), or null if there is none or it is too old. */
export function takeStoreVisit(now = Date.now()): StoreVisit | null {
  const v = visit;
  visit = null;
  if (!v || now - v.at > STORE_VISIT_TTL_MS || now < v.at) return null;
  return v;
}

/** Index of the visited trailer in the playlist: same video first, then same game; -1 if gone. */
export function resumeIndex(clips: { appid: number; hls_url?: string }[], v: StoreVisit): number {
  const exact = clips.findIndex((c) => c.appid === v.appid && c.hls_url === v.hlsUrl);
  if (exact >= 0) return exact;
  return clips.findIndex((c) => c.appid === v.appid);
}

/** Is a store / library trip from the player still open (not taken, not expired)? */
export function hasStoreVisit(now = Date.now()): boolean {
  return !!visit && now >= visit.at && now - visit.at <= STORE_VISIT_TTL_MS;
}

/** A fresh screensaver start: forget any trip that never came back through B. */
export function discardStoreVisit(): void {
  visit = null;
}

// Leaving the screensaver navigates Back once. If Steam's history had another
// Trailer TV page under it (the screensaver started again on top of a page it
// opened, say), Back lands on that one and a new player mounts: the "it went
// to a previous video and didn't close" bug (Deck log 2026-12-05 12:25:43,
// "exited by input" then "TrailerPlayer mounted" with no "activating"). A
// player that mounts this soon after an exit goes Back again instead of playing.
export const EXIT_HOP_MS = 2000;
let exitedAt: number | null = null;

export function markExited(now = Date.now()): void {
  exitedAt = now;
}

export function justExited(now = Date.now()): boolean {
  return exitedAt !== null && now >= exitedAt && now - exitedAt <= EXIT_HOP_MS;
}
