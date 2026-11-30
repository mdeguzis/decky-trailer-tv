// Settings > Content controls. Family-friendly on top (it ticks every box
// below and locks them); then one box per Steam content descriptor and one
// for adult user tags. Any change rebuilds the playlist in the backend.

import { useEffect, useState } from "react";
import { PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import { getSettings, logEvent, setSettings } from "../lib/backend";
import type { Settings } from "../lib/types";
import {
  ADULT_TAGS,
  DEFAULT_BLOCKED_DESCRIPTORS,
  DESCRIPTORS,
  effectiveDescriptors,
  toggleDescriptor,
} from "../lib/contentControls";

export function ContentControlsSection() {
  const [settings, setLocal] = useState<Settings | null>(null);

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

  if (!settings) return null;
  const family = !!settings.familyFriendly;
  const stored = settings.blockedDescriptors ?? DEFAULT_BLOCKED_DESCRIPTORS;
  const blocked = effectiveDescriptors(family, stored);

  return (
    <PanelSection title="Content controls">
      <PanelSectionRow>
        <ToggleField
          label="Family-friendly"
          description="Blocks every content warning below, games rated ESRB M or AO and PEGI 16 or 18, and plays only trailers Steam marks as suitable for all ages. Good for a TV in a shared room."
          checked={family}
          onChange={(v) => void update({ familyFriendly: v })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: 12, opacity: 0.75, paddingTop: 4 }}>
          Skip games with these Steam content warnings:
        </div>
      </PanelSectionRow>
      {DESCRIPTORS.map((d) => (
        <PanelSectionRow key={d.id}>
          <ToggleField
            label={d.label}
            checked={blocked.includes(d.id)}
            disabled={family}
            onChange={(v) => void update({ blockedDescriptors: toggleDescriptor(stored, d.id, v) })}
          />
        </PanelSectionRow>
      ))}
      <PanelSectionRow>
        <ToggleField
          label="Adult user tags"
          description={`Skip games the community tagged ${ADULT_TAGS.map((t) => t.name).join(", ")}, even when the developer set no content warning. Also hides those tags from the tag picker.`}
          checked={family || settings.blockAdultTags !== false}
          disabled={family}
          onChange={(v) => void update({ blockAdultTags: v })}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
