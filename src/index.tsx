import { definePlugin, routerHook } from "@decky/api";
import { staticClasses, Navigation } from "@decky/ui";
import { FaTv } from "react-icons/fa";
import { TrailerPlayer } from "./components/TrailerPlayer";
import { QamPanel } from "./components/QamPanel";
import { SettingsPage } from "./components/SettingsPage";
import { getSettings, getDimSettings, logEvent, setSettings } from "./lib/backend";
import { steamScreensaverState, type SteamScreensaverState } from "./lib/steamScreensaver";
import { planHandover, setSteamScreensaverTimeouts } from "./lib/steamScreensaverControl";
import type { Settings } from "./lib/types";
import { importSteamContentPrefs, sendClientData } from "./lib/backlog";
import { startSteamSpy } from "./lib/steamSpy";
import {
  startPowerTracking,
  stopPowerTracking,
  startAppLifetimeTracking,
  stopAppLifetimeTracking,
  computeIdleSeconds,
  decideIdle,
  isGameRunning,
  isOnAC,
  startControllerActivity,
  startComputerActiveState,
  startResumeReset,
  EComputerActiveState,
} from "./lib/steamPower";
import { discardStoreVisit, hasStoreVisit } from "./lib/storeVisit";

const ROUTE = "/trailer-tv";
const SETTINGS_ROUTE = "/trailer-tv-settings";
const TICK_MS = 1000;
const SETTINGS_POLL_MS = 15000;

// Fallback if settings haven't loaded yet. Override live from the CEF console
// with: window.__TRAILER_TV_IDLE_SECONDS__ = 10
const FALLBACK_IDLE_SECONDS = 120;

export interface TrailerTvStatus {
  enabled: boolean;
  active: boolean;
  gameRunning: boolean;
  secondsUntil: number;
  triggerSeconds: number;
  basis: string;
  lastFiredAt: number | null; // epoch ms of the last activation, or null
}

declare global {
  interface Window {
    __TRAILER_TV_START__?: () => boolean;
    __TRAILER_TV_STOP__?: () => void;
    __TRAILER_TV_ON_EXIT__?: () => void;
    __TRAILER_TV_ON_RESUME__?: () => void;
    __TRAILER_TV_IDLE_SECONDS__?: number;
    __TRAILER_TV_STATUS__?: () => TrailerTvStatus;
    __TRAILER_TV_RELOAD__?: () => void;
    __TRAILER_TV_STEAM_SCREENSAVER__?: SteamScreensaverState;
  }
}

/**
 * Watch for input inactivity and navigate to the fullscreen trailer route once
 * idle long enough. Idle threshold comes from settings.idleSeconds (a live CEF
 * console override wins, for testing). Any input while active navigates back.
 * No power gate yet -- that and Steam-power-setting alignment come next.
 */
function startIdleWatcher() {
  let lastActivity = Date.now();
  let active = false;
  let lastFiredAt: number | null = null;
  let enabled = true;
  let lastGameRunning = false; // for logging game start/stop transitions only
  let customIdleSeconds = 0;
  let fallbackSeconds = FALLBACK_IDLE_SECONDS;
  let dimBattery: number | null = null; // backlight dim seconds (from config.vdf)
  let dimAc: number | null = null;
  let lastLoggedIdle = -1;
  let lastScreensaverKey = ""; // log Steam screensaver changes once, not per poll

  // Steam's own screensaver (2026-10-13 client) runs off the same idle timer as
  // ours. Log every change; the warning itself is text in the QAM and Settings.
  const checkSteamScreensaver = () => {
    const ss: SteamScreensaverState = steamScreensaverState();
    const key = `${ss.supported}|${ss.on}|${ss.onAC}|${ss.acSec}|${ss.batterySec}|${ss.currentId}`;
    if (key !== lastScreensaverKey) {
      lastScreensaverKey = key;
      logEvent(ss.on ? "WARNING" : "INFO", "steam screensaver state", {
        ...ss,
        source: "settingsStore.m_ClientSettings",
        fields: "screensaver_current_id, system_idle_screensaver_{ac,battery}_sec",
      });
    }
    window.__TRAILER_TV_STEAM_SCREENSAVER__ = ss;
  };

  // Trailer TV on: turn Steam's screensaver off and keep its timeouts.
  // Trailer TV off: put them back so Steam's runs (steamScreensaverControl.ts).
  let loadedOnce = false;
  let handoverBusy = false;
  let handoverFailedFor = ""; // a failed write isn't retried every poll
  const syncSteamScreensaver = async (s: Settings, wasEnabled: boolean | null, nowEnabled: boolean) => {
    if (handoverBusy) return;
    const ss = steamScreensaverState();
    const trailerTvSeconds = decideIdle(customIdleSeconds, fallbackSeconds, currentBacklightDim()).seconds;
    const plan = planHandover(ss, nowEnabled, s.steamScreensaverBackup, wasEnabled === true && !nowEnabled, trailerTvSeconds);
    if (plan.action === "none") return;
    const key = JSON.stringify(plan);
    if (key === handoverFailedFor) return;
    handoverBusy = true;
    const where = { source: "SteamClient.Settings.SetSetting", fields: "system_idle_screensaver_{ac,battery}_sec" };
    try {
      if (plan.action === "takeover") {
        // Save first, so a failure part way can't lose the user's timeouts.
        await setSettings({ steamScreensaverBackup: plan.backup });
        await setSteamScreensaverTimeouts({ ac: 0, battery: 0 });
        logEvent("INFO", "steam screensaver: turned off while Trailer TV is on", { saved: plan.backup, ...where });
      } else {
        await setSteamScreensaverTimeouts(plan.write);
        await setSettings({ steamScreensaverBackup: null });
        logEvent("INFO", "steam screensaver: restored", { ...plan.write, from: plan.from, ...where });
      }
      handoverFailedFor = "";
    } catch (e) {
      handoverFailedFor = key;
      logEvent("WARNING", "steam screensaver handover failed", { action: plan.action, error: String(e), ...where });
    } finally {
      handoverBusy = false;
    }
  };

  // Backlight-dim seconds for the current power source.
  const currentBacklightDim = () => (isOnAC() ? dimAc : dimBattery);

  // Log the active trigger threshold whenever it changes, so the logs show how
  // long until the screensaver fires without spamming every tick.
  const logIdleIfChanged = () => {
    const d = decideIdle(customIdleSeconds, fallbackSeconds, currentBacklightDim());
    if (d.seconds !== lastLoggedIdle) {
      lastLoggedIdle = d.seconds;
      logEvent("INFO", "idle trigger armed", {
        triggerSeconds: d.seconds,
        basis: d.basis,
        onAC: d.onAC,
        backlightDim: currentBacklightDim(),
      });
    }
  };

  const loadIdle = () =>
    void Promise.all([getSettings(), getDimSettings()])
      .then(([s, dim]) => {
        const nextEnabled = s.enabled ?? true;
        if (nextEnabled !== enabled) {
          logEvent("INFO", "enabled state changed", {
            enabled: nextEnabled,
            source: "getSettings",
            field: "enabled",
          });
        }
        const wasEnabled = loadedOnce ? enabled : null;
        loadedOnce = true;
        enabled = nextEnabled;
        customIdleSeconds = s.customIdleSeconds ?? 0;
        fallbackSeconds = s.idleSeconds ?? FALLBACK_IDLE_SECONDS;
        dimBattery = dim.battery;
        dimAc = dim.ac;
        logIdleIfChanged();
        checkSteamScreensaver();
        void syncSteamScreensaver(s, wasEnabled, nextEnabled);
      })
      .catch((e) => logEvent("WARNING", "idle settings load failed", { reason: String(e) }));
  loadIdle();
  startPowerTracking();
  startAppLifetimeTracking();
  // Let the QAM force an immediate settings reload (so debug/state reflect toggles
  // right away instead of waiting for the 15s poll).
  window.__TRAILER_TV_RELOAD__ = loadIdle;
  logEvent("INFO", "idle watcher started", { fallbackSeconds: FALLBACK_IDLE_SECONDS });

  // Fire right before the first idle action (backlight dim / screen off / suspend),
  // or a custom override. A live CEF console value still wins, for testing.
  const idleMs = () =>
    (window.__TRAILER_TV_IDLE_SECONDS__ ??
      computeIdleSeconds(customIdleSeconds, fallbackSeconds, currentBacklightDim())) * 1000;

  // Returns true only if it actually navigated to the player. Every activation
  // path (idle tick, manual "Play now", global hook) funnels through here so the
  // game-running guard can never be bypassed.
  const start = (trigger: string): boolean => {
    if (active) return false;
    // "Enabled" pauses the idle auto-start only. A manual Play now still runs,
    // otherwise pausing the screensaver also breaks previewing it.
    const manual = trigger.startsWith("manual");
    if (!enabled && !manual) {
      logEvent("INFO", "screensaver suppressed: disabled", { trigger });
      return false;
    }
    if (isGameRunning()) {
      logEvent("INFO", "screensaver suppressed: game running", { trigger });
      return false;
    }
    // The player's own store or library page is up: B from there returns to
    // the trailer. Starting another player on top stacked two in the history.
    const path = window.location.pathname;
    if (hasStoreVisit() && (path.startsWith("/routes/steamweb") || path.includes("/library/app/"))) {
      logEvent("INFO", "screensaver suppressed: store page opened from the player", { trigger, path });
      return false;
    }
    // A fresh session never resumes an old store trip.
    discardStoreVisit();
    active = true;
    lastFiredAt = Date.now();
    const d = decideIdle(customIdleSeconds, fallbackSeconds, currentBacklightDim());
    logEvent("INFO", "screensaver activating", {
      trigger,
      basis: d.basis,
      triggerSeconds: d.seconds,
      onAC: d.onAC,
      idleForMs: Date.now() - lastActivity,
    });
    Navigation.Navigate(ROUTE);
    return true;
  };

  const stop = () => {
    if (!active) return;
    logEvent("INFO", "screensaver stopped manually", {});
    Navigation.NavigateBack();
  };

  // The player owns exit-on-input; it calls this on unmount so we re-arm idle
  // from now no matter how it closed (input, manual, or playback error).
  const onExit = () => {
    active = false;
    lastActivity = Date.now();
  };

  const markActivity = () => {
    lastActivity = Date.now();
  };

  // A game launched while the screensaver was already playing -- get out of the
  // way. Set active=false up front so a follow-up tick can't fire NavigateBack
  // again before the player unmounts and calls onExit.
  const dismissForGame = () => {
    if (!active) return;
    active = false;
    lastActivity = Date.now();
    logEvent("INFO", "screensaver dismissed: game launched", {
      source: "isGameRunning",
      active: false,
    });
    Navigation.NavigateBack();
  };

  window.__TRAILER_TV_START__ = () => start("manual-global");
  window.__TRAILER_TV_STOP__ = stop;
  window.__TRAILER_TV_ON_EXIT__ = onExit;
  // The player came back from the store page (B): the same session again.
  window.__TRAILER_TV_ON_RESUME__ = () => {
    if (active) return;
    active = true;
    lastFiredAt = Date.now();
    logEvent("INFO", "screensaver resumed after store page", {});
  };

  const domEvents: (keyof WindowEventMap)[] = [
    "keydown",
    "mousedown",
    "mousemove",
    "wheel",
    "touchstart",
    "pointermove",
  ];
  const onDom = () => markActivity();
  domEvents.forEach((evt) => window.addEventListener(evt, onDom, true));

  // Controller input isn't DOM events and navigator.getGamepads() is dead in Game
  // Mode, so use Steam's controller input signal to reset the idle clock.
  const stopController = startControllerActivity(markActivity);

  // INSTRUMENTATION: Steam's own idle/active detection (AAGaming's tip). Log when
  // it fires relative to our trigger + the dim, and reset on Active. Once we
  // confirm the Idle timing on-device, the trigger can move onto this directly.
  const stopActiveState = startComputerActiveState((state, time) => {
    const name =
      state === EComputerActiveState.Idle
        ? "Idle"
        : state === EComputerActiveState.Active
          ? "Active"
          : `state-${state}`;
    logEvent("INFO", "computer active-state changed", {
      state: name,
      time,
      ourTriggerSeconds: Math.round(idleMs() / 1000),
      idleForMs: Date.now() - lastActivity,
    });
    if (state === EComputerActiveState.Active) markActivity();
  });

  // On wake from suspend, JS timers were frozen so our idle clock is stale --
  // reset it so we don't fire instantly on resume.
  const stopResume = startResumeReset(() => {
    logEvent("INFO", "resumed from suspend -- resetting idle clock", {});
    markActivity();
  });

  // Countdown status for the QAM (testing aid).
  window.__TRAILER_TV_STATUS__ = () => {
    const targetMs = idleMs();
    const idleForMs = Date.now() - lastActivity;
    const d = decideIdle(customIdleSeconds, fallbackSeconds, currentBacklightDim());
    return {
      enabled,
      active,
      gameRunning: isGameRunning(),
      secondsUntil: Math.max(0, Math.ceil((targetMs - idleForMs) / 1000)),
      triggerSeconds: Math.round(targetMs / 1000),
      basis: d.basis,
      lastFiredAt,
    };
  };

  const tick = window.setInterval(() => {
    // Cheap read of settingsStore; logs only on change. Running it every tick
    // follows a power-source switch (battery <-> plugged in) within a second.
    checkSteamScreensaver();
    const gameRunning = isGameRunning();
    // Log every game start/stop transition (once per change, never per tick) so
    // the guard is verifiable from logs alone.
    if (gameRunning !== lastGameRunning) {
      lastGameRunning = gameRunning;
      logEvent("INFO", gameRunning ? "game running detected" : "game stopped", {
        source: "isGameRunning",
        active,
        enabled,
      });
    }

    if (active) {
      // Screensaver is up -- if a game just launched, dismiss it immediately.
      if (gameRunning) dismissForGame();
      return;
    }
    // Paused or in-game -- keep the idle clock reset so it doesn't immediately
    // fire the moment it's re-enabled or the game exits.
    if (!enabled || gameRunning) {
      lastActivity = Date.now();
      return;
    }
    if (Date.now() - lastActivity >= idleMs()) start("idle");
  }, TICK_MS);

  const settingsPoll = window.setInterval(loadIdle, SETTINGS_POLL_MS);

  return () => {
    domEvents.forEach((evt) => window.removeEventListener(evt, onDom, true));
    stopController();
    stopActiveState();
    stopResume();
    window.clearInterval(tick);
    window.clearInterval(settingsPoll);
    stopPowerTracking();
    stopAppLifetimeTracking();
    delete window.__TRAILER_TV_START__;
    delete window.__TRAILER_TV_STOP__;
    delete window.__TRAILER_TV_ON_EXIT__;
    delete window.__TRAILER_TV_ON_RESUME__;
    delete window.__TRAILER_TV_STATUS__;
    delete window.__TRAILER_TV_RELOAD__;
    delete window.__TRAILER_TV_STEAM_SCREENSAVER__;
  };
}

export default definePlugin(() => {
  logEvent("INFO", "plugin mounted", {});
  routerHook.addRoute(ROUTE, TrailerPlayer, { exact: true });
  // No `exact` so SidebarNavigation tab subpaths (/trailer-tv-settings/<tab>)
  // still prefix-match this route and keep the host mounted.
  routerHook.addRoute(SETTINGS_ROUTE, SettingsPage);
  const stopWatcher = startIdleWatcher();

  // Debug-only: spy on SteamClient calls to capture what the "dim after" slider invokes.
  let stopSpy: (() => void) | undefined;
  void getSettings().then((s) => {
    if (s.debug) stopSpy = startSteamSpy();
    // For you and Wishlist need the backlog / wishlist only the client can
    // read; send them now so they build (or preload) with it. The backend
    // rebuilds when they land.
    void sendClientData("plugin mount");
    void importSteamContentPrefs("plugin mount");
  });

  return {
    name: "Trailer TV",
    titleView: <div className={staticClasses.Title}>Trailer TV</div>,
    content: <QamPanel />,
    icon: <FaTv />,
    onDismount() {
      logEvent("INFO", "plugin unmounting", {});
      stopSpy?.();
      stopWatcher();
      routerHook.removeRoute(ROUTE);
      routerHook.removeRoute(SETTINGS_ROUTE);
    },
  };
});
