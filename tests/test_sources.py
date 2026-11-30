import random

import pytest

from lib.playlist import get_candidate_appids
from lib.settings import clean_tags
from lib.sources import (
    SEARCH_URL,
    WISHLIST_URL,
    foryou_appids,
    parse_popular_tags,
    parse_search_appids,
    parse_wishlist_appids,
    tag_appids,
)
from lib.steam_config import parse_most_recent_steamid


def _logo(aid):
    return f"https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{aid}/abc/capsule_sm_120.jpg?t=1"


def _page(*aids):
    return {"desc": "", "items": [{"name": f"G{a}", "logo": _logo(a)} for a in aids]}


# --- store search -----------------------------------------------------------

def test_parse_search_appids_reads_ids_from_logo_urls():
    data = _page(381210, 2406770, 381210)
    data["items"].append({"name": "no logo"})
    data["items"].append("junk")
    assert parse_search_appids(data) == [381210, 2406770]


@pytest.mark.parametrize("bad", [None, [], "x", {"items": None}])
def test_parse_search_appids_tolerates_bad_shapes(bad):
    assert parse_search_appids(bad) == []


def test_tag_appids_unions_tags_and_queries_two_pages_each():
    calls = []
    pages = {1667: _page(1, 2), 492: _page(2, 3)}

    def fetch(url):
        calls.append(url)
        tag = int(url.split("tags=")[1].split("&")[0])
        start = int(url.split("start=")[1].split("&")[0])
        return pages[tag] if start == 0 else _page(tag * 10)

    out = tag_appids(fetch, [1667, 492, 1667], rng=random.Random(1))
    assert sorted(out) == [1, 2, 3, 4920, 16670]
    assert len(calls) == 4  # duplicate tag dropped, 2 pages per tag
    assert all("category1=998" in c for c in calls)  # games only


def test_tag_appids_skips_one_failed_tag():
    def fetch(url):
        if "tags=1667" in url:
            raise RuntimeError("HTTP 500")
        return _page(7)

    assert tag_appids(fetch, [1667, 492], rng=random.Random(0)) == [7]


def test_tag_appids_raises_when_every_request_fails():
    def fetch(url):
        raise RuntimeError("HTTP 503")

    with pytest.raises(RuntimeError, match="503"):
        tag_appids(fetch, [1667], rng=random.Random(0))


def test_tag_appids_with_no_tags_returns_empty_without_fetching():
    def fetch(url):
        raise AssertionError("should not fetch")

    assert tag_appids(fetch, []) == []


def test_tag_appids_caps_the_tag_count():
    calls = []
    tag_appids(lambda u: calls.append(u) or _page(), list(range(1, 30)), rng=random.Random(0))
    assert len({c.split("tags=")[1].split("&")[0] for c in calls}) == 10


def test_parse_popular_tags_keeps_order_and_drops_junk():
    data = [{"tagid": 492, "name": "Indie"}, {"tagid": "x", "name": "Bad"}, {"tagid": 19, "name": ""}, 5,
            {"tagid": 19, "name": "Action"}]
    assert parse_popular_tags(data) == [{"tagid": 492, "name": "Indie"}, {"tagid": 19, "name": "Action"}]
    assert parse_popular_tags({"not": "a list"}) == []


# --- for you ---------------------------------------------------------------

def test_parse_wishlist_appids_orders_by_priority():
    data = {"response": {"items": [
        {"appid": 30, "priority": 2}, {"appid": 10, "priority": 0}, {"appid": 20},
        {"appid": -1, "priority": 1}, "junk",
    ]}}
    assert parse_wishlist_appids(data) == [10, 30, 20]


@pytest.mark.parametrize("bad", [{"response": {}}, {}, None, []])
def test_parse_wishlist_appids_private_or_empty(bad):
    assert parse_wishlist_appids(bad) == []


def test_foryou_interleaves_wishlist_and_backlog_without_duplicates():
    urls = []

    def fetch(url):
        urls.append(url)
        return {"response": {"items": [{"appid": 1}, {"appid": 2}, {"appid": 9}]}}

    out = foryou_appids(fetch, "76561197960287930", [9, 7, 8, 7], rng=random.Random(3))
    assert sorted(out) == [1, 2, 7, 8, 9]
    assert urls == [WISHLIST_URL.format(steamid="76561197960287930")]


def test_foryou_falls_back_to_backlog_when_wishlist_fails():
    def fetch(url):
        raise RuntimeError("HTTP 500")

    assert sorted(foryou_appids(fetch, "765", [5, 6], rng=random.Random(0))) == [5, 6]


def test_foryou_without_steamid_never_fetches():
    def fetch(url):
        raise AssertionError("should not fetch")

    assert foryou_appids(fetch, None, [4], rng=random.Random(0)) == [4]


def test_get_candidate_appids_routes_the_new_sources():
    assert get_candidate_appids(lambda u: _page(11), "tags", tags=[1667])
    out = get_candidate_appids(lambda u: {"response": {}}, "foryou", steamid="765", backlog=[3])
    assert out == [3]


# --- settings + steam id ---------------------------------------------------

def test_clean_tags():
    assert clean_tags([1667, "492", 1667, -1, 0, "x", True, None]) == [1667, 492]
    assert clean_tags("1667") == []
    assert len(clean_tags(list(range(1, 50)))) == 10


LOGINUSERS = '''"users"
{
	"76561198000000001"
	{
		"AccountName"		"old"
		"MostRecent"		"0"
	}
	"76561198000000002"
	{
		"AccountName"		"current"
		"MostRecent"		"1"
	}
}'''


def test_parse_most_recent_steamid():
    assert parse_most_recent_steamid(LOGINUSERS) == "76561198000000002"


def test_parse_most_recent_steamid_single_or_ambiguous():
    single = LOGINUSERS.split('\t"76561198000000002"')[0] + "}"
    assert parse_most_recent_steamid(single) == "76561198000000001"
    assert parse_most_recent_steamid(LOGINUSERS.replace('"MostRecent"\t\t"1"', '"MostRecent"\t\t"0"')) is None
    assert parse_most_recent_steamid("") is None


def test_search_url_is_games_only_and_pages_by_50():
    url = SEARCH_URL.format(tag=1667, start=100)
    assert "tags=1667" in url and "start=100" in url and "count=50" in url and "category1=998" in url


def test_source_key_includes_sorted_tags_only_for_the_tags_source():
    import main  # decky is stubbed in conftest

    assert main.source_key({"source": "tags", "tags": [492, 1667]}) == "tags-492-1667"
    assert main.source_key({"source": "tags", "tags": [1667, 492]}) == "tags-492-1667"
    assert main.source_key({"source": "tags", "tags": []}) == "tags-none"
    assert main.source_key({"source": "popular", "tags": [492]}) == "popular"
    assert main.source_key({}) == "popular"


def test_tag_appids_records_the_first_tag_that_found_each_game():
    pages = {1667: _page(1, 2), 492: _page(2, 3)}

    def fetch(url):
        tag = int(url.split("tags=")[1].split("&")[0])
        return pages[tag] if "start=0&" in url else _page()

    origins = {}
    tag_appids(fetch, [1667, 492], rng=random.Random(0), origins=origins)
    assert origins == {1: "tag:1667", 2: "tag:1667", 3: "tag:492"}


def test_foryou_records_wishlist_vs_backlog_and_counts():
    origins = {}
    foryou_appids(lambda u: {"response": {"items": [{"appid": 1}, {"appid": 5}]}},
                  "765", [5, 6], rng=random.Random(0), origins=origins)
    counts = origins.pop(-1)
    assert counts == "2,2"
    assert origins[1] == "wishlist" and origins[6] == "backlog"
    assert origins[5] in ("wishlist", "backlog")  # in both lists; first pool to reach it wins


def test_wishlist_source_prefers_the_client_list_and_skips_the_api():
    def fetch(url):
        raise AssertionError("public API must not be called when the client sent the wishlist")

    origins = {}
    out = get_candidate_appids(fetch, "wishlist", steamid="765", wishlist=[5, 6, 5, -1], origins=origins)
    assert sorted(out) == [5, 6]
    assert origins.pop(-1) == "2,0"
    assert origins == {5: "wishlist", 6: "wishlist"}


def test_wishlist_source_falls_back_to_the_public_api():
    out = get_candidate_appids(
        lambda u: {"response": {"items": [{"appid": 9}, {"appid": 8}]}}, "wishlist", steamid="765",
    )
    assert sorted(out) == [8, 9]


def test_wishlist_source_with_nothing_is_empty():
    assert get_candidate_appids(lambda u: {"response": {}}, "wishlist", steamid=None) == []


def test_foryou_uses_the_client_wishlist_too():
    def fetch(url):
        raise AssertionError("no API call expected")

    out = foryou_appids(fetch, "765", [3], rng=random.Random(0), wishlist=[1, 2])
    assert sorted(out) == [1, 2, 3]
