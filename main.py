"""Trailer TV -- Decky Loader plugin backend.

Decky's loader imports this module and instantiates `Plugin`; each async method
becomes a callable the React frontend can invoke. A disk-cached playlist of
featured Steam-store trailers is built on demand and on a TTL, then handed to the
frontend hls.js player.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any

_PLUGIN_DIR = os.path.dirname(os.path.abspath(__file__))
if _PLUGIN_DIR not in sys.path:
    sys.path.insert(0, _PLUGIN_DIR)

import decky  # type: ignore[import-untyped]  # pylint: disable=import-error
from lib.backlight import read_backlight
from lib.build_retry import NETWORK_CHECK_EVERY_SECONDS, probe_network, retry_delay, short_error
from lib.http_client import curl_json, curl_text
from lib.played_history import add_played, load_history, save_history
from lib.playlist import GETITEMS_BATCH, fetch_clips_batch, get_candidate_appids
from lib.plugin_logging import get_log_contents as _get_log_contents, log_frontend_event
from lib.plugin_updater import (
    check_for_update as _updater_check,
    list_releases as _updater_list_releases,
    make_initial_status as _updater_make_status,
    start_apply_update as _updater_start,
)
from lib.settings import load_settings, save_settings
from lib.content_policy import policy_from_settings
from lib.preload_order import order_by_usage
from lib.sources import POPULAR_TAGS_URL, parse_popular_tags
from lib.steam_config import (
    read_dim_seconds, write_dim_seconds, read_lock_screen_settings, read_steamid64,
)

# A value large enough that gamescope effectively never dims while active.
_DIM_DISABLED_SECONDS = 86400

PLAYLIST_TTL_SECONDS = 6 * 60 * 60
# How long to reuse a cached appid list before re-fetching SteamSpy/CDN.
APPID_CACHE_TTL_SECONDS = 6 * 60 * 60
# Soft preload: at startup, one small GetItems batch per source so switching
# sources plays within a second. Sources run one after another with a gap so it
# stays out of the way of the real build.
PRELOAD_SOURCES = (
    "latest", "popular", "trending", "random", "tags", "foryou", "wishlist", "dlc",
    "wishlisted", "gameawards", "sales",
)
# Rebuilt from scratch every time instead of from the appid cache: "sales"
# moves on to the next featured sale each build.
ROTATING_SOURCES = ("sales",)
# Sources built from this session's client data (backlog / wishlist): never
# served from the disk appid cache, and reshuffled every build.
CLIENT_SOURCES = ("foryou", "wishlist", "dlc")
PRELOAD_SIZE = 40
PRELOAD_GAP_SECONDS = 2.0
PRELOAD_WAIT_FOR_BUILD_SECONDS = 120

# Settings that change what may play: a change rebuilds and drops preloads.
CONTENT_KEYS = ("familyFriendly", "blockedDescriptors", "blockAdultTags")

# Steam's popular tag list barely changes; refetch daily for the picker.
TAGS_CACHE_TTL_SECONDS = 24 * 60 * 60


def source_key(settings: dict[str, Any]) -> str:
    """Identity of the candidate set: the source, plus its tags for "tags".

    Changing the selected tags must rebuild the playlist and miss the appid
    cache just like switching sources does.
    """
    source = str(settings.get("source", "popular"))
    if source == "tags":
        tags = sorted(int(t) for t in settings.get("tags") or [])
        return "tags-" + ("-".join(str(t) for t in tags) or "none")
    return source


def read_build_stamp(plugin_dir: str) -> dict[str, str]:
    """{"commit", "version"} of the files on disk (.build-commit, package.json)."""
    stamp = {"commit": "", "version": ""}
    try:
        with open(os.path.join(plugin_dir, ".build-commit"), "r", encoding="utf-8") as f:
            stamp["commit"] = f.read().strip()
    except OSError:
        pass
    try:
        with open(os.path.join(plugin_dir, "package.json"), "r", encoding="utf-8") as f:
            stamp["version"] = str(json.load(f).get("version") or "")
    except (OSError, ValueError):
        pass
    return stamp


class Plugin:
    """Backend API for Trailer TV."""

    def __init__(self) -> None:
        runtime = Path(decky.DECKY_PLUGIN_RUNTIME_DIR)
        runtime.mkdir(parents=True, exist_ok=True)
        # What this Python process was started from. An update rewrites the files
        # on disk, but Decky's hot reload only reloads the frontend, so compare
        # against the disk later to spot a stale backend (seen on Bazzite
        # 2026-11-29: new UI, old backend silently dropping new settings).
        self._loaded_stamp = read_build_stamp(getattr(decky, "DECKY_PLUGIN_DIR", _PLUGIN_DIR))
        self._runtime = runtime
        self._settings_path = runtime / "settings.json"
        self._playlist_path = runtime / "playlist.json"
        self._dim_backup_path = runtime / "dim_backup.json"
        self._playlist: list[dict[str, Any]] = []
        self._playlist_source: str = ""
        self._playlist_built_at: float = 0.0
        self._playlist_building: bool = False
        self._playlist_candidates: int = 0
        # Games looked at so far in the current build (candidates are games,
        # not trailers: some have none or are filtered out).
        self._playlist_checked: int = 0
        # Age of the cached game list the last cache hit came from, seconds.
        self._last_cache_age: float | None = None
        # source -> {"state", "clips", "candidates", "reason", "at"} for the
        # debug panel's preload column.
        self._preload_status: dict[str, dict[str, Any]] = {}
        # Trailers played per source, persisted; the preload goes most-used first.
        self._usage_path = runtime / "source_usage.json"
        self._usage: dict[str, int] = self._load_usage()
        # appid -> why it is in the playlist ("tag:1667", "wishlist", "backlog"),
        # for the debug overlay. Empty when the appid list came from disk cache.
        self._origins: dict[int, str] = {}
        self._foryou_counts: dict[str, int] = {}
        self._candidates_from_cache = False
        self._cached_origins: dict[int, str] = {}
        # source key -> {"clips": [...], "foryou": {...}} from the soft preload.
        self._preloaded: dict[str, dict[str, Any]] = {}
        self._preloading = False
        # Sources asked for while a preload pass was already running.
        self._preload_queue: list[str] = []
        self._update_status: dict[str, Any] = _updater_make_status()
        self._update_lock = threading.Lock()
        self._update_cancel = threading.Event()
        # Trailer History, kept across restarts (lib/played_history.py).
        self._history_path = runtime / "played_history.json"
        self._played_history: list[dict[str, Any]] = load_history(self._history_path)
        # Owned games with little playtime, sent by the frontend for "foryou".
        self._backlog: list[int] = []
        # The wishlist as read by the frontend (logged-in store data, works for
        # private wishlists). None until it is sent; then the public API is skipped.
        self._wishlist: list[int] | None = None
        # The DLC source: owned games (Steam's library) and every owned
        # app including DLC (the store's rgOwnedApps), sent by the frontend;
        # None until then. Per-game DLC lists are cached on disk because the
        # store's appdetails is rate limited (lib/sources.py dlc_appids).
        self._owned_games: list[int] | None = None
        self._owned_apps: list[int] = []
        # Owned games you've played, most played first (for dlcPreferPlayed).
        self._played_games: list[int] = []
        self._dlc_cache_path = runtime / "dlc_cache.json"
        self._dlc_cache: dict[str, dict[str, Any]] = self._load_dlc_cache()
        # "Steam sales": which featured sale the last build used.
        self._sale_state_path = runtime / "sale_state.json"
        self._sale_state: dict[str, Any] = self._load_sale_state()
        # Set when the backlog lands mid-build for "foryou": rebuild once it ends.
        self._rebuild_pending = False
        # A failed build retries with backoff (lib/build_retry.py), and the
        # player's empty screen shows the error, the countdown and the network.
        self._build_error: str | None = None
        self._build_failures = 0
        self._retry_at: float | None = None
        self._retry_source = ""
        self._retry_task: asyncio.Task | None = None
        self._network: dict[str, Any] | None = None
        self._network_task: asyncio.Task | None = None
        self._tags_cache: list[dict[str, Any]] = []
        self._tags_cached_at: float = 0.0

    # ----- appid cache helpers -----

    def _appid_cache_path(self, source: str) -> Path:
        return self._runtime / f"appid_cache_{source}.json"

    def _load_appid_cache(self, source: str) -> list[int] | None:
        path = self._appid_cache_path(source)
        if not path.exists():
            return None
        try:
            data = json.loads(path.read_text())
            age = time.time() - data.get("timestamp", 0)
            if age > APPID_CACHE_TTL_SECONDS:
                decky.logger.debug("_load_appid_cache: expired | source=%s age=%.0fs", source, age)
                return None
            appids = data.get("appids", [])
            self._last_cache_age = age
            # Older cache files have no origins; JSON keys are strings.
            self._cached_origins = {int(k): v for k, v in (data.get("origins") or {}).items()}
            decky.logger.info("_load_appid_cache: hit | source=%s age=%.0fs count=%d", source, age, len(appids))
            return appids
        except Exception as exc:  # noqa: BLE001
            decky.logger.warning("_load_appid_cache: read failed | source=%s err=%s", source, exc)
            return None

    def _save_appid_cache(
        self, source: str, appids: list[int], origins: dict[int, str] | None = None,
    ) -> None:
        path = self._appid_cache_path(source)
        try:
            path.write_text(json.dumps({"timestamp": time.time(), "appids": appids, "origins": origins or {}}))
            decky.logger.debug("_save_appid_cache: saved | source=%s count=%d", source, len(appids))
        except Exception as exc:  # noqa: BLE001
            decky.logger.warning("_save_appid_cache: write failed | source=%s err=%s", source, exc)

    async def _main(self) -> None:
        decky.logger.info("Trailer TV backend starting")
        # Crash recovery: if a backup exists, we exited while the dim was disabled.
        if self._dim_backup_path.exists():
            decky.logger.warning("dim backup found on start -- restoring user's dim settings")
            await self.restore_dim()
        # Log lock screen state so it's visible in logs without triggering the screensaver.
        lock = read_lock_screen_settings()
        decky.logger.info("lock screen | has_pin=%s source=%s", lock.get("has_pin"), lock.get("source"))
        # Pre-warm the playlist so it's ready before the screensaver first fires.
        await self.refresh_playlist()
        asyncio.create_task(self._preload_sources(PRELOAD_SOURCES))

    async def _unload(self) -> None:
        decky.logger.info("Trailer TV backend unloading")
        for task in (self._retry_task, self._network_task):
            if task and not task.done():
                task.cancel()

    # ----- frontend-callable methods -----

    async def get_settings(self) -> dict[str, Any]:
        return load_settings(self._settings_path)

    async def set_settings(self, partial: dict[str, Any]) -> dict[str, Any]:
        before = load_settings(self._settings_path)
        updated = save_settings(self._settings_path, partial)
        decky.logger.info("settings updated | %s", updated)
        if any(before.get(k) != updated.get(k) for k in CONTENT_KEYS):
            # Clips already built (or preloaded) were filtered with the old
            # rules; rebuild so nothing slips past the new ones.
            policy = policy_from_settings(updated)
            decky.logger.info(
                "content controls changed, rebuilding | family=%s descriptors=%s adult_tags=%s",
                policy.family_friendly, sorted(policy.descriptors), policy.block_adult_tags,
            )
            self._preloaded.clear()
            self._preload_status.clear()
            self._playlist_source = ""
            if self._playlist_building:
                self._rebuild_pending = True
            else:
                await self.refresh_playlist()
            asyncio.create_task(self._preload_sources(PRELOAD_SOURCES))
        elif before.get("dlcPreferPlayed") != updated.get("dlcPreferPlayed"):
            # Only the DLC source's order changes.
            self._preloaded.pop("dlc", None)
            if updated.get("source") == "dlc":
                decky.logger.info("dlcPreferPlayed changed, rebuilding the DLC playlist | on=%s", updated.get("dlcPreferPlayed"))
                self._playlist_source = ""
                if self._playlist_building:
                    self._rebuild_pending = True
                else:
                    await self.refresh_playlist()
        return updated

    async def get_playlist(self, force_refresh: bool = False) -> list[dict[str, Any]]:
        """Return current clips immediately; kick off a background build if stale or forced.

        Returns whatever has been built so far so the player can start without waiting
        for all clips to load. The frontend polls and appends new clips as they arrive.
        """
        settings = load_settings(self._settings_path)
        source = source_key(settings)
        fresh = (time.time() - self._playlist_built_at) < PLAYLIST_TTL_SECONDS
        same_source = source == self._playlist_source

        if fresh and same_source and not force_refresh:
            decky.logger.debug(
                "get_playlist: cache hit | source=%s count=%d building=%s",
                source, len(self._playlist), self._playlist_building,
            )
            return self._playlist

        if not self._playlist_building:
            await self.refresh_playlist()

        return self._playlist

    async def refresh_playlist(self) -> list[dict[str, Any]]:
        """Start a background playlist fill; return immediately.

        Smart refresh: for non-random sources, keeps existing clips and only
        fetches clips for appids not already loaded (additive). Clears and
        rebuilds when the source changes or the source is 'random'.
        """
        if self._playlist_building:
            decky.logger.debug("refresh_playlist: build already running, skipping")
            return self._playlist
        settings = load_settings(self._settings_path)
        source = source_key(settings)
        if source == "dlc" and self._owned_games is None:
            # The DLC source is built from the library, which the frontend
            # sends a few seconds after start; building before that found
            # nothing (Deck, 2026-12-06). set_owned starts the build.
            decky.logger.info("refresh_playlist: DLC source waits for the library | clips=%d", len(self._playlist))
            return self._playlist
        # foryou reshuffles wishlist + backlog every build, like random.
        is_random = source in ("random", *CLIENT_SOURCES, *ROTATING_SOURCES)
        source_changed = source != self._playlist_source
        full_rebuild = is_random or source_changed

        seeded = self._preloaded.pop(source, None) if full_rebuild else None
        if seeded and settings.get("preloadPlaylists", True):
            # Start from the preloaded batch so the player has something now;
            # the fill below adds the rest and skips what is already here.
            self._playlist = list(seeded["clips"])
            if seeded.get("foryou"):
                self._foryou_counts = dict(seeded["foryou"])
            full_rebuild = False
            decky.logger.info(
                "refresh_playlist: seeded from preload | source=%s clips=%d", source, len(self._playlist),
            )
        elif full_rebuild:
            self._playlist = []
            decky.logger.info(
                "refresh_playlist: full rebuild | source=%s reason=%s",
                source, "source_changed" if source_changed else "random",
            )
        else:
            decky.logger.info(
                "refresh_playlist: additive refresh | source=%s existing=%d",
                source, len(self._playlist),
            )

        self._playlist_source = source
        self._playlist_built_at = time.time()
        asyncio.create_task(self._fill_playlist_bg(source, settings, full_rebuild=full_rebuild))
        return self._playlist

    def _load_usage(self) -> dict[str, int]:
        try:
            data = json.loads(self._usage_path.read_text())
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as exc:
            decky.logger.warning("source usage: unreadable, starting over | err=%s", exc)
            return {}
        return {str(k): int(v) for k, v in data.items() if isinstance(v, int) and v >= 0} if isinstance(data, dict) else {}

    def _bump_usage(self, mode: str) -> None:
        self._usage[mode] = self._usage.get(mode, 0) + 1
        try:
            self._usage_path.write_text(json.dumps(self._usage, sort_keys=True))
        except OSError as exc:
            decky.logger.warning("source usage: write failed | err=%s", exc)

    def _preload_row(self, mode: str, settings: dict[str, Any]) -> dict[str, Any]:
        """One preload row, with "playing" worked out from the live source.

        A stored "playing" goes stale the moment the source changes, and a
        preload that seeded the current playlist is used up, so the playing
        source is decided here rather than stored.
        """
        row: dict[str, Any] = {"source": mode, "uses": self._usage.get(mode, 0)}
        if str(settings.get("source", "popular")) == mode:
            return {**row, "state": "playing", "reason": "current playlist"}
        status = dict(self._preload_status.get(mode, {"state": "not started"}))
        key = source_key({**settings, "source": mode})
        if status.get("state") == "playing" or (status.get("state") == "ready" and key not in self._preloaded):
            status = {"state": "not preloaded", "reason": "used or left; preloads again next start"}
        return {**row, **status}

    def _set_preload_status(self, mode: str, state: str, **extra: Any) -> None:
        self._preload_status[mode] = {"state": state, "at": time.time(), **extra}

    async def _preload_sources(self, modes: tuple[str, ...] | list[str]) -> None:
        """Soft preload: one small batch per source, one source at a time.

        Skips the source already playing, Tags with nothing picked, and For you
        before the frontend has sent the backlog (set_backlog preloads it then).
        Failures are logged per source and never touch the live playlist.
        """
        if self._preloading:
            # A pass is running; it picks these up before it finishes.
            self._preload_queue.extend(m for m in modes if m not in self._preload_queue)
            return
        self._preloading = True
        loop = asyncio.get_running_loop()
        modes = order_by_usage(modes, self._usage)
        decky.logger.info("preload: order | modes=%s usage=%s", modes, self._usage)
        for m in modes:
            if self._preload_status.get(m, {}).get("state") != "ready":
                self._set_preload_status(m, "queued")
        try:
            waited = 0.0
            while self._playlist_building and waited < PRELOAD_WAIT_FOR_BUILD_SECONDS:
                await asyncio.sleep(1)
                waited += 1
            while modes:
                mode = modes.pop(0)
                if not modes and self._preload_queue:
                    modes, self._preload_queue = list(self._preload_queue), []
                settings = load_settings(self._settings_path)
                if not settings.get("preloadPlaylists", True):
                    decky.logger.info("preload: disabled in settings, stopping")
                    for m in [mode, *modes]:
                        self._set_preload_status(m, "off", reason="preload disabled in settings")
                    return
                key = source_key({**settings, "source": mode})
                if key == self._playlist_source:
                    self._set_preload_status(mode, "playing", reason="current playlist")
                    continue
                if key in self._preloaded:
                    continue
                if mode == "tags" and not settings.get("tags"):
                    self._set_preload_status(mode, "skipped", reason="no tags picked")
                    continue
                if mode == "foryou" and not self._backlog:
                    self._set_preload_status(mode, "waiting", reason="library not sent yet")
                    continue
                if mode == "dlc" and not self._owned_games:
                    self._set_preload_status(mode, "waiting", reason="library not sent yet")
                    continue
                if mode == "wishlist" and self._wishlist is None:
                    self._set_preload_status(mode, "waiting", reason="wishlist not sent yet")
                    continue  # preloaded once the frontend sends it (set_wishlist)
                self._set_preload_status(mode, "loading")
                try:
                    appids, origins, counts, _ = await self._get_candidates(key, {**settings, "source": mode})
                    clips = await loop.run_in_executor(
                        None, fetch_clips_batch, curl_json, appids[:PRELOAD_SIZE], policy_from_settings(settings),
                    )
                    for clip in clips:
                        if origins.get(clip["appid"]):
                            clip["origin"] = origins[clip["appid"]]
                    self._preloaded[key] = {"clips": clips, "foryou": counts}
                    self._set_preload_status(mode, "ready", clips=len(clips), candidates=len(appids))
                    decky.logger.info(
                        "preload: ready | source=%s candidates=%d clips=%d", key, len(appids), len(clips),
                    )
                except Exception as exc:  # noqa: BLE001 - one source failing must not stop the rest
                    self._set_preload_status(mode, "failed", reason=str(exc)[:120])
                    decky.logger.warning("preload: failed | source=%s err=%s", key, exc)
                await asyncio.sleep(PRELOAD_GAP_SECONDS)
        finally:
            self._preloading = False

    async def get_playlist_info(self) -> dict[str, Any]:
        """What the current playlist was built from, for the debug overlay."""
        settings = load_settings(self._settings_path)
        tag_ids = list(settings.get("tags") or [])
        names = {t["tagid"]: t["name"] for t in self._tags_cache}
        if tag_ids and not names:
            try:
                names = {t["tagid"]: t["name"] for t in await self.get_popular_tags()}
            except Exception as exc:  # noqa: BLE001 - names are cosmetic here
                decky.logger.debug("get_playlist_info: tag names unavailable | err=%s", exc)
        return {
            "source": settings.get("source", "popular"),
            "built_for": self._playlist_source,
            "tags": [{"tagid": t, "name": names.get(t, str(t))} for t in tag_ids],
            "count": len(self._playlist),
            "candidates": self._playlist_candidates,
            "checked": self._playlist_checked,
            "cache": {
                "list_from_cache": self._candidates_from_cache,
                "list_age_s": round(self._last_cache_age) if self._candidates_from_cache and self._last_cache_age is not None else None,
                "list_ttl_s": APPID_CACHE_TTL_SECONDS,
                "tags_cached": len(self._tags_cache),
                "preloaded_sources": len(self._preloaded),
            },
            "preload": [self._preload_row(m, settings) for m in order_by_usage(PRELOAD_SOURCES, self._usage)],
            "building": self._playlist_building,
            "built_at": self._playlist_built_at,
            "from_cache": self._candidates_from_cache,
            "foryou": dict(self._foryou_counts),
            "backlog_sent": len(self._backlog),
        }

    async def set_backlog(self, appids: list[int]) -> int:
        """Store the frontend's backlog (owned, barely played games) for "foryou"."""
        clean = [int(a) for a in appids if isinstance(a, int) and a > 0] if isinstance(appids, list) else []
        changed = clean != self._backlog
        self._backlog = list(dict.fromkeys(clean))
        foryou = load_settings(self._settings_path).get("source") == "foryou"
        decky.logger.info(
            "set_backlog | count=%d changed=%s foryou=%s building=%s",
            len(self._backlog), changed, foryou, self._playlist_building,
        )
        if changed and not foryou and load_settings(self._settings_path).get("preloadPlaylists", True):
            # The backlog only exists once the frontend sends it, so For you is
            # preloaded here rather than at startup.
            self._preloaded.pop("foryou", None)
            asyncio.create_task(self._preload_sources(("foryou",)))
        if foryou and changed:
            if self._playlist_building:
                # The startup pre-warm usually runs before the frontend sends this.
                self._rebuild_pending = True
            else:
                await self.refresh_playlist()
        return len(self._backlog)

    async def set_wishlist(self, appids: list[int]) -> int:
        """Store the wishlist the frontend read; rebuild Wishlist / For you if it changed."""
        clean = [int(a) for a in appids if isinstance(a, int) and a > 0] if isinstance(appids, list) else []
        clean = list(dict.fromkeys(clean))
        changed = clean != self._wishlist
        self._wishlist = clean
        source = load_settings(self._settings_path).get("source")
        decky.logger.info(
            "set_wishlist | count=%d changed=%s source=%s building=%s",
            len(clean), changed, source, self._playlist_building,
        )
        if not changed:
            return len(clean)
        for mode in CLIENT_SOURCES:
            self._preloaded.pop(mode, None)
        if source in CLIENT_SOURCES:
            if self._playlist_building:
                self._rebuild_pending = True
            else:
                await self.refresh_playlist()
        elif load_settings(self._settings_path).get("preloadPlaylists", True):
            asyncio.create_task(self._preload_sources(CLIENT_SOURCES))
        return len(clean)

    def _load_sale_state(self) -> dict[str, Any]:
        try:
            data = json.loads(self._sale_state_path.read_text())
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as exc:
            decky.logger.warning("sale state unreadable, starting over | err=%s", exc)
            return {}
        return data if isinstance(data, dict) else {}

    def _save_sale_state(self) -> None:
        try:
            self._sale_state_path.write_text(json.dumps(self._sale_state))
        except OSError as exc:
            decky.logger.warning("sale state save failed | err=%s state=%s", exc, self._sale_state)

    def _load_dlc_cache(self) -> dict[str, dict[str, Any]]:
        try:
            data = json.loads(self._dlc_cache_path.read_text())
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as exc:
            decky.logger.warning("dlc cache unreadable, starting over | err=%s", exc)
            return {}
        return data if isinstance(data, dict) else {}

    def _save_dlc_cache(self) -> None:
        try:
            tmp = self._dlc_cache_path.with_suffix(".tmp")
            tmp.write_text(json.dumps(self._dlc_cache))
            os.replace(tmp, self._dlc_cache_path)
        except OSError as exc:
            decky.logger.warning("dlc cache save failed | err=%s games=%d", exc, len(self._dlc_cache))

    async def set_owned(self, games: list[int], apps: list[int], played: list[int] | None = None) -> int:
        """Store owned games, owned apps (DLC included) and played games (most played first) for the DLC source."""
        def clean(values: Any) -> list[int]:
            if not isinstance(values, list):
                return []
            return list(dict.fromkeys(int(a) for a in values if isinstance(a, int) and not isinstance(a, bool) and a > 0))

        clean_games, clean_apps, clean_played = clean(games), clean(apps), clean(played)
        changed = (
            clean_games != self._owned_games or clean_apps != self._owned_apps or clean_played != self._played_games
        )
        self._owned_games, self._owned_apps, self._played_games = clean_games, clean_apps, clean_played
        settings = load_settings(self._settings_path)
        source = settings.get("source")
        decky.logger.info(
            "set_owned | games=%d apps=%d played=%d changed=%s source=%s building=%s",
            len(clean_games), len(clean_apps), len(clean_played), changed, source, self._playlist_building,
        )
        if not changed:
            return len(clean_games)
        self._preloaded.pop("dlc", None)
        if source == "dlc":
            if self._playlist_building:
                self._rebuild_pending = True
            else:
                await self.refresh_playlist()
        elif settings.get("preloadPlaylists", True):
            asyncio.create_task(self._preload_sources(("dlc",)))
        return len(clean_games)

    async def get_popular_tags(self) -> list[dict[str, Any]]:
        """Steam's popular tags [{tagid, name}] for the tag picker, cached a day."""
        if self._tags_cache and time.time() - self._tags_cached_at < TAGS_CACHE_TTL_SECONDS:
            return self._tags_cache
        loop = asyncio.get_running_loop()
        try:
            data = await loop.run_in_executor(None, curl_json, POPULAR_TAGS_URL)
        except Exception as exc:  # noqa: BLE001
            decky.logger.warning("get_popular_tags: fetch failed | err=%s cached=%d", exc, len(self._tags_cache))
            if self._tags_cache:
                return self._tags_cache
            raise
        tags = parse_popular_tags(data)
        if not tags:
            raise RuntimeError("get_popular_tags: Steam returned no tags")
        self._tags_cache, self._tags_cached_at = tags, time.time()
        decky.logger.info("get_popular_tags: fetched | count=%d", len(tags))
        return tags

    async def is_playlist_building(self) -> bool:
        """Return True while the background playlist fill is still running."""
        return self._playlist_building

    async def get_playlist_count(self) -> int:
        """Return the number of clips built so far (useful for live refresh progress)."""
        return len(self._playlist)

    async def get_build_status(self) -> dict[str, Any]:
        """Live build progress, plus why there are no trailers when a build failed.

        error / retry_in_s / failures describe the last failed build and the
        retry waiting on it; network is the last check of Steam's store
        (refreshed in the background while the playlist is empty or failed).
        """
        if not self._playlist or self._build_error:
            self._kick_network_check()
        return {
            "building": self._playlist_building,
            "count": len(self._playlist),
            "total": self._playlist_candidates,
            "error": self._build_error,
            "retry_in_s": max(0, round(self._retry_at - time.time())) if self._retry_at is not None else None,
            "failures": self._build_failures,
            "network": self._network,
        }

    # ----- failed builds: retry, and watch the network -----

    def _after_build(self, source: str, error: BaseException | None) -> None:
        """Clear the failure state after a good build; schedule a retry after a failed one."""
        if error is None:
            if self._build_failures:
                decky.logger.info(
                    "playlist_bg: recovered | source=%s after_failures=%d count=%d",
                    source, self._build_failures, len(self._playlist),
                )
            self._build_error = None
            self._build_failures = 0
            self._retry_at = None
            if self._retry_task and not self._retry_task.done():
                self._retry_task.cancel()
            return
        self._build_failures += 1
        self._build_error = short_error(error)
        delay = retry_delay(self._build_failures)
        self._retry_at = time.time() + delay
        self._retry_source = source
        decky.logger.warning(
            "playlist_bg: will retry | source=%s attempt=%d in_s=%d clips=%d err=%s",
            source, self._build_failures, delay, len(self._playlist), self._build_error,
        )
        if self._retry_task and not self._retry_task.done():
            self._retry_task.cancel()
        self._retry_task = asyncio.create_task(self._retry_build_later(source, delay))

    async def _retry_build_later(self, source: str, delay: float) -> None:
        try:
            await asyncio.sleep(delay)
        except asyncio.CancelledError:
            return
        await self._retry_now(source, "timer")

    async def _retry_now(self, source: str, reason: str) -> None:
        """Run the waiting retry, unless the source changed or a build is already going."""
        if source_key(load_settings(self._settings_path)) != source:
            decky.logger.info("playlist_bg: retry dropped, source changed | was=%s reason=%s", source, reason)
            self._retry_at = None
            return
        if self._playlist_building:
            decky.logger.debug("playlist_bg: retry skipped, a build is running | source=%s", source)
            return
        self._retry_at = None
        decky.logger.info(
            "playlist_bg: retrying | source=%s reason=%s attempt=%d", source, reason, self._build_failures + 1,
        )
        await self.refresh_playlist()

    def _kick_network_check(self) -> None:
        """Start a network check unless one is running or the last is recent."""
        if self._network_task and not self._network_task.done():
            return
        if self._network and time.time() - self._network.get("checked_at", 0) < NETWORK_CHECK_EVERY_SECONDS:
            return
        self._network_task = asyncio.create_task(self._check_network())

    async def _check_network(self) -> None:
        was = self._network.get("online") if self._network else None
        result = await asyncio.get_running_loop().run_in_executor(None, probe_network)
        self._network = result
        if result["online"] != was:
            decky.logger.info("network: %s | %s", "online" if result["online"] else "offline", result["detail"])
        # Back from offline with a retry waiting: don't sit out the backoff.
        if was is False and result["online"] and self._retry_at is not None:
            if self._retry_task and not self._retry_task.done():
                self._retry_task.cancel()
            await self._retry_now(self._retry_source, "network back")

    async def _get_candidates(
        self, source: str, settings: dict[str, Any],
    ) -> tuple[list[int], dict[int, str], dict[str, int], bool]:
        """(appids, origins, foryou counts, from_cache) for a source key.

        Uses the disk appid cache (TTL = APPID_CACHE_TTL_SECONDS) except for
        foryou, which depends on this session's backlog. Pure with respect to
        the live playlist, so the preload can call it too.
        """
        loop = asyncio.get_running_loop()
        mode = str(settings.get("source", "popular"))
        appids = None if mode in CLIENT_SOURCES or mode in ROTATING_SOURCES else self._load_appid_cache(source)
        if appids is not None:
            decky.logger.info("candidates: using cached appids | source=%s count=%d", source, len(appids))
            return appids, dict(self._cached_origins), {}, True
        # Only the wishlist sources need the Steam ID (public wishlist fallback).
        steamid = await loop.run_in_executor(None, read_steamid64) if mode in ("foryou", "wishlist") else None
        tags = list(settings.get("tags") or [])
        backlog = list(self._backlog)
        wishlist = list(self._wishlist) if self._wishlist is not None else None
        decky.logger.info(
            "candidates: fetching | source=%s tags=%s steamid_set=%s backlog=%d wishlist_sent=%s",
            source, tags, bool(steamid), len(backlog), None if wishlist is None else len(wishlist),
        )
        origins: dict[int, str] = {}
        appids = await loop.run_in_executor(
            None,
            lambda: get_candidate_appids(
                curl_json, mode, tags=tags, steamid=steamid, backlog=backlog, origins=origins,
                wishlist=wishlist, owned_games=list(self._owned_games or []),
                owned_apps=list(self._owned_apps), dlc_cache=self._dlc_cache,
                played=list(self._played_games), prefer_played=bool(settings.get("dlcPreferPlayed", True)),
                fetch_text=curl_text, sale_state=self._sale_state,
            ),
        )
        if mode == "sales":
            self._save_sale_state()
        if mode == "dlc":
            self._save_dlc_cache()
        raw_counts = origins.pop(-1, None)
        counts: dict[str, int] = {}
        if raw_counts:
            wish, owned = (int(x) for x in raw_counts.split(","))
            counts = {"wishlist": wish, "backlog": owned}
        if mode not in CLIENT_SOURCES and mode not in ROTATING_SOURCES:
            self._save_appid_cache(source, appids, origins)
        return appids, origins, counts, False

    async def _fill_playlist_bg(
        self, source: str, settings: dict[str, Any], full_rebuild: bool = True,
    ) -> None:
        """Fetch candidate clips and append to self._playlist as each arrives.

        Uses a disk-cached appid list (TTL = APPID_CACHE_TTL_SECONDS) to avoid
        re-hitting SteamSpy/CDN on every refresh. For additive refreshes, skips
        appids whose clips are already loaded.
        """
        self._playlist_building = True
        self._playlist_candidates = 0
        self._playlist_checked = 0
        loop = asyncio.get_running_loop()
        policy = policy_from_settings(settings)
        error: BaseException | None = None
        try:
            appids, origins, counts, from_cache = await self._get_candidates(source, settings)
            self._origins = origins
            self._candidates_from_cache = from_cache
            if counts:
                self._foryou_counts = counts

            # For additive refresh: skip appids already represented in the playlist.
            if not full_rebuild:
                existing = {clip["appid"] for clip in self._playlist}
                appids = [aid for aid in appids if aid not in existing]
                decky.logger.info(
                    "playlist_bg: additive | new_candidates=%d skipped=%d",
                    len(appids), len(existing),
                )

            self._playlist_candidates = len(self._playlist) + len(appids)
            # Games already in the playlist (a preload seed or additive refresh) count as checked.
            self._playlist_checked = len(self._playlist)
            decky.logger.info("playlist_bg: got %d candidates | source=%s full=%s", len(appids), source, full_rebuild)
            # One GetItems call per GETITEMS_BATCH apps (it falls back to
            # appdetails per app if GetItems fails). Clips are appended after
            # each batch so the player can start on the first one.
            for i in range(0, len(appids), GETITEMS_BATCH):
                batch = appids[i:i + GETITEMS_BATCH]
                clips = await loop.run_in_executor(None, fetch_clips_batch, curl_json, batch, policy)
                for clip in clips:
                    origin = self._origins.get(clip["appid"])
                    if origin:
                        clip["origin"] = origin
                self._playlist.extend(clips)
                self._playlist_checked += len(batch)
                decky.logger.info(
                    "playlist_bg: batch done | batch=%d/%d clips=%d total=%d",
                    i // GETITEMS_BATCH + 1, -(-len(appids) // GETITEMS_BATCH), len(clips), len(self._playlist),
                )
        except Exception as exc:  # noqa: BLE001 - logged, shown on the player and retried
            error = exc
            decky.logger.error("playlist_bg: fatal error | source=%s err=%s", source, exc)
        finally:
            self._playlist_building = False
            decky.logger.info(
                "playlist_bg: done | source=%s count=%d", source, len(self._playlist)
            )
            self._after_build(source, error)
            if self._rebuild_pending:
                self._rebuild_pending = False
                decky.logger.info("playlist_bg: backlog arrived mid-build, rebuilding")
                self._playlist_source = ""  # force a full rebuild
                await self.refresh_playlist()

    async def record_played_clip(self, appid: int, name: str) -> None:
        """Record a clip as played: newest first, no repeats, saved to disk, capped at HISTORY_MAX."""
        self._played_history = add_played(self._played_history, appid, name)
        try:
            save_history(self._history_path, self._played_history)
        except OSError as exc:
            decky.logger.warning("record_played_clip: saving history failed | appid=%d err=%s", appid, exc)
        self._bump_usage(str(load_settings(self._settings_path).get("source", "popular")))
        decky.logger.debug("record_played_clip | appid=%d name=%s total=%d", appid, name, len(self._played_history))

    async def get_played_history(self) -> list[dict[str, Any]]:
        """Return played clips most-recent-first."""
        return list(self._played_history)

    async def get_plugin_version(self) -> str:
        """Return the version string Decky knows about."""
        return getattr(decky, "DECKY_PLUGIN_VERSION", "unknown")

    async def get_runtime_status(self) -> dict[str, Any]:
        """Whether the running backend matches the files on disk."""
        disk = read_build_stamp(getattr(decky, "DECKY_PLUGIN_DIR", _PLUGIN_DIR))
        stale = disk != self._loaded_stamp and any(disk.values())
        if stale:
            decky.logger.warning(
                "runtime status: backend is stale | loaded=%s disk=%s", self._loaded_stamp, disk,
            )
        return {"loaded": self._loaded_stamp, "disk": disk, "restart_needed": stale}

    async def get_build_commit(self) -> str:
        """Return the git commit SHA baked into this build (.build-commit).

        Used by the updater to tell whether the rolling developer build on
        GitHub is the same commit already installed locally.
        """
        try:
            path = os.path.join(decky.DECKY_PLUGIN_DIR, ".build-commit")
            if os.path.isfile(path):
                with open(path, "r", encoding="utf-8") as f:
                    return f.read().strip() or "dev"
        except Exception as exc:  # noqa: BLE001
            decky.logger.warning("get_build_commit: failed | err=%s", exc)
        return "dev"

    async def check_for_update(self, channel: str = "release") -> dict[str, Any]:
        """Check GitHub Releases for a newer version; returns update info dict."""
        current = getattr(decky, "DECKY_PLUGIN_VERSION", "unknown")
        return _updater_check(current, channel=channel)

    async def list_releases(
        self,
        limit: int = 10,
        include_prereleases: bool = True,
        channel: str = "release",
    ) -> dict[str, Any]:
        """Return releases (+ dev-tag history on the developer channel) for the
        release-notes carousel."""
        return _updater_list_releases(
            limit=limit,
            include_prereleases=include_prereleases,
            channel=channel,
        )

    async def apply_update(self, zip_url: str, version: str) -> dict[str, Any]:
        """Start a background download-and-install; poll get_update_status() for progress."""
        with self._update_lock:
            if self._update_status.get("state") == "running":
                return {"ok": False, "error": "Update already in progress"}
        self._update_cancel.clear()
        _updater_start(
            zip_url, version, decky.DECKY_PLUGIN_DIR,
            self._update_status, self._update_lock, self._update_cancel,
        )
        return {"ok": True}

    async def get_update_status(self) -> dict[str, Any]:
        """Return a snapshot of the current update progress."""
        with self._update_lock:
            return dict(self._update_status)

    async def cancel_update(self) -> dict[str, Any]:
        """Signal the in-progress update to stop."""
        self._update_cancel.set()
        decky.logger.info("cancel_update: cancel signal sent")
        return {"ok": True}

    async def restart_plugin_loader(self) -> dict[str, Any]:
        """Restart the plugin_loader service so a freshly installed update loads.

        Returns immediately; the restart fires ~1.5s later so the frontend can
        show a spinner first. The service restart relaunches this Python backend
        with the new files. Requires the 'root' plugin flag (see plugin.json).
        """
        import subprocess

        def _do_restart() -> None:
            time.sleep(1.5)
            decky.logger.info("restart_plugin_loader: restarting plugin_loader service")
            try:
                subprocess.run(
                    ["sudo", "-n", "/usr/bin/systemctl", "restart", "plugin_loader"],
                    timeout=10,
                    check=True,
                )
            except Exception as exc:  # noqa: BLE001
                decky.logger.error("restart_plugin_loader: failed | err=%s", exc)

        threading.Thread(target=_do_restart, daemon=True, name="tt-restart-loader").start()
        decky.logger.info("restart_plugin_loader: restart scheduled in 1.5s")
        return {"ok": True}

    async def get_dim_settings(self) -> dict[str, Any]:
        """Backlight-dim timeouts (seconds) from config.vdf; values may be None."""
        dim = read_dim_seconds()
        decky.logger.debug(
            "get_dim_settings | battery=%s ac=%s source=%s",
            dim.get("battery"), dim.get("ac"), dim.get("source"),
        )
        return dim

    async def get_backlight(self) -> dict[str, Any]:
        """Real hardware backlight from sysfs (detects the idle dim)."""
        return read_backlight()

    async def disable_dim(self) -> dict[str, Any]:
        """Raise the backlight-dim timeout so gamescope won't dim while active.

        Backs up the user's original values to disk first (crash-safe restore).
        If a backup already exists we're already disabled -- leave it alone.
        """
        if not self._dim_backup_path.exists():
            current = read_dim_seconds()
            self._dim_backup_path.write_text(
                json.dumps({"battery": current.get("battery"), "ac": current.get("ac")})
            )
        result = write_dim_seconds(_DIM_DISABLED_SECONDS, _DIM_DISABLED_SECONDS)
        decky.logger.info("disable_dim | ok=%s prev=%s", result.get("ok"), result.get("previous"))
        return result

    async def restore_dim(self) -> dict[str, Any]:
        """Restore the user's original backlight-dim timeouts and clear the backup."""
        if not self._dim_backup_path.exists():
            return {"ok": True, "noop": True}
        saved = json.loads(self._dim_backup_path.read_text())
        result = write_dim_seconds(saved.get("battery"), saved.get("ac"))
        self._dim_backup_path.unlink(missing_ok=True)
        decky.logger.info("restore_dim | ok=%s restored=%s", result.get("ok"), saved)
        return result

    async def get_lock_screen_settings(self) -> dict[str, Any]:
        """Return whether a Steam Deck lock screen PIN is configured (never the PIN itself)."""
        result = read_lock_screen_settings()
        decky.logger.debug("get_lock_screen_settings | has_pin=%s source=%s", result.get("has_pin"), result.get("source"))
        return result

    async def lock_screen(self) -> dict[str, Any]:
        """Lock the Steam Deck screen.

        loginctl lock-sessions uses the system D-Bus (org.freedesktop.login1)
        which Steam game mode doesn't respond to for its PIN lock screen.
        Instead we call org.freedesktop.ScreenSaver.Lock on the deck user's
        session bus at /run/user/<uid>/bus, which Steam BPM does implement.
        Falls back to loginctl if dbus-send fails.
        """
        import os  # pylint: disable=import-outside-toplevel
        import pwd  # pylint: disable=import-outside-toplevel

        def _clean_env(base: dict) -> dict:
            """Strip PyInstaller paths from LD_LIBRARY_PATH."""
            e = base.copy()
            lp = e.get("LD_LIBRARY_PATH", "")
            cleaned = ":".join(p for p in lp.split(":") if p and "/tmp/_MEI" not in p)
            if cleaned:
                e["LD_LIBRARY_PATH"] = cleaned
            else:
                e.pop("LD_LIBRARY_PATH", None)
            return e

        # Build a minimal env with the deck user's session bus address.
        try:
            uid = pwd.getpwnam("deck").pw_uid
        except KeyError:
            uid = 1000
        session_bus = f"unix:path=/run/user/{uid}/bus"
        decky.logger.debug("lock_screen | trying session D-Bus | bus=%s uid=%s", session_bus, uid)
        try:
            # Must run as the deck user -- root cannot connect to the user's
            # session bus. su -c runs a login shell as deck with the bus address set.
            dbus_cmd = (
                f"DBUS_SESSION_BUS_ADDRESS={session_bus} "
                "dbus-send --session "
                "--dest=org.freedesktop.ScreenSaver "
                "--type=method_call "
                "/ScreenSaver "
                "org.freedesktop.ScreenSaver.Lock"
            )
            proc = await asyncio.create_subprocess_exec(
                "su", "-", "deck", "-c", dbus_cmd,
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.PIPE,
            )
            _, stderr = await asyncio.wait_for(proc.communicate(), timeout=5)
            ok = proc.returncode == 0
            err = (stderr or b"").decode().strip() or None
            decky.logger.info("lock_screen | dbus-send | ok=%s rc=%s err=%s", ok, proc.returncode, err)
            if ok:
                return {"ok": True, "method": "dbus-send"}
            decky.logger.warning("lock_screen | dbus-send failed, falling back to loginctl | err=%s", err)
        except Exception as exc:  # noqa: BLE001
            decky.logger.warning("lock_screen | dbus-send exception, falling back to loginctl | err=%s", exc)

        # Fallback: loginctl lock-sessions (system D-Bus).
        try:
            system_env = _clean_env(os.environ.copy())
            proc = await asyncio.create_subprocess_exec(
                "loginctl", "lock-sessions",
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.PIPE,
                env=system_env,
            )
            _, stderr = await asyncio.wait_for(proc.communicate(), timeout=5)
            ok = proc.returncode == 0
            err = (stderr or b"").decode().strip() or None
            decky.logger.info("lock_screen | loginctl | ok=%s rc=%s err=%s", ok, proc.returncode, err)
            return {"ok": ok, "error": err, "method": "loginctl"}
        except Exception as exc:  # noqa: BLE001
            decky.logger.error("lock_screen | loginctl failed | err=%s", exc)
            return {"ok": False, "error": str(exc)}

    async def nudge_input(self) -> dict[str, Any]:
        """Emit a real input event via uinput to reset gamescope's idle timer."""
        from lib import uinput_nudge  # pylint: disable=import-outside-toplevel
        result = uinput_nudge.nudge()
        if not result.get("ok"):
            decky.logger.warning("nudge_input failed | err=%s", result.get("error"))
        return result

    async def stop_keep_awake(self) -> None:
        """Tear down the uinput virtual device when the screensaver exits."""
        from lib import uinput_nudge  # pylint: disable=import-outside-toplevel
        uinput_nudge.close()

    async def log_event(
        self, level: str, message: str, context: dict[str, Any] | None = None
    ) -> None:
        log_frontend_event(level, message, context)

    async def get_log_contents(self) -> str:
        """Return the tail of the plugin log file for the in-plugin Logs tab."""
        return _get_log_contents()
