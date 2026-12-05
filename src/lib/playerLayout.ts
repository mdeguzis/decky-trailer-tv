// Where the player's control bar sits, and how long a title may get before it
// is cut with "...". Pure so it can be tested.

import type { TextSize } from "./types";

export type ControlsPosition = "bottom-right" | "top-left" | "top-right";

export const CONTROLS_POSITION_OPTIONS: { data: ControlsPosition; label: string }[] = [
  { data: "bottom-right", label: "Bottom right" },
  { data: "top-right", label: "Top right" },
  { data: "top-left", label: "Top left" },
];

// The bottom bar is BAR_SIDE_PX in from each side, with a 1px border and
// BAR_PADDING_PX inside, so its first and last buttons are EDGE from the
// screen edge. Everything else on the player (title, rating, Store row,
// notes) lines up on that same edge (2026-12-05: the Store row sat 5px
// further in than the speaker button).
export const BAR_SIDE_PX = 24;
export const BAR_PADDING_PX = 10;
export const EDGE = BAR_SIDE_PX + 1 + BAR_PADDING_PX;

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

// Bottom bar layout (2026-12-04), like Steam's own video player: a thin
// full-width bar along the bottom (transport, time code, progress, volume),
// with Store and wishlist above it on the right and the title above it on the
// left. Replaced the floating bar that could sit in three corners (the
// "Controls position" setting); controlsPosition stays in saved settings but
// is no longer used.

/** Bar's distance from the bottom edge, and its height (30px buttons + padding). */
export const BOTTOM_BAR_OFFSET = 16;
export const BOTTOM_BAR_HEIGHT = 46;
/** Bottom offset for the row above the bar (title, Store, wishlist). */
export const ABOVE_BAR = BOTTOM_BAR_OFFSET + BOTTOM_BAR_HEIGHT + 12;
/** Height of the Store / wishlist buttons above the bar. */
export const CLUSTER_HEIGHT = 32;

/** The wishlist note and volume slider sit just above the bottom bar on the right. */
export function noteOffsets(): Record<string, number> {
  return { bottom: ABOVE_BAR + 4, right: EDGE };
}

/**
 * Width the title may use: up to whatever shares its row on the right (the
 * review rating in the top right corner), measured, plus a gap. Long titles wrap onto a second line at a word break.
 * A fixed allowance went stale as buttons were added and a long title ran
 * under them (Deck screenshot 2026-12-04, "Ken Follett's The Pillars of the
 * Earth").
 */
export function titleMaxWidth(clusterWidthPx: number): string {
  const w = Number.isFinite(clusterWidthPx) && clusterWidthPx > 0 ? clusterWidthPx : 0;
  return w ? `calc(100% - ${Math.round(2 * EDGE + w + TITLE_BAR_GAP)}px)` : `calc(100% - ${2 * EDGE}px)`;
}

/** Space between the end of the title and the review rating. */
export const TITLE_BAR_GAP = 24;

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
