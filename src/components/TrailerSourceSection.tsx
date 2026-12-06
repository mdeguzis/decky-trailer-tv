// Content tab > Trailers: where trailers come from (moved off the Trailer
// Playlist tab, 2026-12-05, so that tab starts with its search box).

import { useEffect, useState } from "react";
import { DialogButton, DropdownItem, PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import { getSettings, logEvent, refreshPlaylist, setSettings } from "../lib/backend";
import type { TrailerSource } from "../lib/types";
import { CLIENT_SOURCES, SOURCE_OPTIONS } from "../lib/sources";
import { sendClientData } from "../lib/backlog";
import { showTagPicker } from "./TagPickerModal";

export function TrailerSourceSection() {
  const [source, setSource] = useState<TrailerSource>("popular");
  const [tags, setTags] = useState<number[]>([]);
  const [preload, setPreload] = useState(true);

  useEffect(() => {
    void getSettings().then((s) => {
      setSource(s.source ?? "popular");
      setTags(s.tags ?? []);
      setPreload(s.preloadPlaylists ?? true);
    });
  }, []);

  const changeSource = async (next: TrailerSource) => {
    if (next === source) return;
    setSource(next);
    logEvent("INFO", "content tab: source changed", { source: next });
    if (CLIENT_SOURCES.includes(next)) await sendClientData("content tab source change");
    await setSettings({ source: next });
    await refreshPlaylist();
  };

  const changeTags = async (next: number[]) => {
    setTags(next);
    logEvent("INFO", "content tab: tags changed", { tags: next });
    await setSettings({ tags: next });
    await refreshPlaylist();
  };

  return (
    <PanelSection title="Trailers">
      <PanelSectionRow>
        <DropdownItem
          label="Source"
          rgOptions={SOURCE_OPTIONS.map((o) => ({ data: o.data, label: o.label }))}
          selectedOption={source}
          onChange={(o) => void changeSource(o.data as TrailerSource)}
        />
      </PanelSectionRow>
      {source === "tags" && (
        <PanelSectionRow>
          <DialogButton onClick={() => showTagPicker(tags, (t) => void changeTags(t))}>
            Choose tags ({tags.length} picked)
          </DialogButton>
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <ToggleField
          label="Preload playlists"
          description="When the plugin starts, load a few trailers for every source so switching starts right away. Turn off to save data."
          checked={preload}
          onChange={(v) => {
            setPreload(v);
            logEvent("INFO", "content tab: preload toggled", { preloadPlaylists: v });
            void setSettings({ preloadPlaylists: v });
          }}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
