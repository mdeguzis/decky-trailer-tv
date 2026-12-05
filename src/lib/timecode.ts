// Time code and seeking for the player's bottom bar. Pure so it can be tested.

/** Seconds L2 / R2 jump back or forward. */
export const SEEK_STEP_SECONDS = 10;

/** 75 -> "1:15", 3725 -> "1:02:05"; anything not a finite, non-negative number -> "0:00". */
export function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * Where a seek lands: clamped to the start, and short of the very end so a
 * forward jump near the end doesn't skip straight to the next trailer.
 * Unknown duration (live/unloaded) only clamps at 0.
 */
export function seekTarget(current: number, duration: number, delta: number): number {
  const now = Number.isFinite(current) ? current : 0;
  let t = Math.max(0, now + delta);
  if (Number.isFinite(duration) && duration > 0) t = Math.min(t, Math.max(0, duration - 0.5));
  return t;
}

/** 0..1 for the progress bar. */
export function progressFraction(current: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(current)) return 0;
  return Math.min(1, Math.max(0, current / duration));
}
