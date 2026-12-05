// Player display options, on the Settings page (moved out of the QAM so the
// QAM stays short; it keeps a one-line hint pointing here).

import { useEffect, useState } from "react";
import { DropdownItem, Field, PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import { getSettings, setSettings } from "../lib/backend";
import type { Settings, TextSize } from "../lib/types";
import {
  TEXT_SIZE_OPTIONS,
} from "../lib/playerLayout";

// One button per line, so the control lists aren't a wall of text.
function ButtonLines({ intro, lines }: { intro: string; lines: [string, string][] }) {
  return (
    <div>
      <div style={{ marginBottom: 4 }}>{intro}</div>
      {lines.map(([button, action]) => (
        <div key={button}>
          <span style={{ fontWeight: 600, color: "#dcdedf" }}>{button}</span>: {action}
        </div>
      ))}
    </div>
  );
}

export function PlayerSettingsSection() {
  const [settings, setLocal] = useState<Settings | null>(null);

  useEffect(() => {
    void getSettings().then(setLocal);
  }, []);

  const update = async (partial: Partial<Settings>) => {
    setLocal(await setSettings(partial));
    window.__TRAILER_TV_RELOAD__?.();
  };

  if (!settings) return null;
  return (
    <PanelSection title="Player">
      <PanelSectionRow>
        <Field
          label="Player controls"
          description={
            <ButtonLines
              intro="The D-pad or A brings the controls up, and they hide again after a few seconds."
              lines={[
                ["D-pad left / right", "move along the bar"],
                ["D-pad up / down", "volume"],
                ["R3 (click right stick)", "mute or unmute"],
                ["B", "put the controls away, press again to close"],
              ]}
            />
          }
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Volume controls system volume"
          description="D-pad up and down on the player change Steam's system volume instead of the trailer's own volume. The slider then shows the system level, and the Deck's volume buttons move it too."
          checked={settings.systemVolume}
          onChange={(v) => void update({ systemVolume: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Mute navigation sounds"
          description="Turns off Steam's menu sounds while the screensaver plays, so moving around the player controls is quiet. They come back as soon as it closes."
          checked={settings.muteNavSounds}
          onChange={(v) => void update({ muteNavSounds: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show store link"
          description="Store and wishlist buttons on the player for the game playing. The bookmark adds or removes it from your wishlist. For a game already in your library it becomes a library button that opens the game's library page."
          checked={settings.showStoreLink}
          onChange={(v) => void update({ showStoreLink: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show library and wishlist icon"
          description="A small icon before the game title so you can tell at a glance whether you have it: three bars if it's in your library, a bookmark if it's on your wishlist. Other games show no icon."
          checked={settings.showOwnershipIcon}
          onChange={(v) => void update({ showOwnershipIcon: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show review rating"
          description="Steam's overall user review rating, like Very Positive (92%), in the bottom right corner while the player controls are away."
          checked={settings.showReviewRating}
          onChange={(v) => void update({ showReviewRating: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show up next"
          description="The next game's name, just above the player controls."
          checked={settings.showUpNext}
          onChange={(v) => void update({ showUpNext: v })}
        />
      </PanelSectionRow>
      {(settings.showReviewRating || settings.showUpNext) && (
        <PanelSectionRow>
          <DropdownItem
            label="Info text size"
            description="Size of the blue review rating and up next text."
            rgOptions={TEXT_SIZE_OPTIONS}
            selectedOption={settings.reviewRatingSize ?? "medium"}
            onChange={(o) => void update({ reviewRatingSize: o.data as TextSize })}
          />
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <ToggleField
          label="Button shortcuts"
          description={
            <ButtonLines
              intro="Each press brings the controls up for a moment."
              lines={[
                ["L1 / R1", "previous / next trailer"],
                ["L2 / R2", "back / forward 10 seconds"],
                ["X", "pause or play (use B to close instead)"],
              ]}
            />
          }
          checked={settings.buttonShortcuts}
          onChange={(v) => void update({ buttonShortcuts: v })}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
