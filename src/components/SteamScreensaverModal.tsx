// Warns that Steam's own screensaver is on. Steam added it in the 2026-10-13
// stable client (2026-09-09 beta); it runs off the same idle timer as Trailer
// TV, so the two can't both own the screen. Steam exposes no way for a plugin
// to switch it off safely yet, so we tell the user where the setting lives.

import { ConfirmModal, showModal } from "@decky/ui";
import { otherSourceLabel, stillOnLabel, type SteamScreensaverState } from "../lib/steamScreensaver";

interface Props {
  state: SteamScreensaverState;
  onDontShowAgain: () => void;
  closeModal?: () => void;
}

function SteamScreensaverModal({ state, onDontShowAgain, closeModal }: Props) {
  return (
    <ConfirmModal
      strTitle="Steam's screensaver is on"
      strOKButtonText="Got it"
      strCancelButtonText="Don't show again"
      onOK={() => closeModal?.()}
      onCancel={() => {
        onDontShowAgain();
        closeModal?.();
      }}
    >
      <div style={{ lineHeight: 1.45 }}>
        <p style={{ marginTop: 0 }}>
          Steam added its own screensaver in the October 13, 2026 client update (September 9 on
          the beta channel). Trailer TV isn't compatible with it: both start from the same idle
          timer and only one can have the screen.
        </p>
        <p>
          To use Trailer TV, open <b>Settings &gt; Power</b> and set{" "}
          <b>Start screensaver after</b> to <b>Disabled</b> under both{" "}
          <b>When On Battery and Idle</b> and <b>When Plugged In and Idle</b>.
        </p>
        <p style={{ marginBottom: 0, opacity: 0.75 }}>
          On right now: {stillOnLabel(state)}.
          {otherSourceLabel(state) && ` It is also on ${otherSourceLabel(state)}, which takes over when you switch.`}{" "}
          Each power source has its own setting.
        </p>
      </div>
    </ConfirmModal>
  );
}

export function showSteamScreensaverModal(
  state: SteamScreensaverState,
  onDontShowAgain: () => void,
): void {
  showModal(<SteamScreensaverModal state={state} onDontShowAgain={onDontShowAgain} />);
}
