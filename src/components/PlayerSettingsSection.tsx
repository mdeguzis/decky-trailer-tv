// Player display options, on the Settings page (moved out of the QAM so the
// QAM stays short; it keeps a one-line hint pointing here).

import { useEffect, useState } from "react";
import { DropdownItem, Field, PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import { getSettings, setSettings } from "../lib/backend";
import type { Settings, TextSize } from "../lib/types";
import {
  TEXT_SIZE_OPTIONS,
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
        <Field
          label="Player controls"
          description="The D-pad or A brings the controls up and they hide again after a few seconds. The game title and review rating sit in the bottom corners while the controls are away. Left and right move along the bar, D-pad up and down change the volume, and clicking the right stick (R3) mutes or unmutes. B puts the controls away, and B again closes the screensaver."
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
          description="L1 plays the previous trailer and R1 the next, L2 and R2 jump back or forward 10 seconds, and X pauses or plays. X no longer exits, so use another button like B to close the screensaver."
          checked={settings.buttonShortcuts}
          onChange={(v) => void update({ buttonShortcuts: v })}
        />
      </PanelSectionRow>
      {settings.buttonShortcuts && (
        <PanelSectionRow>
          <ToggleField
            label="Show controls on skip"
            description="While the player controls are hidden, skipping with L1 or R1 also brings them up for a few seconds."
            checked={settings.showControlsOnSkip}
            onChange={(v) => void update({ showControlsOnSkip: v })}
          />
        </PanelSectionRow>
      )}
    </PanelSection>
  );
}
