// Leaving the screensaver goes Back, then checks where that landed. Opening
// the player twice left two Trailer TV entries in Steam's history but one
// mounted player, so one Back popped the duplicate and the player stayed on
// screen (Deck, 2026-12-05: "it went to a previous video and didn't close").
// Go Back again while still on the route, a few times at most.
//
// Navigation and timers are passed in so it can be tested.

export const EXIT_BACK_HOPS = 3;
export const EXIT_BACK_CHECK_MS = 350;

/** Is this path the player's route (/trailer-tv, Steam prefixes /routes)? */
export function isTrailerTvPath(path: string): boolean {
  return /\/trailer-tv\/?$/.test(path);
}

export interface LeaveDeps {
  navigateBack: () => void;
  currentPath: () => string;
  schedule: (fn: () => void, ms: number) => void;
  /** Called before each extra hop, so a player Back remounts knows to keep going. */
  onHop?: (path: string, hopsLeft: number) => void;
  /** Called when the hops ran out and it's still on Trailer TV. */
  onStuck?: (path: string) => void;
}

export function leaveTrailerTv(deps: LeaveDeps, hopsLeft = EXIT_BACK_HOPS): void {
  deps.navigateBack();
  deps.schedule(() => {
    const path = deps.currentPath();
    if (!isTrailerTvPath(path)) return;
    if (hopsLeft <= 1) {
      deps.onStuck?.(path);
      return;
    }
    deps.onHop?.(path, hopsLeft - 1);
    leaveTrailerTv(deps, hopsLeft - 1);
  }, EXIT_BACK_CHECK_MS);
}
