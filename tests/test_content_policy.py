"""Settings > Content controls decide what may play."""
import asyncio
import json
import sys

from lib.content_policy import (
    ADULT_TAG_IDS,
    DEFAULT_POLICY,
    clean_descriptors,
    policy_from_settings,
)
from lib.playlist import parse_getitems_clip, parse_trailer
from lib.settings import load_settings, save_settings

CDN = "1/2/3/"


def _item(appid=1, descriptors=None, rating=None, tags=(), all_ages=(True,)):
    trailers = [{"all_ages": a, "screenshot_medium": f"m{i}.jpg",
                 "adaptive_trailers": [{"encoding": "hls_h264", "cdn_path": f"{CDN}{i}.m3u8"}]}
                for i, a in enumerate(all_ages)]
    item = {"appid": appid, "name": f"G{appid}", "type": 0, "tagids": list(tags),
            "trailers": {"highlights": trailers}}
    if descriptors is not None:
        item["content_descriptorids"] = descriptors
    if rating is not None:
        item["game_rating"] = {"rating": rating}
    return item


def test_defaults_match_steam_only_general_mature_plays():
    for d in (1, 2, 3, 4):
        assert parse_getitems_clip(_item(descriptors=[d])) is None, d
    assert parse_getitems_clip(_item(descriptors=[5], rating="m")) is not None


def test_default_blocks_adult_user_tags():
    for tag in ADULT_TAG_IDS:
        assert parse_getitems_clip(_item(tags=[19, tag])) is None
    assert parse_getitems_clip(_item(tags=[19, 1695])) is not None


def test_adult_tags_can_be_allowed():
    policy = policy_from_settings({"blockAdultTags": False})
    assert parse_getitems_clip(_item(tags=[12095]), policy) is not None


def test_each_descriptor_box_is_honoured():
    policy = policy_from_settings({"blockedDescriptors": [2]})
    assert parse_getitems_clip(_item(descriptors=[2]), policy) is None
    assert parse_getitems_clip(_item(descriptors=[1]), policy) is not None  # allowed
    # A Steam account that excludes nothing (the Deck's, 2026-11-29) plays all five.
    everything = policy_from_settings({"blockedDescriptors": []})
    assert parse_getitems_clip(_item(descriptors=[1, 2, 3, 4, 5]), everything) is not None


def test_family_friendly_blocks_everything_and_requires_all_ages_trailers():
    fam = policy_from_settings({"familyFriendly": True, "blockedDescriptors": []})
    assert fam.descriptors == frozenset({1, 2, 3, 4, 5})
    assert parse_getitems_clip(_item(descriptors=[5]), fam) is None
    assert parse_getitems_clip(_item(rating="m"), fam) is None
    assert parse_getitems_clip(_item(rating="16"), fam) is None
    assert parse_getitems_clip(_item(rating="t", all_ages=(False,)), fam) is None
    clip = parse_getitems_clip(_item(rating="e", all_ages=(False, True)), fam)
    assert clip["hls_url"].endswith("1.m3u8")  # only the all-ages trailer


def test_appdetails_path_uses_the_same_policy():
    def details(**data):
        base = {"type": "game", "name": "X", "movies": [{"highlight": True, "hls_h264": "u"}]}
        return {"7": {"success": True, "data": {**base, **data}}}

    assert parse_trailer(details(content_descriptors={"ids": [4]}), 7) is None
    assert parse_trailer(details(content_descriptors={"ids": [5]}), 7) is not None
    assert parse_trailer(details(required_age=18), 7) is None
    assert parse_trailer(details(required_age=16), 7) is not None
    fam = policy_from_settings({"familyFriendly": True})
    assert parse_trailer(details(required_age=16), 7, fam) is None
    assert parse_trailer(details(content_descriptors={"ids": [5]}), 7, fam) is None


def test_clean_descriptors_and_settings_round_trip(tmp_path):
    assert clean_descriptors([5, 2, 2, 9, "1", True]) == [2, 5]
    assert clean_descriptors("junk") == [1, 2, 3, 4]
    assert clean_descriptors([]) == []
    path = tmp_path / "s.json"
    s = load_settings(path)
    assert (s["familyFriendly"], s["blockedDescriptors"], s["blockAdultTags"]) == (False, [1, 2, 3, 4], True)
    assert s["contentFromSteamDone"] is False
    s = save_settings(path, {"blockedDescriptors": [2, 2, 7], "familyFriendly": 1})
    assert s["blockedDescriptors"] == [2] and s["familyFriendly"] is True
    assert DEFAULT_POLICY.descriptors == frozenset({1, 2, 3, 4})


def test_changing_a_content_control_rebuilds_and_drops_preloads(tmp_path, monkeypatch):
    decky = sys.modules["decky"]
    monkeypatch.setattr(decky, "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    (tmp_path / "settings.json").write_text(json.dumps({"source": "popular"}))
    plugin = main.Plugin()
    calls = []

    async def fake_refresh():
        calls.append("refresh")

    async def fake_preload(modes):
        calls.append("preload")

    monkeypatch.setattr(plugin, "refresh_playlist", fake_refresh)
    monkeypatch.setattr(plugin, "_preload_sources", fake_preload)
    plugin._preloaded = {"latest": {"clips": [], "foryou": {}}}

    async def go(partial):
        await plugin.set_settings(partial)
        await asyncio.sleep(0)

    asyncio.run(go({"audio": True}))  # not a content control
    assert calls == [] and plugin._preloaded
    asyncio.run(go({"familyFriendly": True}))
    assert calls == ["refresh", "preload"] and plugin._preloaded == {}


def test_content_source_defaults_and_validates(tmp_path):
    path = tmp_path / "s.json"
    assert load_settings(path)["contentSource"] == "default"
    assert save_settings(path, {"contentSource": "steam"})["contentSource"] == "steam"
    assert save_settings(path, {"contentSource": "hacked"})["contentSource"] == "default"
