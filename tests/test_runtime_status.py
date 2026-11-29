"""A backend started from older files than what is on disk must say so."""
import asyncio
import json
import sys


def _plugin(tmp_path, monkeypatch, commit="aaa1111", version="0.8.0"):
    decky = sys.modules["decky"]
    plugin_dir = tmp_path / "plugin"
    plugin_dir.mkdir(exist_ok=True)
    (plugin_dir / ".build-commit").write_text(commit + "\n")
    (plugin_dir / "package.json").write_text(json.dumps({"version": version}))
    monkeypatch.setattr(decky, "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path / "rt"), raising=False)
    monkeypatch.setattr(decky, "DECKY_PLUGIN_DIR", str(plugin_dir), raising=False)
    import main

    return main.Plugin(), plugin_dir


def test_fresh_backend_is_not_stale(tmp_path, monkeypatch):
    plugin, _ = _plugin(tmp_path, monkeypatch)
    status = asyncio.run(plugin.get_runtime_status())
    assert status["restart_needed"] is False
    assert status["loaded"] == {"commit": "aaa1111", "version": "0.8.0"}


def test_update_on_disk_without_restart_is_stale(tmp_path, monkeypatch):
    plugin, plugin_dir = _plugin(tmp_path, monkeypatch)
    (plugin_dir / ".build-commit").write_text("bbb2222\n")  # the updater ran
    status = asyncio.run(plugin.get_runtime_status())
    assert status["restart_needed"] is True
    assert status["disk"]["commit"] == "bbb2222"


def test_missing_stamp_files_never_claim_stale(tmp_path, monkeypatch):
    plugin, plugin_dir = _plugin(tmp_path, monkeypatch)
    (plugin_dir / ".build-commit").unlink()
    (plugin_dir / "package.json").unlink()
    assert asyncio.run(plugin.get_runtime_status())["restart_needed"] is False
