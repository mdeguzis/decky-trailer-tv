import { Navigation } from "@decky/ui";
import { logEvent } from "./backend";

const STORE_WEB_URL = (appid: number) => `https://store.steampowered.com/app/${appid}`;

// Open the Steam store page for an app.
//
// Navigation.NavigateToSteamWeb opens Steam's web view route with the URL in
// one step (see the first-open re-send below for the one case it misses). Both steam:// deep links (steam://store/<appid> and
// steam://openurl/<url>) sometimes opened the web view route but left its
// page on a blank data:text/html,<body></body>: the URL was dropped while the
// view was still being created. Verified on the Deck 2026-11-29 by listing
// the CEF pages on the debug port: NavigateToSteamWeb loaded the app page in
// 3 of 3 runs from the library. The deep link stays as the fallback.
// The first store open after Decky's plugin_loader restarts (every plugin
// update does that) leaves Steam's web view on the blank data:text/html page,
// even with NavigateToSteamWeb, while Steam itself keeps running. Reproduced on
// the Deck 2026-11-29 by restarting plugin_loader and pressing the real Store
// button; re-sending the same URL into that view then loaded the app page. So
// on the first open since this frontend loaded, fix it up once the web
// view route is up. Later opens go through once (no needless reload).
// That cold first open also leaves the blank page in the web view's history,
// twice: [blank, blank, store]. B from the store page goes back onto a blank
// entry, which can still go back, so the blank screen sticks. Reproduced on
// Bazzite (Steam public beta, 2026-12-01) after restarting the webhelper.
// Steam's go-back override (SetGoBackOverride) can't help: the route clears
// it. So after the fix-up a watcher runs while the web view route is open and
// closes the web view as soon as the user steps back onto a blank entry.
const FIRST_OPEN_RESEND_MS = 1500;
const STEAMWEB_ROUTE = "/routes/steamweb";
let openedSinceLoad = false;

export function isBlankPage(url: unknown): boolean {
  return typeof url === "string" && url.startsWith("data:text/html");
}

interface WebViewHistory { index?: number; entries?: { url?: string }[] }

/** The user went back onto a blank entry (it is not the newest one). */
export function backOnBlank(url: unknown, history: WebViewHistory | undefined): boolean {
  const i = history?.index;
  const n = history?.entries?.length;
  return isBlankPage(url) && typeof i === "number" && typeof n === "number" && i < n - 1;
}

/** Steam's web view (the steamweb route's browser), or null if this client has none we know. */
function steamWebView(): any | null {
  const list = (window as any).BrowserAndBackstackInstances;
  if (!Array.isArray(list) || list.length === 0) return null;
  return list[list.length - 1] ?? null;
}

const BLANK_WATCH_MS = 400;
const BLANK_WATCH_MAX_MS = 30 * 60 * 1000;

/**
 * While the web view route stays open, close it when the view goes back onto
 * a blank entry. Stops once the route closes. Returns the stop function.
 */
export function watchBlankBack(
  getView: () => any,
  routeOpen: () => boolean,
  closeView: () => void,
  intervalMs = BLANK_WATCH_MS,
  maxMs = BLANK_WATCH_MAX_MS,
): () => void {
  const started = Date.now();
  const timer = window.setInterval(() => {
    if (!routeOpen() || Date.now() - started > maxMs) {
      window.clearInterval(timer);
      return;
    }
    const view = getView();
    if (view && backOnBlank(view.URL, view.m_history)) {
      window.clearInterval(timer);
      logEvent("INFO", "store page: back landed on the blank page, closing the web view", {
        index: view.m_history?.index, entries: view.m_history?.entries?.length,
      });
      closeView();
    }
  }, intervalMs);
  return () => window.clearInterval(timer);
}

function fixFirstOpen(appid: number, url: string): void {
  // Only if the user is still on the web view; never yank them back.
  if (window.location.pathname !== STEAMWEB_ROUTE) {
    logEvent("DEBUG", "store page: re-send skipped, user left the web view", { appid, route: window.location.pathname });
    return;
  }
  const view = steamWebView();
  if (!view) {
    // Client without BrowserAndBackstackInstances: the old re-send.
    try {
      Navigation.NavigateToSteamWeb(url);
      logEvent("INFO", "store page: re-sent after first open since load", { appid, via: "NavigateToSteamWeb" });
    } catch (e) {
      logEvent("WARNING", "store page: re-send failed", { appid, error: String(e) });
    }
    return;
  }
  const current = view.URL;
  if (isBlankPage(current) && typeof view.LoadURL === "function") {
    view.LoadURL(url);
    logEvent("INFO", "store page: web view was blank, loaded the URL into it", { appid, via: "LoadURL" });
  } else {
    logEvent("DEBUG", "store page: first open loaded fine", { appid, url: String(current).slice(0, 120) });
  }
  watchBlankBack(steamWebView, () => window.location.pathname === STEAMWEB_ROUTE, () => Navigation.NavigateBack());
}

export function openStorePage(appid: number): void {
  const url = STORE_WEB_URL(appid);
  try {
    Navigation.NavigateToSteamWeb(url);
    logEvent("INFO", "store page: opened", { appid, via: "Navigation.NavigateToSteamWeb", firstSinceLoad: !openedSinceLoad });
    if (!openedSinceLoad) {
      openedSinceLoad = true;
      window.setTimeout(() => {
        try {
          fixFirstOpen(appid, url);
        } catch (e) {
          logEvent("WARNING", "store page: first open fix-up failed", { appid, error: String(e) });
        }
      }, FIRST_OPEN_RESEND_MS);
    }
    return;
  } catch (e) {
    logEvent("WARNING", "store page: NavigateToSteamWeb failed", { appid, error: String(e) });
  }
  try {
    const exec = (window as any).SteamClient?.URL?.ExecuteSteamURL;
    if (typeof exec === "function") {
      exec(`steam://openurl/${url}`);
      logEvent("INFO", "store page: opened", { appid, via: "steam://openurl" });
      return;
    }
  } catch (e) {
    logEvent("WARNING", "store page: steam://openurl failed", { appid, error: String(e) });
  }
  try {
    Navigation.NavigateToExternalWeb(url);
  } catch (e) {
    logEvent("ERROR", "store page: every way to open it failed", { appid, error: String(e) });
  }
}
