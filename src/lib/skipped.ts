// "Skipped games": games banned from the screensaver with the stop-sign
// button on the player bar. Saved in settings as skippedGames and listed on the
// Skipped Games tab, where they can be removed. Pure so it can be tested.
//
// An entry with dlc: true is a base game whose DLC is skipped: the stop sign on
// a DLC trailer stops all DLC for that game, while the game's own trailers
// still play (2026-12-06).

export interface SkippedGame {
  appid: number;
  name: string;
  /** true: skip DLC for this (base) game, not the game itself. */
  dlc?: boolean;
}

/** The most kept; the oldest drop off past this (mirrors lib/settings.py). */
export const MAX_SKIPPED = 1000;

const sameEntry = (a: SkippedGame, appid: number, dlc: boolean | undefined) => a.appid === appid && !!a.dlc === !!dlc;

/** Add an entry (newest first); the same one already there moves to the front. */
export function addSkipped(list: SkippedGame[], game: SkippedGame): SkippedGame[] {
  return [game, ...list.filter((g) => !sameEntry(g, game.appid, game.dlc))].slice(0, MAX_SKIPPED);
}

export function removeSkipped(list: SkippedGame[], appid: number, dlc = false): SkippedGame[] {
  return list.filter((g) => !sameEntry(g, appid, dlc));
}

/** What the playlist leaves out: skipped games, and base games whose DLC is skipped. */
export interface SkipSets {
  games: Set<number>;
  dlcParents: Set<number>;
}

export function skipSets(list: SkippedGame[]): SkipSets {
  const games = new Set<number>();
  const dlcParents = new Set<number>();
  for (const g of list) (g.dlc ? dlcParents : games).add(g.appid);
  return { games, dlcParents };
}

export function isSkipped(clip: { appid: number; dlc?: boolean; parent_appid?: number }, sets: SkipSets): boolean {
  if (sets.games.has(clip.appid)) return true;
  return !!clip.dlc && clip.parent_appid != null && sets.dlcParents.has(clip.parent_appid);
}

/** The clips that aren't skipped. */
export function withoutSkipped<T extends { appid: number; dlc?: boolean; parent_appid?: number }>(
  clips: T[],
  sets: SkipSets,
): T[] {
  return sets.games.size || sets.dlcParents.size ? clips.filter((c) => !isSkipped(c, sets)) : clips;
}

/** The Skipped Games tab's label for an entry. */
export function skippedLabel(g: SkippedGame): string {
  return g.dlc ? `DLC for ${g.name}` : g.name;
}
