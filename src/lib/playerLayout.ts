// Where the player's control bar sits, and how long a title may get before it
// is cut with "...". Pure so it can be tested.

import type { TextSize } from "./types";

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

export type ControlsIdle = "hide" | "fade" | "show";

export const CONTROLS_IDLE_OPTIONS: { data: ControlsIdle; label: string }[] = [
  { data: "hide", label: "Hide" },
  { data: "fade", label: "Fade" },
  { data: "show", label: "Stay visible" },
];

/** Opacity of the bar while idle (it is fully opaque once revealed). */
export function idleOpacity(mode: ControlsIdle): number {
  return mode === "show" ? 1 : mode === "fade" ? 0.3 : 0;
}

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
 * Width the title may use. Long titles wrap onto a second line at a word
 * break; only the bottom-right bar shares the title's row, so only then does
 * the title stop short of it (with a little room to spare, per feedback).
 */
export function titleMaxWidth(pos: ControlsPosition, barVisible: boolean): string {
  return barVisible && pos === "bottom-right" ? "calc(100% - 340px)" : "calc(100% - 80px)";
}

/** Titles wrap to two lines; anything still longer than this is cut. */
export const TITLE_MAX_CHARS = 90;

/** Cut to `max` characters including a "..." suffix, never mid-space. */
export function truncateTitle(name: string, max: number): string {
  const clean = name.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, Math.max(1, max - 3)).replace(/[\s\-:,.;]+$/, "");
  return `${cut}...`;
}


export const TEXT_SIZE_OPTIONS: { data: TextSize; label: string }[] = [
  { data: "small", label: "Small" },
  { data: "medium", label: "Medium" },
  { data: "large", label: "Large" },
];

/** Review rating font size in px; anything unknown is medium. */
export function reviewFontSize(size: unknown): number {
  return size === "small" ? 11 : size === "large" ? 16 : 13;
}
