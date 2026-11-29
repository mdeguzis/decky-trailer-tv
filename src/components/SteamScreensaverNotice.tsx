// Plain-text warning when Steam's own screensaver is on for the power source
// in use. Shown in the QAM and on the Settings page only; there is no popup
// (it fired on startup before the power state was known, 2026-11-29).

import { useEffect, useState } from "react";
import { PanelSectionRow } from "@decky/ui";
import { otherSourceLabel, steamScreensaverState, stillOnLabel, type SteamScreensaverState } from "../lib/steamScreensaver";

export function SteamScreensaverNotice() {
  const [state, setState] = useState<SteamScreensaverState>(steamScreensaverState);

  // Re-read while visible so turning Steam's off clears it within a couple of seconds.
  useEffect(() => {
    const t = window.setInterval(() => setState(steamScreensaverState()), 2000);
    return () => window.clearInterval(t);
  }, []);

  if (!state.on) return null;
  const other = otherSourceLabel(state);
  return (
    <PanelSectionRow>
      <div style={{ fontSize: 12, lineHeight: 1.45, color: "#ffb74d", padding: "4px 0" }}>
        Steam's own screensaver is on {stillOnLabel(state)}, and Trailer TV isn't compatible with it.
        Turn it off in Settings &gt; Power: set "Start screensaver after" to Disabled under both "When On
        Battery and Idle" and "When Plugged In and Idle".
        {other && ` It is also on ${other}.`}
      </div>
    </PanelSectionRow>
  );
}
