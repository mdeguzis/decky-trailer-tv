// "Mute navigation sounds": silences Steam's UI navigation sounds (the D-pad
// ticks, A/B clicks) while the player is up, and puts them back when it closes.
// The user's own "UI sounds" Steam setting (enable_ui_sounds) is left alone.
//
// Every nav sound goes through one Steam singleton:
//   { RegisterCallbackOnPlaySound, PlayNavSound(sound, force),
//     RegisterCallbackOnSuppressNavImminentSound, SuppressImminentNavSound }
// (verified 2026-12-05 on the Vite client over CEF, found with DFL.findVar).
// Muting shadows PlayNavSound on that instance with a no-op; unmuting deletes
// the shadow so the prototype method is back.

import { findModuleExport } from "@decky/ui";
import { logEvent } from "./backend";

export interface NavSoundPlayer {
  PlayNavSound: (...args: unknown[]) => unknown;
  SuppressImminentNavSound: () => unknown;
}

export type NavSoundSource = "findModuleExport" | "findVar";

export function isNavSoundPlayer(v: unknown): v is NavSoundPlayer {
  const o = v as NavSoundPlayer | null;
  return !!o && typeof o === "object" && typeof o.PlayNavSound === "function" && typeof o.SuppressImminentNavSound === "function";
}

/** Webpack Steam exports it; on Vite Steam it's a module scope variable. */
export function findNavSoundPlayer(
  finders: { findModuleExport?: (f: (e: unknown) => boolean) => unknown; findVar?: (f: (v: unknown) => boolean) => unknown } = {
    findModuleExport: findModuleExport as never,
    findVar: (globalThis as { DFL?: { findVar?: (f: (v: unknown) => boolean) => unknown } }).DFL?.findVar,
  },
): { player: NavSoundPlayer; source: NavSoundSource } | null {
  const tries: [NavSoundSource, ((f: (v: unknown) => boolean) => unknown) | undefined][] = [
    ["findModuleExport", finders.findModuleExport],
    ["findVar", finders.findVar],
  ];
  for (const [source, find] of tries) {
    if (!find) continue;
    try {
      const player = find(isNavSoundPlayer);
      if (isNavSoundPlayer(player)) return { player, source };
    } catch {
      // A finder that throws (not supported on this client) just means try the next.
    }
  }
  return null;
}

/**
 * Mute nav sounds; returns the restore function. Throws when Steam's nav sound
 * player can't be found, so the caller can log that it stayed on.
 */
export function muteNavSounds(found = findNavSoundPlayer()): () => void {
  if (!found) throw new Error("Steam's nav sound player was not found (findModuleExport, findVar)");
  const { player, source } = found;
  const had = Object.prototype.hasOwnProperty.call(player, "PlayNavSound");
  const own = had ? player.PlayNavSound : undefined;
  player.PlayNavSound = () => undefined;
  logEvent("DEBUG", "nav sounds muted", { source });
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    if (had) player.PlayNavSound = own!;
    else delete (player as Partial<NavSoundPlayer>).PlayNavSound;
    logEvent("DEBUG", "nav sounds restored", { source });
  };
}
