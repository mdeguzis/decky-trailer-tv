"""Trailer History: the trailers played, newest first, kept across restarts.

Saved to played_history.json in the plugin's runtime folder and capped at
HISTORY_MAX entries (the oldest roll off). It used to live only in memory and
reset with every plugin restart.
"""
from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

HISTORY_MAX = 200


def _clean(entries: Any) -> list[dict[str, Any]]:
    """Valid {appid, name, at} entries, newest first as saved, no repeats, capped."""
    out: list[dict[str, Any]] = []
    seen: set[int] = set()
    for e in entries if isinstance(entries, list) else []:
        if not isinstance(e, dict):
            continue
        appid = e.get("appid")
        if not isinstance(appid, int) or isinstance(appid, bool) or appid <= 0 or appid in seen:
            continue
        seen.add(appid)
        name = e.get("name")
        at = e.get("at")
        out.append({
            "appid": appid,
            "name": name if isinstance(name, str) and name else f"App {appid}",
            "at": at if isinstance(at, (int, float)) and not isinstance(at, bool) else 0,
        })
        if len(out) >= HISTORY_MAX:
            break
    return out


def load_history(path: Path) -> list[dict[str, Any]]:
    """The saved history. A missing file is an empty history; a corrupt one is
    logged and started over (it's a convenience list, not something to fail on)."""
    try:
        raw = json.loads(Path(path).read_text())
    except FileNotFoundError:
        return []
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("played history: unreadable, starting over | path=%s err=%s: %s", path, type(exc).__name__, exc)
        return []
    return _clean(raw)


def add_played(history: list[dict[str, Any]], appid: int, name: str, now: float | None = None) -> list[dict[str, Any]]:
    """Put a trailer at the front (moving it if it was already there), capped at HISTORY_MAX."""
    entry = {"appid": appid, "name": name or f"App {appid}", "at": time.time() if now is None else now}
    return [entry, *(e for e in history if e.get("appid") != appid)][:HISTORY_MAX]


def save_history(path: Path, history: list[dict[str, Any]]) -> None:
    """Write atomically, so a crash mid-write can't leave a half file."""
    path = Path(path)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(history[:HISTORY_MAX]))
    os.replace(tmp, path)
