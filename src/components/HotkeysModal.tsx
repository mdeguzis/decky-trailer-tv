// "Customize hotkeys" (Settings > Controls > Button shortcuts). Each action has
// a button showing its binding: press it, then press the controller button you
// want. Whatever button id Steam sends is saved, so only buttons that actually
// reach the player can be bound (a Deck trackpad click does, at Steam's input
// layer; a PS4 / PS5 touchpad click should too). A, B and the D-pad stay the player's. A button another
// action had moves here and leaves that action with none (assignHotkey).
// Saves on every change.

import { useState } from "react";
import { DialogButton, Field, Focusable, ModalRoot, showModal, type GamepadEvent } from "@decky/ui";
import { logEvent } from "../lib/backend";
import {
  ACTION_LABELS,
  DEFAULT_HOTKEYS,
  SHORTCUT_ACTIONS,
  assignHotkey,
  buttonLabel,
  isAssignable,
  type Hotkeys,
  type ShortcutAction,
} from "../lib/playerButtons";

const CANCEL_BUTTON = 2; // B
const OK_BUTTON = 1; // A: the press that started listening, ignore it
// Widths of the binding and Clear buttons; fits "R3 (click right stick)".
const BIND_BUTTON_PX = 260;
const CLEAR_BUTTON_PX = 90;

interface Props {
  initial: Hotkeys;
  onChange: (hotkeys: Hotkeys) => void;
  closeModal?: () => void;
}

function HotkeysModal({ initial, onChange, closeModal }: Props) {
  const [hotkeys, setHotkeys] = useState<Hotkeys>(initial);
  const [listening, setListening] = useState<ShortcutAction | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const save = (next: Hotkeys) => {
    setHotkeys(next);
    onChange(next);
  };

  const onButtonDown = (evt: GamepadEvent) => {
    if (!listening) return;
    const button = evt.detail.button;
    if (button === OK_BUTTON) return;
    if (button === CANCEL_BUTTON) {
      setListening(null);
      setNote(null);
      return;
    }
    if (!isAssignable(button)) {
      setNote(`${buttonLabel(button)} belongs to the player. Press another button, or B to cancel.`);
      logEvent("INFO", "hotkeys: reserved button pressed", { action: listening, button });
      return;
    }
    save(assignHotkey(hotkeys, listening, button));
    logEvent("INFO", "hotkeys: bound", { action: listening, button, label: buttonLabel(button), source: evt.detail.source });
    setNote(`${ACTION_LABELS[listening]}: ${buttonLabel(button)}`);
    setListening(null);
  };

  const cancel = () => (listening ? setListening(null) : closeModal?.());

  return (
    // B while listening only stops listening.
    <ModalRoot onCancel={cancel} onEscKeypress={cancel}>
      <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 4 }}>Player hotkeys</div>
      <div style={{ opacity: 0.75, marginBottom: 12 }}>
        Select an action, then press the button you want for it. A button can only do one thing, so one that's taken
        moves to the new action. X, Y and Menu close the screensaver when nothing here uses them.
      </div>
      <Focusable style={{ maxHeight: "60vh", overflowY: "auto", paddingTop: 8 }} onButtonDown={onButtonDown}>
        {SHORTCUT_ACTIONS.map((action) => (
          // Fixed-width controls, right-aligned, so every row lines up
          // whatever the label's length.
          <Field key={action} label={ACTION_LABELS[action]} childrenContainerWidth="min">
            <Focusable style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <DialogButton
                style={{ width: BIND_BUTTON_PX, minWidth: BIND_BUTTON_PX }}
                onClick={() => {
                  setListening(action);
                  setNote(null);
                }}
              >
                {listening === action ? "Press a button..." : buttonLabel(hotkeys[action])}
              </DialogButton>
              <DialogButton
                style={{ minWidth: CLEAR_BUTTON_PX, width: CLEAR_BUTTON_PX }}
                disabled={hotkeys[action] === "none"}
                onClick={() => save(assignHotkey(hotkeys, action, "none"))}
              >
                Clear
              </DialogButton>
            </Focusable>
          </Field>
        ))}
        {note && <div style={{ marginTop: 10, color: "#66c0f4" }}>{note}</div>}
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
