import json

import pytest

from lib.settings import DEFAULT_SETTINGS, clamp_custom_idle, clamp_volume, load_settings, save_settings


def test_load_returns_defaults_when_missing(tmp_path):
    assert load_settings(tmp_path / "nope.json") == DEFAULT_SETTINGS


def test_save_then_load_merges_partial_over_defaults(tmp_path):
    path = tmp_path / "settings.json"
    save_settings(path, {"source": "random", "audio": True})
    loaded = load_settings(path)
    assert loaded["source"] == "random"
    assert loaded["audio"] is True
    assert loaded["idleSeconds"] == DEFAULT_SETTINGS["idleSeconds"]


def test_save_ignores_unknown_keys(tmp_path):
    path = tmp_path / "settings.json"
    save_settings(path, {"bogus": 1, "source": "latest"})
    loaded = load_settings(path)
    assert "bogus" not in loaded
    assert loaded["source"] == "latest"


@pytest.mark.parametrize("value,expected", [
    (0, 0), (-5, 0), (None, 0), ("junk", 0),
    (15, 300), (299, 300), (300, 300), (900, 900), (3600, 3600), (7200, 3600),
    ("600", 600),
])
def test_clamp_custom_idle_keeps_follow_steam_and_the_5_to_60_min_window(value, expected):
    assert clamp_custom_idle(value) == expected


def test_save_clamps_custom_idle_below_five_minutes(tmp_path):
    path = tmp_path / "settings.json"
    assert save_settings(path, {"customIdleSeconds": 60})["customIdleSeconds"] == 300
    assert load_settings(path)["customIdleSeconds"] == 300


def test_load_lifts_a_legacy_short_custom_idle(tmp_path):
    # 0.7.0 and older allowed 15s steps; a saved 45s must not fire at 45s.
    path = tmp_path / "settings.json"
    path.write_text(json.dumps({"customIdleSeconds": 45}))
    assert load_settings(path)["customIdleSeconds"] == 300


def test_controls_idle_defaults_to_hide_and_validates(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["controlsIdle"] == "hide"
    assert save_settings(path, {"controlsIdle": "fade"})["controlsIdle"] == "fade"
    assert save_settings(path, {"controlsIdle": "blink"})["controlsIdle"] == "hide"


def test_auto_hide_off_migrates_to_show(tmp_path):
    path = tmp_path / "settings.json"
    path.write_text('{"autoHideControls": false}')
    assert load_settings(path)["controlsIdle"] == "show"
    path.write_text('{"autoHideControls": true}')
    assert load_settings(path)["controlsIdle"] == "hide"


def test_retired_show_player_controls_key_is_dropped(tmp_path):
    path = tmp_path / "settings.json"
    path.write_text('{"showPlayerControls": true}')
    assert "showPlayerControls" not in load_settings(path)


def test_show_store_link_defaults_off_and_persists(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["showStoreLink"] is False
    save_settings(path, {"showStoreLink": True})
    assert load_settings(path)["showStoreLink"] is True


def test_controls_position_defaults_and_rejects_junk(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["controlsPosition"] == "bottom-right"
    assert save_settings(path, {"controlsPosition": "top-left"})["controlsPosition"] == "top-left"
    assert save_settings(path, {"controlsPosition": "middle"})["controlsPosition"] == "bottom-right"


def test_rating_idle_defaults_to_show_and_validates(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["ratingIdle"] == "show"
    assert save_settings(path, {"ratingIdle": "fade"})["ratingIdle"] == "fade"
    assert save_settings(path, {"ratingIdle": "spin"})["ratingIdle"] == "show"


def test_title_idle_defaults_to_show_and_validates(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["titleIdle"] == "show"
    assert save_settings(path, {"titleIdle": "fade"})["titleIdle"] == "fade"
    assert save_settings(path, {"titleIdle": "spin"})["titleIdle"] == "show"


@pytest.mark.parametrize("value,expected", [
    (0, 0), (55, 55), (100, 100), (140, 100), (-3, 0), ("70", 70), ("junk", 100), (None, 100), (True, 100),
])
def test_clamp_volume(value, expected):
    assert clamp_volume(value) == expected


def test_volume_saved_and_clamped(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["volume"] == 100
    assert save_settings(path, {"volume": 250})["volume"] == 100
    save_settings(path, {"volume": 40})
    assert load_settings(path)["volume"] == 40


def test_show_controls_on_skip_off_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["showControlsOnSkip"] is False
    assert save_settings(path, {"showControlsOnSkip": 1})["showControlsOnSkip"] is True
    assert load_settings(path)["showControlsOnSkip"] is True


def test_system_volume_off_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["systemVolume"] is False
    assert save_settings(path, {"systemVolume": 1})["systemVolume"] is True
    assert load_settings(path)["systemVolume"] is True


def test_ownership_icon_on_by_default_and_can_be_turned_off(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["showOwnershipIcon"] is True
    assert save_settings(path, {"showOwnershipIcon": 0})["showOwnershipIcon"] is False
    assert load_settings(path)["showOwnershipIcon"] is False


def test_mute_nav_sounds_off_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["muteNavSounds"] is False
    assert save_settings(path, {"muteNavSounds": True})["muteNavSounds"] is True
    assert load_settings(path)["muteNavSounds"] is True


def test_show_platforms_on_by_default_and_can_be_turned_off(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["showPlatforms"] is True
    assert save_settings(path, {"showPlatforms": 0})["showPlatforms"] is False
    assert load_settings(path)["showPlatforms"] is False


def test_skip_owned_games_off_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["skipOwnedGames"] is False
    assert save_settings(path, {"skipOwnedGames": True})["skipOwnedGames"] is True
    assert load_settings(path)["skipOwnedGames"] is True


def test_dlc_only_for_owned_on_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["dlcOnlyForOwned"] is True
    assert save_settings(path, {"dlcOnlyForOwned": 0})["dlcOnlyForOwned"] is False
    assert load_settings(path)["dlcOnlyForOwned"] is False


def test_dlc_prefer_played_on_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["dlcPreferPlayed"] is True
    assert save_settings(path, {"dlcPreferPlayed": 0})["dlcPreferPlayed"] is False


def test_skipped_games_saved_and_cleaned(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["skippedGames"] == []
    saved = save_settings(path, {"skippedGames": [
        {"appid": 10, "name": "Ten"},
        {"appid": 10, "name": "Ten again"},
        {"appid": 0, "name": "bad"},
        {"appid": True, "name": "bool"},
        {"appid": 20},
        {"appid": 30, "name": "x" * 300},
        "junk",
    ]})["skippedGames"]
    assert saved == [{"appid": 10, "name": "Ten"}, {"appid": 20, "name": "App 20"}, {"appid": 30, "name": "x" * 200}]
    assert load_settings(path)["skippedGames"][0]["appid"] == 10
    assert save_settings(path, {"skippedGames": "nope"})["skippedGames"] == []


def test_skipped_dlc_entries_kept_apart_from_the_game(tmp_path):
    path = tmp_path / "settings.json"
    saved = save_settings(path, {"skippedGames": [
        {"appid": 10, "name": "Ten", "dlc": True},
        {"appid": 10, "name": "Ten"},
        {"appid": 10, "name": "dup", "dlc": True},
        {"appid": 20, "name": "Twenty", "dlc": "yes"},
    ]})["skippedGames"]
    assert saved == [
        {"appid": 10, "name": "Ten", "dlc": True},
        {"appid": 10, "name": "Ten"},
        {"appid": 20, "name": "Twenty"},
    ]


def test_skipped_games_capped(tmp_path):
    path = tmp_path / "settings.json"
    many = [{"appid": i, "name": str(i)} for i in range(1, 1200)]
    assert len(save_settings(path, {"skippedGames": many})["skippedGames"]) == 1000


def test_hotkeys_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["hotkeys"]["wishlist"] == 4
    saved = save_settings(path, {"hotkeys": {"pause": 15, "wishlist": "none"}})["hotkeys"]
    assert saved["pause"] == 15 and saved["wishlist"] == "none" and saved["prev"] == 5
    assert load_settings(path)["hotkeys"]["pause"] == 15


def test_hotkeys_reject_junk_and_duplicates(tmp_path):
    path = tmp_path / "settings.json"
    hk = save_settings(path, {"hotkeys": {"pause": 2, "prev": 3, "bogus": 5, "next": True}})["hotkeys"]
    assert hk["prev"] == 3
    assert hk["pause"] == "none"  # B is reserved, so pause kept X, which prev took first
    assert hk["next"] == 6
    assert "bogus" not in hk
    assert save_settings(path, {"hotkeys": "nope"})["hotkeys"]["prev"] == 5


def test_hotkeys_convert_names_from_the_older_build(tmp_path):
    path = tmp_path / "settings.json"
    hk = save_settings(path, {"hotkeys": {"next": "RPAD", "prev": "R4"}})["hotkeys"]
    assert hk["prev"] == 25 and hk["next"] == 22


def test_button_shortcuts_off_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["buttonShortcuts"] is False
    assert save_settings(path, {"buttonShortcuts": 1})["buttonShortcuts"] is True
    assert load_settings(path)["buttonShortcuts"] is True


def test_show_review_rating_on_by_default_and_can_be_turned_off(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["showReviewRating"] is True
    assert save_settings(path, {"showReviewRating": False})["showReviewRating"] is False
    assert load_settings(path)["showReviewRating"] is False


def test_review_rating_size_defaults_to_medium_and_rejects_junk(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["reviewRatingSize"] == "medium"
    assert save_settings(path, {"reviewRatingSize": "large"})["reviewRatingSize"] == "large"
    assert save_settings(path, {"reviewRatingSize": "huge"})["reviewRatingSize"] == "medium"


def test_show_up_next_off_by_default_and_saved(tmp_path):
    path = tmp_path / "settings.json"
    assert load_settings(path)["showUpNext"] is False
    assert save_settings(path, {"showUpNext": "yes"})["showUpNext"] is True


def test_load_cleans_junk_saved_values(tmp_path):
    path = tmp_path / "settings.json"
    path.write_text(json.dumps({
        "controlsPosition": "middle", "controlsIdle": "x", "titleIdle": "x", "ratingIdle": "x",
        "reviewRatingSize": "huge", "contentSource": "elsewhere",
        "hotkeys": {"next": "RPAD", "pause": 2}, "showPlatforms": 0, "skipOwnedGames": "yes",
    }))
    s = load_settings(path)
    assert s["controlsPosition"] == "bottom-right"
    assert s["controlsIdle"] == "hide" and s["titleIdle"] == "show" and s["ratingIdle"] == "show"
    assert s["reviewRatingSize"] == "medium"
    assert s["contentSource"] == "default"
    assert s["hotkeys"]["next"] == 22 and s["hotkeys"]["pause"] == 3
    assert s["showPlatforms"] is False and s["skipOwnedGames"] is True


def test_screensaver_backup_is_cleaned(tmp_path):
    from lib.settings import clean_screensaver_backup, load_settings, save_settings

    p = tmp_path / "settings.json"
    assert load_settings(p)["steamScreensaverBackup"] is None
    assert save_settings(p, {"steamScreensaverBackup": {"ac": 300, "battery": 60.0}})["steamScreensaverBackup"] == {"ac": 300, "battery": 60}
    assert save_settings(p, {"steamScreensaverBackup": None})["steamScreensaverBackup"] is None
    for bad in ({"ac": -1, "battery": 0}, {"ac": True, "battery": 0}, {"ac": 300}, "300", 5):
        assert clean_screensaver_backup(bad) is None
