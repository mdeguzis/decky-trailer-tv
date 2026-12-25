import { callable } from "@decky/api";
import type { Settings, TrailerClip } from "./types";

export const getPlaylist = callable<[force_refresh?: boolean], TrailerClip[]>("get_playlist");
export const refreshPlaylist = callable<[], TrailerClip[]>("refresh_playlist");
export const getSettings = callable<[], Settings>("get_settings");
export interface SteamTag { tagid: number; name: string; }
export const getPopularTags = callable<[], SteamTag[]>("get_popular_tags");
/** Owned, barely played games for the "For you" source. Returns the stored count. */
export const setBacklog = callable<[appids: number[]], number>("set_backlog");
/** The wishlist read from the logged-in store data (works when it is private). */
export const setWishlist = callable<[appids: number[]], number>("set_wishlist");
export const setOwned = callable<[games: number[], apps: number[], played: number[]], number>("set_owned");

export interface PlaylistInfo {
  source: string;
  built_for: string;
  tags: SteamTag[];
  count: number;
  candidates: number;
  building: boolean;
  built_at: number;
  from_cache: boolean;
  foryou: { wishlist?: number; backlog?: number };
  backlog_sent: number;
  /** Games looked at so far in this build (candidates are games, not trailers). */
  checked?: number;
  cache?: {
    list_from_cache: boolean;
    list_age_s: number | null;
    list_ttl_s: number;
    tags_cached: number;
    preloaded_sources: number;
  };
  /** One row per source, most played first. */
  preload?: PreloadRow[];
}

export interface PreloadRow {
  source: string;
  uses: number;
  state:
    | "not started"
    | "not preloaded"
    | "queued"
    | "loading"
    | "ready"
    | "failed"
    | "skipped"
    | "waiting"
    | "playing"
    | "off";
  clips?: number;
  candidates?: number;
  reason?: string;
}
export const getPlaylistInfo = callable<[], PlaylistInfo>("get_playlist_info");
export const setSettings = callable<[partial: Partial<Settings>], Settings>("set_settings");

export interface DimSettings {
  battery: number | null;
  ac: number | null;
  source: string | null;
}
export const getDimSettings = callable<[], DimSettings>("get_dim_settings");

export interface Backlight {
  raw: number | null;
  max: number | null;
  ratio: number | null;
  path: string | null;
}
export const getBacklight = callable<[], Backlight>("get_backlight");

export const nudgeInput = callable<[], { ok: boolean; error?: string }>("nudge_input");
export const stopKeepAwake = callable<[], void>("stop_keep_awake");
export const disableDim = callable<[], { ok: boolean; previous?: unknown; error?: string }>("disable_dim");
export const restoreDim = callable<[], { ok: boolean }>("restore_dim");

export interface LockScreenSettings { has_pin: boolean; source: string | null; }
export const getLockScreenSettings = callable<[], LockScreenSettings>("get_lock_screen_settings");
export const lockScreen = callable<[], { ok: boolean; error?: string }>("lock_screen");

export const isPlaylistBuilding = callable<[], boolean>("is_playlist_building");
export const getPlaylistCount = callable<[], number>("get_playlist_count");
export interface NetworkStatus { online: boolean; detail: string; checked_at: number; }
export interface BuildStatus {
  building: boolean;
  count: number;
  total: number;
  /** The last build's error while a retry is waiting (main.py get_build_status). */
  error?: string | null;
  retry_in_s?: number | null;
  failures?: number;
  /** Last check of Steam's store; null until the first one finishes. */
  network?: NetworkStatus | null;
}
export const getBuildStatus = callable<[], BuildStatus>("get_build_status");
export const recordPlayedClip = callable<[appid: number, name: string], void>("record_played_clip");
export const getPlayedHistory = callable<[], { appid: number; name: string }[]>("get_played_history");
export const getPluginVersion = callable<[], string>("get_plugin_version");
/** Git commit SHA baked into this build (.build-commit), for update matching. */
export const getBuildCommit = callable<[], string>("get_build_commit");

export interface UpdateCheckResult {
  success: boolean;
  current_version: string;
  latest_version?: string;
  has_update?: boolean;
  zip_url?: string;
  asset_size?: number | null;
  release_url?: string;
  release_notes?: string;
  published_at?: string;
  channel?: string;
  error?: string;
}

export interface UpdateStatus {
  state: "idle" | "running" | "success" | "error";
  stage: "downloading" | "extracting" | null;
  downloaded_bytes: number | null;
  total_bytes: number | null;
  progress_fraction: number | null;
  version: string | null;
  error: string | null;
  started_at: number | null;
  finished_at: number | null;
}

export const checkForUpdate = callable<[channel: string], UpdateCheckResult>("check_for_update");
export const applyUpdate = callable<[zip_url: string, version: string], { ok: boolean; error?: string }>("apply_update");
export const getUpdateStatus = callable<[], UpdateStatus>("get_update_status");
export const cancelUpdate = callable<[], { ok: boolean }>("cancel_update");
export const restartPluginLoader = callable<[], { ok: boolean }>("restart_plugin_loader");

export interface BuildStamp { commit: string; version: string; }
/** restart_needed: the files on disk are newer than the running backend. */
export const getRuntimeStatus = callable<[], { loaded: BuildStamp; disk: BuildStamp; restart_needed: boolean }>(
  "get_runtime_status",
);

/** One release row for the release-notes carousel. */
export interface ReleaseRow {
  version: string;
  name: string;
  body: string;
  published_at: string;
  prerelease: boolean;
  developer?: boolean;
  html_url: string;
}

export const listReleases = callable<
  [limit: number, include_prereleases: boolean, channel: string],
  { success: boolean; releases: ReleaseRow[]; error?: string }
>("list_releases");

/** Tail of the plugin log file, for the in-plugin Logs tab. */
export const getLogContents = callable<[], string>("get_log_contents");

const logEventBackend = callable<[level: string, message: string, context?: object], void>("log_event");

/** Fire-and-forget structured log relayed to the Python logger. */
export function logEvent(
  level: "DEBUG" | "INFO" | "WARNING" | "ERROR",
  message: string,
  context?: object,
): void {
  void logEventBackend(level, message, context);
}
