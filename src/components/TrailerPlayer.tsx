import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { DialogButton, findSP, Focusable, GamepadButton, Navigation, type GamepadEvent } from "@decky/ui";
import { FaBackward, FaBan, FaBookmark, FaFilm, FaForward, FaPause, FaPlay, FaRegBookmark, FaShoppingCart, FaSteam, FaApple, FaStepBackward, FaStepForward, FaVolumeMute, FaVolumeUp } from "react-icons/fa";
import { addToWishlist, getStoreOwnedApps, isOnWishlist, removeFromWishlist } from "../lib/wishlist";
import {
  ABOVE_BAR,
  BAR_PADDING_PX,
  BAR_SIDE_PX,
  EDGE,
  BOTTOM_BAR_HEIGHT,
  BOTTOM_BAR_OFFSET,
  CLUSTER_HEIGHT,
  idleOpacity,
  type ControlsIdle,
  noteOffsets,
  reviewFontSize,
  TITLE_MAX_CHARS,
  titleMaxWidth,
  truncateTitle,
  titleBlockBottom,
  titleFontSize,
  glyphPx,
  RATING_GAP,
} from "../lib/playerLayout";
import { openStorePage } from "../lib/steamStore";
import {
  isInLibrary,
  openLibraryPage,
  ownershipFor as clipOwnership,
  withoutDlcForUnowned,
  withoutOwned,
} from "../lib/library";
import { addSkipped, isSkipped, skipSets, withoutSkipped, type SkipSets } from "../lib/skipped";
import { attachButtonCatcher, createButtonCatcher, type CatchAllHost } from "../lib/buttonCatcher";
import { leaveTrailerTv } from "../lib/exitNavigation";
import {
  beginStoreVisit,
  discardStoreVisit,
  justExited,
  markExited,
  resumeIndex,
  takeStoreVisit,
  type StoreVisit,
} from "../lib/storeVisit";
import {
  CONTROLLER_REVEAL_DELAY_MS,
  EXIT_CONFIRM_MS,
  buttonLabel,
  cleanHotkeys,
  confirmsExit,
  isQuietInput,
  shortcutAction,
} from "../lib/playerButtons";
import { VOLUME_POPUP_MS, clampVolume, stepVolume, volumePopupView } from "../lib/volume";
import { getSystemVolume, setSystemVolume, watchSystemVolume } from "../lib/systemVolume";
import { findNavSoundPlayer, muteNavSounds } from "../lib/navSounds";
import { SEEK_STEP_SECONDS, formatTime, progressFraction, seekTarget } from "../lib/timecode";
import {
  getPlaylist,
  getSettings,
  getBacklight,
  getLockScreenSettings,
  nudgeInput,
  stopKeepAwake,
  recordPlayedClip,
  logEvent,
  setSettings as saveSettings,
} from "../lib/backend";
import {
  startControllerActivity,
  startControllerChanges,
  startBrightnessAudit,
  setSteamBrightness,
  suppressExitFor,
  exitSuppressed,
  lockSteamScreen,
  disableIdleDim,
  restoreIdleDim,
} from "../lib/steamPower";
import type { Settings, TrailerClip } from "../lib/types";
import { getBuildStatus, getPlaylistInfo, type BuildStatus, type PlaylistInfo } from "../lib/backend";
import { networkLine, playlistInfoLines, preloadLines, reviewText, upNextText, waitingText } from "../lib/playlistInfo";

// While there is nothing to play, check for new clips every second so a fresh
// build (For you, a new tag pick) starts within ~1s of its first batch instead
// of waiting out the 20s playback-time poll (seen on the Deck: ~20s).
const EMPTY_POLL_MS = 1000;
const PLAYING_POLL_MS = 20_000;
// While the backend is still building, pick up new clips this often.
const BUILDING_POLL_MS = 2000;

// Spinner keyframes, injected once.
const SPINNER_CSS = "@keyframes ttv-spin { to { transform: rotate(360deg); } }";
// Hotkey feedback: a tape-deck style icon in the bottom right that fades out.
const HOTKEY_FLASH_MS = 900;
// Inputs logged at INFO after start and after a controller change (traceInput).
const INPUT_TRACE_LIMIT = 20;
const HOTKEY_FLASH_CSS =
  "@keyframes ttv-flash { 0% { opacity: 0; transform: scale(0.85); } 15% { opacity: 1; transform: scale(1); } 70% { opacity: 1; } 100% { opacity: 0; } }";
type HotkeyIcon = "prev" | "next" | "rewind" | "forward" | "pause" | "play" | "muted" | "unmuted";

const UINPUT_NUDGE_MS = 5000;

// A black outline around white text so titles stay readable on white or bright
// trailer frames. CSS has no dependable outline for HTML text in Steam's CEF,
// so it is drawn as a ring of hard shadows (8 directions), plus the old soft
// drop shadow behind it.
function outline(px: number): string {
  const d = [-px, 0, px];
  const ring = d
    .flatMap((x) => d.map((y) => [x, y]))
    .filter(([x, y]) => x !== 0 || y !== 0)
    .map(([x, y]) => `${x}px ${y}px 0 #000`);
  return [...ring, "0 2px 10px rgba(0,0,0,0.95)"].join(", ");
}
const TITLE_OUTLINE = outline(2);
const INFO_OUTLINE = outline(1);

/** Advance a playlist cursor, wrapping at the end. Empty playlist -> 0. */
function nextIndex(current: number, length: number): number {
  if (length <= 0) return 0;
  return (current + 1) % length;
}

/** Step back, wrapping to the end. Empty playlist -> 0. */
function prevIndex(current: number, length: number): number {
  if (length <= 0) return 0;
  return (current - 1 + length) % length;
}

// Steam's Game Mode palette: solid dark bar, slate buttons, and the white
// focus fill Steam uses on its own dialog buttons. Translucent buttons over
// a bright trailer were unreadable (Deck screenshot 2026-11-29), and a fixed
// background hid Steam's focus highlight, so focus is drawn here.
const STEAM = {
  bar: "#171a21",
  barBorder: "rgba(255,255,255,0.12)",
  button: "#3d4450",
  text: "#dcdedf",
  focusBg: "#ffffff",
  focusText: "#0e141b",
} as const;

const controlButton = (focused: boolean): React.CSSProperties => ({
  minWidth: 0,
  width: 104,
  padding: "10px 0",
  fontSize: 15,
  fontWeight: 600,
  border: "none",
  borderRadius: 4,
  background: focused ? STEAM.focusBg : STEAM.button,
  color: focused ? STEAM.focusText : STEAM.text,
  boxShadow: focused ? "0 0 0 2px #1a9fff" : "none",
});

type ControlId = "prev" | "pause" | "next" | "mute" | "skip" | "store" | "wishlist";

// Steam store's blue wishlist button (btnv6_blue_hoverfade).
const wishlistButton = (focused: boolean): React.CSSProperties => ({
  minWidth: 0,
  width: 38,
  height: 32,
  padding: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 13,
  border: "none",
  borderRadius: 4,
  // Solid like the other buttons; the store's translucent blue looked faded
  // over the trailer (Deck screenshot 2026-12-05).
  background: focused ? "linear-gradient(-60deg, #417a9b 5%, #67c1f5 95%)" : STEAM.button,
  color: focused ? "#ffffff" : "#67c1f5",
  boxShadow: focused ? "0 0 0 2px #ffffff" : "none",
});

// Compact icon buttons in Steam's Game Mode blue: blue glyph on the dark slate,
// solid blue with a white glyph when focused.
const STEAM_BLUE = "#1a9fff";
const iconButton = (focused: boolean): React.CSSProperties => ({
  minWidth: 0,
  width: 38,
  height: 32,
  padding: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 13,
  border: "none",
  borderRadius: 4,
  background: focused ? STEAM_BLUE : STEAM.button,
  color: focused ? "#ffffff" : STEAM_BLUE,
  boxShadow: focused ? "0 0 0 2px #ffffff" : "none",
});

// Smaller icon buttons for the bottom bar.
const barButton = (focused: boolean): React.CSSProperties => ({
  ...iconButton(focused),
  width: 34,
  height: 30,
  fontSize: 12,
});

// Steam store's green "Add to Cart" button (btn_green_steamui).
const storeButton = (focused: boolean): React.CSSProperties => ({
  ...controlButton(false),
  width: "auto",
  height: 32,
  padding: "0 10px",
  fontSize: 13,
  display: "flex",
  alignItems: "center",
  gap: 5,
  background: focused
    ? "linear-gradient(to right, #8ed629 5%, #6aa621 95%)"
    : "linear-gradient(to right, #75b022 5%, #588a1b 95%)",
  color: focused ? "#ffffff" : "#d2efa9",
  boxShadow: focused ? "0 0 0 2px #1a9fff" : "none",
});

// Store and wishlist sized for the bottom bar's 30px buttons.
const barStoreButton = (focused: boolean): React.CSSProperties => ({
  ...storeButton(focused),
  height: 30,
  padding: "0 9px",
  fontSize: 12,
});
const barWishlistButton = (focused: boolean): React.CSSProperties => ({
  ...wishlistButton(focused),
  width: 34,
  height: 30,
  fontSize: 12,
});

// DialogButton's typings omit onFocus/onBlur, which it passes through.
const TtButton = DialogButton as React.ComponentType<
  React.ComponentProps<typeof DialogButton> & {
    onFocus?: () => void;
    onBlur?: () => void;
    onWheel?: (e: React.WheelEvent) => void;
  }
>;

// Ignore input for a moment after launch so the button/tap that started the
// screensaver doesn't immediately dismiss it.
const INPUT_GRACE_MS = 700;

type StorePage = "store" | "library";

// Game title size and the title block's position: titleFontSize and
// titleBlockBottom in playerLayout (they follow Info text size).
// Top of the shortcut flash icon (pause, skip, seek, mute) in the top right corner.
const FLASH_TOP_PX = 36;

// Title icon: "In Library" is the store's capsule flag, dark bars on #4F95BD
// (sampled from the store and .ds_owned_flag in store.css, 2026-12-05).
// Wishlisted is a plain white bookmark like the platform icons (the store's
// flag is a white star on #03628b; the bookmark matches the player's button).
const OWNED_BADGES = {
  library: { background: "#4F95BD", color: "#111111", label: "In your library" },
  wishlist: { label: "On your wishlist" },
} as const;
// Platform icons left of the rating, in the order and names the store uses
// (Steam shows its own logo for SteamOS + Linux).
const PLATFORM_LABELS = { windows: "Windows", mac: "macOS", linux: "SteamOS + Linux" } as const;
// A plain white glyph in the same box as Badge, with a shadow so it reads
// over video: the platform icons and the wishlist bookmark.
function Glyph({
  fontPx,
  gapPx = 0,
  title,
  children,
}: {
  fontPx: number;
  gapPx?: number;
  title: string;
  children: React.ReactNode;
}) {
  const h = glyphPx(fontPx);
  return (
    <span
      title={title}
      style={{
        // An inline-block with only the svg in it has its bottom on the
        // baseline, so the glyph spans exactly baseline to cap height.
        display: "inline-block",
        height: h,
        fontSize: h,
        lineHeight: 0,
        verticalAlign: "baseline",
        marginRight: gapPx,
        color: "#ffffff",
        filter: "drop-shadow(0 0 1px #000) drop-shadow(0 0 2px #000)",
      }}
    >
      {children}
    </span>
  );
}

// FaApple's drawing spans y 32..480 of its 512 box (87.5%, 6% gap below);
// FaSteam spans 8..504 (97%). Scale it to match and drop it onto the baseline.
const APPLE_GLYPH_SCALE = 1.1;
const APPLE_GLYPH_DROP = "5.5%";

// A base game's name for "DLC for <game>": Steam's own app overview when you
// have it, else the app id.
function baseGameName(appid: number): string {
  try {
    const overview = (globalThis as { appStore?: { GetAppOverviewByAppID?: (id: number) => { display_name?: string } | null } })
      .appStore?.GetAppOverviewByAppID?.(appid);
    if (overview?.display_name) return overview.display_name;
  } catch {
    /* fall back to the id */
  }
  return `App ${appid}`;
}

// The store's flat four-pane Windows logo (react-icons' FaWindows is the
// older slanted one).
function WindowsIcon() {
  return (
    <svg viewBox="0 0 16 16" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <rect x="0" y="0" width="7.4" height="7.4" />
      <rect x="8.6" y="0" width="7.4" height="7.4" />
      <rect x="0" y="8.6" width="7.4" height="7.4" />
      <rect x="8.6" y="8.6" width="7.4" height="7.4" />
    </svg>
  );
}
// Longest the title waits for the wishlist check before showing without it.
const OWNERSHIP_WAIT_MS = 1500;
// Longest a playlist load waits for the store's owned-apps list (DLC ownership).
const STORE_OWNED_WAIT_MS = 3000;
// Space between the title badge (1em of the title font) and the title text.
const OWNERSHIP_ICON_GAP = 10;

// A square glyph badge like the store's capsule flags. Used for the library
// / wishlist badge before the title and the platform badges before the
// rating, so they all share one size, shape and shadow.
function Badge({
  fontPx,
  gapPx = 0,
  background,
  color,
  title,
  children,
}: {
  fontPx: number;
  gapPx?: number;
  background: string;
  color: string;
  title: string;
  children: React.ReactNode;
}) {
  const box = glyphPx(fontPx);
  return (
    <span
      title={title}
      style={{
        // Same box as Glyph: cap height, bottom on the baseline. overflow:
        // hidden makes an inline-block's baseline its bottom edge.
        display: "inline-block",
        overflow: "hidden",
        width: box,
        height: box,
        verticalAlign: "baseline",
        marginRight: gapPx,
        borderRadius: 2,
        background,
        color,
        boxShadow: "0 0 6px rgba(0,0,0,0.9)",
        textShadow: "none",
      }}
    >
      <span
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          fontSize: Math.round(box * 0.7),
        }}
      >
        {children}
      </span>
    </span>
  );
}

// Three stacked bars, like the icon the Steam store shows next to "In
// Library". Steam's own Library icon (IconsModule.Library, the main menu) is
// a 2x2 grid, so this is drawn here.
function LibraryIcon() {
  return (
    <svg viewBox="0 0 16 16" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <rect x="1" y="2" width="14" height="2.6" rx="1" />
      <rect x="1" y="6.7" width="14" height="2.6" rx="1" />
      <rect x="1" y="11.4" width="14" height="2.6" rx="1" />
    </svg>
  );
}

// Auto-hide: the bar fades out after this long without input.
const CONTROLS_HIDE_MS = 3500;
// Pausing brings the bar up (time code and progress) for a bit longer.
const PAUSE_REVEAL_MS = 5000;

export function TrailerPlayer() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [clips, setClips] = useState<TrailerClip[]>([]);
  const [index, setIndex] = useState(0);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [buildStatus, setBuildStatus] = useState<BuildStatus | null>(null);
  const clipCountRef = useRef(0);
  // Control bar visibility (auto-hide, like Steam's video player).
  const [barVisible, setBarVisible] = useState(false);
  const barVisibleRef = useRef(false);
  const hideTimerRef = useRef<number | undefined>(undefined);
  const idleModeRef = useRef<ControlsIdle>("hide");
  const revealRef = useRef<(source: string, hideAfterMs?: number) => void>(() => {});
  const exitRef = useRef<(source: string) => void>(() => {});
  const [paused, setPaused] = useState(false);
  // Position and length of the playing trailer, for the time code and progress bar.
  const [progress, setProgress] = useState<{ t: number; d: number }>({ t: 0, d: 0 });
  // Sound on/off from the bar. Kept out of `settings` so toggling it doesn't
  // reload the clip (the hls effect depends on settings); saved as "audio".
  const [muted, setMuted] = useState(true);
  const mutedRef = useRef(true);
  // Volume 0-100 (saved as "volume"). With the speaker button highlighted,
  // up/down change it and bring up the slider; a press mutes or unmutes.
  const [volume, setVolume] = useState(100);
  const volumeRef = useRef(100);
  const [volumePopup, setVolumePopup] = useState(false);
  const volumePopupTimerRef = useRef<number | undefined>(undefined);
  const volumeSaveTimerRef = useRef<number | undefined>(undefined);
  // "Volume controls system volume": the output device the slider drives
  // (null while off or unavailable, which falls back to the video's volume).
  const systemVolumeDeviceRef = useRef<number | null>(null);
  const stopSystemVolumeRef = useRef<(() => void) | null>(null);
  // Content controls > Skip games I already own, read once the settings load.
  const skipOwnedRef = useRef(false);
  // Apps the account owns per the store, DLC included (Steam's library list
  // has no DLC). Null until loaded or when the store can't be read.
  const storeOwnedRef = useRef<Set<number> | null>(null);
  // Do you own this app? The store's list when it has loaded (it's right for
  // games and DLC alike), else Steam's library collection.
  const ownsAppRef = useRef<(appid: number) => boolean | null>(() => null);
  ownsAppRef.current = (appid: number) =>
    storeOwnedRef.current ? storeOwnedRef.current.has(appid) : isInLibrary(appid);
  // Content > Only DLC for games I own.
  const dlcOnlyRef = useRef(true);
  // Games banned with the stop-sign button (settings.skippedGames).
  const skippedRef = useRef<SkipSets>(skipSets([]));
  // Debug overlay: the last button the player saw, so a new controller's
  // buttons (a PS4 / PS5 touchpad click, back grips) can be identified.
  const [lastInput, setLastInput] = useState<string>("none yet");
  // For the debug overlay: what the volume slider drives, and the nav sounds.
  const [volumeTarget, setVolumeTarget] = useState("app");
  // An outside system volume change (Deck volume buttons, QAM slider) shown
  // on the slider; null while it shows the slider's own volume.
  const [popupSystemLevel, setPopupSystemLevel] = useState<number | null>(null);
  const [navSoundsState, setNavSoundsState] = useState("on");
  const [focusedControl, setFocusedControl] = useState<ControlId | null>(null);
  // Last hotkey or D-pad volume press; Steam's controller activity signal
  // that comes with it must not bring the bar up.
  const quietInputAtRef = useRef<number | null>(null);
  const softRevealTimerRef = useRef<number | undefined>(undefined);
  // Reveal for inputs that may turn out to be a hotkey: Steam's controller
  // signal (no button id) and a button gaining focus, which the first press
  // after the screensaver starts does before onButtonDown runs. Wait a moment
  // and skip it if a hotkey or D-pad volume press landed meanwhile.
  // The first INPUT_TRACE_LIMIT inputs after start, and again after a
  // controller connects, go to the log at INFO (DEBUG isn't written on most
  // installs). A controller that slept and woke during the screensaver left
  // the player not reacting (Bazzite 2026-12-01) with nothing in the log.
  const inputTraceLeftRef = useRef(INPUT_TRACE_LIMIT);
  const barRef = useRef<HTMLDivElement | null>(null);
  const traceInput = (what: string, ctx: Record<string, unknown> = {}) => {
    if (inputTraceLeftRef.current <= 0) return;
    inputTraceLeftRef.current -= 1;
    logEvent("INFO", "player input", { what, barVisible: barVisibleRef.current, ...ctx });
  };
  const traceInputRef = useRef(traceInput);
  traceInputRef.current = traceInput;
  // Set while the player gives the bar focus itself on start (see the
  // initial-focus effect); that focus isn't input and must not show the bar.
  const initialFocusRef = useRef(false);
  // Where to pick up after coming back from the store page (openStore).
  const resumeRef = useRef<StoreVisit | null>(null);
  const softRevealRef = useRef<(source: string) => void>(() => {});
  softRevealRef.current = (source: string) => {
    if (source === "focus" && initialFocusRef.current) {
      initialFocusRef.current = false;
      return;
    }
    if (source === "focus") traceInputRef.current("focus");
    window.clearTimeout(softRevealTimerRef.current);
    softRevealTimerRef.current = window.setTimeout(() => {
      if (isQuietInput(quietInputAtRef.current, Date.now())) {
        logEvent("DEBUG", "player reveal skipped after quiet input", { source });
        return;
      }
      revealRef.current(source);
    }, CONTROLLER_REVEAL_DELAY_MS);
  };
  const [hotkeyFlash, setHotkeyFlash] = useState<{ icon: HotkeyIcon; key: number } | null>(null);
  // "Press B again to exit": when the first B landed, and the prompt.
  const exitArmedAtRef = useRef<number | null>(null);
  const [exitPrompt, setExitPrompt] = useState(false);
  const exitPromptTimerRef = useRef<number | undefined>(undefined);
  const hotkeyFlashTimerRef = useRef<number | undefined>(undefined);
  // Wishlist state of the playing game: null = unknown, and a short notice.
  const [wishlisted, setWishlisted] = useState<boolean | null>(null);
  const [wishlistNote, setWishlistNote] = useState<string | null>(null);
  // Store page to open once this route has unmounted (see openStore).
  const pendingStoreRef = useRef<{ page: StorePage; appid: number } | null>(null);
  // The playing game is in the user's library: the bookmark becomes a
  // library button that opens its library page.
  const [inLibrary, setInLibrary] = useState(false);
  // A DLC whose base game you own (debug overlay).
  const [baseGameOwned, setBaseGameOwned] = useState(false);
  // Which game's library / wishlist check has finished (or timed out), so the
  // title and its icon can appear together instead of the icon popping in.
  const [ownershipFor, setOwnershipFor] = useState<number | null>(null);
  // Debug: what the playlist was built from (Settings > Debug > Show playlist info).
  const [playlistInfo, setPlaylistInfo] = useState<PlaylistInfo | null>(null);
  const failuresRef = useRef(0);
  const knownAppidsRef = useRef<Set<number>>(new Set());
  const hasPinRef = useRef(false);
  const startedRef = useRef(false);
  // Live diagnostics for the on-screen debug overlay (debug mode only).
  const [brightnessLevel, setBrightnessLevel] = useState<number | null>(null);
  const [backlightRatio, setBacklightRatio] = useState<number | null>(null);
  const [dimCount, setDimCount] = useState(0);

  // Input works like Steam's video player: the D-pad, A, a touch or the mouse
  // fade the control bar in; B, X (unless Button shortcuts is on), Y, the menu
  // buttons or Escape close the screensaver (exitWithLock). Steam's controller
  // signal carries no button id, so it only reveals; the exits come from the
  // bar's Focusable handlers.
  useEffect(() => {
    const armAt = Date.now() + INPUT_GRACE_MS;
    const onReveal = (source: string) => {
      // Ignore our own injected uinput nudge (the "input TT ignores").
      if (Date.now() < armAt || exitSuppressed()) return;
      traceInputRef.current(source);
      if (source !== "controller") {
        revealRef.current(source);
        return;
      }
      softRevealRef.current(source);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitRef.current("keyboard Escape");
      else onReveal("keydown");
    };
    const domEvents: (keyof WindowEventMap)[] = ["mousemove", "wheel", "touchstart", "pointerdown"];
    const onDom = (e: Event) => onReveal(e.type);
    // The player is drawn in the Big Picture window, not the SharedJSContext
    // window this code runs in, so touch/mouse/keys arrive there. Listening on
    // `window` alone never saw them (checked on the Deck 2026-11-29).
    let sp: Window | null = null;
    try {
      sp = findSP();
    } catch {
      sp = null;
    }
    const targets = Array.from(new Set([window, sp].filter((w): w is Window => !!w)));
    for (const t of targets) {
      domEvents.forEach((evt) => t.addEventListener(evt, onDom, true));
      t.addEventListener("keydown", onKey, true);
    }
    logEvent("DEBUG", "player input listeners", { windows: targets.length, bigPicture: !!sp && sp !== window });
    let stopController = startControllerActivity(() => onReveal("controller"));
    // A controller that reconnects is a new device to Steam; register the
    // activity listener again and log where focus is.
    const stopChanges = startControllerChanges((kind) => {
      stopController();
      stopController = startControllerActivity(() => onReveal("controller"));
      inputTraceLeftRef.current = INPUT_TRACE_LIMIT;
      let focusInBar: boolean | null = null;
      let focused = "";
      try {
        const doc = (sp ?? window).document;
        const el = doc.activeElement as HTMLElement | null;
        focusInBar = !!(el && barRef.current?.contains(el));
        focused = el ? `${el.tagName}.${String(el.className).slice(0, 40)}` : "";
      } catch {
        /* diagnostics only */
      }
      logEvent("INFO", "controller change while playing", {
        kind, barVisible: barVisibleRef.current, focusInBar, focused, reRegistered: true,
      });
    });

    return () => {
      for (const t of targets) {
        domEvents.forEach((evt) => t.removeEventListener(evt, onDom, true));
        t.removeEventListener("keydown", onKey, true);
      }
      stopController();
      stopChanges();
      window.clearTimeout(softRevealTimerRef.current);
      window.__TRAILER_TV_ON_EXIT__?.();
      // The route is gone now, so this Back can no longer close the store.
      const pending = pendingStoreRef.current;
      if (pending != null) {
        pendingStoreRef.current = null;
        window.setTimeout(() => {
          logEvent("INFO", `${pending.page} page: opening after player closed`, { appid: pending.appid });
          if (pending.page === "library") openLibraryPage(pending.appid);
          else openStorePage(pending.appid);
        }, 50);
      }
    };
  }, []);

  // Screen Wake Lock: the standard browser API for "keep the display on during
  // playback". Untested whether CEF's wake lock reaches gamescope's backlight
  // idle, but it is cheap and the correct semantic. Re-acquire on visibility
  // return (wake locks auto-release when the page is hidden).
  useEffect(() => {
    let lock: { release?: () => Promise<void> | void } | null = null;
    let released = false;
    const request = async () => {
      const wl = (navigator as any).wakeLock;
      if (!wl?.request) {
        logEvent("INFO", "wakeLock unavailable", { hasNavigatorWakeLock: !!wl });
        return;
      }
      try {
        lock = await wl.request("screen");
        logEvent("INFO", "wakeLock acquired", { type: "screen" });
      } catch (e) {
        logEvent("WARNING", "wakeLock request failed", { error: String(e) });
      }
    };
    void request();
    const onVis = () => {
      if (document.visibilityState === "visible" && !released) void request();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", onVis);
      try {
        void lock?.release?.();
      } catch {
        /* ignore */
      }
      logEvent("INFO", "wakeLock released (exit)");
    };
  }, []);

  // KEEP-AWAKE + DIM AUDIT. The sysfs backlight poll always runs and logs real
  // dims (RegisterForBrightnessChanges is blind to them), so we can SEE which
  // strategy actually holds the screen. The strategy then acts:
  //   - brightness: re-assert the user's brightness setting on a drop
  //   - uinput: emit a real input nudge to reset gamescope idle (prevents dim
  //             AND screen-off AND suspend), suppressing self-exit around it
  //   - off: audit only
  const strategy = settings?.keepAwakeStrategy ?? "uinput";
  useEffect(() => {
    if (!settings) return;
    logEvent("INFO", "keep-awake started", { strategy });
    let baselineRaw: number | null = null;
    let savedBrightness: number | null = null;
    let cancelled = false;

    // Brightness level (0-1) via SteamClient -- works on any platform, unlike the
    // Deck-only sysfs backlight read. Logged on change and shown in the overlay.
    const stopBrightness = startBrightnessAudit((data) => {
      if (typeof data?.flBrightness === "number") {
        setBrightnessLevel(data.flBrightness);
        logEvent("INFO", "brightness changed", {
          level: data.flBrightness,
          source: "SteamClient.System.Display.RegisterForBrightnessChanges",
          field: "flBrightness",
        });
        if (data.flBrightness > 0) savedBrightness = data.flBrightness;
      }
    });

    const poll = async () => {
      const bl = await getBacklight();
      if (cancelled || bl.raw === null) return;
      setBacklightRatio(bl.ratio);
      if (baselineRaw === null || bl.raw > baselineRaw) {
        baselineRaw = bl.raw;
        return;
      }
      if (bl.raw < baselineRaw * 0.9) {
        setDimCount((n) => n + 1);
        logEvent("WARNING", "DIM during Trailer TV (backlight dropped)", {
          fromRaw: baselineRaw,
          toRaw: bl.raw,
          ratio: bl.ratio,
          strategy,
        });
        if (strategy === "brightness" && savedBrightness !== null) {
          setSteamBrightness(savedBrightness);
        }
      }
    };
    void poll();
    const auditId = window.setInterval(() => void poll(), 1500);

    // settings route: raise the idle dim timeout + disable adaptive brightness
    // live via SteamClient.System.UpdateSettings so gamescope never dims us.
    if (strategy === "settings") {
      void disableIdleDim().then((r) =>
        logEvent(r.ok ? "INFO" : "WARNING", "disable_dim (UpdateSettings)", r as object),
      );
    }

    // uinput nudge loop.
    let nudgeId = 0;
    if (strategy === "uinput") {
      let nudgeCount = 0;
      const nudge = async () => {
        suppressExitFor(700);
        const r = await nudgeInput();
        nudgeCount += 1;
        // Log first few + every 12th (~once/min) at INFO so we confirm it runs.
        if (nudgeCount <= 3 || nudgeCount % 12 === 0) {
          logEvent("INFO", "uinput nudge", { ...r, n: nudgeCount });
        }
      };
      void nudge();
      nudgeId = window.setInterval(() => void nudge(), UINPUT_NUDGE_MS);
    }

    return () => {
      cancelled = true;
      window.clearInterval(auditId);
      if (nudgeId) window.clearInterval(nudgeId);
      stopBrightness();
      if (strategy === "uinput") void stopKeepAwake();
      if (strategy === "settings") {
        const r = restoreIdleDim();
        logEvent(r.ok ? "INFO" : "WARNING", "restore_dim (UpdateSettings)", r as object);
      }
      logEvent("INFO", "keep-awake stopped", { strategy });
    };
  }, [settings, strategy]);

  // Debug info every 2s. Builds take ~5s, so a slower settled rate missed
  // them entirely (Deck, 2026-11-29); the call is in-memory and cheap.
  useEffect(() => {
    if (!settings?.showPlaylistInfo) return;
    let cancelled = false;
    let timer: number | undefined;
    const load = () =>
      getPlaylistInfo()
        .then((info) => {
          if (cancelled) return;
          setPlaylistInfo(info);
          timer = window.setTimeout(load, 2000);
        })
        .catch((e) => {
          logEvent("WARNING", "get_playlist_info failed", { error: String(e) });
          if (!cancelled) timer = window.setTimeout(load, 10000);
        });
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [settings?.showPlaylistInfo]);

  // Steam's route wrapper keeps a transform for about 10s after the route
  // opens (its opening animation, then an identity matrix until its class
  // goes). A transformed ancestor makes our fixed, z-index 99999 player stack
  // inside it, under Steam's own top bar and button hints (z-index 7000), so
  // those showed over the screensaver for the first ~10s (Deck 2026-12-05,
  // .P6bKJOwuOC8- traced over CEF). Override the transform on those wrappers
  // while the player is up and put it back after. Moving the player to the
  // body with a portal fixed the stacking but broke all controller input:
  // Steam only sends gamepad events inside its nav root.
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const overridden: { el: HTMLElement; prev: string; prevPriority: string }[] = [];
    const clear = (when: string) => {
      const root = rootRef.current;
      const body = root?.ownerDocument?.body;
      let added = 0;
      for (let n = root?.parentElement ?? null; n && n !== body; n = n.parentElement) {
        if (overridden.some((o) => o.el === n)) continue;
        const view = n.ownerDocument.defaultView;
        if (!view || view.getComputedStyle(n).transform === "none") continue;
        overridden.push({ el: n, prev: n.style.getPropertyValue("transform"), prevPriority: n.style.getPropertyPriority("transform") });
        n.style.setProperty("transform", "none", "important");
        added += 1;
      }
      if (added) logEvent("INFO", "player: cleared transform on route wrapper", { when, count: added, total: overridden.length });
    };
    clear("mount");
    const timers = [100, 400, 1000].map((ms) => window.setTimeout(() => clear(`${ms}ms`), ms));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      for (const o of overridden) {
        if (o.prev) o.el.style.setProperty("transform", o.prev, o.prevPriority);
        else o.el.style.removeProperty("transform");
      }
    };
  }, []);

  // Load playlist + settings on mount; the backend may return a partial list while
  // the background fill is running, so we also poll to append new clips as they arrive.
  useEffect(() => {
    // Back landed on another Trailer TV page right after an exit: keep going
    // back instead of starting a new session.
    if (justExited()) {
      logEvent("INFO", "player: mounted right after an exit, going back again", { path: window.location.pathname });
      markExited();
      Navigation.NavigateBack();
      return;
    }
    // Back from the store page (see openStore): same session, same trailer.
    const visit = takeStoreVisit();
    if (visit) window.__TRAILER_TV_ON_RESUME__?.();
    void (async () => {
      try {
        const [loaded, s, lock] = await Promise.all([getPlaylist(false), getSettings(), getLockScreenSettings()]);
        let pl = loaded;
        setSettings(s);
        mutedRef.current = !s.audio;
        setMuted(!s.audio);
        volumeRef.current = clampVolume(s.volume);
        setVolume(volumeRef.current);
        if (s.systemVolume) void attachSystemVolume();
        pl.forEach((c) => knownAppidsRef.current.add(c.appid));
        // Content controls > Skip games I already own. Owned clips stay "known" so
        // later polls don't add them back.
        skipOwnedRef.current = !!s.skipOwnedGames;
        skippedRef.current = skipSets(s.skippedGames ?? []);
        dlcOnlyRef.current = s.dlcOnlyForOwned !== false;
        // Ownership comes from the store's owned-apps list (Steam's library
        // collection also lists games you don't own). Wait for it briefly
        // when it decides what plays, otherwise fill it in the background.
        const ownedApps = getStoreOwnedApps().then((apps) => {
          storeOwnedRef.current = apps;
          if (!apps) logEvent("DEBUG", "store owned apps unavailable, falling back to the library collection", {});
          return apps;
        });
        if (skipOwnedRef.current || dlcOnlyRef.current) {
          await Promise.race([ownedApps, new Promise((r) => window.setTimeout(r, STORE_OWNED_WAIT_MS))]);
        }
        const notSkipped = withoutDlcForUnowned(
          withoutSkipped(pl, skippedRef.current),
          dlcOnlyRef.current,
          ownsAppRef.current,
        );
        if (notSkipped.length !== pl.length) {
          logEvent("INFO", "playlist: left out skipped games and DLC for games you don't own", {
            left: pl.length - notSkipped.length,
            source: "settings.skippedGames, settings.dlcOnlyForOwned",
          });
        }
        const owned = withoutOwned(
          notSkipped,
          skipOwnedRef.current,
          clipOwnership(notSkipped, storeOwnedRef.current, ownsAppRef.current),
        );
        if (owned.skipped) {
          logEvent("INFO", "playlist: skipped games you own", {
            skipped: owned.skipped, kept: owned.kept.length,
            source: storeOwnedRef.current ? "store rgOwnedApps" : "collectionStore.allAppsCollection",
          });
        }
        pl = owned.kept;
        setClips(pl);
        hasPinRef.current = lock.has_pin;
        // Start on a random clip so repeated fires don't always begin the same.
        let startIndex = 0;
        const resumeAt = visit ? resumeIndex(pl, visit) : -1;
        if (!startedRef.current && pl.length > 0) {
          startedRef.current = true;
          startIndex = resumeAt >= 0 ? resumeAt : Math.floor(Math.random() * pl.length);
          if (resumeAt >= 0) resumeRef.current = visit;
          setIndex(startIndex);
        }
        if (visit) {
          logEvent("INFO", "player back from store page", {
            appid: visit.appid, seconds: Math.round(visit.time), found: resumeAt >= 0, index: resumeAt,
          });
        }
        logEvent("INFO", "TrailerPlayer mounted", {
          source: s.source,
          count: pl.length,
          lockOnExit: lock.has_pin,
          startIndex,
        });
      } finally {
        setLoading(false);
      }
    })();

    // Append newly-built clips without disrupting playback. Fast while empty,
    // slow once something is playing.
    let cancelled = false;
    let timer: number | undefined;
    const mountedAt = Date.now();
    // Build status rides along every poll so a running build is noticed and
    // its new clips picked up every 2s (the trailer count climbs), instead of
    // only every 20s.
    let building = false;
    const poll = () => {
      const work = Promise.all([getPlaylist(false), getBuildStatus()]).then(([pl, st]) => {
        setBuildStatus(st);
        building = st.building;
        return pl;
      });
      void work
        .then((pl) => {
          if (cancelled) return;
          setClips((prev) => {
            const fresh = pl.filter((c) => !knownAppidsRef.current.has(c.appid));
            fresh.forEach((c) => knownAppidsRef.current.add(c.appid));
            const incoming = withoutOwned(
              withoutDlcForUnowned(withoutSkipped(fresh, skippedRef.current), dlcOnlyRef.current, ownsAppRef.current),
              skipOwnedRef.current,
              clipOwnership(fresh, storeOwnedRef.current, ownsAppRef.current),
            ).kept;
            if (incoming.length === 0) return prev;
            const next = [...prev, ...incoming];
            if (prev.length === 0) {
              // First clips of a fresh build: start somewhere random, like mount does.
              startedRef.current = true;
              setIndex(Math.floor(Math.random() * next.length));
              logEvent("INFO", "first clips arrived", { count: next.length, waitedMs: Date.now() - mountedAt });
            } else {
              logEvent("DEBUG", "playlist poll: appended clips", { added: incoming.length, total: next.length });
            }
            return next;
          });
        })
        .catch((e) => logEvent("WARNING", "playlist poll failed", { error: String(e) }))
        .finally(() => {
          if (!cancelled) {
            const delay = clipCountRef.current === 0 ? EMPTY_POLL_MS : building ? BUILDING_POLL_MS : PLAYING_POLL_MS;
            timer = window.setTimeout(poll, delay);
          }
        });
    };
    timer = window.setTimeout(poll, EMPTY_POLL_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    clipCountRef.current = clips.length;
  }, [clips.length]);

  // The player controls always hide when idle, and the title and rating swap
  // with them (2026-12-05). controlsIdle, titleIdle and ratingIdle stay in
  // saved settings but are no longer used; the hide / fade / stay options
  // were dropped.

  // Show the bar and restart its hide timer.
  revealRef.current = (source: string, hideAfterMs = CONTROLS_HIDE_MS) => {
    window.clearTimeout(hideTimerRef.current);
    if (!barVisibleRef.current) {
      barVisibleRef.current = true;
      setBarVisible(true);
      logEvent("DEBUG", "player controls shown", { source });
    }
    if (idleModeRef.current !== "show") {
      hideTimerRef.current = window.setTimeout(() => {
        barVisibleRef.current = false;
        setBarVisible(false);
      }, hideAfterMs);
    }
  };

  // Every way out of the screensaver: lock first when a PIN is set, then leave.
  exitRef.current = (source: string) => {
    logEvent("INFO", "screensaver exited by input", { source, lockPending: hasPinRef.current });
    // Lock via Steam's client-side PIN overlay (window.securitystore). The old
    // backend loginctl/dbus path returns ok but never renders the lock screen in
    // Game Mode. lockSteamScreen no-ops when no PIN is set.
    const r = lockSteamScreen();
    logEvent(r.ok ? "INFO" : "WARNING", "lock_screen result", { ...r, hadPin: hasPinRef.current });
    // Leaving for good: drop any store trip, and let a player that Back lands
    // on (a stacked Trailer TV page) know to keep going (see justExited).
    discardStoreVisit();
    markExited();
    leaveTrailerTv({
      navigateBack: () => Navigation.NavigateBack(),
      currentPath: () => window.location.pathname,
      schedule: (fn, ms) => window.setTimeout(fn, ms),
      onHop: (path, hopsLeft) => {
        logEvent("INFO", "player: Back landed on Trailer TV again, going back once more", { path, hopsLeft });
        markExited();
      },
      onStuck: (path) => logEvent("WARNING", "player: still on Trailer TV after going back", { path }),
    });
  };
  useEffect(() => () => window.clearTimeout(hideTimerRef.current), []);

  // A button pressed while the bar is hidden only reveals it, so A can never
  // fire a hidden Store button by accident.
  const act = (fn: () => void) => () => {
    // The bar is on screen when revealed, or always in "Stay visible" mode
    // (the title may still be on a timer).
    const wasVisible = barVisibleRef.current || idleModeRef.current === "show";
    revealRef.current("button");
    if (wasVisible) fn();
  };

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => setPaused(v.paused);
    v.addEventListener("pause", sync);
    v.addEventListener("play", sync);
    // timeupdate fires about four times a second while playing.
    const tick = () => setProgress({ t: v.currentTime || 0, d: Number.isFinite(v.duration) ? v.duration : 0 });
    const timeEvents = ["timeupdate", "durationchange", "loadedmetadata", "seeked", "emptied"];
    timeEvents.forEach((e) => v.addEventListener(e, tick));
    return () => {
      v.removeEventListener("pause", sync);
      v.removeEventListener("play", sync);
      timeEvents.forEach((e) => v.removeEventListener(e, tick));
    };
  }, []);

  const current = clips[index];

  // Attach hls.js whenever the current clip changes.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !current) return;

    let hls: Hls | null = null;
    const advance = () =>
      setIndex((i) => {
        const next = nextIndex(i, clips.length);
        // Wrapped around to the start -- request a fresh batch so new items are
        // appended before the player loops back to clips it already showed.
        if (next === 0) {
          void getPlaylist(true).then((pl) => {
            setClips((prev) => {
              const fresh = pl.filter((c) => !knownAppidsRef.current.has(c.appid));
              fresh.forEach((c) => knownAppidsRef.current.add(c.appid));
              const incoming = withoutOwned(
              withoutDlcForUnowned(withoutSkipped(fresh, skippedRef.current), dlcOnlyRef.current, ownsAppRef.current),
              skipOwnedRef.current,
              clipOwnership(fresh, storeOwnedRef.current, ownsAppRef.current),
            ).kept;
              if (incoming.length === 0) return prev;
              logEvent("DEBUG", "playlist wrap: appended clips", {
                added: incoming.length,
                total: prev.length + incoming.length,
              });
              return [...prev, ...incoming];
            });
          });
        }
        return next;
      });

    logEvent("DEBUG", "playing clip", {
      appid: current.appid,
      name: current.name,
      index,
      total: clips.length,
      engine: Hls.isSupported() ? "hls.js" : "native",
    });
    void recordPlayedClip(current.appid, current.name);

    // Set when this clip is replaced (Next/Prev, auto-advance). Errors from a
    // replaced clip are not failures: pressing Next quickly made play() reject
    // with "AbortError: ... interrupted by a new load request", three of those
    // hit the failure limit and closed the screensaver (Deck, 2026-11-29).
    let superseded = false;
    const onError = (reason: string) => {
      if (superseded || /^AbortError/.test(reason)) {
        logEvent("DEBUG", "clip load interrupted (not a failure)", { appid: current.appid, reason, superseded });
        return;
      }
      failuresRef.current += 1;
      logEvent("WARNING", "clip failed", {
        appid: current.appid,
        reason,
        field: "hls_h264",
      });
      if (failuresRef.current >= 3) {
        logEvent("ERROR", "too many clip failures, leaving screensaver", {
          failures: failuresRef.current,
        });
        Navigation.NavigateBack();
        return;
      }
      advance();
    };

    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.loadSource(current.hls_url);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) onError(data.type);
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = current.hls_url;
    } else {
      onError("hls-unsupported");
      return;
    }

    video.muted = mutedRef.current;
    // With system volume on, the video plays at full level and Steam's
    // output volume does the turning down.
    video.volume = systemVolumeDeviceRef.current != null ? 1 : volumeRef.current / 100;
    // Pick up where the store button left this trailer.
    const resume = resumeRef.current;
    if (resume && resume.appid === current.appid && resume.time > 1) {
      resumeRef.current = null;
      const seek = () => {
        try {
          video.currentTime = resume.time;
          logEvent("INFO", "player resumed trailer position", { appid: current.appid, seconds: Math.round(resume.time) });
        } catch (e) {
          logEvent("WARNING", "player resume seek failed", { appid: current.appid, error: String(e) });
        }
      };
      if (video.readyState >= 1) seek();
      else video.addEventListener("loadedmetadata", seek, { once: true });
    }
    void video.play().catch((e) => onError(String(e)));

    // Distinct from the optimistic "playing clip" log above: this fires only
    // once the media element actually begins playback, so a clip that buffers
    // forever (logs "playing clip" but never this) is diagnosable.
    const onPlaying = () => {
      logEvent("DEBUG", "clip playback started", {
        appid: current.appid,
        durationSeconds: Number.isFinite(video.duration)
          ? Math.round(video.duration)
          : null,
        muted: video.muted,
      });
    };
    video.addEventListener("playing", onPlaying, { once: true });

    const onEnded = () => {
      failuresRef.current = 0;
      logEvent("DEBUG", "clip ended", {
        appid: current.appid,
        name: current.name,
        watchedSeconds: Math.round(video.currentTime),
      });
      advance();
    };
    video.addEventListener("ended", onEnded);

    return () => {
      superseded = true;
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("ended", onEnded);
      hls?.destroy();
    };
  }, [current, clips.length, settings]);

  const showControls = clips.length > 0;
  const idleMode: ControlsIdle = "hide";
  const showStore = !!settings?.showStoreLink && !!current;
  const hasBar = showControls || showStore;

  // Put Steam's focus on the bar as soon as it exists. Without it nothing has
  // focus when the screensaver starts, so Steam spends the first press on
  // focusing the bar: an R1 to skip only brought the controls up and didn't
  // skip (Bazzite 2026-12-02, input trace showed focus + controller and no
  // button). DOM focus() moves Steam's gamepad focus too (its nodes follow
  // OnDOMFocus; checked over CEF the same day).
  // The bottom bar row (initial focus goes to its first button).
  const barRowRef = useRef<HTMLDivElement | null>(null);

  const initialFocusDoneRef = useRef(false);
  useEffect(() => {
    if (!hasBar || initialFocusDoneRef.current) return;
    // The bottom bar's first button (previous), not Store above it.
    const btn = (barRowRef.current ?? barRef.current)?.querySelector("button") as HTMLButtonElement | null;
    if (!btn) {
      logEvent("DEBUG", "player initial focus: no bar button yet", {});
      return;
    }
    initialFocusDoneRef.current = true;
    initialFocusRef.current = true;
    try {
      btn.focus({ preventScroll: true });
      logEvent("INFO", "player initial focus set", { button: btn.textContent?.trim().slice(0, 20) || btn.className.slice(0, 30) });
    } catch (e) {
      initialFocusRef.current = false;
      logEvent("WARNING", "player initial focus failed", { error: String(e) });
    }
    // If focus() didn't fire onFocus, don't let the flag eat a real focus later.
    window.setTimeout(() => {
      initialFocusRef.current = false;
    }, 500);
  }, [hasBar]);
  // Steam keeps focus on a button while the bar is hidden or faded (it needs
  // it for B and the D-pad), but the highlight only shows while the bar is up
  // (with "Stay visible", until B puts the controls away).
  const highlighted = barVisible ? focusedControl : null;
  // Title and rating sit where the bottom bar goes: hidden while the controls
  // are up, and while they're away they follow their "when idle" setting.
  const titleOpacity = barVisible ? 0 : 1;

  // "Mute navigation sounds": quiet while the player is up, back on close.
  const muteNav = !!settings?.muteNavSounds;
  useEffect(() => {
    if (!muteNav) {
      setNavSoundsState("on");
      return;
    }
    const found = findNavSoundPlayer();
    try {
      const restore = muteNavSounds(found);
      setNavSoundsState(`muted via ${found!.source}`);
      return restore;
    } catch (e) {
      setNavSoundsState("on, mute failed");
      logEvent("WARNING", "player: couldn't mute nav sounds, they stay on", { error: String(e) });
      return;
    }
  }, [muteNav]);

  // Look up the playing game's wishlist state so the bookmark shows filled
  // (and the library / wishlist icon before the title, when that's on).
  // Hotkey mapping (Settings > Controls > Customize hotkeys), cleaned so a bad
  // saved value can't break the buttons.
  const hotkeys = cleanHotkeys(settings?.hotkeys);
  const showOwnershipIcon = !!settings?.showOwnershipIcon;
  // The title (and the rating under it) wait for the icon's check, so all
  // three appear together.
  // Platform icons and the review rating share the row under the title.
  const platformsShown = !!(settings?.showPlatforms && current?.platforms?.length);
  const infoRowShown = !!((settings?.showReviewRating && current?.review) || platformsShown || current?.dlc);
  // Icons scale from the text beside them (see glyphPx / badgeBoxPx).
  const titlePx = titleFontSize(settings?.reviewRatingSize);
  const ratingPx = reviewFontSize(settings?.reviewRatingSize);
  // Bottom of the title block (title, then rating / platforms); the note and
  // volume slider line up with it on the right while the bar is hidden.
  const titleBottomPx = titleBlockBottom(infoRowShown ? reviewFontSize(settings?.reviewRatingSize) : null);
  // What the volume slider shows (an outside system change wins, see popupSystemLevel).
  const popupView = volumePopupView({
    volume,
    muted,
    systemMode: volumeTarget.startsWith("system"),
    systemLevel: popupSystemLevel,
  });
  const ownershipIconShown = showOwnershipIcon && (inLibrary || wishlisted === true);
  const titleShownOpacity = !showOwnershipIcon || ownershipFor === current?.appid ? titleOpacity : 0;
  const debugOverlay = !!settings?.debug;
  useEffect(() => {
    setWishlisted(null);
    setWishlistNote(null);
    setInLibrary(false);
    setBaseGameOwned(false);
    setOwnershipFor(null);
    if ((!showStore && !showOwnershipIcon && !debugOverlay) || !current) return;
    let live = true;
    const appid = current.appid;
    // Already yours: no wishlist lookup, the button opens its library page.
    // DLC isn't in Steam's library list, so its ownership only comes from the store.
    const owned = current.dlc ? !!storeOwnedRef.current?.has(appid) : ownsAppRef.current(appid) === true;
    // Whether you own a DLC's base game: shown on the debug overlay only.
    const baseOwned = !!current.dlc && current.parent_appid != null && ownsAppRef.current(current.parent_appid) === true;
    setBaseGameOwned(baseOwned);
    logEvent("DEBUG", "player: library check", {
      appid, inLibrary: owned, dlc: !!current.dlc, parent: current.parent_appid, baseOwned,
      source: storeOwnedRef.current ? "store rgOwnedApps" : "collectionStore.allAppsCollection",
    });
    if (owned) {
      setInLibrary(true);
      setOwnershipFor(appid);
      return;
    }
    // A slow store lookup must not keep the title hidden for long.
    const giveUp = window.setTimeout(() => {
      if (!live) return;
      setOwnershipFor(appid);
      logEvent("DEBUG", "player: wishlist check slow, showing the title without waiting", { appid, waitedMs: OWNERSHIP_WAIT_MS });
    }, OWNERSHIP_WAIT_MS);
    void isOnWishlist(appid).then((on) => {
      if (!live) return;
      setWishlisted(on);
      setOwnershipFor(appid);
    });
    return () => {
      live = false;
      window.clearTimeout(giveUp);
    };
  }, [showStore, showOwnershipIcon, debugOverlay, current?.appid]);

  const flashNote = (text: string) => {
    setWishlistNote(text);
    window.setTimeout(() => setWishlistNote((n) => (n === text ? null : n)), 3500);
  };

  // Toggle, like Steam's own wishlist button: add when hollow, remove when filled.
  const toggleWishlist = async () => {
    if (!current) return;
    const { appid, name } = current;
    const removing = wishlisted === true;
    const r = removing ? await removeFromWishlist(appid) : await addToWishlist(appid);
    logEvent(r.ok ? "INFO" : "WARNING", "player control: wishlist", {
      appid, name, action: removing ? "remove" : "add", ...r, via: "SharedConnection",
    });
    if (r.ok) {
      setWishlisted(!removing);
      flashNote(removing ? `Removed ${name} from your wishlist` : `Added ${name} to your wishlist`);
    } else if (!removing && r.alreadyWishlisted) {
      // The lookup was stale or unknown; it is on the list, so show it filled.
      setWishlisted(true);
      flashNote(`${name} is already on your wishlist`);
    } else {
      flashNote(removing ? `Couldn't remove ${name} from your wishlist` : `Couldn't add ${name} to your wishlist`);
    }
  };
  // The wishlist hotkey toggles, like the bookmark button: adds the game, or
  // takes it off if it's already there. Owned games just get a note.
  const wishlistHotkey = () => {
    if (!current) return;
    const { appid, name } = current;
    if (inLibrary || (current.dlc ? !!storeOwnedRef.current?.has(appid) : ownsAppRef.current(appid) === true)) {
      logEvent("INFO", "player shortcut: wishlist skipped, game is owned", { appid, name });
      flashNote(`${name} is already in your library`);
      return;
    }
    void toggleWishlist();
  };
  // B: the first press shows "Press B again to exit" (and puts the controls
  // away), a second within EXIT_CONFIRM_MS closes the screensaver.
  const handleCancelRef = useRef<() => void>(() => {});
  handleCancelRef.current = () => {
      traceInput("B");
      const now = Date.now();
      // Second B within EXIT_CONFIRM_MS of the first: close.
      if (confirmsExit(exitArmedAtRef.current, now)) {
        window.clearTimeout(exitPromptTimerRef.current);
        exitArmedAtRef.current = null;
        setExitPrompt(false);
        exitRef.current("B");
        return;
      }
      // First B: show "Press B again to exit" in the top right, so one
      // stray press doesn't end the screensaver. Steam's controller
      // signal for this press must not bring the bar up either.
      quietInputAtRef.current = now;
      exitArmedAtRef.current = now;
      setExitPrompt(true);
      window.clearTimeout(exitPromptTimerRef.current);
      exitPromptTimerRef.current = window.setTimeout(() => {
        exitArmedAtRef.current = null;
        setExitPrompt(false);
      }, EXIT_CONFIRM_MS);
      logEvent("DEBUG", "exit prompt shown", { source: "B", windowMs: EXIT_CONFIRM_MS, barVisible: barVisibleRef.current });
      // Like Steam's video player, the first B also puts the controls away.
      if (barVisibleRef.current) {
        // Steam's controller signal for this same press would bring the
        // bar straight back (so it took two quick B presses); mark it quiet.
        quietInputAtRef.current = Date.now();
        window.clearTimeout(softRevealTimerRef.current);
        window.clearTimeout(hideTimerRef.current);
        barVisibleRef.current = false;
        setBarVisible(false);
        logEvent("DEBUG", "player controls dismissed", { source: "B" });
      }
      };
  // Every button press on the player: the debug line, then hotkeys. Returns
  // true when a hotkey used the press.
  const handleButtonRef = useRef<(button: number, source?: number) => boolean>(() => false);
  handleButtonRef.current = (button: number, source?: number) => {
      traceInput("button", { button: button });
      if (settings?.debug) {
        const name = Object.entries(GamepadButton).find(([, v]) => v === button)?.[0] ?? "?";
        setLastInput(source === undefined ? `${name} (${button})` : `${name} (${button}), source ${source}`);
      }
      const action = shortcutAction(button, !!settings?.buttonShortcuts, hotkeys);
      if (!action) return false;
      // Steam's controller activity signal that comes with a hotkey must
      // not trigger its own reveal; the shortcut reveals below.
      quietInputAtRef.current = Date.now();
      logEvent("INFO", "player shortcut", { button: button, action, appid: current?.appid });
      // The wishlist hotkey has no flash: its note in the bottom right corner
      // already says what happened (2026-12-06).
      if (action !== "wishlist") {
        const icon: HotkeyIcon =
          action === "pause"
            ? videoRef.current?.paused ? "play" : "pause"
            : action === "mute"
              ? mutedRef.current ? "unmuted" : "muted"
              : action;
        setHotkeyFlash({ icon, key: Date.now() });
        window.clearTimeout(hotkeyFlashTimerRef.current);
        hotkeyFlashTimerRef.current = window.setTimeout(() => setHotkeyFlash(null), HOTKEY_FLASH_MS);
      }
      const pausing = action === "pause" && !videoRef.current?.paused;
      if (action === "pause") togglePause();
      else if (action === "mute") toggleMute(`hotkey ${buttonLabel(hotkeys.mute)}`);
      else if (action === "wishlist") wishlistHotkey();
      else if (action === "rewind" || action === "forward") seek(action);
      else step(action);
      // Pause, seek and mute bring the bar up for a moment so the time
      // code and progress show what happened; pausing keeps it up a
      // little longer. Prev / next (L1 / R1) don't: Steam's screenshot
      // chord shares those buttons, so a screenshot would capture the bar.
      if (action !== "prev" && action !== "next" && action !== "wishlist") {
        revealRef.current(`shortcut ${action}`, pausing ? PAUSE_REVEAL_MS : CONTROLS_HIDE_MS);
      }
        return true;
  };
  // Every press, caught at Steam's controller input (see buttonCatcher.ts)
  // rather than only while gamepad focus is inside the player.
  const navHookActiveRef = useRef(false);
  useEffect(() => {
    const catcher = createButtonCatcher({
      hasFocus: () => !!videoRef.current?.ownerDocument?.hasFocus(),
      onCancel: () => handleCancelRef.current(),
      onButton: (button) => handleButtonRef.current(button),
      isHotkey: (button) => shortcutActionRef.current(button),
      onExit: (name) => exitRef.current(name),
      onError: (button, error) =>
        logEvent("WARNING", "player: button handler failed, passing the press on", { button, error: String(error) }),
    });
    let off: (() => void) | null = null;
    try {
      off = attachButtonCatcher(
        (window as unknown as { FocusNavController?: CatchAllHost }).FocusNavController,
        catcher,
      );
    } catch (e) {
      logEvent("WARNING", "player: couldn't listen at Steam's controller input", { error: String(e) });
    }
    if (off) {
      navHookActiveRef.current = true;
      logEvent("INFO", "player: listening at Steam's controller input", { via: "FocusNavController.SetCatchAllGamepadInput" });
    } else {
      logEvent("WARNING", "player: SetCatchAllGamepadInput not available, hotkeys need focus in the player", {});
    }
    return () => {
      off?.();
      navHookActiveRef.current = false;
    };
  }, []);
  const shortcutActionRef = useRef<(button: number) => boolean>(() => false);
  shortcutActionRef.current = (button: number) => !!shortcutAction(button, !!settings?.buttonShortcuts, hotkeys);

  // The stop-sign button: never play this game again. On a DLC trailer it
  // skips all DLC for the base game instead (the game's own trailers still
  // play). Saved to settings.skippedGames (Settings > Skipped Games undoes
  // it), dropped from this playlist, and the next trailer starts.
  const skipGame = async () => {
    if (!current) return;
    const { appid, name } = current;
    const parent = current.dlc ? current.parent_appid : undefined;
    const entry =
      parent != null
        ? { appid: parent, name: baseGameName(parent), dlc: true }
        : { appid, name };
    (entry.dlc ? skippedRef.current.dlcParents : skippedRef.current.games).add(entry.appid);
    // The clip after it slides into this index; past the end wraps to 0.
    const remaining = clips.filter((c) => !isSkipped(c, skippedRef.current));
    setClips(remaining);
    setIndex((i) => (i >= remaining.length ? 0 : i));
    flashNote(
      entry.dlc
        ? `Won't play DLC for ${entry.name} again. Undo it in Settings > Skipped Games.`
        : `Won't play ${name} again. Undo it in Settings > Skipped Games.`,
    );
    try {
      const fresh = await getSettings();
      await saveSettings({ skippedGames: addSkipped(fresh.skippedGames ?? [], entry) });
      logEvent("INFO", "player control: skipped for good", {
        appid, name, skipped: entry, removedFromPlaylist: clips.length - remaining.length, source: "stop-sign button",
      });
    } catch (e) {
      logEvent("WARNING", "player control: saving skipped game failed", { appid, name, error: String(e) });
    }
  };
  const openStore = () => openPage("store");
  const openLibrary = () => openPage("library");
  // The store page or the game's library page, opened over the screensaver.
  const openPage = (page: StorePage) => {
    if (!current) return;
    const appid = current.appid;
    logEvent("INFO", `player control: ${page} page`, { appid, name: current.name, onTop: !hasPinRef.current });
    const open = page === "library" ? openLibraryPage : openStorePage;
    if (!hasPinRef.current) {
      // Open it on top; B from it comes back to this trailer at this
      // point (the route remounts and resumes from the saved visit).
      beginStoreVisit({ appid, hlsUrl: current.hls_url, time: videoRef.current?.currentTime ?? 0, at: Date.now() });
      open(appid);
      return;
    }
    // With a PIN: leave the screensaver the same way input does, locking
    // first, so the store button can never get past the lock screen.
    const lock = lockSteamScreen();
    logEvent(lock.ok ? "INFO" : "WARNING", "lock_screen result", { ...lock, via: `${page} button` });
    // Opening the store right away lost a race: the player route took ~600ms
    // to close and that Back closed the store too (Deck log 2026-11-29). The
    // unmount cleanup opens it once the route is really gone.
    pendingStoreRef.current = { page, appid };
    Navigation.NavigateBack();
  };
  // D-pad up/down on the bottom bar change the volume (only the slider shows
  // while the controls are hidden). The bar is the only row, so there is
  // nothing to move to. Uses Steam's onMoveUp / onMoveDown: when a row can't
  // move focus itself, Steam's nav node (OnNavigationEvent) calls these, and
  // only passes the press on to the parent if they return false. Checked
  // on the Deck 2026-12-05 with FocusNavController.DispatchVirtualButtonClick:
  // an onGamepadDirection handler on the outer column ran after the column
  // had already moved focus, and one on the row stopped the move between
  // rows altogether.
  const rowMove = (dir: "up" | "down") => (): boolean => {
    traceInput("volume", { dir, focused: focusedControl, barVisible: barVisibleRef.current });
    if (barVisibleRef.current) revealRef.current("volume");
    else quietInputAtRef.current = Date.now();
    adjustVolume(dir);
    return true;
  };
  // Steam's Focusable takes onMoveUp / onMoveDown; @decky/ui's typings omit them.
  const rowMoveProps = { onMoveUp: rowMove("up"), onMoveDown: rowMove("down") } as Record<string, unknown>;

  // L2 / R2: jump back or forward in the playing trailer.
  const seek = (dir: "rewind" | "forward") => {
    const v = videoRef.current;
    if (!v) return;
    const from = v.currentTime || 0;
    const to = seekTarget(from, v.duration, dir === "forward" ? SEEK_STEP_SECONDS : -SEEK_STEP_SECONDS);
    v.currentTime = to;
    setProgress({ t: to, d: Number.isFinite(v.duration) ? v.duration : 0 });
    logEvent("INFO", `player control: ${dir}`, { appid: current?.appid, from: Math.round(from), to: Math.round(to) });
  };
  const step = (dir: "prev" | "next") => {
    setIndex((i) => (dir === "next" ? nextIndex(i, clips.length) : prevIndex(i, clips.length)));
    logEvent("INFO", `player control: ${dir}`, { from: index, total: clips.length });
  };
  const togglePause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch((e) => logEvent("WARNING", "player control: play failed", { error: String(e) }));
    else {
      v.pause();
      // Show where it stopped: the bar with the time code and progress,
      // hiding again after PAUSE_REVEAL_MS.
      revealRef.current("pause", PAUSE_REVEAL_MS);
    }
    logEvent("INFO", "player control: pause toggled", { pausedBefore: v.paused, appid: current?.appid });
  };

  const toggleMute = (source = "control bar") => {
    const v = videoRef.current;
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (v) v.muted = next;
    logEvent("INFO", "player control: sound toggled", { muted: next, appid: current?.appid, source });
    saveSettings({ audio: !next }).catch((e) =>
      logEvent("WARNING", "player control: saving audio setting failed", { muted: next, error: String(e) }),
    );
  };

  useEffect(
    () => () => {
      window.clearTimeout(volumePopupTimerRef.current);
      window.clearTimeout(volumeSaveTimerRef.current);
      window.clearTimeout(hotkeyFlashTimerRef.current);
      window.clearTimeout(exitPromptTimerRef.current);
      stopSystemVolumeRef.current?.();
      stopSystemVolumeRef.current = null;
    },
    [],
  );
  // Read Steam's output volume into the slider and follow it (the Deck's
  // volume buttons and the QAM slider change it too). If Steam's audio API
  // isn't there, keep the trailer's own volume and say why in the log.
  async function attachSystemVolume() {
    try {
      const sys = await getSystemVolume();
      systemVolumeDeviceRef.current = sys.deviceId;
      volumeRef.current = sys.volume;
      setVolume(sys.volume);
      const v = videoRef.current;
      if (v) v.volume = 1;
      stopSystemVolumeRef.current?.();
      stopSystemVolumeRef.current = watchSystemVolume(sys.deviceId, (vol) => {
        volumeRef.current = vol;
        setVolume(vol);
        // The Deck's volume buttons: Steam's own display is under the player.
        showVolumePopupRef.current();
      });
      setVolumeTarget(`system, device ${sys.deviceId}`);
      logEvent("INFO", "player: volume follows system volume", { ...sys, api: "SteamClient.System.Audio" });
    } catch (e) {
      systemVolumeDeviceRef.current = null;
      setVolumeTarget("app, system unavailable");
      logEvent("WARNING", "player: system volume unavailable, using the trailer's volume", {
        error: String(e),
        volume: volumeRef.current,
      });
    }
  }
  const showVolumePopupRef = useRef<() => void>(() => {});
  showVolumePopupRef.current = () => {
    setPopupSystemLevel(null);
    showVolumePopup();
  };
  // With the slider on the trailer's own volume, still show system volume
  // changes from the Deck's volume buttons or the QAM slider: Steam's own
  // volume display is under the full-screen player, so the buttons seemed to
  // do nothing (Deck, 2026-12-05).
  const systemVolumeMode = !!settings?.systemVolume;
  useEffect(() => {
    if (!settings || systemVolumeMode) return;
    let stop: (() => void) | null = null;
    let live = true;
    void getSystemVolume()
      .then((sys) => {
        if (!live) return;
        stop = watchSystemVolume(sys.deviceId, (vol) => {
          setPopupSystemLevel(vol);
          showVolumePopup();
        });
        logEvent("DEBUG", "player: showing system volume changes on the slider", { deviceId: sys.deviceId, source: sys.source });
      })
      .catch((e) =>
        logEvent("WARNING", "player: can't watch system volume, the volume buttons won't show on the slider", { error: String(e) }),
      );
    return () => {
      live = false;
      stop?.();
    };
  }, [!!settings, systemVolumeMode]);
  const showVolumePopup = () => {
    setVolumePopup(true);
    window.clearTimeout(volumePopupTimerRef.current);
    volumePopupTimerRef.current = window.setTimeout(() => setVolumePopup(false), VOLUME_POPUP_MS);
  };
  const adjustVolume = (dir: "up" | "down") => {
    setPopupSystemLevel(null);
    const before = volumeRef.current;
    const next = stepVolume(before, dir);
    volumeRef.current = next;
    setVolume(next);
    const deviceId = systemVolumeDeviceRef.current;
    const v = videoRef.current;
    if (deviceId != null) {
      if (v) v.volume = 1;
      setSystemVolume(deviceId, next).catch((e) =>
        logEvent("WARNING", "player control: setting system volume failed", { deviceId, volume: next, error: String(e) }),
      );
    } else if (v) {
      v.volume = next / 100;
    }
    // Turning it up while muted means you want to hear it.
    if (dir === "up" && mutedRef.current) toggleMute("volume up");
    showVolumePopup();
    window.clearTimeout(volumeSaveTimerRef.current);
    if (deviceId != null) {
      // Steam keeps the system volume; nothing of ours to save.
      volumeSaveTimerRef.current = window.setTimeout(() => {
        logEvent("INFO", "player control: volume changed", { volume: volumeRef.current, deviceId, source: "speaker button d-pad", target: "system" });
      }, 600);
      if (before === next) logEvent("DEBUG", "player control: volume at limit", { volume: next, dir, target: "system" });
      return;
    }
    volumeSaveTimerRef.current = window.setTimeout(() => {
      logEvent("INFO", "player control: volume changed", { volume: volumeRef.current, source: "speaker button d-pad" });
      saveSettings({ volume: volumeRef.current }).catch((e) =>
        logEvent("WARNING", "player control: saving volume failed", { volume: volumeRef.current, error: String(e) }),
      );
    }, 600);
    if (before === next) logEvent("DEBUG", "player control: volume at limit", { volume: next, dir });
  };

  return (
    <div
      ref={rootRef}
      style={{ position: "fixed", inset: 0, background: "black", zIndex: 99999 }}
      onClick={() => revealRef.current("click")}
    >
      <video
        ref={videoRef}
        poster={current?.thumbnail ?? undefined}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
        playsInline
      />
      {settings?.debug && (
        <div
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            padding: "8px 12px",
            background: "rgba(0,0,0,0.6)",
            borderRadius: 6,
            color: "#cdd9e5",
            fontFamily: "monospace",
            fontSize: 14,
            lineHeight: 1.5,
            textShadow: "0 1px 4px rgba(0,0,0,0.9)",
            pointerEvents: "none",
          }}
        >
          <div>trailer {clips.length ? index + 1 : 0}/{clips.length}</div>
          <div>strategy: {strategy}</div>
          <div>brightness: {brightnessLevel == null ? "?" : `${Math.round(brightnessLevel * 100)}%`}</div>
          <div>backlight: {backlightRatio == null ? "?" : `${Math.round(backlightRatio * 100)}%`}</div>
          <div>dim events: {dimCount}</div>
          <div>volume: {muted ? "muted" : `${volume}%`} ({volumeTarget})</div>
          <div>nav sounds: {navSoundsState}</div>
          <div>
            owned: {current ? (inLibrary ? "library" : wishlisted === true ? "wishlist" : wishlisted === false ? "no" : "?") : "-"}
            {current ? ` (app ${current.appid})` : ""}
          </div>
          <div>shortcuts: {settings?.buttonShortcuts ? "on" : "off"}</div>
          <div>last button: {lastInput}</div>
          {current?.dlc && (
            <div>
              dlc: base game {current.parent_appid ?? "?"} {baseGameOwned ? "owned" : "not owned"}
            </div>
          )}
        </div>
      )}
      {current && (
        <div
          style={{
            position: "absolute",
            left: EDGE,
            // Bottom left corner, in the bottom bar's place: it swaps with the
            // controls (2026-12-05). The review rating hangs below it.
            // The title line sits TITLE_LINE_BOTTOM up with the rating under it;
            // a bigger Info text size pushes the block up (titleBlockBottom).
            bottom: titleBottomPx,
            color: "white",
            textShadow: TITLE_OUTLINE,
            fontSize: titleFontSize(settings?.reviewRatingSize),
            fontWeight: 700,
            maxWidth: titleMaxWidth(0),
          }}
        >
          {/* Title, sized to sit with the 32px controls; stops before the
              screen edge (the review rating sits under it). */}
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, minWidth: 0 }}>
            <div
              style={{
                flex: "0 1 auto",
                minWidth: 0,
                // With the icon on, wait for its check so both appear at once.
                opacity: titleShownOpacity,
                transition: "opacity 200ms ease",
                lineHeight: 1.2,
                // Wrap long titles at a word break; at most two lines.
                whiteSpace: "normal",
                overflowWrap: "break-word",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
                // overflow: hidden (needed for the two-line clamp) also clipped the
                // 2px outline on the last letter (Deck, 2026-11-29). Room inside,
                // offset by a negative margin so the title doesn't move.
                padding: "4px 6px",
                margin: "-4px -6px",
              }}
            >
              {ownershipIconShown && (
                // Library or wishlist at a glance, sized and lined up from the
                // title's font (glyphPx / badgeBoxPx). Inline so a wrapped
                // title still starts beside it.
                inLibrary ? (
                  <Badge
                    fontPx={titlePx}
                    gapPx={OWNERSHIP_ICON_GAP}
                    title={OWNED_BADGES.library.label}
                    background={OWNED_BADGES.library.background}
                    color={OWNED_BADGES.library.color}
                  >
                    <LibraryIcon />
                  </Badge>
                ) : (
                  // Plain white, like the platform icons (2026-12-05).
                  <Glyph fontPx={titlePx} gapPx={OWNERSHIP_ICON_GAP} title={OWNED_BADGES.wishlist.label}>
                    <FaBookmark />
                  </Glyph>
                )
              )}
              {truncateTitle(current.name, TITLE_MAX_CHARS)}
            </div>
          </div>
          {infoRowShown && (
            // Review rating just under the title, at the left edge (2026-12-05;
            // was the bottom right corner), with the platform icons before it
            // when that's on. In the flow, so it scales with Info text size
            // and never overlaps the title.
            <div
              style={{
                // Inline flow, so the platform glyphs sit on the text's baseline.
                marginTop: RATING_GAP,
                whiteSpace: "nowrap",
                lineHeight: 1.2,
                opacity: titleShownOpacity,
                transition: "opacity 200ms ease",
                fontSize: ratingPx,
                fontWeight: 600,
                // Steam store's review summary blue.
                color: "#66c0f4",
                textShadow: INFO_OUTLINE,
                pointerEvents: "none",
              }}
            >
              {platformsShown && (
                <span
                  title={`Runs on ${current.platforms!.map((p) => PLATFORM_LABELS[p]).join(", ")}`}
                  // The first platform icon centred under the title icon above
                  // it (they're cap height of different fonts, so different widths).
                  style={{ paddingLeft: ownershipIconShown ? Math.round((glyphPx(titlePx) - glyphPx(ratingPx)) / 2) : 0 }}
                >
                  {current.platforms!.map((p, i) => (
                    // Plain white glyphs like the store's platform icons, as
                    // tall as the rating's capitals.
                    <Glyph
                      key={p}
                      fontPx={ratingPx}
                      gapPx={i === current.platforms!.length - 1 ? 10 : 6}
                      title={PLATFORM_LABELS[p]}
                    >
                      {p === "windows" ? (
                        <WindowsIcon />
                      ) : p === "mac" ? (
                        // Font Awesome's apple fills less of its box than the
                        // other glyphs (see APPLE_GLYPH_SCALE).
                        <FaApple
                          style={{
                            transform: `translateY(${APPLE_GLYPH_DROP}) scale(${APPLE_GLYPH_SCALE})`,
                            transformOrigin: "50% 100%",
                          }}
                        />
                      ) : (
                        <FaSteam />
                      )}
                    </Glyph>
                  ))}
                </span>
              )}
              {current.dlc && (
                // Store-style tag, so an expansion isn't mistaken for the game.
                <span
                  style={{
                    display: "inline-block",
                    marginRight: 10,
                    padding: "0 6px",
                    borderRadius: 2,
                    background: "#4c6b22",
                    color: "#d2efa9",
                    fontSize: "0.75em",
                    lineHeight: 1.5,
                    verticalAlign: "0.1em",
                    textShadow: "none",
                  }}
                >
                  DLC
                </span>
              )}
              {settings?.showReviewRating && current.review && reviewText(current.review)}
            </div>
          )}
          {settings?.showPlaylistInfo &&
            playlistInfoLines(playlistInfo, current, index, clips.length).map((line, i) => (
              <div
                key={i}
                style={{
                  fontSize: 15,
                  fontWeight: 400,
                  fontFamily: "monospace",
                  color: "#cdd9e5",
                  marginTop: i ? 0 : 6,
                  textShadow: INFO_OUTLINE,
                  opacity: titleOpacity,
                  transition: "opacity 200ms ease",
                }}
              >
                {line}
              </div>
            ))}

        </div>
      )}
      {settings?.showPlaylistInfo && (
        // Preload state per playlist, most played first (debug).
        <div
          style={{
            position: "absolute",
            right: 16,
            top: 16,
            maxWidth: 420,
            padding: "8px 12px",
            background: "rgba(0,0,0,0.6)",
            borderRadius: 6,
            color: "#cdd9e5",
            fontFamily: "monospace",
            fontSize: 13,
            lineHeight: 1.5,
            textShadow: "0 1px 4px rgba(0,0,0,0.9)",
            pointerEvents: "none",
          }}
        >
          <div style={{ color: "#67c1f5", marginBottom: 2 }}>preloads (most played first)</div>
          {preloadLines(playlistInfo?.preload).map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}
      {wishlistNote && (
        <div
          style={{
            position: "absolute",
            ...noteOffsets(barVisible, titleBottomPx),
            maxWidth: 520,
            padding: "10px 16px",
            borderRadius: 6,
            background: "#171a21",
            border: "1px solid #67c1f5",
            boxShadow: "0 4px 16px rgba(0,0,0,0.6)",
            color: "#dcdedf",
            fontSize: 16,
            fontWeight: 600,
            pointerEvents: "none",
          }}
        >
          {wishlistNote}
        </div>
      )}
      {exitPrompt && (
        // "Press B again to exit", small, top right. A hotkey pressed in
        // those few seconds flashes its icon over it.
        <div
          style={{
            position: "absolute",
            top: FLASH_TOP_PX,
            right: EDGE,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 12px",
            borderRadius: 6,
            background: "rgba(14, 20, 27, 0.8)",
            color: "#dcdedf",
            fontSize: 15,
            pointerEvents: "none",
          }}
        >
          Press
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 22,
              height: 22,
              borderRadius: "50%",
              background: "#dcdedf",
              color: "#0e141b",
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            B
          </span>
          again to exit
        </div>
      )}
      {hotkeyFlash && (
        <div
          key={hotkeyFlash.key}
          style={{
            position: "absolute",
            // Top right corner, out of the way of the bar and the title.
            top: FLASH_TOP_PX,
            right: EDGE,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 72,
            height: 72,
            borderRadius: 12,
            background: "rgba(14, 20, 27, 0.75)",
            color: "#ffffff",
            fontSize: 34,
            pointerEvents: "none",
            animation: `ttv-flash ${HOTKEY_FLASH_MS}ms ease forwards`,
          }}
        >
          <style>{HOTKEY_FLASH_CSS}</style>
          {hotkeyFlash.icon === "prev" && <FaStepBackward />}
          {hotkeyFlash.icon === "next" && <FaStepForward />}
          {hotkeyFlash.icon === "rewind" && <FaBackward />}
          {hotkeyFlash.icon === "forward" && <FaForward />}
          {hotkeyFlash.icon === "pause" && <FaPause />}
          {hotkeyFlash.icon === "play" && <FaPlay />}
          {hotkeyFlash.icon === "unmuted" && <FaVolumeUp />}
          {hotkeyFlash.icon === "muted" && (
            // A speaker under a "no" sign: a circle with a line through it.
            <span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", width: 48, height: 48 }}>
              <FaVolumeUp style={{ fontSize: 26 }} />
              <FaBan style={{ position: "absolute", inset: 0, width: "100%", height: "100%", color: "#ff5c5c" }} />
            </span>
          )}
        </div>
      )}
      {/* Volume slider: its own element so D-pad up/down can show it without
          bringing up the whole control bar. */}
          {volumePopup && (
            <div
              style={{
                position: "absolute",
                ...noteOffsets(barVisible, titleBottomPx),
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
                padding: "8px 6px",
                borderRadius: 6,
                background: STEAM.bar,
                border: `1px solid ${STEAM.barBorder}`,
                boxShadow: "0 4px 16px rgba(0,0,0,0.6)",
                pointerEvents: "none",
              }}
            >
              {/* Which volume this is, like Android's volume panel: a speaker
                  for Steam's system volume, film for the trailer's own. */}
              <div
                title={popupView.system ? "System volume" : "Trailer volume"}
                style={{ fontSize: 14, color: "#dcdedf", display: "flex", marginBottom: 2 }}
              >
                {popupView.system ? <FaVolumeUp /> : <FaFilm />}
              </div>
              <div
                style={{
                  position: "relative",
                  width: 8,
                  height: 90,
                  borderRadius: 4,
                  background: STEAM.button,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: `${popupView.level}%`,
                    background: popupView.dimmed ? "#67707b" : STEAM_BLUE,
                  }}
                />
              </div>
              <div style={{ fontSize: 12, color: "#dcdedf", minWidth: 34, textAlign: "center" }}>
                {popupView.label}
              </div>
            </div>
          )}
      {(showControls || showStore) && (
        <Focusable
          flow-children="column"
          onCancelButton={() => handleCancelRef.current()}
          onCancelActionDescription="Exit"
          onSecondaryButton={() => {
            // X closes the screensaver unless a hotkey uses it.
            if (!shortcutAction(GamepadButton.SECONDARY, !!settings?.buttonShortcuts, hotkeys)) exitRef.current("X");
          }}
          ref={barRef}
          onButtonDown={(evt: GamepadEvent) => {
            // Normally handled at Steam's controller input (see the
            // FocusNavController hook); this runs only when that isn't there.
            if (!navHookActiveRef.current) handleButtonRef.current(evt.detail.button, evt.detail.source);
          }}
          onOptionsButton={() => {
            // Y closes the screensaver unless a hotkey uses it (wishlist by default).
            if (!shortcutAction(GamepadButton.OPTIONS, !!settings?.buttonShortcuts, hotkeys)) exitRef.current("Y");
          }}
          onMenuButton={() => {
            // Menu closes the screensaver unless a hotkey uses it.
            if (!shortcutAction(GamepadButton.START, !!settings?.buttonShortcuts, hotkeys)) exitRef.current("menu");
          }}
          onGamepadDirection={(evt: GamepadEvent) => {
            // Reached here only when a row let the press through (see
            // rowDirection): left/right along a row, or up/down between rows.
            traceInput("direction", { button: evt.detail.button, focused: focusedControl });
            revealRef.current("dpad");
          }}
          onClick={(e: React.MouseEvent) => e.stopPropagation()}
          style={{
            // Holds the bottom bar and the Store / wishlist group above it.
            // Empty space in it passes clicks through to the player.
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: ABOVE_BAR + CLUSTER_HEIGHT + 40,
            pointerEvents: "none",
            opacity: barVisible ? 1 : idleOpacity(idleMode),
            transition: "opacity 200ms ease",
          }}
        >
          {settings?.showUpNext && showControls && upNextText(clips.map((c) => c.name), index) && (
            // Up next, just above the bar on the right.
            <div
              style={{
                position: "absolute",
                right: EDGE,
                bottom: ABOVE_BAR,
                maxWidth: "45%",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                // Room for the 1px outline, which overflow: hidden would clip.
                padding: "1px 2px",
                color: "#66c0f4",
                fontSize: reviewFontSize(settings.reviewRatingSize),
                fontWeight: 600,
                textShadow: INFO_OUTLINE,
                pointerEvents: "none",
              }}
            >
              {upNextText(
                clips.map((c) => c.name),
                index,
              )}
            </div>
          )}
          {showControls && (
            // Bottom bar, like Steam's video player: transport, time code,
            // progress, volume, then Store and wishlist at the right end. The
            // only row of controls, so D-pad left/right walk all of it.
            <Focusable
              ref={barRowRef}
              flow-children="row"
              {...rowMoveProps}
              style={{
                position: "absolute",
                left: BAR_SIDE_PX,
                right: BAR_SIDE_PX,
                bottom: BOTTOM_BAR_OFFSET,
                height: BOTTOM_BAR_HEIGHT,
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: `0 ${BAR_PADDING_PX}px`,
                boxSizing: "border-box",
                borderRadius: 6,
                background: "rgba(14, 20, 27, 0.85)",
                border: `1px solid ${STEAM.barBorder}`,
                boxShadow: "0 4px 16px rgba(0,0,0,0.6)",
                pointerEvents: "auto",
              }}
            >
              {([
                ["prev", <FaStepBackward />, () => step("prev")],
                ["pause", paused ? <FaPlay /> : <FaPause />, togglePause],
                ["next", <FaStepForward />, () => step("next")],
              ] as [ControlId, React.ReactNode, () => void][]).map(([id, label, onClick]) => (
                <TtButton
                  key={id}
                  style={barButton(highlighted === id)}
                  onFocus={() => {
                    setFocusedControl(id);
                    softRevealRef.current("focus");
                  }}
                  onBlur={() => setFocusedControl((f) => (f === id ? null : f))}
                  onClick={act(onClick)}
                >
                  {label}
                </TtButton>
              ))}
              <div
                style={{
                  marginLeft: 6,
                  fontSize: 13,
                  fontVariantNumeric: "tabular-nums",
                  color: STEAM.text,
                  whiteSpace: "nowrap",
                  minWidth: 78,
                  textAlign: "center",
                }}
              >
                {formatTime(progress.t)} / {formatTime(progress.d)}
              </div>
              <div
                // Progress; a touch or click on it jumps there.
                onClick={(e: React.MouseEvent<HTMLDivElement>) => {
                  const v = videoRef.current;
                  const r = e.currentTarget.getBoundingClientRect();
                  if (!v || !r.width || !Number.isFinite(v.duration)) return;
                  const to = seekTarget(0, v.duration, ((e.clientX - r.left) / r.width) * v.duration);
                  v.currentTime = to;
                  logEvent("INFO", "player control: seek by tap", { appid: current?.appid, to: Math.round(to) });
                }}
                style={{ flex: 1, height: 20, display: "flex", alignItems: "center", margin: "0 8px", cursor: "pointer" }}
              >
                <div style={{ position: "relative", width: "100%", height: 4, borderRadius: 2, background: "rgba(255,255,255,0.22)" }}>
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: `${progressFraction(progress.t, progress.d) * 100}%`,
                      borderRadius: 2,
                      background: STEAM_BLUE,
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      top: "50%",
                      left: `${progressFraction(progress.t, progress.d) * 100}%`,
                      width: 10,
                      height: 10,
                      marginLeft: -5,
                      marginTop: -5,
                      borderRadius: "50%",
                      background: "#ffffff",
                    }}
                  />
                </div>
              </div>
              <TtButton
                style={barButton(highlighted === "mute")}
                onFocus={() => {
                  setFocusedControl("mute");
                  softRevealRef.current("focus");
                }}
                onBlur={() => setFocusedControl((f) => (f === "mute" ? null : f))}
                onWheel={(e: React.WheelEvent) => adjustVolume(e.deltaY < 0 ? "up" : "down")}
                onClick={act(toggleMute)}
              >
                {muted ? <FaVolumeMute /> : <FaVolumeUp />}
              </TtButton>
              <div style={{ width: 1, height: 20, margin: "0 4px", background: STEAM.barBorder }} />
              {/* Stop sign: never play this game again (Settings > Skipped Games). */}
              <TtButton
                style={barButton(highlighted === "skip")}
                onFocus={() => {
                  setFocusedControl("skip");
                  softRevealRef.current("focus");
                }}
                onBlur={() => setFocusedControl((f) => (f === "skip" ? null : f))}
                onClick={act(() => void skipGame())}
              >
                <FaBan />
              </TtButton>
              {showStore && (
                // Store and wishlist (or library) at the right end of the bar.
                <>
              <TtButton
                style={barStoreButton(highlighted === "store")}
                onFocus={() => {
                  setFocusedControl("store");
                  softRevealRef.current("focus");
                }}
                onBlur={() => setFocusedControl((f) => (f === "store" ? null : f))}
                onClick={act(openStore)}
              >
                <FaShoppingCart />
                Store
              </TtButton>
              <TtButton
                style={barWishlistButton(highlighted === "wishlist")}
                onFocus={() => {
                  setFocusedControl("wishlist");
                  softRevealRef.current("focus");
                }}
                onBlur={() => setFocusedControl((f) => (f === "wishlist" ? null : f))}
                onClick={act(inLibrary ? openLibrary : () => void toggleWishlist())}
              >
                {inLibrary ? <LibraryIcon /> : wishlisted ? <FaBookmark /> : <FaRegBookmark />}
              </TtButton>
                </>
              )}
            </Focusable>
          )}
        </Focusable>
      )}
      {clips.length === 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
            color: "#cdd9e5",
            fontSize: 26,
            textAlign: "center",
          }}
        >
          {(() => {
            const w = waitingText(settings?.source, loading, buildStatus);
            const net = loading || !buildStatus ? null : networkLine(buildStatus.network);
            return (
              <>
                {w.spinner && (
                  <>
                    <style>{SPINNER_CSS}</style>
                    <div
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: "50%",
                        border: "5px solid rgba(255,255,255,0.15)",
                        borderTopColor: "#1a9fff",
                        animation: "ttv-spin 0.9s linear infinite",
                      }}
                    />
                  </>
                )}
                <div>{w.title}</div>
                {w.detail && <div style={{ fontSize: 16, color: "#8ba3b8" }}>{w.detail}</div>}
                {net && (
                  <div style={{ fontSize: 14, color: "#8ba3b8", display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: net.ok === null ? "#8ba3b8" : net.ok ? "#5ba32b" : "#d94126",
                      }}
                    />
                    {net.text}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}
