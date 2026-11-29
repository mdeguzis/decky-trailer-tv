import { Navigation } from "@decky/ui";
import { logEvent } from "./backend";

const STORE_WEB_URL = (appid: number) => `https://store.steampowered.com/app/${appid}`;

// Open the Steam store to a specific app. In Game Mode, NavigateToExternalWeb
// hands off to a system browser that often does nothing on the Deck; the native
// store deep link (steam://store/<appid>) opens the in-client store page, and
// NavigateToSteamWeb (the in-Steam browser) is the typed fallback.
// The first store open after Steam starts can land on the store browser's
// blank startup page (a data:text/html URL) and drop the deep link; opening it
// again worked (Deck, 2026-11-29). Steam exposes no way to read the store
// browser's URL, so on the first open this session the link is sent a second
// time once the browser has had time to start. Later opens send it once.
const FIRST_OPEN_RETRY_MS = 2000;
let storeOpenedThisSession = false;

export function openStorePage(appid: number): void {
  try {
    const exec = (window as any).SteamClient?.URL?.ExecuteSteamURL;
    if (typeof exec === "function") {
      // steam://openurl/<store url> rather than steam://store/<appid>: the
      // latter sometimes left the store browser on its blank data:text/html
      // page, while openurl reached the app page both from that stuck page and
      // from the library (Deck, 2026-11-29).
      const url = `steam://openurl/${STORE_WEB_URL(appid)}`;
      exec(url);
      if (!storeOpenedThisSession) {
        storeOpenedThisSession = true;
        window.setTimeout(() => {
          try {
            exec(url);
            logEvent("INFO", "store page: re-sent on first open this session", { appid });
          } catch (e) {
            logEvent("WARNING", "store page: re-send failed", { appid, error: String(e) });
          }
        }, FIRST_OPEN_RETRY_MS);
      }
      return;
    }
  } catch {
    /* fall through */
  }
  try {
    Navigation.NavigateToSteamWeb(STORE_WEB_URL(appid));
  } catch {
    try {
      Navigation.NavigateToExternalWeb(STORE_WEB_URL(appid));
    } catch {
      /* nothing else to try */
    }
  }
}
