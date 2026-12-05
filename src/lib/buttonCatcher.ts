// The player's controller input, caught at Steam's own input layer instead of
// through a Focusable's onButtonDown (which only fires while gamepad focus is
// inside the player; on the Deck it often wasn't, so hotkeys, Y and a bound
// trackpad click did nothing: Deck log, 2026-12-05).
//
// FocusNavController.SetCatchAllGamepadInput(cb) runs cb(button, isDown,
// isRepeat) for every press and release before Steam routes it; returning true
// swallows it. Verified by reading OnButtonActionInternal on the Deck the same
// day. FocusNavController.OnButtonDown itself is a read-only property, and
// assigning to it threw during render and crashed the player.
//
// Pure apart from the callbacks it's given, so it can be tested.

export const B_BUTTON = 2;
/** Buttons that close the screensaver when no hotkey uses them, with the name the exit logs. */
export const EXIT_BUTTONS: Readonly<Record<number, string>> = { 3: "X", 4: "Y", 14: "menu" };

export interface ButtonCatcherDeps {
  /** Is the player's window focused (false under the Quick Access menu)? */
  hasFocus: () => boolean;
  /** B: the two-press exit. */
  onCancel: () => void;
  /** Run the hotkey for this button; true when one did. */
  onButton: (button: number) => boolean;
  /** Would this button run a hotkey (no side effects)? */
  isHotkey: (button: number) => boolean;
  /** Close the screensaver, with the name of the button. */
  onExit: (name: string) => void;
  /** Report a handler that threw; the press is passed on to Steam. */
  onError?: (button: number, error: unknown) => void;
}

export type CatchAll = (button: number, down: boolean, repeat: boolean) => boolean;

/**
 * The catch-all callback. While the player's window has focus it handles B,
 * the hotkeys and the X / Y / Menu exits and swallows them (their release
 * too, so Steam never sees half a press). A, the D-pad and every other button
 * pass through so the control bar still navigates. Held buttons repeat
 * nothing.
 */
export function createButtonCatcher(deps: ButtonCatcherDeps): CatchAll {
  const held = new Set<number>();
  return (button, down, repeat) => {
    try {
      if (!down) return held.delete(button);
      if (!deps.hasFocus()) return false;
      const ours = button === B_BUTTON || button in EXIT_BUTTONS || deps.isHotkey(button);
      if (repeat) return ours;
      if (button === B_BUTTON) {
        deps.onCancel();
      } else if (!deps.onButton(button)) {
        if (!(button in EXIT_BUTTONS)) return false;
        deps.onExit(EXIT_BUTTONS[button]);
      }
      held.add(button);
      return true;
    } catch (e) {
      deps.onError?.(button, e);
      return false;
    }
  };
}

export interface CatchAllHost {
  SetCatchAllGamepadInput?: (cb: CatchAll) => { Unregister: () => void } | undefined;
}

/**
 * Register the catcher with Steam. Returns the unregister function, or null
 * when the API isn't there (the player then falls back to focus-based
 * onButtonDown). Throws if registering itself fails, so the caller can log it.
 */
export function attachButtonCatcher(host: CatchAllHost | undefined | null, catcher: CatchAll): (() => void) | null {
  if (!host || typeof host.SetCatchAllGamepadInput !== "function") return null;
  const reg = host.SetCatchAllGamepadInput(catcher);
  return () => reg?.Unregister();
}
