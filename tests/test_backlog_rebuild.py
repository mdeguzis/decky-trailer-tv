"""set_backlog must reach the "foryou" playlist even when it lands mid-build."""
import asyncio
import json
import sys


def _plugin(tmp_path, monkeypatch, source):
    decky = sys.modules["decky"]
    monkeypatch.setattr(decky, "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    (tmp_path / "settings.json").write_text(json.dumps({"source": source}))
    plugin = main.Plugin()
    calls = []

    async def fake_refresh():
        calls.append("refresh")
        return []

    monkeypatch.setattr(plugin, "refresh_playlist", fake_refresh)
    return plugin, calls


def test_backlog_refreshes_foryou_when_idle(tmp_path, monkeypatch):
    plugin, calls = _plugin(tmp_path, monkeypatch, "foryou")
    assert asyncio.run(plugin.set_backlog([10, 10, 20, -1, "x"])) == 2
    assert plugin._backlog == [10, 20]
    assert calls == ["refresh"]


def test_backlog_mid_build_queues_one_rebuild(tmp_path, monkeypatch):
    plugin, calls = _plugin(tmp_path, monkeypatch, "foryou")
    plugin._playlist_building = True
    asyncio.run(plugin.set_backlog([10]))
    assert calls == [] and plugin._rebuild_pending is True


def test_same_backlog_or_other_source_does_not_refresh(tmp_path, monkeypatch):
    plugin, calls = _plugin(tmp_path, monkeypatch, "popular")
    asyncio.run(plugin.set_backlog([10]))
    assert calls == []
    plugin2, calls2 = _plugin(tmp_path, monkeypatch, "foryou")
    plugin2._backlog = [10]
    asyncio.run(plugin2.set_backlog([10]))
    assert calls2 == []


def test_playlist_info_reports_source_tags_and_counts(tmp_path, monkeypatch):
    plugin, _ = _plugin(tmp_path, monkeypatch, "tags")
    (tmp_path / "settings.json").write_text(json.dumps({"source": "tags", "tags": [1667, 9]}))
    plugin._tags_cache = [{"tagid": 1667, "name": "Horror"}]
    plugin._tags_cached_at = 10**12  # fresh, so no fetch
    plugin._playlist = [{"appid": 1, "origin": "tag:1667"}]
    plugin._playlist_candidates = 40
    info = asyncio.run(plugin.get_playlist_info())
    assert info["source"] == "tags"
    assert info["tags"] == [{"tagid": 1667, "name": "Horror"}, {"tagid": 9, "name": "9"}]
    assert info["count"] == 1 and info["candidates"] == 40


def test_appid_cache_keeps_origins(tmp_path, monkeypatch):
    plugin, _ = _plugin(tmp_path, monkeypatch, "tags")
    plugin._save_appid_cache("tags-1667", [1, 2], {1: "tag:1667", 2: "tag:1667"})
    assert plugin._load_appid_cache("tags-1667") == [1, 2]
    assert plugin._cached_origins == {1: "tag:1667", 2: "tag:1667"}


def test_set_wishlist_rebuilds_a_wishlist_playlist(tmp_path, monkeypatch):
    plugin, calls = _plugin(tmp_path, monkeypatch, "wishlist")
    assert asyncio.run(plugin.set_wishlist([7, 7, 8])) == 2
    assert plugin._wishlist == [7, 8]
    assert calls == ["refresh"]
    asyncio.run(plugin.set_wishlist([7, 8]))  # unchanged: no second rebuild
    assert calls == ["refresh"]
