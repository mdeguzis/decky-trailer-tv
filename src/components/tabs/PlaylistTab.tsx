import { useEffect, useRef, useState } from "react";
import { DialogButton, DropdownItem, PanelSectionRow, ToggleField } from "@decky/ui";
import {
  getPlaylist,
  refreshPlaylist,
  getBuildStatus,
  getSettings,
  setSettings,
  logEvent,
} from "../../lib/backend";
import type { TrailerClip, TrailerSource } from "../../lib/types";
import { openStorePage } from "../../lib/steamStore";
import { TrailerListView } from "./TrailerListView";
import { SOURCE_OPTIONS } from "../../lib/sources";
import { sendClientData } from "../../lib/backlog";
import { CLIENT_SOURCES } from "../../lib/sources";
import { showTagPicker } from "../TagPickerModal";


export function PlaylistTab() {
  const [clips, setClips] = useState<TrailerClip[]>([]);
  const [building, setBuilding] = useState(false);
  const [buildTotal, setBuildTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<TrailerSource>("popular");
  const [tags, setTags] = useState<number[]>([]);
  const [preload, setPreload] = useState(true);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    void getSettings().then((s) => {
      setSource(s.source ?? "popular");
      setTags(s.tags ?? []);
      setPreload(s.preloadPlaylists ?? true);
    });
  }, []);

  // Poll continuously while the tab is mounted so the list updates live whether
  // the build was started here OR from the QAM "Refresh trailers" button. The
  // previous version only polled inside handleRefresh, so a build kicked off
  // elsewhere left the tab stuck on "Loading..." until you navigated away and
  // back.
  useEffect(() => {
    let cancelled = false;
    const tick = () =>
      void Promise.all([getPlaylist(false), getBuildStatus()]).then(([pl, status]) => {
        if (cancelled) return;
        setClips(pl);
        setBuilding(status.building);
        setBuildTotal(status.total);
        setLoading(false);
      });
    tick();
    pollRef.current = window.setInterval(tick, 2000);
    return () => {
      cancelled = true;
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, []);

  const handleRefresh = async () => {
    setBuilding(true);
    logEvent("INFO", "playlist tab: refresh clicked", {});
    await refreshPlaylist();
    // The mounted poll above reflects progress; no separate poll needed.
  };

  const handleSourceChange = async (next: TrailerSource) => {
    if (next === source) return;
    setSource(next);
    logEvent("INFO", "playlist tab: source changed", { source: next });
    if (CLIENT_SOURCES.includes(next)) await sendClientData("playlist tab source change");
    await setSettings({ source: next });
    await refreshPlaylist();
  };

  const handleTagsChange = async (next: number[]) => {
    setTags(next);
    logEvent("INFO", "playlist tab: tags changed", { tags: next });
    await setSettings({ tags: next });
    await refreshPlaylist();
  };

  return (
    <TrailerListView
      title={
        building
          ? `Loading trailers... (${clips.length}${buildTotal > 0 ? `/${buildTotal}` : ""})`
          : `${clips.length} ${clips.length === 1 ? "trailer" : "trailers"} loaded`
      }
      action={
        <DialogButton
          style={{ width: 110, minWidth: 110, flexShrink: 0, fontSize: 12 }}
          disabled={building}
          onClick={() => void handleRefresh()}
        >
          {building ? "Refreshing..." : "Refresh"}
        </DialogButton>
      }
      subheader={
        <PanelSectionRow>
          <DropdownItem
            label="Source"
            rgOptions={SOURCE_OPTIONS.map((o) => ({ data: o.data, label: o.label }))}
            selectedOption={source}
            onChange={(o) => void handleSourceChange(o.data as TrailerSource)}
            disabled={building}
          />
          {source === "tags" && (
            <DialogButton
              style={{ marginTop: 8 }}
              disabled={building}
              onClick={() => showTagPicker(tags, (t) => void handleTagsChange(t))}
            >
              Choose tags ({tags.length} picked)
            </DialogButton>
          )}
          <ToggleField
            label="Preload playlists"
            description="When the plugin starts, load a few trailers for every source so switching starts right away. Turn off to save data."
            checked={preload}
            onChange={(v) => {
              setPreload(v);
              logEvent("INFO", "playlist tab: preload toggled", { preloadPlaylists: v });
              void setSettings({ preloadPlaylists: v });
            }}
          />
        </PanelSectionRow>
      }
      loading={loading}
      emptyText="No trailers loaded yet. Press Refresh to build the playlist."
      items={clips.map((clip, i) => ({
        key: `${clip.appid}-${i}`,
        index: i + 1,
        thumbnail: clip.thumbnail,
        name: clip.name,
        trailing: (
          <DialogButton
            style={{ width: 120, minWidth: 120, flexShrink: 0, fontSize: 12 }}
            onClick={() => {
              openStorePage(clip.appid);
              logEvent("DEBUG", "playlist tab: open store page", { appid: clip.appid });
            }}
          >
            Store
          </DialogButton>
        ),
      }))}
    />
  );
}
