"""Persisted plugin settings with safe defaults and key whitelisting."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .content_policy import DEFAULT_BLOCKED_DESCRIPTORS, clean_descriptors

DEFAULT_SETTINGS: dict[str, Any] = {
    "enabled": True,         # master on/off; off pauses the auto-trigger
    "source": "popular",     # latest | popular | trending | random | tags | foryou
    "audio": False,          # muted by default; a TV screensaver shouldn't blare
    "volume": 100,           # 0-100, set from the player bar's speaker button
    "idleSeconds": 120,      # fallback when Steam's power settings can't be read
    "customIdleSeconds": 0,  # 0 = follow Steam; else 5-60 min (see clamp_custom_idle)
    "debug": False,          # show the live status/stats panel in the QAM
    "keepAwakeStrategy": "uinput",  # off | brightness | uinput
    "updateChannel": "release",  # release | pre-release | developer (Settings tab)
    "tags": [],              # Steam tag ids for the "tags" source (any match)
    "showPlaylistInfo": False,  # debug: source/tags/origin line under the trailer title
    "preloadPlaylists": True,   # load a small first batch of every source at startup
    "controlsIdle": "hide",  # player bar when idle: hide | fade | show
    "titleIdle": "show",  # game title when idle: hide | fade | show
    "ratingIdle": "show",  # review rating while the controls are away: hide | fade | show
    # Content controls (see lib/content_policy.py)
    "familyFriendly": False,
    "blockedDescriptors": list(DEFAULT_BLOCKED_DESCRIPTORS),
    "blockAdultTags": True,
    # Set once the content boxes were copied from the user's Steam store
    # preferences (first run); the Settings page can copy them again.
    "contentFromSteamDone": False,
    # Where the content boxes came from, for the status line: "default"
    # (Steam's defaults), "steam" (copied from the store preferences) or
    # "user" (changed by hand since).
    "contentSource": "default",
    "showStoreLink": False,  # store button on the player for the trailer playing
    "showReviewRating": True,  # Steam's overall review rating under the title
    "reviewRatingSize": "medium",  # small | medium | large; also sizes the up next text
    "showUpNext": False,  # "Up next" + playlist position above the player controls
    "buttonShortcuts": False,  # L1/L2 prev, R1/R2 next, X pause (X exits when off)
    "showControlsOnSkip": False,  # unused since 2026-12-05: every shortcut shows the controls briefly
    "systemVolume": False,  # the player's volume slider drives Steam's system volume
    "showOwnershipIcon": True,  # library / wishlist icon before the game title
    "muteNavSounds": False,  # silence Steam's navigation sounds while the player is up
    "showPlatforms": True,
    # Steam's own screensaver timeouts ({"ac": sec, "battery": sec}) saved when
    # Trailer TV turned them off; put back when Trailer TV is switched off.
    "steamScreensaverBackup": None,
    "skipOwnedGames": False,
    "dlcOnlyForOwned": True,  # DLC trailers only for games you own
    "dlcPreferPlayed": True,  # the DLC source plays DLC for games you've played most first
    "skippedGames": [],  # [{appid, name}] banned with the player's stop-sign button, newest first  # content controls: no trailers for games already in your library  # Windows / Mac / SteamOS + Linux icons left of the rating
    "hotkeys": None,  # set to DEFAULT_HOTKEYS below; see clean_hotkeys
    "controlsPosition": "bottom-right",  # bottom-right | top-right | top-left
}

# Player hotkeys (mirrors src/lib/playerButtons.ts): action -> Steam
# GamepadButton id, or "none". Bound by pressing the button in the settings.
HOTKEY_ACTIONS = ("prev", "next", "rewind", "forward", "pause", "mute", "wishlist")
DEFAULT_HOTKEYS = {
    "prev": 5,  # L1
    "next": 6,  # R1
    "rewind": 7,  # L2
    "forward": 8,  # R2
    "pause": 3,  # X
    "mute": 16,  # R3
    "wishlist": 4,  # Y
}
# A, B, the D-pad, and Steam's own buttons stay the player's / Steam's.
RESERVED_BUTTONS = frozenset({0, 1, 2, 9, 10, 11, 12, 27, 28})
# Names saved before hotkeys were bound by pressing (2026-12-05).
LEGACY_BUTTON_NAMES = {
    "L1": 5, "R1": 6, "L2": 7, "R2": 8, "X": 3, "Y": 4, "L3": 15, "R3": 16,
    "L4": 23, "L5": 24, "R4": 25, "R5": 26, "VIEW": 13, "MENU": 14, "LPAD": 20, "RPAD": 22,
}


MAX_SKIPPED = 1000  # mirrors src/lib/skipped.ts


def clean_skipped(value: Any) -> list[dict[str, Any]]:
    """[{appid, name, dlc?}] with real app ids, no repeats (first wins), at most MAX_SKIPPED.

    dlc: true marks a base game whose DLC is skipped (the game itself still
    plays); a game and its DLC are separate entries.
    """
    out: list[dict[str, Any]] = []
    seen: set[tuple[int, bool]] = set()
    for entry in value if isinstance(value, list) else []:
        if not isinstance(entry, dict):
            continue
        appid = entry.get("appid")
        dlc = entry.get("dlc") is True
        if not isinstance(appid, int) or isinstance(appid, bool) or appid <= 0 or (appid, dlc) in seen:
            continue
        name = entry.get("name")
        seen.add((appid, dlc))
        cleaned: dict[str, Any] = {"appid": appid, "name": name[:200] if isinstance(name, str) and name else f"App {appid}"}
        if dlc:
            cleaned["dlc"] = True
        out.append(cleaned)
        if len(out) >= MAX_SKIPPED:
            break
    return out


def _hotkey_button(value: Any) -> int | str | None:
    if value == "none":
        return "none"
    if isinstance(value, str):
        return LEGACY_BUTTON_NAMES.get(value)
    if isinstance(value, int) and not isinstance(value, bool) and 0 < value < 64 and value not in RESERVED_BUTTONS:
        return value
    return None


def clean_hotkeys(value: Any) -> dict[str, int | str]:
    """Known actions only, valid button ids only (else the default), each button used once."""
    raw = value if isinstance(value, dict) else {}
    out: dict[str, int | str] = dict(DEFAULT_HOTKEYS)
    for action in HOTKEY_ACTIONS:
        button = _hotkey_button(raw.get(action)) if action in raw else None
        if button is not None:
            out[action] = button
    used: set[int | str] = set()
    for action in HOTKEY_ACTIONS:
        button = out[action]
        if button == "none":
            continue
        if button in used:
            out[action] = "none"
        else:
            used.add(button)
    return out


DEFAULT_SETTINGS["hotkeys"] = dict(DEFAULT_HOTKEYS)

CONTROLS_POSITIONS = ("bottom-right", "top-right", "top-left")
CONTROLS_IDLE_MODES = ("hide", "fade", "show")
TEXT_SIZES = ("small", "medium", "large")

MAX_TAGS = 10


def clean_tags(value: Any) -> list[int]:
    """Unique positive tag ids, order kept, at most MAX_TAGS."""
    if not isinstance(value, list):
        return []
    out: list[int] = []
    for item in value:
        if isinstance(item, bool):
            continue
        try:
            tag = int(item)
        except (TypeError, ValueError):
            continue
        if tag > 0 and tag not in out:
            out.append(tag)
    return out[:MAX_TAGS]

# Custom start time bounds. Anything shorter than 5 min fires while people are
# still reading a page; the QAM slider uses the same bounds.
CUSTOM_IDLE_MIN_SECONDS = 300
CUSTOM_IDLE_MAX_SECONDS = 3600


def clamp_custom_idle(value: Any) -> int:
    """0 (follow Steam) stays 0; anything else lands in the 5-60 min window."""
    try:
        seconds = int(value)
    except (TypeError, ValueError):
        return 0
    if seconds <= 0:
        return 0
    return max(CUSTOM_IDLE_MIN_SECONDS, min(seconds, CUSTOM_IDLE_MAX_SECONDS))


def clamp_volume(value: Any) -> int:
    """Player volume as a whole percent, 0-100; junk falls back to 100."""
    if isinstance(value, bool):
        return 100
    try:
        volume = int(value)
    except (TypeError, ValueError):
        return 100
    return max(0, min(volume, 100))


def load_settings(path: Path) -> dict[str, Any]:
    """Return saved settings merged over defaults; defaults if file is absent/corrupt."""
    merged = dict(DEFAULT_SETTINGS)
    # A fresh dict per call, so callers can't change the shared default.
    merged["hotkeys"] = clean_hotkeys(None)
    try:
        saved = json.loads(Path(path).read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return merged
    if isinstance(saved, dict):
        for key in DEFAULT_SETTINGS:
            if key in saved:
                merged[key] = saved[key]
    # Older versions allowed 15s steps from 15s; lift those to the new minimum.
    merged["customIdleSeconds"] = clamp_custom_idle(merged["customIdleSeconds"])
    merged["tags"] = clean_tags(merged["tags"])
    merged["volume"] = clamp_volume(merged["volume"])
    if merged["controlsPosition"] not in CONTROLS_POSITIONS:
        merged["controlsPosition"] = "bottom-right"
    # autoHideControls (on/off) became controlsIdle; off meant keep them shown.
    if isinstance(saved, dict) and "controlsIdle" not in saved and saved.get("autoHideControls") is False:
        merged["controlsIdle"] = "show"
    if merged["controlsIdle"] not in CONTROLS_IDLE_MODES:
        merged["controlsIdle"] = "hide"
    if merged["titleIdle"] not in CONTROLS_IDLE_MODES:
        merged["titleIdle"] = "show"
    if merged["ratingIdle"] not in CONTROLS_IDLE_MODES:
        merged["ratingIdle"] = "show"
    merged["blockedDescriptors"] = clean_descriptors(merged["blockedDescriptors"])
    merged["familyFriendly"] = bool(merged["familyFriendly"])
    merged["blockAdultTags"] = bool(merged["blockAdultTags"])
    merged["buttonShortcuts"] = bool(merged["buttonShortcuts"])
    merged["showControlsOnSkip"] = bool(merged["showControlsOnSkip"])
    merged["systemVolume"] = bool(merged["systemVolume"])
    merged["showOwnershipIcon"] = bool(merged["showOwnershipIcon"])
    merged["muteNavSounds"] = bool(merged["muteNavSounds"])
    merged["showPlatforms"] = bool(merged["showPlatforms"])
    merged["skipOwnedGames"] = bool(merged["skipOwnedGames"])
    merged["dlcOnlyForOwned"] = bool(merged["dlcOnlyForOwned"])
    merged["dlcPreferPlayed"] = bool(merged["dlcPreferPlayed"])
    merged["skippedGames"] = clean_skipped(merged["skippedGames"])
    merged["hotkeys"] = clean_hotkeys(merged["hotkeys"])
    merged["showReviewRating"] = bool(merged["showReviewRating"])
    merged["showUpNext"] = bool(merged["showUpNext"])
    if merged["reviewRatingSize"] not in TEXT_SIZES:
        merged["reviewRatingSize"] = "medium"
    merged["contentFromSteamDone"] = bool(merged["contentFromSteamDone"])
    if merged["contentSource"] not in ("default", "steam", "user"):
        merged["contentSource"] = "default"
    return merged


def clean_screensaver_backup(value: Any) -> dict[str, int] | None:
    """{"ac": sec, "battery": sec} with whole non-negative seconds, or None."""
    if not isinstance(value, dict):
        return None
    out: dict[str, int] = {}
    for key in ("ac", "battery"):
        v = value.get(key)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0:
            return None
        out[key] = int(v)
    return out


def save_settings(path: Path, partial: dict[str, Any]) -> dict[str, Any]:
    """Merge `partial` (whitelisted keys only) over current settings and persist."""
    current = load_settings(path)
    for key in DEFAULT_SETTINGS:
        if key in partial:
            current[key] = partial[key]
    current["customIdleSeconds"] = clamp_custom_idle(current["customIdleSeconds"])
    current["tags"] = clean_tags(current["tags"])
    current["volume"] = clamp_volume(current["volume"])
    if current["controlsPosition"] not in CONTROLS_POSITIONS:
        current["controlsPosition"] = "bottom-right"
    if current["controlsIdle"] not in CONTROLS_IDLE_MODES:
        current["controlsIdle"] = "hide"
    if current["titleIdle"] not in CONTROLS_IDLE_MODES:
        current["titleIdle"] = "show"
    if current["ratingIdle"] not in CONTROLS_IDLE_MODES:
        current["ratingIdle"] = "show"
    current["blockedDescriptors"] = clean_descriptors(current["blockedDescriptors"])
    current["familyFriendly"] = bool(current["familyFriendly"])
    current["blockAdultTags"] = bool(current["blockAdultTags"])
    current["buttonShortcuts"] = bool(current["buttonShortcuts"])
    current["showControlsOnSkip"] = bool(current["showControlsOnSkip"])
    current["systemVolume"] = bool(current["systemVolume"])
    current["showOwnershipIcon"] = bool(current["showOwnershipIcon"])
    current["muteNavSounds"] = bool(current["muteNavSounds"])
    current["showPlatforms"] = bool(current["showPlatforms"])
    current["skipOwnedGames"] = bool(current["skipOwnedGames"])
    current["dlcOnlyForOwned"] = bool(current["dlcOnlyForOwned"])
    current["dlcPreferPlayed"] = bool(current["dlcPreferPlayed"])
    current["skippedGames"] = clean_skipped(current["skippedGames"])
    current["steamScreensaverBackup"] = clean_screensaver_backup(current["steamScreensaverBackup"])
    current["hotkeys"] = clean_hotkeys(current["hotkeys"])
    current["showReviewRating"] = bool(current["showReviewRating"])
    current["showUpNext"] = bool(current["showUpNext"])
    if current["reviewRatingSize"] not in TEXT_SIZES:
        current["reviewRatingSize"] = "medium"
    if current["contentSource"] not in ("default", "steam", "user"):
        current["contentSource"] = "default"
    Path(path).write_text(json.dumps(current, separators=(",", ":")))
    return current
