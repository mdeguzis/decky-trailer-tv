"""Steam store event and sale pages as trailer sources, plus Most wishlisted.

Verified against the live store 2026-12-11:
- The store home page links the sale pages it is featuring as
  ``https://store.steampowered.com/sale/<slug>`` (that day:
  thegameawards2026, AssassinsCreedFranchiseSale2026, BioShockFranchiseSale).
- A sale page (``/sale/<slug>``) carries its content in a
  ``data-partnereventstore="[...]"`` attribute: HTML-escaped JSON, a list of
  events whose ``jsondata`` (a JSON string) has ``sale_sections``, each with
  ``capsules`` like ``{"type": "game", "id": <appid>}``. The Game Awards 2026
  page had 206 games across about 15 sections. ``/sale/thegameawards`` without
  the year just redirects to the store home page.
- Most wishlisted is the store search's ``filter=popularwishlist`` (Deadlock,
  Light No Fire, Fable, ...), the same JSON search the Tags source uses.

Network access is injected (``fetch_text`` for pages, ``fetch_json`` for the
search) so everything here is unit-testable with fixtures.
"""
from __future__ import annotations

import html
import json
import logging
import random
import re
from typing import Any, Callable, Iterable

from .sources import parse_search_appids

logger = logging.getLogger("decky-trailer-tv.events")

FetchText = Callable[[str], str]
FetchJson = Callable[[str], Any]

STORE_HOME_URL = "https://store.steampowered.com/?cc=us&l=english"
SALE_URL = "https://store.steampowered.com/sale/{slug}?cc=us&l=english"
WISHLISTED_URL = (
    "https://store.steampowered.com/search/results/?json=1&filter=popularwishlist"
    "&start={start}&count=50&category1=998&cc=us&l=english"
)
# The first page plus one random deeper page, so builds don't always open
# with the same few games (same idea as the Tags source).
WISHLISTED_PAGE_SIZE = 50
WISHLISTED_RANDOM_PAGE_MAX = 6
# How many featured sales a "Steam sales" build tries before giving up.
SALE_PAGES_TO_TRY = 5

_SALE_LINK = re.compile(r"https://store\.steampowered\.com/sale/([A-Za-z0-9_\-]+)")
_EVENT_ATTR = re.compile(r'data-partnereventstore="([^"]*)"')
_TGA_SLUG = re.compile(r"^thegameawards(\d{4})$", re.IGNORECASE)


def parse_sale_slugs(home_html: str) -> list[str]:
    """Sale page slugs linked from the store home page, in page order, no repeats."""
    return list(dict.fromkeys(_SALE_LINK.findall(html.unescape(home_html or ""))))


def parse_event_appids(page_html: str) -> list[int]:
    """Game app ids from a sale page's event data, in page order, no repeats.

    Raises ValueError when the page has no event data at all (a redirect to
    the home page, or Steam changed the format), so a caller can tell that
    apart from an event that lists no games.
    """
    match = _EVENT_ATTR.search(page_html or "")
    if not match:
        raise ValueError("no data-partnereventstore on the page")
    events = json.loads(html.unescape(match.group(1)))
    out: list[int] = []
    seen: set[int] = set()
    for event in events if isinstance(events, list) else []:
        data = event.get("jsondata") if isinstance(event, dict) else None
        if isinstance(data, str):
            try:
                data = json.loads(data)
            except json.JSONDecodeError:
                continue
        for section in (data or {}).get("sale_sections") or [] if isinstance(data, dict) else []:
            for capsule in section.get("capsules") or [] if isinstance(section, dict) else []:
                if not isinstance(capsule, dict) or capsule.get("type") != "game":
                    continue
                appid = capsule.get("id")
                if isinstance(appid, int) and not isinstance(appid, bool) and appid > 0 and appid not in seen:
                    seen.add(appid)
                    out.append(appid)
    return out


def game_awards_slugs(home_slugs: Iterable[str], year: int) -> list[str]:
    """Pages to try for The Game Awards: the newest one the store links, then this year's and last year's."""
    linked = sorted(
        (s for s in home_slugs if _TGA_SLUG.match(s)),
        key=lambda s: int(_TGA_SLUG.match(s).group(1)),  # type: ignore[union-attr]
        reverse=True,
    )
    return list(dict.fromkeys([*linked, f"thegameawards{year}", f"thegameawards{year - 1}"]))


def _event_page_appids(fetch_text: FetchText, slug: str) -> list[int]:
    return parse_event_appids(fetch_text(SALE_URL.format(slug=slug)))


def _home_slugs(fetch_text: FetchText, caller: str) -> list[str]:
    try:
        return parse_sale_slugs(fetch_text(STORE_HOME_URL))
    except Exception as exc:  # noqa: BLE001 - the year fallback still works without it
        logger.warning("%s: store home page failed, using fallbacks | err=%s", caller, exc)
        return []


def game_awards_appids(
    fetch_text: FetchText,
    year: int,
    rng: random.Random | None = None,
    origins: dict[int, str] | None = None,
) -> list[int]:
    """Every game on the current Game Awards page, shuffled.

    Raises RuntimeError when no Game Awards page could be read, so an outage
    or a format change is an error in the log rather than an empty playlist.
    """
    rng = rng or random.Random()
    errors: list[str] = []
    for slug in game_awards_slugs(_home_slugs(fetch_text, "game_awards_appids"), year):
        try:
            ids = _event_page_appids(fetch_text, slug)
        except Exception as exc:  # noqa: BLE001 - try the next candidate page
            errors.append(f"{slug}: {exc}")
            continue
        if not ids:
            errors.append(f"{slug}: no games")
            continue
        rng.shuffle(ids)
        if origins is not None:
            for a in ids:
                origins[a] = f"event:{slug}"
        logger.info("game_awards_appids: done | page=%s games=%d", slug, len(ids))
        return ids
    raise RuntimeError("no Game Awards page could be read: " + "; ".join(errors))


def sale_appids(
    fetch_text: FetchText,
    state: dict[str, Any],
    rng: random.Random | None = None,
    origins: dict[int, str] | None = None,
) -> list[int]:
    """Games from one of the sales the store is featuring, the next one each build.

    ``state`` keeps ``{"last": <slug>}`` between builds (the caller saves it).
    Tries up to SALE_PAGES_TO_TRY pages from the one after the last used;
    raises RuntimeError when none of them could be read.
    """
    rng = rng or random.Random()
    slugs = _home_slugs(fetch_text, "sale_appids")
    if not slugs:
        raise RuntimeError("the store home page links no sales")
    last = state.get("last")
    start = (slugs.index(last) + 1) % len(slugs) if last in slugs else 0
    order = slugs[start:] + slugs[:start]
    errors: list[str] = []
    for slug in order[:SALE_PAGES_TO_TRY]:
        try:
            ids = _event_page_appids(fetch_text, slug)
        except Exception as exc:  # noqa: BLE001 - try the next sale
            errors.append(f"{slug}: {exc}")
            continue
        if not ids:
            errors.append(f"{slug}: no games")
            continue
        state["last"] = slug
        rng.shuffle(ids)
        if origins is not None:
            for a in ids:
                origins[a] = f"sale:{slug}"
        logger.info("sale_appids: done | sale=%s games=%d featured=%d", slug, len(ids), len(slugs))
        return ids
    raise RuntimeError("no featured sale could be read: " + "; ".join(errors))


def wishlisted_appids(
    fetch_json: FetchJson,
    rng: random.Random | None = None,
    origins: dict[int, str] | None = None,
) -> list[int]:
    """Steam's most wishlisted upcoming games: the first page plus one random deeper page, shuffled.

    Raises when the first page can't be read; a failed deeper page is logged
    and skipped.
    """
    rng = rng or random.Random()
    ids = parse_search_appids(fetch_json(WISHLISTED_URL.format(start=0)))
    deeper = rng.randint(1, WISHLISTED_RANDOM_PAGE_MAX) * WISHLISTED_PAGE_SIZE
    try:
        more = parse_search_appids(fetch_json(WISHLISTED_URL.format(start=deeper)))
    except Exception as exc:  # noqa: BLE001 - the first page is enough on its own
        logger.info("wishlisted_appids: deeper page failed | start=%d err=%s", deeper, exc)
        more = []
    out = list(dict.fromkeys([*ids, *more]))
    rng.shuffle(out)
    if origins is not None:
        for a in out:
            origins[a] = "wishlisted"
    logger.info("wishlisted_appids: done | first=%d deeper=%d start=%d total=%d", len(ids), len(more), deeper, len(out))
    return out
