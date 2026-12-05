// "Customize hotkeys" (Settings > Player > Button shortcuts): one dropdown per
// player action. Picking a button another action already has moves it here
// and leaves the other one with none (assignHotkey). Saves on every change.

import { useState } from "react";
import { DialogButton, DropdownItem, Focusable, ModalRoot, showModal } from "@decky/ui";
import {
  ACTION_LABELS,
  BUTTON_LABELS,
  DEFAULT_HOTKEYS,
  HOTKEY_BUTTONS,
  SHORTCUT_ACTIONS,
  assignHotkey,
  type HotkeyButton,
  type Hotkeys,
} from "../lib/playerButtons";

const BUTTON_OPTIONS = HOTKEY_BUTTONS.map((b) => ({ data: b, label: BUTTON_LABELS[b] }));

interface Props {
  initial: Hotkeys;
  onChange: (hotkeys: Hotkeys) => void;
  closeModal?: () => void;
}

function HotkeysModal({ initial, onChange, closeModal }: Props) {
  const [hotkeys, setHotkeys] = useState<Hotkeys>(initial);
  const save = (next: Hotkeys) => {
    setHotkeys(next);
    onChange(next);
  };

  return (
    <ModalRoot onCancel={closeModal} onEscKeypress={closeModal}>
      <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 4 }}>Player hotkeys</div>
      <div style={{ opacity: 0.75, marginBottom: 12 }}>
        Pick a button for each action. A button can only do one thing, so choosing one that's taken clears it
        from the other action. X, Y and Menu close the screensaver when nothing here uses them. The back grips
        and trackpads only work here if Steam Input sends them as buttons.
      </div>
      <Focusable style={{ maxHeight: "60vh", overflowY: "auto", paddingTop: 8 }}>
        {SHORTCUT_ACTIONS.map((action) => (
          <DropdownItem
            key={action}
            label={ACTION_LABELS[action]}
            rgOptions={BUTTON_OPTIONS}
            selectedOption={hotkeys[action]}
            onChange={(o) => save(assignHotkey(hotkeys, action, o.data as HotkeyButton))}
          />
        ))}
        <DialogButton style={{ marginTop: 12 }} onClick={() => save({ ...DEFAULT_HOTKEYS })}>
          Reset to defaults
        </DialogButton>
        <div style={{ height: 24 }} />
      </Focusable>
    </ModalRoot>
  );
}

export function showHotkeysModal(initial: Hotkeys, onChange: (hotkeys: Hotkeys) => void): void {
  showModal(<HotkeysModal initial={initial} onChange={onChange} />);
}
