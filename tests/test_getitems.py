import json
from urllib.parse import unquote

from lib.playlist import (
    APPDETAILS_URL,
    THUMB_CDN,
    TRAILER_CDN,
    fetch_clips_batch,
    getitems_url,
    parse_getitems_clip,
    parse_platforms,
    parse_review_summary,
)

CDN = "1091500/319068602/a0e7/1792676918/"


def _trailer(all_ages=True, hls=True, name="T"):
    adaptive = [{"cdn_path": CDN + "dash_h264.mpd", "encoding": "dash_h264"}]
    if hls:
        adaptive.append({"cdn_path": CDN + f"{name}_hls_264_master.m3u8", "encoding": "hls_h264"})
    return {"trailer_name": name, "all_ages": all_ages, "adaptive_trailers": adaptive,
            "screenshot_medium": f"257474176/abc/{name}_600x337.jpg"}


def _item(appid=1091500, type_=0, descriptors=None, rating=None, trailers=None):
    item = {"appid": appid, "name": f"Game {appid}", "type": type_,
            "trailers": {"highlights": trailers if trailers is not None else [_trailer()]}}
    if descriptors is not None:
        item["content_descriptorids"] = descriptors
    if rating is not None:
        item["game_rating"] = {"rating": rating}
    return item


def test_parse_getitems_clip_matches_the_appdetails_clip_shape():
    clip = parse_getitems_clip(_item(descriptors=[5], rating="m"))
    assert clip == {
        "appid": 1091500,
        "name": "Game 1091500",
        "hls_url": TRAILER_CDN + CDN + "T_hls_264_master.m3u8",
        "thumbnail": THUMB_CDN + "257474176/abc/T_600x337.jpg",
    }


def test_parse_getitems_clip_prefers_an_all_ages_trailer():
    clip = parse_getitems_clip(_item(trailers=[_trailer(False, name="mature"), _trailer(True, name="safe")]))
    assert clip["hls_url"].endswith("safe_hls_264_master.m3u8")


def test_parse_getitems_clip_skips_trailers_without_hls():
    clip = parse_getitems_clip(_item(trailers=[_trailer(hls=False, name="dash"), _trailer(False, name="hls")]))
    assert clip["hls_url"].endswith("hls_hls_264_master.m3u8")
    assert parse_getitems_clip(_item(trailers=[_trailer(hls=False)])) is None
    assert parse_getitems_clip(_item(trailers=[])) is None


def test_parse_getitems_clip_blocks_adult_and_non_games():
    assert parse_getitems_clip(_item(descriptors=[1, 2])) is None  # nudity
    assert parse_getitems_clip(_item(descriptors=[3])) is None
    assert parse_getitems_clip(_item(rating="AO")) is None
    assert parse_getitems_clip(_item(rating="18")) is None
    assert parse_getitems_clip(_item(type_=6)) is None  # a video, not a game or DLC
    assert parse_getitems_clip({"appid": 5}) is None  # unknown id: no type
    assert parse_getitems_clip(_item(descriptors=[5], rating="m")) is not None  # general mature is fine


def test_getitems_url_asks_for_trailers_and_every_id():
    url = getitems_url([10, 20])
    payload = json.loads(unquote(url.split("input_json=")[1]))
    assert payload["ids"] == [{"appid": 10}, {"appid": 20}]
    assert payload["data_request"]["include_trailers"] is True
    assert payload["data_request"]["include_reviews"] is True


def test_fetch_clips_batch_keeps_request_order_in_one_call():
    calls = []

    def fetch(url):
        calls.append(url)
        return {"response": {"store_items": [_item(30), _item(10, descriptors=[1]), _item(20)]}}

    clips = fetch_clips_batch(fetch, [20, 10, 30, 40])
    assert [c["appid"] for c in clips] == [20, 30]
    assert len(calls) == 1


def test_fetch_clips_batch_falls_back_to_appdetails_when_getitems_fails():
    def appdetails(appid):
        return {str(appid): {"success": True, "data": {
            "type": "game", "name": f"G{appid}",
            "movies": [{"highlight": True, "hls_h264": f"https://x/{appid}.m3u8", "thumbnail": "t"}]}}}

    calls = []

    def fetch(url):
        calls.append(url)
        if "GetItems" in url:
            raise RuntimeError("HTTP 503")
        appid = int(url.split("appids=")[1].split("&")[0])
        if appid == 2:
            raise RuntimeError("HTTP 429")
        return appdetails(appid)

    clips = fetch_clips_batch(fetch, [1, 2, 3])
    assert [c["appid"] for c in clips] == [1, 3]
    assert calls[1] == APPDETAILS_URL.format(appid=1)


def test_fetch_clips_batch_treats_a_malformed_response_as_a_failure():
    def fetch(url):
        if "GetItems" in url:
            return {"response": {}}
        return {}

    assert fetch_clips_batch(fetch, [1]) == []


def test_fetch_clips_batch_empty_does_not_fetch():
    def fetch(url):
        raise AssertionError("no fetch")

    assert fetch_clips_batch(fetch, []) == []


def _reviews(label="Very Positive", count=1234, percent=92):
    return {"summary_filtered": {"review_count": count, "percent_positive": percent,
                                 "review_score": 8, "review_score_label": label}}


def test_parse_review_summary_reads_the_overall_score():
    assert parse_review_summary({"reviews": _reviews()}) == {"label": "Very Positive", "percent": 92, "count": 1234}


def test_parse_review_summary_none_without_reviews():
    assert parse_review_summary({}) is None
    assert parse_review_summary({"reviews": {}}) is None
    assert parse_review_summary({"reviews": _reviews(label="No user reviews", count=0, percent=0)}) is None
    assert parse_review_summary({"reviews": _reviews(label="")}) is None


def test_parse_review_summary_keeps_the_label_without_a_percent():
    assert parse_review_summary({"reviews": _reviews(percent=None)})["percent"] is None


def test_parse_platforms_lists_native_oses_in_store_order():
    item = {"platforms": {"windows": True, "mac": True, "steamos_linux": True, "vr_support": {}}}
    assert parse_platforms(item) == ["windows", "mac", "linux"]
    # Steam leaves an unsupported OS out rather than sending false (Hades).
    assert parse_platforms({"platforms": {"windows": True, "mac": True, "steam_deck_compat_category": 3}}) == [
        "windows", "mac"]


def test_parse_platforms_empty_without_data():
    assert parse_platforms({}) == []
    assert parse_platforms({"platforms": "x"}) == []
    assert parse_platforms({"platforms": {"windows": 1}}) == []


def test_getitems_url_asks_for_platforms():
    assert '"include_platforms":true' in unquote(getitems_url([1]))


def test_parse_getitems_clip_carries_platforms_only_when_present():
    item = _item()
    assert "platforms" not in parse_getitems_clip(item)
    item["platforms"] = {"windows": True, "steamos_linux": True}
    assert parse_getitems_clip(item)["platforms"] == ["windows", "linux"]


def test_parse_getitems_clip_carries_the_review_only_when_present():
    item = _item()
    assert "review" not in parse_getitems_clip(item)
    item["reviews"] = _reviews(label="Mixed", count=50, percent=55)
    assert parse_getitems_clip(item)["review"] == {"label": "Mixed", "percent": 55, "count": 50}


def test_dlc_plays_and_knows_its_base_game():
    item = _item(appid=2138330, type_=4)
    item["related_items"] = {"parent_appid": 1091500}
    clip = parse_getitems_clip(item)
    assert clip["appid"] == 2138330
    assert clip["dlc"] is True and clip["parent_appid"] == 1091500


def test_dlc_without_a_usable_parent_still_plays():
    item = _item(appid=5, type_=4)
    item["related_items"] = {"parent_appid": True}
    clip = parse_getitems_clip(item)
    assert clip["dlc"] is True and "parent_appid" not in clip


def test_games_are_not_marked_dlc():
    clip = parse_getitems_clip(_item())
    assert "dlc" not in clip and "parent_appid" not in clip
