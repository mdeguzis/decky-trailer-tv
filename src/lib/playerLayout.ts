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

/**
 * The wishlist note and volume slider, on the right. Just above the bar while
 * it's up; with the bar hidden (a hotkey, say) they drop to the bottom corner,
 * level with the title block on the left instead of floating where the bar
 * would be (Deck, 2026-12-05).
 */
export function noteOffsets(barVisible = true, titleBottomPx = TITLE_LINE_BOTTOM): Record<string, number> {
  return { bottom: barVisible ? ABOVE_BAR + 4 : titleBottomPx, right: EDGE };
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

/** Review rating (and up next) font size in px: always a little under the title's. */
export function reviewFontSize(size: unknown): number {
  return titleFontSize(size) - RATING_SIZE_STEP;
}
/** How much smaller the rating is than the title (rating 14 / 16 / 20px). */
export const RATING_SIZE_STEP = 6;

/** Game title font size in px; Info text size scales it with the rating. A
 * step above the rating so the title row stands out (2026-12-05). */
export function titleFontSize(size: unknown): number {
  return size === "small" ? 20 : size === "large" ? 26 : 22;
}

/** Height of the title line's bottom above the screen edge. */
export const TITLE_LINE_BOTTOM = 36;
/** The title block never sits closer than this to the bottom edge. */
export const TITLE_BLOCK_MIN_BOTTOM = 8;
/** Space between the title and the review rating under it. */
export const RATING_GAP = 4;

/**
 * Bottom offset for the title block (title, then the rating under it). The
 * title line stays at TITLE_LINE_BOTTOM while the rating fits in the space
 * below it; a rating too big for that pushes the whole block up instead of
 * running off the screen.
 */
export function titleBlockBottom(ratingFontPx: number | null): number {
  if (!ratingFontPx || !Number.isFinite(ratingFontPx) || ratingFontPx <= 0) return TITLE_LINE_BOTTOM;
  const ratingBlock = Math.round(ratingFontPx * 1.2) + RATING_GAP;
  return Math.max(TITLE_BLOCK_MIN_BOTTOM, TITLE_LINE_BOTTOM - ratingBlock);
}

// Icons beside text (the wishlist bookmark and library badge before the
// title, the platform icons before the rating) all scale from the font of the
// text they sit next to, so they line up at every Info text size.
/** Capital height as a share of the font size (Steam's Motiva Sans, measured on a 4K capture). */
export const CAP_HEIGHT = 0.72;

/** A plain glyph as tall as the text's capitals; it sits on the baseline. */
export function glyphPx(fontPx: number): number {
  return Math.round(fontPx * CAP_HEIGHT);
}

// A badge (the library flag, a glyph on a coloured square) uses the same box
// as a glyph: cap height, bottom on the baseline. A bigger, centred badge
// looked oversized and hung below the title on the Deck (2026-12-05).
