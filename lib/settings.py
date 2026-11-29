"""Persisted plugin settings with safe defaults and key whitelisting."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

DEFAULT_SETTINGS: dict[str, Any] = {
    "enabled": True,         # master on/off; off pauses the auto-trigger
    "source": "popular",     # latest | popular | random (QAM dropdown)
    "audio": False,          # muted by default; a TV screensaver shouldn't blare
    "idleSeconds": 120,      # fallback when Steam's power settings can't be read
    "customIdleSeconds": 0,  # 0 = follow Steam; else 5-60 min (see clamp_custom_idle)
    "debug": False,          # show the live status/stats panel in the QAM
    "keepAwakeStrategy": "uinput",  # off | brightness | uinput
    "updateChannel": "release",  # release | pre-release | developer (Settings tab)
    "hideSteamScreensaverWarning": False,  # user picked "Don't show again"
}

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


def load_settings(path: Path) -> dict[str, Any]:
    """Return saved settings merged over defaults; defaults if file is absent/corrupt."""
    merged = dict(DEFAULT_SETTINGS)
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
    return merged


def save_settings(path: Path, partial: dict[str, Any]) -> dict[str, Any]:
    """Merge `partial` (whitelisted keys only) over current settings and persist."""
    current = load_settings(path)
    for key in DEFAULT_SETTINGS:
        if key in partial:
            current[key] = partial[key]
    current["customIdleSeconds"] = clamp_custom_idle(current["customIdleSeconds"])
    Path(path).write_text(json.dumps(current, separators=(",", ":")))
    return current
