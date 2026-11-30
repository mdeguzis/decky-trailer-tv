// Where the player's control bar sits, and how long a title may get before it
// is cut with "...". Pure so it can be tested.

export type ControlsPosition = "bottom-right" | "top-left" | "top-right";

export const CONTROLS_POSITION_OPTIONS: { data: ControlsPosition; label: string }[] = [
  { data: "bottom-right", label: "Bottom right" },
  { data: "top-right", label: "Top right" },
  { data: "top-left", label: "Top left" },
];

const EDGE = 40;
const BAR_HEIGHT = 48; // 32px buttons + 2 x 6px padding + border, rounded up
// Steam's own top bar (search, notifications, clock) can draw over the top of
// the player; on the Deck it covered half the bar at top: 24 (2026-11-29).
const TOP = 56;

export function isControlsPosition(v: unknown): v is ControlsPosition {
  return v === "bottom-right" || v === "top-left" || v === "top-right";
}

/** Absolute offsets for the control bar. */
export function barOffsets(pos: ControlsPosition): Record<string, number> {
  switch (pos) {
    case "top-left":
      return { top: TOP, left: EDGE };
    case "top-right":
      return { top: TOP, right: EDGE };
    default:
      return { bottom: 36, right: EDGE };
  }
}

/** The wishlist note sits just inside the bar: below it at the top, above it at the bottom. */
export function noteOffsets(pos: ControlsPosition): Record<string, number> {
  const gap = 10;
  switch (pos) {
    case "top-left":
      return { top: TOP + BAR_HEIGHT + gap, left: EDGE };
    case "top-right":
      return { top: TOP + BAR_HEIGHT + gap, right: EDGE };
    default:
      return { bottom: 36 + BAR_HEIGHT + gap, right: EDGE };
  }
}

/** The debug overlay lives top-left; push it down when the bar is there too. */
export function debugOverlayTop(pos: ControlsPosition, barVisible: boolean): number {
  return barVisible && pos === "top-left" ? TOP + BAR_HEIGHT + 12 : 16;
}

/**
 * Longest title (in characters) before it is cut. The title runs along the
 * bottom-left, so it only shares its row with the bar at bottom-right.
 */
export function titleMaxChars(pos: ControlsPosition, barVisible: boolean): number {
  return barVisible && pos === "bottom-right" ? 34 : 56;
}

/** Cut to `max` characters including a "..." suffix, never mid-space. */
export function truncateTitle(name: string, max: number): string {
  const clean = name.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, Math.max(1, max - 3)).replace(/[\s\-:,.;]+$/, "");
  return `${cut}...`;
}
