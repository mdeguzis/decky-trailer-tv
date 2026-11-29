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
// on the first open since this frontend loaded, send it again once the web
// view route is up. Later opens go through once (no needless reload).
const FIRST_OPEN_RESEND_MS = 1500;
const STEAMWEB_ROUTE = "/routes/steamweb";
let openedSinceLoad = false;

export function openStorePage(appid: number): void {
  const url = STORE_WEB_URL(appid);
  try {
    Navigation.NavigateToSteamWeb(url);
    logEvent("INFO", "store page: opened", { appid, via: "Navigation.NavigateToSteamWeb", firstSinceLoad: !openedSinceLoad });
    if (!openedSinceLoad) {
      openedSinceLoad = true;
      window.setTimeout(() => {
        // Only if the user is still on the web view; never yank them back.
        if (window.location.pathname !== STEAMWEB_ROUTE) {
          logEvent("DEBUG", "store page: re-send skipped, user left the web view", { appid, route: window.location.pathname });
          return;
        }
        try {
          Navigation.NavigateToSteamWeb(url);
          logEvent("INFO", "store page: re-sent after first open since load", { appid });
        } catch (e) {
          logEvent("WARNING", "store page: re-send failed", { appid, error: String(e) });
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
