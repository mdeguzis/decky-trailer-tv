"""DLC for your games: owned data from the frontend, candidates, cache on disk."""
import asyncio
import json
import sys


def _plugin(tmp_path, monkeypatch, source="dlc"):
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
    return main, plugin, calls


def test_set_owned_rebuilds_a_dlc_playlist(tmp_path, monkeypatch):
    _, plugin, calls = _plugin(tmp_path, monkeypatch)
    assert asyncio.run(plugin.set_owned([10, 10, -1, "x"], [10, 11])) == 1
    assert plugin._owned_games == [10] and plugin._owned_apps == [10, 11]
    assert calls == ["refresh"]
    # The same data again changes nothing.
    asyncio.run(plugin.set_owned([10], [10, 11]))
    assert calls == ["refresh"]


def test_set_owned_mid_build_queues_one_rebuild(tmp_path, monkeypatch):
    _, plugin, calls = _plugin(tmp_path, monkeypatch)
    plugin._playlist_building = True
    asyncio.run(plugin.set_owned([10], []))
    assert calls == [] and plugin._rebuild_pending is True


def test_set_owned_on_another_source_only_preloads(tmp_path, monkeypatch):
    _, plugin, calls = _plugin(tmp_path, monkeypatch, source="popular")
    started = []

    async def fake_preload(modes):
        started.append(tuple(modes))

    monkeypatch.setattr(plugin, "_preload_sources", fake_preload)

    async def run():
        await plugin.set_owned([10], [])
        await asyncio.sleep(0)

    asyncio.run(run())
    assert calls == [] and started == [("dlc",)]


def test_set_owned_ignores_junk(tmp_path, monkeypatch):
    _, plugin, _ = _plugin(tmp_path, monkeypatch, source="popular")
    monkeypatch.setattr(plugin, "_preload_sources", lambda modes: asyncio.sleep(0))
    asyncio.run(plugin.set_owned("nope", None))
    assert plugin._owned_games == [] and plugin._owned_apps == []


def test_dlc_candidates_use_owned_data_and_cache_lookups(tmp_path, monkeypatch):
    main, plugin, _ = _plugin(tmp_path, monkeypatch)
    plugin._owned_games = [250900]
    plugin._owned_apps = [250900, 570660]
    fetched = []

    def fake_curl(url):
        fetched.append(url)
        return {"250900": {"success": True, "data": {"dlc": [401920, 570660]}}}

    monkeypatch.setattr(main, "curl_json", fake_curl)
    appids, origins, _, from_cache = asyncio.run(plugin._get_candidates("dlc", {"source": "dlc"}))
    assert appids == [401920] and origins[401920] == "dlc:250900" and from_cache is False
    saved = json.loads((tmp_path / "dlc_cache.json").read_text())
    assert saved["250900"]["dlc"] == [401920, 570660]
    # A restart reads the cache instead of asking the store again.
    again = main.Plugin()
    again._owned_games, again._owned_apps = [250900], [250900]
    asyncio.run(again._get_candidates("dlc", {"source": "dlc"}))
    assert len(fetched) == 1


def test_dlc_cache_corrupt_or_unwritable(tmp_path, monkeypatch, caplog):
    (tmp_path / "dlc_cache.json").write_text("{bad")
    main, plugin, _ = _plugin(tmp_path, monkeypatch)
    assert plugin._dlc_cache == {}
    (tmp_path / "dlc_cache.json").write_text("[1, 2]")
    assert main.Plugin()._dlc_cache == {}

    def boom(*_a, **_k):
        raise OSError("read-only")

    monkeypatch.setattr(main.os, "replace", boom)
    plugin._save_dlc_cache()  # logs, doesn't raise


def test_preload_waits_for_the_library(tmp_path, monkeypatch):
    _, plugin, _ = _plugin(tmp_path, monkeypatch, source="popular")
    (tmp_path / "settings.json").write_text(json.dumps({"source": "popular", "preloadPlaylists": True}))

    async def no_candidates(*_a, **_k):
        raise AssertionError("dlc must not be fetched before the library arrives")

    monkeypatch.setattr(plugin, "_get_candidates", no_candidates)
    asyncio.run(plugin._preload_sources(("dlc",)))
    assert plugin._preload_status["dlc"]["state"] == "waiting"


def test_set_owned_keeps_the_played_order(tmp_path, monkeypatch):
    _, plugin, calls = _plugin(tmp_path, monkeypatch)
    asyncio.run(plugin.set_owned([1, 2, 3], [1, 2, 3], [3, 1, True, -2]))
    assert plugin._played_games == [3, 1]
    # A new played order alone is a change worth rebuilding for.
    asyncio.run(plugin.set_owned([1, 2, 3], [1, 2, 3], [1, 3]))
    assert calls == ["refresh", "refresh"]


def test_prefer_played_reaches_the_dlc_lookups(tmp_path, monkeypatch):
    main, plugin, _ = _plugin(tmp_path, monkeypatch)
    plugin._owned_games, plugin._owned_apps, plugin._played_games = [1, 2], [1, 2], [2]
    seen = {}

    def fake_candidates(fetch_json, mode, **kw):
        seen.update(kw)
        return []

    monkeypatch.setattr(main, "get_candidate_appids", fake_candidates)
    asyncio.run(plugin._get_candidates("dlc", {"source": "dlc", "dlcPreferPlayed": True}))
    assert seen["played"] == [2] and seen["prefer_played"] is True


def test_toggling_prefer_played_rebuilds_only_the_dlc_playlist(tmp_path, monkeypatch):
    _, plugin, calls = _plugin(tmp_path, monkeypatch)
    asyncio.run(plugin.set_settings({"dlcPreferPlayed": False}))
    assert calls == ["refresh"]


def test_toggling_prefer_played_on_another_source_only_drops_the_dlc_preload(tmp_path, monkeypatch):
    _, plugin, calls = _plugin(tmp_path, monkeypatch, source="popular")
    plugin._preloaded["dlc"] = {"clips": []}
    asyncio.run(plugin.set_settings({"dlcPreferPlayed": False}))
    assert calls == [] and "dlc" not in plugin._preloaded


def test_dlc_build_waits_for_the_library(tmp_path, monkeypatch):
    monkeypatch.setattr(sys.modules["decky"], "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    (tmp_path / "settings.json").write_text(json.dumps({"source": "dlc"}))
    plugin = main.Plugin()
    started = []
    monkeypatch.setattr(plugin, "_get_candidates", lambda *a, **k: started.append(a))
    assert asyncio.run(plugin.refresh_playlist()) == []
    assert started == [] and plugin._playlist_building is False
