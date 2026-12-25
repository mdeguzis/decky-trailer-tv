export type TrailerSource =
  | "latest" | "popular" | "trending" | "random" | "tags" | "foryou" | "wishlist" | "dlc"
  | "wishlisted" | "gameawards" | "sales";

export type UpdateChannel = "release" | "pre-release" | "developer";

// Keep-awake strategy to stop the OS dim/sleep during playback.
export type KeepAwakeStrategy = "off" | "brightness" | "uinput" | "settings";

export interface TrailerClip {
  appid: number;
  name: string;
  hls_url: string;
  thumbnail: string | null;
  /** Steam's overall user review summary; absent with no reviews or on older cached clips. */
  review?: { label: string; percent: number | null; count: number };
  /** Why it is in the playlist: "tag:<id>", "wishlist", "backlog", "dlc:<game>", "wishlisted", "event:<slug>" or "sale:<slug>". */
  origin?: string;
  /** A DLC trailer (GetItems type 4); its base game is parent_appid. */
  dlc?: boolean;
  parent_appid?: number;
  /** Native OSes, store order; absent on older cached clips. */
  platforms?: ("windows" | "mac" | "linux")[];
}

export type TextSize = "small" | "medium" | "large";

export interface Settings {
  enabled: boolean;
  source: TrailerSource;
  audio: boolean;
  volume: number;
  idleSeconds: number;
  customIdleSeconds: number;
  debug: boolean;
  keepAwakeStrategy: KeepAwakeStrategy;
  updateChannel: UpdateChannel;
  /** Steam tag ids for the "tags" source; any match plays. */
  tags: number[];
  /** Debug: show the playlist/tag info line under the trailer title. */
  showPlaylistInfo: boolean;
  /** Load a small first batch of every source at startup so switching is instant. */
  preloadPlaylists: boolean;
  /** Player bar when idle: hide it, fade it to ~30%, or keep it shown. */
  controlsIdle: "hide" | "fade" | "show";
  /** Game title when idle; same modes as the controls, shown by default. */
  titleIdle: "hide" | "fade" | "show";
  ratingIdle: "hide" | "fade" | "show";
  /** Content controls: family-friendly overrides the two below. */
  familyFriendly: boolean;
  /** Steam content descriptor ids to skip (1-5). */
  blockedDescriptors: number[];
  /** Skip games with adult user tags (Sexual Content, Nudity, Hentai). */
  blockAdultTags: boolean;
  /** The content boxes were copied from the Steam store preferences (first run). */
  contentFromSteamDone: boolean;
  /** Where the content boxes came from, for the status line. */
  contentSource: "default" | "steam" | "user";
  /** Green store button on the player that opens the playing game's store page. */
  showStoreLink: boolean;
  buttonShortcuts: boolean;
  showControlsOnSkip: boolean;
  /** The player's volume slider changes Steam's system volume instead of the video's. */
  systemVolume: boolean;
  /** Library or wishlist icon before the game title. */
  showOwnershipIcon: boolean;
  /** Silence Steam's navigation sounds while the player is up. */
  muteNavSounds: boolean;
  /** Games banned with the player's stop-sign button, newest first. */
  skippedGames: import("./skipped").SkippedGame[];
  /** Content: the DLC source plays DLC for games you've played most first. */
  dlcPreferPlayed: boolean;
  /** Content: DLC trailers only for games you own. */
  dlcOnlyForOwned: boolean;
  /** Content controls: no trailers for games already in your library. */
  skipOwnedGames: boolean;
  /** Windows / Mac / SteamOS + Linux icons to the left of the review rating. */
  showPlatforms: boolean;
  /** Steam's screensaver timeouts saved when Trailer TV turned them off (lib/steamScreensaverControl.ts). */
  steamScreensaverBackup: { ac: number; battery: number } | null;
  /** Player hotkeys, action to button (see playerButtons.ts). */
  hotkeys: import("./playerButtons").Hotkeys;
  showReviewRating: boolean;
  reviewRatingSize: TextSize;
  showUpNext: boolean;
  /** Where the player's control bar sits. */
  controlsPosition: "bottom-right" | "top-left" | "top-right";
}
