from lib.preload_order import order_by_usage

MODES = ("latest", "popular", "trending", "random", "tags", "foryou", "wishlist")


def test_most_played_sources_preload_first():
    usage = {"wishlist": 40, "foryou": 120, "tags": 3}
    assert order_by_usage(MODES, usage)[:3] == ["foryou", "wishlist", "tags"]


def test_unplayed_sources_keep_their_default_order():
    assert order_by_usage(MODES, {}) == list(MODES)
    assert order_by_usage(MODES, {"random": 1})[1:] == ["latest", "popular", "trending", "tags", "foryou", "wishlist"]


def test_junk_counts_and_duplicates():
    assert order_by_usage(["a", "b", "a"], {"b": None, "a": 0}) == ["a", "b"]
