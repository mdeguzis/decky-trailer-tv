"""Retrying a playlist build that failed, and telling the player why.

Bazzite, 2026-12-24: Steam started Trailer TV before DNS was up, the Trending
build failed on "Could not resolve host: steamspy.com", and the player sat on
"No trailers available right now" for good, even after the network came back
seconds later (every preload after it worked). A failed build now retries
with backoff, and right away when the network check sees the connection come
back.
"""
from __future__ import annotations

import re
import socket
import time
from typing import Any

# 5s, 10s, 20s, 40s, then every 60s until a build gets through.
RETRY_BASE_SECONDS = 5
RETRY_MAX_SECONDS = 60
# The network check behind the empty screen's status line.
NETWORK_HOST = "store.steampowered.com"
NETWORK_PORT = 443
NETWORK_TIMEOUT_SECONDS = 3
# The player polls every second while empty; one check per this many seconds is plenty.
NETWORK_CHECK_EVERY_SECONDS = 5

_CURL_PREFIX = re.compile(r"^curl: \(\d+\)\s*")


def retry_delay(failures: int) -> int:
    """Seconds to wait before retry number ``failures`` (1 for the first)."""
    if failures < 1:
        return RETRY_BASE_SECONDS
    return min(RETRY_BASE_SECONDS * 2 ** (failures - 1), RETRY_MAX_SECONDS)


def short_error(exc: BaseException | str, limit: int = 120) -> str:
    """One readable line for the screen: no curl prefix, no stack, capped."""
    text = str(exc).strip().splitlines()[0] if str(exc).strip() else type(exc).__name__
    text = _CURL_PREFIX.sub("", text)
    return text if len(text) <= limit else text[: limit - 3] + "..."


def probe_network(host: str = NETWORK_HOST, port: int = NETWORK_PORT,
                  timeout: float = NETWORK_TIMEOUT_SECONDS) -> dict[str, Any]:
    """Can this machine resolve and reach Steam's store? Never raises.

    Returns {"online": bool, "detail": str, "checked_at": epoch seconds}.
    "offline" says which step failed (DNS or connect), which is what tells a
    network that is still coming up apart from one that is up but blocked.
    """
    now = time.time()
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        return {"online": False, "detail": f"can't resolve {host} ({exc})", "checked_at": now}
    last: OSError | None = None
    for family, socktype, proto, _name, addr in infos[:3]:
        try:
            with socket.socket(family, socktype, proto) as s:
                s.settimeout(timeout)
                s.connect(addr)
            return {"online": True, "detail": f"reached {host}", "checked_at": now}
        except OSError as exc:
            last = exc
    return {"online": False, "detail": f"can't connect to {host} ({last})", "checked_at": now}
