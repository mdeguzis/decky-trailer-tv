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
