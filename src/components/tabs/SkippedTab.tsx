// Skipped Games: everything banned with the stop-sign button on the player
// bar. Remove puts a game back in the rotation (from the next playlist load).

import { useEffect, useState } from "react";
import { DialogButton } from "@decky/ui";
import { getSettings, logEvent, setSettings } from "../../lib/backend";
import { removeSkipped, skippedLabel, type SkippedGame } from "../../lib/skipped";
import { TrailerListView } from "./TrailerListView";

export function SkippedTab() {
  const [skipped, setSkipped] = useState<SkippedGame[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void getSettings()
      .then((s) => {
        setSkipped(s.skippedGames ?? []);
        logEvent("DEBUG", "skipped tab: loaded", { count: (s.skippedGames ?? []).length });
      })
      .catch((e) => logEvent("WARNING", "skipped tab: loading settings failed", { error: String(e) }))
      .finally(() => setLoading(false));
  }, []);

  const unskip = async (game: SkippedGame) => {
    const next = removeSkipped(skipped, game.appid, !!game.dlc);
    setSkipped(next);
    try {
      await setSettings({ skippedGames: next });
      logEvent("INFO", "skipped tab: back in rotation", { appid: game.appid, name: game.name, dlc: !!game.dlc });
    } catch (e) {
      setSkipped(skipped);
      logEvent("WARNING", "skipped tab: saving failed", { appid: game.appid, error: String(e) });
    }
  };

  return (
    <TrailerListView
      title="Games you skipped"
      loading={loading}
      emptyText="Nothing skipped. The stop-sign button on the player's control bar keeps a game from playing again."
      items={skipped.map((game, i) => ({
        key: `${game.appid}-${game.dlc ? "dlc" : "game"}`,
        index: i + 1,
        name: skippedLabel(game),
        trailing: (
          <DialogButton
            style={{ width: 120, minWidth: 120, flexShrink: 0, fontSize: 12 }}
            onClick={() => void unskip(game)}
          >
            Remove
          </DialogButton>
        ),
      }))}
    />
  );
}
