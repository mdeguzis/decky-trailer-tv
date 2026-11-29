// Sends the "For you" backlog (owned games played under an hour) to the
// backend, which keeps it in memory for playlist builds this session.

import { logEvent, setBacklog } from "./backend";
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
