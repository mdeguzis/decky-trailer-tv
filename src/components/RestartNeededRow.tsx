// Shown when an update is on disk but the running Python backend is older
// (get_runtime_status). Without this, a new frontend on an old backend just
// looks like settings that won't stick.

import { useEffect, useState } from "react";
import { ButtonItem, PanelSectionRow } from "@decky/ui";
import { getRuntimeStatus, logEvent } from "../lib/backend";
import { triggerReload } from "../lib/updateReload";

export function RestartNeededRow() {
  const [needed, setNeeded] = useState(false);
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    void getRuntimeStatus()
      .then((s) => {
        setNeeded(s.restart_needed);
        if (s.restart_needed) logEvent("WARNING", "stale backend detected", { loaded: s.loaded, disk: s.disk });
      })
      .catch((e) => logEvent("WARNING", "get_runtime_status failed", { error: String(e) }));
  }, []);

  if (!needed) return null;
  return (
    <PanelSectionRow>
      <ButtonItem
        layout="below"
        disabled={restarting}
        description="An update is installed but not active yet, so new settings won't stick until the plugin restarts."
        onClick={() => {
          setRestarting(true);
          void triggerReload("decky-trailer-tv").then((o) => o === "failed" && setRestarting(false));
        }}
      >
        {restarting ? "Restarting..." : "Restart to finish update"}
      </ButtonItem>
    </PanelSectionRow>
  );
}
