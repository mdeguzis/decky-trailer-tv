"""Build a playlist of Steam store trailers from the public store API.

Network access is injected (a `fetch_json` callable) so the parsing logic is
unit-testable with fixtures and has no hidden I/O.
"""
from __future__ import annotations

import logging
import random
import time
from typing import Any, Callable, Iterable

from .content_policy import (
    DEFAULT_POLICY,
    ContentPolicy,
    blocked_reason_appdetails,
    blocked_reason_item,
)
from .events import game_awards_appids, sale_appids, wishlisted_appids
from .sources import dlc_appids, foryou_appids, tag_appids, wishlist_appids

# Routes through the same handler as the rest of the plugin (see lib.plugin_logging)
# while keeping this module free of a hard decky dependency so it stays unit-testable.
logger = logging.getLogger("decky-trailer-tv.playlist")

FEATURED_URL = "https://store.steampowered.com/api/featuredcategories/?l=english&cc=us"
APPDETAILS_URL = "https://store.steampowered.com/api/appdetails?appids={appid}&l=english&cc=us"

# SteamSpy returns ~100 real games per endpoint, updated daily, no auth required.
# Response shape: {"730": {"appid": 730, "name": "...", ...}, ...}
STEAMSPY_2W_URL = "https://steamspy.com/api.php?request=top100in2weeks"
STEAMSPY_FOREVER_URL = "https://steamspy.com/api.php?request=top100forever"

# Proton Pulse CDN: 6000+ real Steam games with ProtonDB data, updated daily.
# Shape: [[appId, title, tier, protondbCount, pulseCount], ...]
PROTON_PULSE_SEARCH_INDEX_URL = "https://www.proton-pulse.com/search-index.json"
# How many IDs to randomly sample from the full proton-pulse index.
PROTON_PULSE_SAMPLE_SIZE = 100

FetchJson = Callable[[str], Any]

# source -> which mode to use: "featured" or "steamspy"
SOURCE_MODE: dict[str, str] = {
    "latest":   "featured",
    "popular":  "featured",
    "trending": "steamspy_2w",
    "random":   "steamspy_both",
    "tags":     "tags",
    "foryou":   "foryou",
    "wishlist": "wishlist",
    "dlc":      "dlc",
    "wishlisted": "wishlisted",
    "gameawards": "gameawards",
    "sales":    "sales",
}

# featured-mode sources -> which buckets to lead with
SOURCE_BUCKETS: dict[str, list[str]] = {
    "latest":  ["new_releases"],
    "popular": ["top_sellers"],
}

# Every featured bucket, used to pad the candidate pool.
ALL_BUCKETS = ["top_sellers", "new_releases", "specials", "coming_soon"]
DEFAULT_SOURCE = "popular"


def get_candidate_appids(
    fetch_json: FetchJson,
    source: str,
    *,
    tags: Iterable[int] = (),
    steamid: str | None = None,
    backlog: Iterable[int] = (),
    origins: dict[int, str] | None = None,
    wishlist: Iterable[int] | None = None,
    owned_games: Iterable[int] = (),
    owned_apps: Iterable[int] = (),
    dlc_cache: dict[str, dict[str, Any]] | None = None,
    now: float | None = None,
    played: Iterable[int] = (),
    prefer_played: bool = False,
    fetch_text: Callable[[str], str] | None = None,
    sale_state: dict[str, Any] | None = None,
) -> list[int]:
    """Return ordered/shuffled candidate app IDs for the given source.

    - popular/latest: Steam featured page, primary bucket first, rest appended.
    - trending: SteamSpy top-100 by players in the last 2 weeks.
    - random: SteamSpy top-100 (2-week) + top-100 (all-time) combined, shuffled.
      This gives ~200 distinct real games vs the ~56 from the featured page.
    - tags: games matching ANY of the selected Steam tags (store search).
    - foryou: the user's wishlist plus their unplayed library (backlog).
    - wishlist: just the user's wishlist.
    - dlc: DLC you don't own for games you do (lib/sources.py dlc_appids).
    - wishlisted: Steam's most wishlisted upcoming games (lib/events.py).
    - gameawards: every game on the current Game Awards page (lib/events.py).
    - sales: one of the sales the store is featuring, the next each build.
    """
    mode = SOURCE_MODE.get(source, "featured")

    if mode == "wishlisted":
        return wishlisted_appids(fetch_json, origins=origins)

    if mode in ("gameawards", "sales"):
        if fetch_text is None:
            raise ValueError(f"source {source!r} needs fetch_text for the store's HTML pages")
        if mode == "gameawards":
            return game_awards_appids(fetch_text, time.gmtime().tm_year, origins=origins)
        return sale_appids(fetch_text, sale_state if sale_state is not None else {}, origins=origins)

    if mode == "dlc":
        return dlc_appids(
            fetch_json, owned_games, owned_apps, dlc_cache if dlc_cache is not None else {},
            time.time() if now is None else now, origins=origins,
            played=played, prefer_played=prefer_played,
        )

    if mode == "tags":
        return tag_appids(fetch_json, tags, origins=origins)

    if mode == "foryou":
        return foryou_appids(fetch_json, steamid, backlog, origins=origins, wishlist=wishlist)

    if mode == "wishlist":
        return wishlist_appids(fetch_json, steamid, wishlist, origins=origins)

    if mode == "steamspy_2w":
        appids = _steamspy_appids(fetch_json, STEAMSPY_2W_URL)
        random.shuffle(appids)
        return appids

    if mode == "steamspy_both":
        appids_2w = _steamspy_appids(fetch_json, STEAMSPY_2W_URL)
        appids_forever = _steamspy_appids(fetch_json, STEAMSPY_FOREVER_URL)
        seen: set[int] = set(appids_2w)
        combined = list(appids_2w)
        for aid in appids_forever:
            if aid not in seen:
                combined.append(aid)
        # Supplement with a random sample from the Proton Pulse CDN (~6k games).
        # If SteamSpy completely failed (both endpoints empty), use the CDN as the
        # sole source so random still works without SteamSpy.
        pp_ids = _proton_pulse_appids(fetch_json)
        if combined:
            extras = [aid for aid in pp_ids if aid not in seen]
            combined.extend(extras)
        else:
            combined = pp_ids
        random.shuffle(combined)
        return combined

    # featured mode
    featured = fetch_json(FEATURED_URL)
    primary = SOURCE_BUCKETS.get(source, SOURCE_BUCKETS[DEFAULT_SOURCE])
    ordered = primary + [b for b in ALL_BUCKETS if b not in primary]
    appids = parse_featured_appids(featured, ordered)
    # Shuffle so playback never starts with the same trailer every time.
    random.shuffle(appids)
    return appids


def _proton_pulse_appids(fetch_json: FetchJson, sample_size: int = PROTON_PULSE_SAMPLE_SIZE) -> list[int]:
    """Fetch the Proton Pulse search index and return a random sample of app IDs.

    The index has ~6000 real Steam games with ProtonDB data -- far larger than
    the SteamSpy top-100 lists. We sample rather than using all of them to keep
    the candidate count manageable for the per-game appdetails fetch loop.
    """
    try:
        data = fetch_json(PROTON_PULSE_SEARCH_INDEX_URL)
    except Exception:  # noqa: BLE001
        return []
    if not isinstance(data, list):
        return []
    appids: list[int] = []
    for entry in data:
        if isinstance(entry, (list, tuple)) and entry:
            try:
                appids.append(int(entry[0]))
            except (ValueError, TypeError):
                continue
    if len(appids) <= sample_size:
        return appids
    return random.sample(appids, sample_size)


def _steamspy_appids(fetch_json: FetchJson, url: str) -> list[int]:
    """Fetch a SteamSpy endpoint and return its app IDs as a list."""
    data = fetch_json(url)
    if not isinstance(data, dict):
        return []
    appids: list[int] = []
    for key, entry in data.items():
        if isinstance(entry, dict):
            aid = entry.get("appid")
        else:
            try:
                aid = int(key)
            except (ValueError, TypeError):
                continue
        if isinstance(aid, int) and aid > 0:
            appids.append(aid)
    return appids


def fetch_clip(
    fetch_json: FetchJson, appid: int, policy: ContentPolicy = DEFAULT_POLICY,
) -> dict[str, Any] | None:
    """Fetch and parse trailer details for a single app; returns clip or None."""
    details = fetch_json(APPDETAILS_URL.format(appid=appid))
    return parse_trailer(details, appid, policy)


def buckets_for_source(source: str) -> list[str]:
    """Map a featured-mode source to its primary featured buckets."""
    return SOURCE_BUCKETS.get(source, SOURCE_BUCKETS[DEFAULT_SOURCE])


def parse_featured_appids(data: dict[str, Any], categories: list[str]) -> list[int]:
    """Collect unique app IDs from the chosen featured buckets, order preserved."""
    appids: list[int] = []
    seen: set[int] = set()
    for category in categories:
        bucket = data.get(category)
        if not isinstance(bucket, dict):
            continue
        for item in bucket.get("items", []):
            appid = item.get("id")
            if isinstance(appid, int) and appid not in seen:
                seen.add(appid)
                appids.append(appid)
    return appids


def is_adult_content(data: dict[str, Any], policy: ContentPolicy = DEFAULT_POLICY) -> bool:
    """True if an appdetails app may not play under `policy` (see content_policy)."""
    return blocked_reason_appdetails(data, policy) is not None


def parse_trailer(
    appdetails: dict[str, Any], appid: int, policy: ContentPolicy = DEFAULT_POLICY,
) -> dict[str, Any] | None:
    """Extract a single playable trailer for `appid`, or None if unavailable.

    Returns {appid, name, hls_url, thumbnail}. Prefers the movie flagged
    `highlight`; falls back to the first movie. Requires an `hls_h264` URL
    because CEF can only play HLS (not the dead progressive formats) via hls.js.
    """
    entry = appdetails.get(str(appid))
    if not isinstance(entry, dict) or not entry.get("success"):
        return None
    data = entry.get("data") or {}
    # Only real games -- skip hardware (e.g. "Steam Deck"), DLC, soundtracks, etc.
    if data.get("type") != "game":
        return None
    # Content controls (Settings): adult content is blocked by default.
    reason = blocked_reason_appdetails(data, policy)
    if reason:
        logger.info("parse_trailer: blocked | appid=%s name=%s reason=%s", appid, data.get("name"), reason)
        return None
    movies = data.get("movies") or []
    if not movies:
        return None
    # appdetails has no per-trailer all_ages flag, so family-friendly keeps the
    # game-level checks above and takes the highlight trailer.
    chosen = next((m for m in movies if m.get("highlight")), movies[0])
    hls_url = chosen.get("hls_h264")
    if not hls_url:
        return None
    return {
        "appid": appid,
        "name": data.get("name") or f"App {appid}",
        "hls_url": hls_url,
        "thumbnail": chosen.get("thumbnail") or data.get("header_image"),
    }


# --- Batched trailer fetch (IStoreBrowseService/GetItems) -------------------
#
# One keyless call covers up to 200 apps, vs one appdetails call per app (and
# appdetails is widely reported to rate-limit around 200 requests / 5 min).
# Verified 2026-11-29: the hls_h264 cdn_path below + TRAILER_CDN is the exact
# URL appdetails returns as movies[].hls_h264, and screenshot_medium +
# THUMB_CDN is its movies[].thumbnail, so the player sees the same clip shape.

GETITEMS_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json={payload}"
TRAILER_CDN = "https://video.akamai.steamstatic.com/store_trailers/"
THUMB_CDN = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/"
GETITEMS_BATCH = 100
_GETITEMS_GAME_TYPE = 0
# DLC plays too, so an expansion for a game you own still shows up with
# "Skip games I already own" on (2026-12-06). Verified on GetItems: Cyberpunk 2077:
# Phantom Liberty is type 4 with related_items.parent_appid 1091500.
_GETITEMS_DLC_TYPE = 4
_PLAYABLE_TYPES = (_GETITEMS_GAME_TYPE, _GETITEMS_DLC_TYPE)


def getitems_url(appids: Iterable[int]) -> str:
    """GetItems request for these apps with trailers + name/type."""
    import json  # pylint: disable=import-outside-toplevel
    from urllib.parse import quote  # pylint: disable=import-outside-toplevel

    payload = {
        "ids": [{"appid": int(a)} for a in appids],
        "context": {"language": "english", "country_code": "US"},
        "data_request": {
            "include_trailers": True,
            "include_basic_info": True,
            "include_ratings": True,
            # tagids, for the adult-tag content control
            "include_tag_count": 20,
            # Steam's overall user review summary (Settings > Player > Show review rating)
            "include_reviews": True,
            # windows / mac / steamos_linux flags (Settings > Player > Show platforms)
            "include_platforms": True,
        },
    }
    return GETITEMS_URL.format(payload=quote(json.dumps(payload, separators=(",", ":"))))


def parse_getitems_clip(item: dict[str, Any], policy: ContentPolicy = DEFAULT_POLICY) -> dict[str, Any] | None:
    """One GetItems store_item to a clip {appid, name, hls_url, thumbnail}, or None.

    Same rules as parse_trailer: games and DLC only, never adult content, HLS only.
    A DLC clip carries "dlc": True and its base game's "parent_appid".
    Prefers a trailer Steam marks all_ages, then the first with an HLS stream.
    """
    appid = item.get("appid")
    if not isinstance(appid, int) or item.get("type") not in _PLAYABLE_TYPES:
        return None
    reason = blocked_reason_item(item, policy)
    if reason:
        logger.info("parse_getitems_clip: blocked | appid=%s name=%s reason=%s", appid, item.get("name"), reason)
        return None
    trailers = (item.get("trailers") or {}).get("highlights") or []
    playable = []
    for trailer in trailers:
        if not isinstance(trailer, dict):
            continue
        hls = next(
            (a.get("cdn_path") for a in trailer.get("adaptive_trailers") or []
             if isinstance(a, dict) and a.get("encoding") == "hls_h264" and a.get("cdn_path")),
            None,
        )
        if hls:
            playable.append((trailer, hls))
    if policy.all_ages_trailers_only:
        playable = [(t, h) for t, h in playable if t.get("all_ages")]
    if not playable:
        return None
    trailer, hls = next(((t, h) for t, h in playable if t.get("all_ages")), playable[0])
    thumb = trailer.get("screenshot_medium") or trailer.get("screenshot_full")
    clip: dict[str, Any] = {
        "appid": appid,
        "name": item.get("name") or f"App {appid}",
        "hls_url": TRAILER_CDN + hls,
        "thumbnail": THUMB_CDN + thumb if thumb else None,
    }
    review = parse_review_summary(item)
    if review:
        clip["review"] = review
    platforms = parse_platforms(item)
    if platforms:
        clip["platforms"] = platforms
    if item.get("type") == _GETITEMS_DLC_TYPE:
        clip["dlc"] = True
        parent = (item.get("related_items") or {}).get("parent_appid")
        if isinstance(parent, int) and not isinstance(parent, bool) and parent > 0:
            clip["parent_appid"] = parent
    return clip


# Store order, the way the store page lists them.
PLATFORM_FIELDS = (("windows", "windows"), ("mac", "mac"), ("steamos_linux", "linux"))


def parse_platforms(item: dict[str, Any]) -> list[str]:
    """The OSes a GetItems item runs on natively: any of "windows", "mac", "linux".

    Verified 2026-12-05: platforms is {windows, mac, steamos_linux, ...} with
    a field missing (not false) when unsupported. Empty when Steam sent none.
    """
    platforms = item.get("platforms")
    if not isinstance(platforms, dict):
        return []
    return [name for field, name in PLATFORM_FIELDS if platforms.get(field) is True]


def parse_review_summary(item: dict[str, Any]) -> dict[str, Any] | None:
    """Steam's overall rating ("Very Positive", 92%, 1234 reviews) from a GetItems item.

    Uses summary_filtered, the all-languages score the store page leads with.
    None when Steam sent no summary or the game has no reviews yet.
    """
    summary = (item.get("reviews") or {}).get("summary_filtered")
    if not isinstance(summary, dict):
        return None
    label = summary.get("review_score_label")
    count = summary.get("review_count")
    if not isinstance(label, str) or not label or not isinstance(count, int) or count <= 0:
        return None
    percent = summary.get("percent_positive")
    return {
        "label": label,
        "percent": percent if isinstance(percent, int) else None,
        "count": count,
    }


def fetch_clips_batch(
    fetch_json: FetchJson, appids: list[int], policy: ContentPolicy = DEFAULT_POLICY,
) -> list[dict[str, Any]]:
    """Clips for a batch of apps in one GetItems call, in the order asked.

    A failed GetItems call falls back to one appdetails call per app (logged),
    so a GetItems outage slows the build instead of emptying it. Per-app
    appdetails failures are skipped, the same as the old loop.
    """
    if not appids:
        return []
    try:
        data = fetch_json(getitems_url(appids))
        items = (data.get("response") or {}).get("store_items") if isinstance(data, dict) else None
        if not isinstance(items, list):
            raise ValueError(f"GetItems: no store_items in response ({type(data).__name__})")
    except Exception as exc:  # noqa: BLE001 - degrade to the per-app path, loudly
        logger.warning(
            "fetch_clips_batch: GetItems failed, falling back to appdetails | batch=%d err=%s",
            len(appids), exc,
        )
        clips = []
        for appid in appids:
            try:
                clip = fetch_clip(fetch_json, appid, policy)
            except Exception as inner:  # noqa: BLE001
                logger.debug("fetch_clips_batch: appdetails failed | appid=%d err=%s", appid, inner)
                continue
            if clip:
                clips.append(clip)
        return clips

    by_id = {i.get("appid"): i for i in items if isinstance(i, dict)}
    clips = [c for c in (parse_getitems_clip(by_id[a], policy) for a in appids if a in by_id) if c]
    logger.info(
        "fetch_clips_batch: GetItems | asked=%d returned=%d clips=%d",
        len(appids), len(by_id), len(clips),
    )
    return clips
