"""Soft preload: a small batch per source, used to seed a source switch."""
import asyncio
import json
import sys


def _plugin(tmp_path, monkeypatch, settings):
    decky = sys.modules["decky"]
    monkeypatch.setattr(decky, "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    (tmp_path / "settings.json").write_text(json.dumps(settings))
    plugin = main.Plugin()
    monkeypatch.setattr(main, "PRELOAD_GAP_SECONDS", 0)
    asked = []

    async def fake_candidates(source, s):
        asked.append(source)
        return [1, 2, 3], {1: "tag:5"}, {}, False

    monkeypatch.setattr(plugin, "_get_candidates", fake_candidates)
    monkeypatch.setattr(main, "fetch_clips_batch", lambda fetch, ids: [{"appid": a, "name": str(a)} for a in ids])
    return main, plugin, asked


def test_preload_covers_each_source_except_the_playing_one(tmp_path, monkeypatch):
    main, plugin, asked = _plugin(tmp_path, monkeypatch, {"source": "popular", "tags": [5]})
    plugin._playlist_source = "popular"
    asyncio.run(plugin._preload_sources(main.PRELOAD_SOURCES))
    # foryou skipped: no backlog yet; popular skipped: already playing.
    assert asked == ["latest", "trending", "random", "tags-5"]
    assert plugin._preloaded["tags-5"]["clips"][0] == {"appid": 1, "name": "1", "origin": "tag:5"}


def test_preload_skips_empty_tags_and_honours_the_setting(tmp_path, monkeypatch):
    main, plugin, asked = _plugin(tmp_path, monkeypatch, {"source": "popular", "tags": [], "preloadPlaylists": False})
    asyncio.run(plugin._preload_sources(main.PRELOAD_SOURCES))
    assert asked == [] and plugin._preloaded == {}


def test_preload_failure_for_one_source_keeps_going(tmp_path, monkeypatch):
    main, plugin, asked = _plugin(tmp_path, monkeypatch, {"source": "popular"})

    async def flaky(source, s):
        asked.append(source)
        if source == "latest":
            raise RuntimeError("HTTP 503")
        return [7], {}, {}, False

    monkeypatch.setattr(plugin, "_get_candidates", flaky)
    asyncio.run(plugin._preload_sources(("latest", "trending")))
    assert "latest" not in plugin._preloaded and "trending" in plugin._preloaded


def test_switching_to_a_preloaded_source_seeds_the_playlist(tmp_path, monkeypatch):
    main, plugin, _ = _plugin(tmp_path, monkeypatch, {"source": "trending"})
    plugin._playlist_source = "popular"
    plugin._preloaded["trending"] = {"clips": [{"appid": 9, "name": "9"}], "foryou": {}}
    fills = []

    async def fake_fill(source, settings, full_rebuild=True):
        fills.append((source, full_rebuild, [c["appid"] for c in plugin._playlist]))

    monkeypatch.setattr(plugin, "_fill_playlist_bg", fake_fill)

    async def go():
        await plugin.refresh_playlist()
        await asyncio.sleep(0)

    asyncio.run(go())
    # Seeded with the preload, then an additive fill that skips appid 9.
    assert fills == [("trending", False, [9])]
    assert "trending" not in plugin._preloaded


def test_backlog_arriving_mid_preload_is_queued(tmp_path, monkeypatch):
    main, plugin, asked = _plugin(tmp_path, monkeypatch, {"source": "popular"})
    plugin._backlog = [1]

    async def go():
        plugin._preloading = True
        await plugin._preload_sources(("foryou",))  # queued, returns at once
        plugin._preloading = False
        await plugin._preload_sources(("latest",))

    asyncio.run(go())
    assert asked == ["latest", "foryou"]
