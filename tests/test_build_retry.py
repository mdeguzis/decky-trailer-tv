"""A failed playlist build retries, and the player is told why it is empty."""
import asyncio
import json
import socket
import sys

import pytest

from lib import build_retry
from lib.build_retry import probe_network, retry_delay, short_error


def test_retry_delay_backs_off_to_a_cap():
    assert [retry_delay(n) for n in (0, 1, 2, 3, 4, 5, 9)] == [5, 5, 10, 20, 40, 60, 60]


def test_short_error_drops_the_curl_prefix_and_caps():
    assert short_error(RuntimeError("curl: (6) Could not resolve host: steamspy.com")) == "Could not resolve host: steamspy.com"
    assert short_error(RuntimeError("")) == "RuntimeError"
    assert short_error("x" * 300).endswith("...") and len(short_error("x" * 300)) == 120
    assert short_error("first\nsecond") == "first"


def test_probe_network_dns_failure(monkeypatch):
    def nope(*a, **k):
        raise socket.gaierror(-3, "Temporary failure in name resolution")
    monkeypatch.setattr(build_retry.socket, "getaddrinfo", nope)
    r = probe_network()
    assert r["online"] is False and "can't resolve" in r["detail"]


class _Sock:
    def __init__(self, ok):
        self.ok = ok
    def __enter__(self):
        return self
    def __exit__(self, *a):
        return False
    def settimeout(self, t):
        pass
    def connect(self, addr):
        if not self.ok:
            raise OSError("connection refused")


def test_probe_network_connect_ok_and_failed(monkeypatch):
    monkeypatch.setattr(build_retry.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("1.2.3.4", 443))])
    monkeypatch.setattr(build_retry.socket, "socket", lambda *a: _Sock(True))
    assert probe_network()["online"] is True
    monkeypatch.setattr(build_retry.socket, "socket", lambda *a: _Sock(False))
    r = probe_network()
    assert r["online"] is False and "can't connect" in r["detail"]


def _plugin(tmp_path, monkeypatch, source="trending"):
    monkeypatch.setattr(sys.modules["decky"], "DECKY_PLUGIN_RUNTIME_DIR", str(tmp_path), raising=False)
    import main

    (tmp_path / "settings.json").write_text(json.dumps({"source": source}))
    plugin = main.Plugin()
    monkeypatch.setattr(main, "retry_delay", lambda n: 0.01)
    monkeypatch.setattr(main, "fetch_clips_batch", lambda fetch, ids, policy=None: [{"appid": a, "name": str(a)} for a in ids])
    monkeypatch.setattr(main, "probe_network", lambda: {"online": True, "detail": "ok", "checked_at": 0})
    return main, plugin


def _flaky(plugin, monkeypatch, fail_times):
    calls = []

    async def candidates(source, s):
        calls.append(source)
        if len(calls) <= fail_times:
            raise RuntimeError("curl: (6) Could not resolve host: steamspy.com")
        return [1, 2], {}, {}, False

    monkeypatch.setattr(plugin, "_get_candidates", candidates)
    return calls


async def _until(cond, timeout=2.0):
    loop = asyncio.get_running_loop()
    end = loop.time() + timeout
    while not cond():
        assert loop.time() < end, "timed out"
        await asyncio.sleep(0.005)


def test_failed_build_retries_until_it_gets_trailers(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch)
    calls = _flaky(plugin, monkeypatch, fail_times=2)

    async def run():
        await plugin.refresh_playlist()
        await _until(lambda: plugin._build_failures == 1 and not plugin._playlist_building)
        st = await plugin.get_build_status()
        assert st["count"] == 0 and st["error"] == "Could not resolve host: steamspy.com"
        assert st["retry_in_s"] is not None and st["failures"] == 1
        await _until(lambda: len(plugin._playlist) == 2 and not plugin._playlist_building)
        st = await plugin.get_build_status()
        assert st["error"] is None and st["retry_in_s"] is None and st["failures"] == 0

    asyncio.run(run())
    assert calls == ["trending"] * 3


def test_retry_is_dropped_when_the_source_changed(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch)
    plugin._retry_at = 1.0
    (tmp_path / "settings.json").write_text(json.dumps({"source": "latest"}))
    asyncio.run(plugin._retry_now("trending", "timer"))
    assert plugin._retry_at is None and plugin._playlist_source == ""


def test_retry_waits_for_a_running_build(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch)
    plugin._playlist_building = True
    plugin._retry_at = 5.0
    asyncio.run(plugin._retry_now("trending", "timer"))
    assert plugin._retry_at == 5.0


def test_network_back_retries_without_waiting(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch)
    retried = []

    async def fake_retry(source, reason):
        retried.append((source, reason))

    monkeypatch.setattr(plugin, "_retry_now", fake_retry)
    plugin._network = {"online": False, "detail": "dns", "checked_at": 0}
    plugin._retry_at = 9e12
    plugin._retry_source = "trending"

    async def run():
        plugin._retry_task = asyncio.create_task(asyncio.sleep(10))
        await plugin._check_network()
        await asyncio.sleep(0)
        assert plugin._retry_task.cancelled()

    asyncio.run(run())
    assert retried == [("trending", "network back")]
    assert plugin._network["online"] is True


def test_network_check_runs_only_when_empty_and_not_too_often(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch)
    probes = []
    monkeypatch.setattr(main, "probe_network", lambda: probes.append(1) or {"online": True, "detail": "ok", "checked_at": main.time.time()})

    async def run():
        await plugin.get_build_status()
        await plugin._network_task
        await plugin.get_build_status()  # checked just now: no second probe
        plugin._playlist = [{"appid": 1}]
        plugin._network = None
        await plugin.get_build_status()  # playing fine: no probe
        assert plugin._network_task.done()

    asyncio.run(run())
    assert probes == [1]


def test_unload_cancels_pending_tasks(tmp_path, monkeypatch):
    main, plugin = _plugin(tmp_path, monkeypatch)

    async def run():
        plugin._retry_task = asyncio.create_task(asyncio.sleep(10))
        plugin._network_task = asyncio.create_task(asyncio.sleep(10))
        await plugin._unload()
        await asyncio.sleep(0)
        assert plugin._retry_task.cancelled() and plugin._network_task.cancelled()

    asyncio.run(run())
