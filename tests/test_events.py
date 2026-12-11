import html
import json
import random

import pytest

from lib.events import (
    SALE_PAGES_TO_TRY,
    STORE_HOME_URL,
    game_awards_appids,
    game_awards_slugs,
    parse_event_appids,
    parse_sale_slugs,
    sale_appids,
    wishlisted_appids,
)


def _page(sections, extra_events=()):
    """A sale page the way the store embeds it: escaped JSON in data-partnereventstore."""
    events = [{"gid": "1", "jsondata": json.dumps({"sale_sections": sections})}, *extra_events]
    return f'<div data-partnereventstore="{html.escape(json.dumps(events))}"></div>'


def _games(*ids):
    return {"capsules": [{"type": "game", "id": i} for i in ids]}


HOME = (
    '<a href="https://store.steampowered.com/sale/thegameawards2026">TGA</a>'
    '<a href="https://store.steampowered.com/sale/BioShockFranchiseSale">B</a>'
    '<a href="https://store.steampowered.com/sale/AssassinsCreedFranchiseSale2026">A</a>'
    '<a href="https://store.steampowered.com/sale/BioShockFranchiseSale">again</a>'
)


def _fetcher(pages):
    def fetch(url):
        if url == STORE_HOME_URL:
            return pages["home"]
        slug = url.split("/sale/")[1].split("?")[0]
        page = pages.get(slug)
        if isinstance(page, Exception):
            raise page
        if page is None:
            raise RuntimeError(f"HTTP 404 {slug}")
        return page
    return fetch


def test_parse_sale_slugs():
    assert parse_sale_slugs(HOME) == ["thegameawards2026", "BioShockFranchiseSale", "AssassinsCreedFranchiseSale2026"]
    assert parse_sale_slugs("") == []


def test_parse_event_appids_reads_game_capsules_only():
    page = _page([
        _games(10, 20),
        {"capsules": [{"type": "bundle", "id": 99}, {"type": "game", "id": 20}, {"type": "game", "id": True}]},
        {"smart_section_type": "trendingwishlisted"},
        "junk",
    ], extra_events=[{"jsondata": "{bad json"}, "junk", {"jsondata": {"sale_sections": [_games(30)]}}])
    assert parse_event_appids(page) == [10, 20, 30]


def test_parse_event_appids_raises_without_event_data():
    with pytest.raises(ValueError):
        parse_event_appids("<title>Welcome to Steam</title>")


def test_parse_event_appids_tolerates_odd_shapes():
    assert parse_event_appids(f'<div data-partnereventstore="{html.escape(json.dumps({"x": 1}))}">') == []


def test_game_awards_slugs_prefer_the_newest_linked_page():
    assert game_awards_slugs(["thegameawards2025", "x", "thegameawards2026"], 2026) == [
        "thegameawards2026", "thegameawards2025",
    ]
    assert game_awards_slugs([], 2027) == ["thegameawards2027", "thegameawards2026"]


def test_game_awards_appids_uses_the_linked_page():
    fetch = _fetcher({"home": HOME, "thegameawards2026": _page([_games(1, 2, 3)])})
    origins = {}
    ids = game_awards_appids(fetch, 2026, rng=random.Random(1), origins=origins)
    assert sorted(ids) == [1, 2, 3]
    assert origins[1] == "event:thegameawards2026"


def test_game_awards_falls_back_when_home_fails_or_a_page_is_empty():
    fetch = _fetcher({"home": RuntimeError("home down"), "thegameawards2027": _page([]),
                      "thegameawards2026": _page([_games(7)])})
    assert game_awards_appids(fetch, 2027) == [7]


def test_game_awards_raises_when_nothing_reads():
    fetch = _fetcher({"home": "", "thegameawards2026": "<title>Welcome to Steam</title>"})
    with pytest.raises(RuntimeError, match="no Game Awards page"):
        game_awards_appids(fetch, 2026)


def test_sale_appids_cycles_through_featured_sales():
    pages = {
        "home": HOME,
        "thegameawards2026": _page([_games(1)]),
        "BioShockFranchiseSale": _page([_games(2)]),
        "AssassinsCreedFranchiseSale2026": _page([_games(3)]),
    }
    fetch = _fetcher(pages)
    state: dict = {}
    origins: dict = {}
    assert sale_appids(fetch, state, origins=origins) == [1]
    assert sale_appids(fetch, state) == [2]
    assert sale_appids(fetch, state) == [3]
    assert sale_appids(fetch, state) == [1]  # wraps around
    assert origins[1] == "sale:thegameawards2026"


def test_sale_appids_skips_sales_that_fail_and_starts_over_for_unknown_state():
    fetch = _fetcher({"home": HOME, "thegameawards2026": RuntimeError("500"),
                      "BioShockFranchiseSale": _page([]), "AssassinsCreedFranchiseSale2026": _page([_games(3)])})
    state = {"last": "gone-sale"}
    assert sale_appids(fetch, state) == [3]
    assert state["last"] == "AssassinsCreedFranchiseSale2026"


def test_sale_appids_raises_when_nothing_reads():
    with pytest.raises(RuntimeError, match="links no sales"):
        sale_appids(_fetcher({"home": "<p>no sales</p>"}), {})
    home = "".join(f'<a href="https://store.steampowered.com/sale/s{i}">' for i in range(SALE_PAGES_TO_TRY + 2))
    with pytest.raises(RuntimeError, match="no featured sale"):
        sale_appids(_fetcher({"home": home}), {})


def _search(*ids):
    return {"items": [{"logo": f"https://cdn/steam/apps/{i}/capsule.jpg"} for i in ids]}


def test_wishlisted_reads_the_first_and_one_deeper_page():
    calls = []

    def fetch(url):
        calls.append(url)
        return _search(1, 2) if "start=0&" in url else _search(2, 3)

    origins: dict = {}
    ids = wishlisted_appids(fetch, rng=random.Random(4), origins=origins)
    assert sorted(ids) == [1, 2, 3] and len(calls) == 2
    assert "filter=popularwishlist" in calls[0] and origins[3] == "wishlisted"


def test_wishlisted_survives_a_failed_deeper_page_but_not_the_first():
    def fetch(url):
        if "start=0&" in url:
            return _search(5)
        raise RuntimeError("429")
    assert wishlisted_appids(fetch) == [5]

    def down(url):
        raise RuntimeError("store down")
    with pytest.raises(RuntimeError):
        wishlisted_appids(down)
