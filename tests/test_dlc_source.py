import random

import pytest

from lib.sources import DLC_CACHE_TTL_SECONDS, dlc_appids, parse_dlc_list


def _details(appid, dlc):
    return {str(appid): {"success": True, "data": {"dlc": dlc}}}


def test_parse_dlc_list():
    assert parse_dlc_list(_details(250900, [401920, 570660, "x", 0, True]), 250900) == [401920, 570660]
    assert parse_dlc_list({"7": {"success": True, "data": {}}}, 7) == []
    with pytest.raises(ValueError):
        parse_dlc_list({"7": {"success": False}}, 7)
    with pytest.raises(ValueError):
        parse_dlc_list("nope", 7)


def test_dlc_you_dont_own_for_games_you_do():
    replies = {250900: _details(250900, [401920, 570660]), 10: _details(10, [])}
    fetch = lambda url: replies[int(url.split("appids=")[1].split("&")[0])]
    cache: dict = {}
    origins: dict = {}
    out = dlc_appids(fetch, [250900, 10], owned_apps=[250900, 10, 570660], cache=cache, now=1000.0,
                     rng=random.Random(1), origins=origins)
    assert out == [401920]  # 570660 is owned
    assert origins == {401920: "dlc:250900"}
    assert cache["250900"] == {"at": 1000.0, "dlc": [401920, 570660]}


def test_uses_the_cache_until_it_expires():
    calls = []
    fetch = lambda url: calls.append(url) or _details(5, [6])
    cache = {"5": {"at": 1000.0, "dlc": [6]}}
    assert dlc_appids(fetch, [5], [5], cache, now=1000.0 + 60) == [6]
    assert calls == []
    dlc_appids(fetch, [5], [5], cache, now=1000.0 + DLC_CACHE_TTL_SECONDS + 1)
    assert len(calls) == 1


def test_caps_lookups_per_build():
    calls = []
    fetch = lambda url: calls.append(url) or {url.split("appids=")[1].split("&")[0]: {"success": True, "data": {"dlc": []}}}
    dlc_appids(fetch, list(range(1, 101)), [], {}, now=1.0, max_lookups=5)
    assert len(calls) == 5


def test_a_failed_lookup_is_skipped_and_logged(caplog):
    caplog.set_level("INFO")
    def fetch(url):
        if "appids=1&" in url:
            raise OSError("429")
        return _details(2, [3])
    assert dlc_appids(fetch, [1, 2], [], {}, now=1.0) == [3]
    assert "failed=1" in caplog.text


def test_all_lookups_failing_is_a_warning(caplog):
    def fetch(url):
        raise OSError("store down")
    assert dlc_appids(fetch, [1, 2], [], {}, now=1.0) == []
    assert any(r.levelname == "WARNING" and "failed=2" in r.message for r in caplog.records)


def test_ignores_junk_ids_and_repeats():
    fetch = lambda url: _details(int(url.split("appids=")[1].split("&")[0]), [9])
    out = dlc_appids(fetch, [1, 1, 0, "x", 2], [], {}, now=1.0)
    assert out == [9]


def test_played_games_first_when_preferred():
    lists = {1: [11, 12], 2: [21], 3: [31]}
    fetch = lambda url: _details(int(url.split("appids=")[1].split("&")[0]),
                                 lists[int(url.split("appids=")[1].split("&")[0])])
    out = dlc_appids(fetch, [1, 2, 3], [], {}, now=1.0, rng=random.Random(3),
                     played=[3, 2], prefer_played=True)
    # Game 3's DLC, then game 2's (played, most played first, as a group), then the rest.
    assert set(out[:2]) == {31, 21} and set(out[2:]) == {11, 12}


def test_played_games_are_looked_up_first():
    calls = []
    fetch = lambda url: calls.append(int(url.split("appids=")[1].split("&")[0])) or _details(calls[-1], [])
    dlc_appids(fetch, list(range(1, 51)), [], {}, now=1.0, max_lookups=3, played=[40, 41, 42], prefer_played=True)
    assert calls == [40, 41, 42]


def test_played_list_ignored_when_not_preferred():
    calls = []
    fetch = lambda url: calls.append(int(url.split("appids=")[1].split("&")[0])) or _details(calls[-1], [])
    dlc_appids(fetch, list(range(1, 51)), [], {}, now=1.0, max_lookups=3, rng=random.Random(9),
               played=[40, 41, 42], prefer_played=False)
    assert calls != [40, 41, 42]


def test_played_games_you_dont_own_are_skipped():
    fetch = lambda url: _details(int(url.split("appids=")[1].split("&")[0]), [99])
    assert dlc_appids(fetch, [1], [], {}, now=1.0, played=[5, 1], prefer_played=True) == [99]
