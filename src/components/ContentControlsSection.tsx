// Settings > Content. Family-friendly on top (it unticks and locks
// everything below); then, like Steam's own Mature Content preferences, one
// "show" box per content descriptor, defaulting to Steam's (only General Mature
// Content), and copied from the user's Steam store preferences on first run.
// The adult user tags box stays a "skip" setting. Any change rebuilds the
// playlist in the backend.

import { useEffect, useState } from "react";
import { ButtonItem, PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import { getSettings, logEvent, setSettings } from "../lib/backend";
import type { Settings } from "../lib/types";
import {
  ADULT_TAGS,
  CONTENT_DEFAULTS,
  contentStatus,
  DEFAULT_BLOCKED_DESCRIPTORS,
  DESCRIPTORS,
  effectiveDescriptors,
  readSteamExcludedDescriptors,
  toggleDescriptor,
} from "../lib/contentControls";

export function ContentControlsSection() {
  const [settings, setLocal] = useState<Settings | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  useEffect(() => {
    void getSettings().then(setLocal);
  }, []);

  const update = async (partial: Partial<Settings>) => {
    const next = await setSettings(partial);
    setLocal(next);
    logEvent("INFO", "content controls changed", {
      familyFriendly: next.familyFriendly,
      blockedDescriptors: next.blockedDescriptors,
      blockAdultTags: next.blockAdultTags,
    });
    window.__TRAILER_TV_RELOAD__?.();
  };

  const syncFromSteam = async () => {
    const blocked = await readSteamExcludedDescriptors();
    if (blocked == null) {
      setSyncNote("Couldn't read your Steam store preferences (offline or signed out).");
      logEvent("WARNING", "content controls: Steam preferences unreadable", {});
      return;
    }
    await update({ blockedDescriptors: blocked, contentFromSteamDone: true, contentSource: "steam" });
    setSyncNote(`Copied from your Steam store preferences (${5 - blocked.length} of 5 shown).`);
    logEvent("INFO", "content controls: copied from Steam", { blocked, via: "dynamicstore/userdata" });
  };

  if (!settings) return null;
  const family = !!settings.familyFriendly;
  const stored = settings.blockedDescriptors ?? DEFAULT_BLOCKED_DESCRIPTORS;
  const blocked = effectiveDescriptors(family, stored);

  return (
    <PanelSection title="Content controls">
      <PanelSectionRow>
        <ToggleField
          label="Family-friendly"
          description="Hides every content type below, games rated ESRB M or AO and PEGI 16 or 18, and plays only trailers Steam marks as suitable for all ages. Good for a TV in a shared room."
          checked={family}
          onChange={(v) => void update({ familyFriendly: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: 12, opacity: 0.75, paddingTop: 16 }}>
          Show trailers for games with these Steam content warnings. Like Steam, only General Mature
          Content is on by default; your Steam store preferences are copied in the first time.
        </div>
      </PanelSectionRow>
      {DESCRIPTORS.map((d) => (
        <PanelSectionRow key={d.id}>
          <ToggleField
            label={d.label}
            checked={!blocked.includes(d.id)}
            disabled={family}
            onChange={(show) =>
              void update({ blockedDescriptors: toggleDescriptor(stored, d.id, !show), contentSource: "user" })
            }
          />
        </PanelSectionRow>
      ))}
      <PanelSectionRow>
        <div style={{ fontSize: 12, color: "#67c1f5", padding: "16px 0 4px" }}>
          {syncNote ?? contentStatus(settings.contentSource, family)}
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem
          layout="below"
          disabled={family}
          description="Copy the Mature Content choices from Steam (Account > Preferences). You can change them here afterwards."
          onClick={() => void syncFromSteam()}
        >
          Use my Steam store preferences
        </ButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem
          layout="below"
          description="Steam's defaults: only General Mature Content shown, adult tags skipped, Family-friendly off."
          onClick={() => {
            setSyncNote(null);
            logEvent("INFO", "content controls: reset to defaults", {});
            void update({ ...CONTENT_DEFAULTS });
          }}
        >
          Reset to defaults
        </ButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Skip adult user tags"
          description={`Skip games the community tagged ${ADULT_TAGS.map((t) => t.name).join(", ")}, even when the developer set no content warning. Also hides those tags from the tag picker.`}
          checked={family || settings.blockAdultTags !== false}
          disabled={family}
          onChange={(v) => void update({ blockAdultTags: v, contentSource: "user" })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Skip games I already own"
          description="No trailers for games already in your library. DLC isn't affected: an expansion you don't have yet still plays. With the For you source, this leaves your wishlist."
          checked={!!settings.skipOwnedGames}
          onChange={(v) => void update({ skipOwnedGames: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Only DLC for games I own"
          description="DLC trailers play only when you own the game they're for. Turn off to see DLC for any game."
          checked={settings.dlcOnlyForOwned !== false}
          onChange={(v) => void update({ dlcOnlyForOwned: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="DLC for games I've played first"
          description="The DLC source plays DLC for the games you've spent the most time in first, and looks those up first."
          checked={settings.dlcPreferPlayed !== false}
          onChange={(v) => void update({ dlcPreferPlayed: v })}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
