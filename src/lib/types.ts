export type TrailerSource = "latest" | "popular" | "trending" | "random" | "tags" | "foryou";

export type UpdateChannel = "release" | "pre-release" | "developer";

// Keep-awake strategy to stop the OS dim/sleep during playback.
export type KeepAwakeStrategy = "off" | "brightness" | "uinput" | "settings";

export interface TrailerClip {
  appid: number;
  name: string;
  hls_url: string;
  thumbnail: string | null;
  /** Why it is in the playlist: "tag:<id>", "wishlist" or "backlog". */
  origin?: string;
}

export interface Settings {
  enabled: boolean;
  source: TrailerSource;
  audio: boolean;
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
  /** Player bar fades in on D-pad/A and hides after a few seconds; off keeps it visible. */
  autoHideControls: boolean;
  /** Green store button on the player that opens the playing game's store page. */
  showStoreLink: boolean;
  /** Where the player's control bar sits. */
  controlsPosition: "bottom-right" | "top-left" | "top-right";
}
