"""Candidate sources beyond the featured page and SteamSpy: tags and "For you".

Both feed the same appdetails trailer fetch as the other sources. Network access
is injected (``fetch_json``) so everything here is unit-testable with fixtures.

Endpoints, all keyless (checked 2026-11-29):
- store search JSON: ``/search/results/?json=1&tags=<id>`` returns
  ``{"items": [{"name", "logo"}]}``; the app id is only in the logo URL
  (``.../steam/apps/<id>/...``). Unofficial, so parsing is defensive.
- popular tags: ``/tagdata/populartags/english`` returns ``[{"tagid", "name"}]``
  (429 tags), used for the tag picker.
- wishlist: ``IWishlistService/GetWishlist/v1/?steamid=<64-bit id>`` returns
  ``{"response": {"items": [{"appid", "priority", "date_added"}]}}``. A private
  wishlist comes back as ``{"response": {}}``, indistinguishable from an empty
  one, so "For you" logs it and leans on the library backlog.
"""
from __future__ import annotations

import logging
import random
import re
from typing import Any, Callable, Iterable

logger = logging.getLogger("decky-trailer-tv.sources")

FetchJson = Callable[[str], Any]

SEARCH_URL = (
    "https://store.steampowered.com/search/results/?json=1&tags={tag}"
    "&start={start}&count=50&category1=998&cc=us&l=english"
)
POPULAR_TAGS_URL = "https://store.steampowered.com/tagdata/populartags/english"
WISHLIST_URL = "https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid={steamid}"

# Tag search: the first page plus one random deeper page per tag, so repeat
# builds don't always surface the same top sellers.
TAG_PAGE_SIZE = 50
TAG_RANDOM_PAGE_MAX = 6
MAX_TAGS = 10

_APPID_IN_LOGO = re.compile(r"/apps/(\d+)/")


def parse_search_appids(data: Any) -> list[int]:
    """App ids from a store-search JSON page, in page order, no duplicates."""
    if not isinstance(data, dict):
        return []
    appids: list[int] = []
    seen: set[int] = set()
    for item in data.get("items") or []:
        if not isinstance(item, dict):
            continue
        m = _APPID_IN_LOGO.search(str(item.get("logo") or ""))
        if not m:
            continue
        aid = int(m.group(1))
        if aid not in seen:
            seen.add(aid)
            appids.append(aid)
    return appids


def parse_popular_tags(data: Any) -> list[dict[str, Any]]:
    """[{tagid, name}] in Steam's popularity order, junk rows dropped."""
    if not isinstance(data, list):
        return []
    out: list[dict[str, Any]] = []
    for row in data:
        if not isinstance(row, dict):
            continue
        tagid, name = row.get("tagid"), row.get("name")
        if isinstance(tagid, int) and tagid > 0 and isinstance(name, str) and name:
            out.append({"tagid": tagid, "name": name})
    return out


def tag_appids(
    fetch_json: FetchJson,
    tags: Iterable[int],
    rng: random.Random | None = None,
    origins: dict[int, str] | None = None,
) -> list[int]:
    """Union of games for each selected tag (any tag matches), shuffled.

    One failed tag is logged and skipped. If every request fails, the last
    error is raised so the build reports a failure instead of an empty list.
    ``origins`` (optional) gets ``appid -> "tag:<id>"`` for the first tag that
    found each game, for the debug overlay.
    """
    rng = rng or random.Random()
    wanted = [t for t in dict.fromkeys(int(t) for t in tags) if t > 0][:MAX_TAGS]
    if not wanted:
        return []
    seen: set[int] = set()
    out: list[int] = []
    failures = 0
    requests = 0
    last_error: Exception | None = None
    for tag in wanted:
        starts = [0, TAG_PAGE_SIZE * rng.randint(1, TAG_RANDOM_PAGE_MAX)]
        for start in starts:
            requests += 1
            try:
                page = parse_search_appids(fetch_json(SEARCH_URL.format(tag=tag, start=start)))
            except Exception as exc:  # noqa: BLE001 - per-request, re-raised if all fail
                failures += 1
                last_error = exc
                logger.warning("tag_appids: search failed | tag=%s start=%s err=%s", tag, start, exc)
                continue
            for aid in page:
                if aid not in seen:
                    seen.add(aid)
                    out.append(aid)
                    if origins is not None:
                        origins[aid] = f"tag:{tag}"
    logger.info(
        "tag_appids: done | tags=%s requests=%d failures=%d appids=%d",
        wanted, requests, failures, len(out),
    )
    if failures == requests and last_error is not None:
        raise last_error
    rng.shuffle(out)
    return out


def parse_wishlist_appids(data: Any) -> list[int]:
    """App ids from GetWishlist, highest priority first (0 = top)."""
    if not isinstance(data, dict):
        return []
    items = (data.get("response") or {}).get("items") or []
    rows = [
        i for i in items
        if isinstance(i, dict) and isinstance(i.get("appid"), int) and i["appid"] > 0
    ]
    rows.sort(key=lambda i: i.get("priority") if isinstance(i.get("priority"), int) else 1 << 30)
    return list(dict.fromkeys(i["appid"] for i in rows))


def _wishlist(fetch_json: FetchJson, steamid: str | None, sent: Iterable[int] | None, caller: str) -> list[int]:
    """The user's wishlist: what the frontend sent, else the public API.

    The frontend reads it from the logged-in store data, which works even for a
    private wishlist; IWishlistService only sees public ones.
    """
    if sent is not None:
        ids = [int(a) for a in dict.fromkeys(sent) if isinstance(a, int) and a > 0]
        logger.info("%s: wishlist from the client | count=%d", caller, len(ids))
        return ids
    if not steamid:
        logger.warning("%s: no Steam ID and no wishlist from the client; wishlist skipped", caller)
        return []
    try:
        ids = parse_wishlist_appids(fetch_json(WISHLIST_URL.format(steamid=steamid)))
    except Exception as exc:  # noqa: BLE001 - callers decide whether empty is fatal
        logger.warning("%s: public wishlist fetch failed | err=%s", caller, exc)
        return []
    if not ids:
        logger.info("%s: public wishlist empty or private", caller)
    return ids


def wishlist_appids(
    fetch_json: FetchJson,
    steamid: str | None,
    wishlist: Iterable[int] | None = None,
    rng: random.Random | None = None,
    origins: dict[int, str] | None = None,
) -> list[int]:
    """Just the user's wishlist, shuffled."""
    rng = rng or random.Random()
    ids = _wishlist(fetch_json, steamid, wishlist, "wishlist_appids")
    rng.shuffle(ids)
    if origins is not None:
        for a in ids:
            origins[a] = "wishlist"
        origins[-1] = f"{len(ids)},0"
    return ids


def foryou_appids(
    fetch_json: FetchJson,
    steamid: str | None,
    backlog: Iterable[int],
    rng: random.Random | None = None,
    origins: dict[int, str] | None = None,
    wishlist: Iterable[int] | None = None,
) -> list[int]:
    """Wishlist + library backlog, interleaved so neither drowns the other.

    ``backlog`` comes from the frontend (owned games with little or no
    playtime). A wishlist failure or a private wishlist degrades to backlog
    only, and says so in the log. ``origins`` (optional) gets
    ``appid -> "wishlist" | "backlog"`` plus ``-1 -> "<wishlist>,<backlog>"``
    counts for the debug overlay.
    """
    rng = rng or random.Random()
    wished = _wishlist(fetch_json, steamid, wishlist, "foryou_appids")

    owned = [int(a) for a in dict.fromkeys(backlog) if isinstance(a, int) and a > 0]
    rng.shuffle(owned)
    wish = list(wished)
    rng.shuffle(wish)

    out: list[int] = []
    seen: set[int] = set()
    for i in range(max(len(wish), len(owned))):
        for pool in (wish, owned):
            if i < len(pool) and pool[i] not in seen:
                seen.add(pool[i])
                out.append(pool[i])
                if origins is not None:
                    origins[pool[i]] = "wishlist" if pool is wish else "backlog"
    logger.info(
        "foryou_appids: done | wishlist=%d backlog=%d appids=%d", len(wish), len(owned), len(out),
    )
    if origins is not None:
        origins[-1] = f"{len(wish)},{len(owned)}"
    return out
