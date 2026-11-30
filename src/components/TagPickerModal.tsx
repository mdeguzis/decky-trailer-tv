// Multi-select picker for the "Tags" source. Steam has no multi-select
// control, so this is a scrolling list of toggles inside a ModalRoot. Selected
// tags sort to the top; at MAX_TAGS the rest disable. Saves on every toggle.

import { useEffect, useMemo, useState } from "react";
import { ModalRoot, ToggleField, Focusable, showModal } from "@decky/ui";
import { getPopularTags, getSettings, logEvent, type SteamTag } from "../lib/backend";
import { pickerTags } from "../lib/contentControls";
import { MAX_TAGS } from "../lib/sources";

interface Props {
  initial: number[];
  onChange: (tags: number[]) => void;
  closeModal?: () => void;
}

function TagPickerModal({ initial, onChange, closeModal }: Props) {
  const [tags, setTags] = useState<SteamTag[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>(initial);
  // Freeze the order on open so rows don't jump while you toggle.
  const [pinned] = useState<Set<number>>(() => new Set(initial));

  useEffect(() => {
    Promise.all([getPopularTags(), getSettings()])
      .then(([t, s]) => {
        // Content controls: adult tags aren't offered while they're blocked.
        const blockAdult = !!s.familyFriendly || s.blockAdultTags !== false;
        const shown = pickerTags(t, blockAdult, initial);
        setTags(shown);
        logEvent("DEBUG", "tag picker loaded", {
          count: shown.length, hiddenAdultTags: t.length - shown.length, selected: initial.length,
        });
      })
      .catch((e) => {
        setError(String(e));
        logEvent("WARNING", "tag picker: getPopularTags failed", { reason: String(e) });
      });
  }, []);

  const ordered = useMemo(() => {
    if (!tags) return [];
    return [...tags.filter((t) => pinned.has(t.tagid)), ...tags.filter((t) => !pinned.has(t.tagid))];
  }, [tags, pinned]);

  const toggle = (tagid: number, on: boolean) => {
    const next = on
      ? [...selected.filter((t) => t !== tagid), tagid].slice(0, MAX_TAGS)
      : selected.filter((t) => t !== tagid);
    setSelected(next);
    onChange(next);
  };

  return (
    <ModalRoot onCancel={closeModal} onEscKeypress={closeModal}>
      <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 4 }}>Trailer tags</div>
      <div style={{ opacity: 0.75, marginBottom: 12 }}>
        Plays games with any of these tags. {selected.length}/{MAX_TAGS} picked.
      </div>
      <Focusable style={{ maxHeight: "60vh", overflowY: "auto", paddingTop: 8 }}>
        {error && <div>Couldn't load Steam's tag list: {error}</div>}
        {!tags && !error && <div>Loading tags...</div>}
        {ordered.map((t) => {
          const on = selected.includes(t.tagid);
          return (
            <ToggleField
              key={t.tagid}
              label={t.name}
              checked={on}
              disabled={!on && selected.length >= MAX_TAGS}
              onChange={(v) => toggle(t.tagid, v)}
            />
          );
        })}
        <div style={{ height: 24 }} />
      </Focusable>
    </ModalRoot>
  );
}

export function showTagPicker(initial: number[], onChange: (tags: number[]) => void): void {
  showModal(<TagPickerModal initial={initial} onChange={onChange} />);
}
