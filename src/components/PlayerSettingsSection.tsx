// Player display options, on the Settings page (moved out of the QAM so the
// QAM stays short; it keeps a one-line hint pointing here).

import { useEffect, useState } from "react";
import { DropdownItem, PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import { getSettings, setSettings } from "../lib/backend";
import type { Settings, TextSize } from "../lib/types";
import {
  CONTROLS_IDLE_OPTIONS,
  CONTROLS_POSITION_OPTIONS,
  TEXT_SIZE_OPTIONS,
  type ControlsIdle,
  type ControlsPosition,
} from "../lib/playerLayout";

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
        <DropdownItem
          label="Player controls when idle"
          description="The D-pad or A brings the player's buttons up; after a few seconds they hide, fade, or stay. B puts them away, and B again closes the screensaver. D-pad up and down change the volume, and clicking the right stick (R3) mutes or unmutes."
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
          description="Store and wishlist buttons on the player for the game playing. The bookmark adds or removes it from your wishlist. For a game already in your library it becomes a library button that opens the game's library page."
          checked={settings.showStoreLink}
          onChange={(v) => void update({ showStoreLink: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show review rating"
          description="Steam's overall user review rating, like Very Positive (92%), above the game title."
          checked={settings.showReviewRating}
          onChange={(v) => void update({ showReviewRating: v })}
        />
      </PanelSectionRow>
      {settings.showReviewRating && (
        <PanelSectionRow>
          <DropdownItem
            label="Review rating when idle"
            description="Comes back with the controls when you press the D-pad or A."
            rgOptions={CONTROLS_IDLE_OPTIONS}
            selectedOption={settings.ratingIdle ?? "hide"}
            onChange={(o) => void update({ ratingIdle: o.data as ControlsIdle })}
          />
        </PanelSectionRow>
      )}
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
          description="L1 or L2 plays the previous trailer, R1 or R2 the next, and X pauses or plays. X no longer exits, so use another button like B to close the screensaver."
          checked={settings.buttonShortcuts}
          onChange={(v) => void update({ buttonShortcuts: v })}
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
