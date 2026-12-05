// The player bar's speaker button: with it highlighted, D-pad up/down change
// the volume (and show the slider); a press mutes or unmutes. Pure for tests.

export const VOLUME_STEP = 10;
// The volume popup hides this long after the last change.
export const VOLUME_POPUP_MS = 2500;

export function clampVolume(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 100;
  return Math.max(0, Math.min(100, n));
}

/** One D-pad step up or down, snapped to the step grid. */
export function stepVolume(current: number, dir: "up" | "down"): number {
  const v = clampVolume(current);
  const next = dir === "up"
    ? Math.floor(v / VOLUME_STEP) * VOLUME_STEP + VOLUME_STEP
    : Math.ceil(v / VOLUME_STEP) * VOLUME_STEP - VOLUME_STEP;
  return clampVolume(next);
}

export interface VolumePopupView {
  /** Speaker icon for Steam's system volume, film for the trailer's own. */
  system: boolean;
  /** 0-100, the bar's fill. */
  level: number;
  /** The text under the bar. */
  label: string;
  /** Grey fill: the trailer is muted and that's the volume shown. */
  dimmed: boolean;
}

/**
 * What the volume slider shows. A system volume change from outside the player
 * (the Deck's volume buttons, the QAM slider) shows the system level with the
 * speaker icon even when the slider normally drives the trailer's volume:
 * Steam's own volume display is under the full-screen player, so without this
 * the buttons seemed to do nothing (Deck, 2026-12-05).
 */
export function volumePopupView(opts: {
  volume: number;
  muted: boolean;
  systemMode: boolean;
  /** Set when the popup is showing an outside system volume change. */
  systemLevel: number | null;
}): VolumePopupView {
  if (opts.systemLevel !== null) {
    const level = clampVolume(opts.systemLevel);
    return { system: true, level, label: `${level}%`, dimmed: false };
  }
  const level = clampVolume(opts.volume);
  return { system: opts.systemMode, level, label: opts.muted ? "Muted" : `${level}%`, dimmed: opts.muted };
}
