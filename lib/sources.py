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


# The DLC source: DLC you don't own yet for games you do. The frontend
# sends the owned games (Steam's library) and every owned app, DLC included
# (the store's rgOwnedApps). A game's DLC list comes from the store's
# appdetails ("dlc", verified 2026-12-06: Isaac: Rebirth 250900 lists five,
# Afterbirth 401920 among them); GetItems has no such list and
# IStoreBrowseService/GetDLCForApps needs a signed-in token. appdetails is
# rate limited, so lists are cached per game for DLC_CACHE_TTL_SECONDS and a
# build looks up at most DLC_LOOKUPS_PER_BUILD games it hasn't cached.
APPDETAILS_DLC_URL = "https://store.steampowered.com/api/appdetails?appids={appid}&filters=basic&cc=us&l=english"
DLC_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60
DLC_LOOKUPS_PER_BUILD = 40


def parse_dlc_list(data: Any, appid: int) -> list[int]:
    """DLC app ids from an appdetails reply; [] for a game with no DLC."""
    entry = data.get(str(appid)) if isinstance(data, dict) else None
    if not isinstance(entry, dict) or not entry.get("success"):
        raise ValueError(f"appdetails gave nothing for {appid}")
    dlc = (entry.get("data") or {}).get("dlc") or []
    return [d for d in dlc if isinstance(d, int) and not isinstance(d, bool) and d > 0]


def dlc_appids(
    fetch_json: FetchJson,
    owned_games: Iterable[int],
    owned_apps: Iterable[int],
    cache: dict[str, dict[str, Any]],
    now: float,
    rng: random.Random | None = None,
    origins: dict[int, str] | None = None,
    max_lookups: int = DLC_LOOKUPS_PER_BUILD,
    played: Iterable[int] = (),
    prefer_played: bool = False,
) -> list[int]:
    """DLC you don't own for games you do, shuffled.

    With ``prefer_played`` the games in ``played`` (most played first, as
    given) are looked up first and their DLC plays first, each group
    shuffled; otherwise everything is shuffled together.

    ``cache`` maps str(game appid) -> {"at", "dlc"} and is updated in place
    (the caller saves it). A failed lookup is logged and skipped, and the
    build logs how many failed, so a store outage shows up as a short
    playlist plus a warning rather than silently.
    """
    rng = rng or random.Random()
    games = [int(g) for g in dict.fromkeys(owned_games) if isinstance(g, int) and g > 0]
    have = {int(a) for a in owned_apps if isinstance(a, int)}
    played_order = [int(g) for g in dict.fromkeys(played) if isinstance(g, int) and g > 0] if prefer_played else []
    played_set = set(played_order)
    rest = [g for g in games if g not in played_set]
    rng.shuffle(rest)
    games = [g for g in played_order if g in set(games)] + rest
    out: list[int] = []
    first: list[int] = []
    seen: set[int] = set()
    lookups = failed = cached = 0
    for game in games:
        entry = cache.get(str(game))
        if isinstance(entry, dict) and now - float(entry.get("at", 0)) < DLC_CACHE_TTL_SECONDS:
            dlc = [d for d in entry.get("dlc") or [] if isinstance(d, int)]
            cached += 1
        elif lookups < max_lookups:
            lookups += 1
            try:
                dlc = parse_dlc_list(fetch_json(APPDETAILS_DLC_URL.format(appid=game)), game)
            except Exception as exc:  # noqa: BLE001 - one game's failure must not end the build
                failed += 1
                logger.info("dlc_appids: lookup failed | game=%d err=%s", game, exc)
                continue
            cache[str(game)] = {"at": now, "dlc": dlc}
        else:
            continue
        for d in dlc:
            if d not in have and d not in seen:
                seen.add(d)
                (first if game in played_set else out).append(d)
                if origins is not None:
                    origins[d] = f"dlc:{game}"
    rng.shuffle(first)
    rng.shuffle(out)
    out = first + out
    log = logger.warning if failed and failed == lookups and not cached else logger.info
    log(
        "dlc_appids: done | games=%d cached=%d looked_up=%d failed=%d dlc_not_owned=%d played_first=%s from_played=%d",
        len(games), cached, lookups, failed, len(out), prefer_played, len(first),
    )
    return out
