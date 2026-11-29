import { Navigation } from "@decky/ui";
import { logEvent } from "./backend";

const STORE_WEB_URL = (appid: number) => `https://store.steampowered.com/app/${appid}`;

// Open the Steam store page for an app.
//
// Navigation.NavigateToSteamWeb opens Steam's web view route with the URL in
// one step. Both steam:// deep links (steam://store/<appid> and
// steam://openurl/<url>) sometimes opened the web view route but left its
// page on a blank data:text/html,<body></body>: the URL was dropped while the
// view was still being created. Verified on the Deck 2026-11-29 by listing
// the CEF pages on the debug port: NavigateToSteamWeb loaded the app page in
// 3 of 3 runs from the library. The deep link stays as the fallback.
export function openStorePage(appid: number): void {
  const url = STORE_WEB_URL(appid);
  try {
    Navigation.NavigateToSteamWeb(url);
    logEvent("INFO", "store page: opened", { appid, via: "Navigation.NavigateToSteamWeb" });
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
