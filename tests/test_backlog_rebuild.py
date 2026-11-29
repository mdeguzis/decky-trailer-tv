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
