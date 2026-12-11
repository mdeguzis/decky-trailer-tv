"""Most wishlisted, The Game Awards and Steam sales, wired through the plugin."""
import asyncio
import json
import sys

import pytest


def _plugin(tmp_path, monkeypatch, source):
    monkeypatch.setattr(sys.modules["decky"], "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    (tmp_path / "settings.json").write_text(json.dumps({"source": source}))
    return main, main.Plugin()


def test_sources_reach_the_dispatch_with_the_text_fetcher(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch, "gameawards")
    seen = {}

    def fake(fetch_json, mode, **kw):
        seen["mode"], seen["fetch_text"], seen["state"] = mode, kw.get("fetch_text"), kw.get("sale_state")
        return [1]

    monkeypatch.setattr(main, "get_candidate_appids", fake)
    asyncio.run(plugin._get_candidates("gameawards", {"source": "gameawards"}))
    assert seen["mode"] == "gameawards" and seen["fetch_text"] is main.curl_text
    assert seen["state"] is plugin._sale_state


def test_sales_rotate_skip_the_cache_and_save_their_place(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch, "sales")
    calls = []

    def fake(fetch_json, mode, **kw):
        calls.append(mode)
        kw["sale_state"]["last"] = f"sale{len(calls)}"
        return [len(calls)]

    monkeypatch.setattr(main, "get_candidate_appids", fake)
    asyncio.run(plugin._get_candidates("sales", {"source": "sales"}))
    asyncio.run(plugin._get_candidates("sales", {"source": "sales"}))
    assert calls == ["sales", "sales"]  # no appid cache in between
    assert json.loads((tmp_path / "sale_state.json").read_text()) == {"last": "sale2"}
    # A restart picks up where it left off.
    assert main.Plugin()._sale_state == {"last": "sale2"}


def test_wishlisted_and_game_awards_use_the_appid_cache(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch, "wishlisted")
    calls = []
    monkeypatch.setattr(main, "get_candidate_appids", lambda fj, mode, **kw: calls.append(mode) or [5, 6])
    asyncio.run(plugin._get_candidates("wishlisted", {"source": "wishlisted"}))
    asyncio.run(plugin._get_candidates("wishlisted", {"source": "wishlisted"}))
    assert calls == ["wishlisted"]


def test_sale_state_corrupt_or_unwritable(tmp_path, monkeypatch):
    (tmp_path / "sale_state.json").write_text("{bad")
    main, plugin = _plugin(tmp_path, monkeypatch, "sales")
    assert plugin._sale_state == {}
    (tmp_path / "sale_state.json").write_text("[1]")
    assert main.Plugin()._sale_state == {}

    def boom(*_a, **_k):
        raise OSError("read-only")

    monkeypatch.setattr(type(plugin._sale_state_path), "write_text", boom)
    plugin._save_sale_state()  # logs, doesn't raise


def test_dispatch_needs_a_text_fetcher_for_store_pages():
    from lib.playlist import get_candidate_appids

    with pytest.raises(ValueError, match="fetch_text"):
        get_candidate_appids(lambda u: {}, "sales")


def test_dispatch_routes_each_source(monkeypatch):
    import lib.playlist as pl

    monkeypatch.setattr(pl, "wishlisted_appids", lambda fj, origins=None: ["w"])
    monkeypatch.setattr(pl, "game_awards_appids", lambda ft, year, origins=None: ["g", year > 2000])
    monkeypatch.setattr(pl, "sale_appids", lambda ft, state, origins=None: ["s", state])
    assert pl.get_candidate_appids(lambda u: {}, "wishlisted") == ["w"]
    assert pl.get_candidate_appids(lambda u: {}, "gameawards", fetch_text=str) == ["g", True]
    assert pl.get_candidate_appids(lambda u: {}, "sales", fetch_text=str) == ["s", {}]
