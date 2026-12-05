// "Skipped games": games banned from the screensaver with the stop-sign
// button on the player bar. Saved in settings as skippedGames and listed on the
// Skipped Games tab, where they can be removed. Pure so it can be tested.

export interface SkippedGame {
  appid: number;
  name: string;
}

/** The most kept; the oldest drop off past this (mirrors lib/settings.py). */
export const MAX_SKIPPED = 1000;

/** Add a game (newest first); one already there moves to the front. */
export function addSkipped(list: SkippedGame[], game: SkippedGame): SkippedGame[] {
  return [game, ...list.filter((g) => g.appid !== game.appid)].slice(0, MAX_SKIPPED);
}

export function removeSkipped(list: SkippedGame[], appid: number): SkippedGame[] {
  return list.filter((g) => g.appid !== appid);
}

/** The clips that aren't for a skipped game. */
export function withoutSkipped<T extends { appid: number }>(clips: T[], skipped: Iterable<number>): T[] {
  const set = skipped instanceof Set ? (skipped as Set<number>) : new Set(skipped);
  return set.size ? clips.filter((c) => !set.has(c.appid)) : clips;
}
