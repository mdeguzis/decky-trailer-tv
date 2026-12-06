import json

from lib.played_history import HISTORY_MAX, add_played, load_history, save_history


def test_missing_file_is_empty(tmp_path):
    assert load_history(tmp_path / "played_history.json") == []


def test_round_trip_survives_a_restart(tmp_path):
    path = tmp_path / "played_history.json"
    h = add_played([], 10, "Ten", now=1.0)
    h = add_played(h, 20, "Twenty", now=2.0)
    save_history(path, h)
    assert load_history(path) == [
        {"appid": 20, "name": "Twenty", "at": 2.0},
        {"appid": 10, "name": "Ten", "at": 1.0},
    ]
    assert not (tmp_path / "played_history.tmp").exists()


def test_replaying_moves_to_the_front():
    h = add_played(add_played([], 10, "Ten", now=1.0), 20, "Twenty", now=2.0)
    h = add_played(h, 10, "Ten", now=3.0)
    assert [e["appid"] for e in h] == [10, 20]
    assert h[0]["at"] == 3.0


def test_rolls_over_at_the_cap():
    h: list = []
    for i in range(1, HISTORY_MAX + 51):
        h = add_played(h, i, str(i), now=float(i))
    assert len(h) == HISTORY_MAX
    assert h[0]["appid"] == HISTORY_MAX + 50
    assert h[-1]["appid"] == 51  # the oldest 50 rolled off


def test_add_fills_in_a_missing_name_and_time():
    h = add_played([], 5, "")
    assert h[0]["name"] == "App 5" and h[0]["at"] > 0


def test_corrupt_file_starts_over(tmp_path, caplog):
    path = tmp_path / "played_history.json"
    path.write_text("{not json")
    assert load_history(path) == []
    assert "unreadable" in caplog.text


def test_cleans_junk_entries(tmp_path):
    path = tmp_path / "played_history.json"
    path.write_text(json.dumps([
        {"appid": 1, "name": "One", "at": 5},
        {"appid": 1, "name": "dup"},
        {"appid": 0}, {"appid": True}, "junk",
        {"appid": 2, "at": "soon"},
    ]))
    assert load_history(path) == [
        {"appid": 1, "name": "One", "at": 5},
        {"appid": 2, "name": "App 2", "at": 0},
    ]
    path.write_text(json.dumps({"not": "a list"}))
    assert load_history(path) == []


def test_load_caps_an_oversized_file(tmp_path):
    path = tmp_path / "played_history.json"
    path.write_text(json.dumps([{"appid": i, "name": str(i)} for i in range(1, 500)]))
    assert len(load_history(path)) == HISTORY_MAX


def test_plugin_history_survives_a_restart(tmp_path, monkeypatch):
    import asyncio
    import sys

    decky = sys.modules["decky"]
    monkeypatch.setattr(decky, "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    first = main.Plugin()
    asyncio.run(first.record_played_clip(10, "Ten"))
    asyncio.run(first.record_played_clip(20, "Twenty"))
    # A new Plugin is what a Decky reload or Steam restart gives you.
    second = main.Plugin()
    assert [e["appid"] for e in asyncio.run(second.get_played_history())] == [20, 10]


def test_plugin_keeps_playing_when_saving_fails(tmp_path, monkeypatch):
    import asyncio
    import sys

    decky = sys.modules["decky"]
    monkeypatch.setattr(decky, "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    plugin = main.Plugin()

    def boom(*_a, **_k):
        raise OSError("disk full")

    monkeypatch.setattr(main, "save_history", boom)
    asyncio.run(plugin.record_played_clip(7, "Seven"))
    assert asyncio.run(plugin.get_played_history())[0]["appid"] == 7
