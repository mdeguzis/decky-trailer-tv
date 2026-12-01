// The player bar's speaker button: press it to show the volume, D-pad up/down
// to change it, press twice quickly to mute or unmute. Pure so it can be tested.

export const VOLUME_STEP = 10;
// Two presses closer together than this count as a double press.
export const DOUBLE_PRESS_MS = 400;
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

export function isDoublePress(lastPressMs: number | null, nowMs: number, windowMs = DOUBLE_PRESS_MS): boolean {
  return lastPressMs !== null && nowMs - lastPressMs >= 0 && nowMs - lastPressMs <= windowMs;
}
