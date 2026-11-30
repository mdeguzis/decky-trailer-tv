import { useEffect, useState } from "react";
import {
  Navigation,
  PanelSection,
  PanelSectionRow,
  ButtonItem,
  ToggleField,
  DropdownItem,
  SliderField,
} from "@decky/ui";
import { getSettings, setSettings, logEvent } from "../lib/backend";
import { isGameRunning } from "../lib/steamPower";
import type { Settings, TrailerSource } from "../lib/types";
import { setPendingSettingsTab } from "../lib/settingsNav";
import { SteamScreensaverNotice } from "./SteamScreensaverNotice";
import {
  CONTROLS_IDLE_OPTIONS,
  CONTROLS_POSITION_OPTIONS,
  type ControlsIdle,
  type ControlsPosition,
} from "../lib/playerLayout";
import { showTagPicker } from "./TagPickerModal";
import { RestartNeededRow } from "./RestartNeededRow";
import { SOURCE_OPTIONS } from "../lib/sources";
import { sendClientData } from "../lib/backlog";
import { CLIENT_SOURCES } from "../lib/sources";

const ROUTE = "/trailer-tv";
const SETTINGS_ROUTE = "/trailer-tv-settings";


export function QamPanel() {
  const [settings, setLocal] = useState<Settings | null>(null);

  useEffect(() => {
    void getSettings().then(setLocal);
  }, []);

  const update = async (partial: Partial<Settings>) => {
    const next = await setSettings(partial);
    setLocal(next);
    window.__TRAILER_TV_RELOAD__?.();
  };

  if (!settings) {
    return <PanelSection title="Trailer TV">Loading...</PanelSection>;
  }

  return (
    <PanelSection title="Trailer TV">
      <RestartNeededRow />
      <SteamScreensaverNotice />
      <PanelSectionRow>
        <ToggleField
          label="Enabled"
          description="Turn off to pause the screensaver (take a break)."
          checked={settings.enabled}
          onChange={(v) => void update({ enabled: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Trailers"
          rgOptions={SOURCE_OPTIONS.map((o) => ({ data: o.data, label: o.label }))}
          selectedOption={settings.source}
          onChange={(o) => {
            const next = o.data as TrailerSource;
            // Send the library backlog before the playlist rebuilds for "For you".
            if (CLIENT_SOURCES.includes(next)) void sendClientData("qam source change");
            void update({ source: next });
          }}
        />
      </PanelSectionRow>
      {settings.source === "tags" && (
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            description={
              settings.tags.length === 0
                ? "Pick at least one tag. Until then nothing plays."
                : "Plays games with any of the picked tags."
            }
            onClick={() => showTagPicker(settings.tags, (tags) => void update({ tags }))}
          >
            Choose tags ({settings.tags.length} picked)
          </ButtonItem>
        </PanelSectionRow>
      )}
      {settings.source === "foryou" && (
        <PanelSectionRow>
          <div style={{ fontSize: 12, opacity: 0.75 }}>
            Your Steam wishlist plus games you own and have played under an hour.
          </div>
        </PanelSectionRow>
      )}
      {settings.source === "wishlist" && (
        <PanelSectionRow>
          <div style={{ fontSize: 12, opacity: 0.75 }}>Trailers for the games on your Steam wishlist.</div>
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <ToggleField
          label="Play audio"
          checked={settings.audio}
          onChange={(v) => void update({ audio: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <SliderField
          label="Start after idle (min)"
          description={
            settings.customIdleSeconds === 0
              ? "0 = follow Steam's dim time. Otherwise 5 to 60 minutes."
              : `Starts after ${Math.round(settings.customIdleSeconds / 60)} min idle (overrides Steam).`
          }
          value={Math.round(settings.customIdleSeconds / 60)}
          min={0}
          max={60}
          step={1}
          showValue
          // 1-4 snap up to 5: the backend clamps the same way (5-60 min or 0).
          onChange={(v) => void update({ customIdleSeconds: v === 0 ? 0 : Math.max(v, 5) * 60 })}
        />
      </PanelSectionRow>
      {/* Manual trigger: launches the player so you can watch the loaded trailers.
          Routes through the global start hook so the game-running guard applies;
          only navigates directly if the hook isn't installed (and never over a
          running game). */}
      <PanelSectionRow>
        <ButtonItem
          layout="below"
          onClick={() => {
            const startHook = window.__TRAILER_TV_START__;
            if (startHook) {
              // start() logs its own outcome (activating / suppressed: game running).
              startHook();
              return;
            }
            // Fallback path only reached when the global hook isn't installed.
            if (isGameRunning()) {
              logEvent("INFO", "play now suppressed: game running", {
                source: "QamPanel.fallback",
              });
              return;
            }
            logEvent("INFO", "play now: navigating via fallback", { source: "QamPanel.fallback" });
            Navigation.Navigate(ROUTE);
          }}
        >
          Play now
        </ButtonItem>
      </PanelSectionRow>
      {/* Jumps straight to the Trailer Playlist tab in Settings. */}
      <PanelSectionRow>
        <ButtonItem
          layout="below"
          onClick={() => {
            setPendingSettingsTab("playlist");
            Navigation.Navigate(SETTINGS_ROUTE);
          }}
        >
          View playlist
        </ButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem
          layout="below"
          onClick={() => {
            setPendingSettingsTab("settings");
            Navigation.Navigate(SETTINGS_ROUTE);
          }}
        >
          Settings
        </ButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Player controls when idle"
          description="The D-pad or A brings the player's buttons up; after a few seconds they hide, fade, or stay. B closes the screensaver."
          rgOptions={CONTROLS_IDLE_OPTIONS}
          selectedOption={settings.controlsIdle ?? "hide"}
          onChange={(o) => void update({ controlsIdle: o.data as ControlsIdle })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Game title when idle"
          description="Comes back with the controls when you press the D-pad or A."
          rgOptions={CONTROLS_IDLE_OPTIONS}
          selectedOption={settings.titleIdle ?? "show"}
          onChange={(o) => void update({ titleIdle: o.data as ControlsIdle })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show store link"
          description="Store and wishlist buttons on the player for the game playing. The bookmark adds or removes it from your wishlist."
          checked={settings.showStoreLink}
          onChange={(v) => void update({ showStoreLink: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Controls position"
          rgOptions={CONTROLS_POSITION_OPTIONS}
          selectedOption={settings.controlsPosition ?? "bottom-right"}
          onChange={(o) => void update({ controlsPosition: o.data as ControlsPosition })}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
