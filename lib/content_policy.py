"""What the screensaver may play, from Settings > Content controls.

Steam's content descriptors (verified ids, matching the store's labels):
  1  Some Nudity or Sexual Content
  2  Frequent Violence or Gore
  3  Adult Only Sexual Content
  4  Frequent Nudity or Sexual Content
  5  General Mature Content

Adult user tags (ids verified against /tagdata/populartags, 2026-11-29):
  12095 Sexual Content, 6650 Nudity, 9130 Hentai.

Family-friendly blocks every descriptor, ESRB M/AO and PEGI 16/18, and only
plays trailers Steam marks as suitable for all ages.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable, Mapping

ALL_DESCRIPTORS = (1, 2, 3, 4, 5)
# Steam's own default for the store: only General Mature Content is shown. On
# first run the frontend replaces this with the user's Steam store preferences
# (dynamicstore/userdata rgExcludedContentDescriptorIDs).
DEFAULT_BLOCKED_DESCRIPTORS = (1, 2, 3, 4)
ADULT_TAG_IDS = frozenset({12095, 6650, 9130})

# ESRB "ao" and PEGI "18" are adults only; family-friendly adds ESRB "m" and
# PEGI "16". GetItems reports these lowercase in game_rating.rating.
ADULT_RATINGS = frozenset({"ao", "18"})
FAMILY_RATINGS = ADULT_RATINGS | {"m", "16"}
# appdetails has an age gate instead of a rating.
ADULT_AGE = 18
FAMILY_AGE = 16
ADULT_GENRE_KEYWORDS = ("sexual content", "nudity", "nsfw")


@dataclass(frozen=True)
class ContentPolicy:
    descriptors: frozenset[int] = frozenset(DEFAULT_BLOCKED_DESCRIPTORS)
    block_adult_tags: bool = True
    ratings: frozenset[str] = ADULT_RATINGS
    min_blocked_age: int = ADULT_AGE
    all_ages_trailers_only: bool = False
    family_friendly: bool = False
    tag_ids: frozenset[int] = field(default=ADULT_TAG_IDS)


DEFAULT_POLICY = ContentPolicy()


def clean_descriptors(value: Any) -> list[int]:
    """Valid descriptor ids, sorted, no duplicates."""
    if not isinstance(value, list):
        return list(DEFAULT_BLOCKED_DESCRIPTORS)
    out = {int(v) for v in value if isinstance(v, int) and not isinstance(v, bool) and v in ALL_DESCRIPTORS}
    return sorted(out)


def policy_from_settings(settings: Mapping[str, Any]) -> ContentPolicy:
    if settings.get("familyFriendly"):
        return ContentPolicy(
            descriptors=frozenset(ALL_DESCRIPTORS),
            block_adult_tags=True,
            ratings=FAMILY_RATINGS,
            min_blocked_age=FAMILY_AGE,
            all_ages_trailers_only=True,
            family_friendly=True,
        )
    return ContentPolicy(
        descriptors=frozenset(clean_descriptors(settings.get("blockedDescriptors", list(DEFAULT_BLOCKED_DESCRIPTORS)))),
        block_adult_tags=bool(settings.get("blockAdultTags", True)),
    )


def _ints(values: Iterable[Any] | None) -> set[int]:
    return {v for v in (values or []) if isinstance(v, int)}


def blocked_reason_item(item: Mapping[str, Any], policy: ContentPolicy) -> str | None:
    """Why a GetItems store_item may not play under `policy`, or None."""
    hit = _ints(item.get("content_descriptorids")) & policy.descriptors
    if hit:
        return f"descriptor {sorted(hit)}"
    rating = str((item.get("game_rating") or {}).get("rating") or "").lower()
    if rating in policy.ratings:
        return f"rating {rating}"
    if policy.block_adult_tags:
        tags = _ints(item.get("tagids")) | {
            t.get("tagid") for t in (item.get("tags") or []) if isinstance(t, dict) and isinstance(t.get("tagid"), int)
        }
        tag_hit = tags & policy.tag_ids
        if tag_hit:
            return f"adult tag {sorted(tag_hit)}"
    return None


def blocked_reason_appdetails(data: Mapping[str, Any], policy: ContentPolicy) -> str | None:
    """Same rules for an appdetails `data` block (descriptors, age gate, genres)."""
    hit = _ints((data.get("content_descriptors") or {}).get("ids")) & policy.descriptors
    if hit:
        return f"descriptor {sorted(hit)}"
    try:
        age = int(data.get("required_age") or 0)
    except (TypeError, ValueError):
        age = 0
    if age >= policy.min_blocked_age:
        return f"required_age {age}"
    if policy.block_adult_tags:
        for genre in data.get("genres") or []:
            description = (genre.get("description") or "").lower() if isinstance(genre, dict) else ""
            if any(k in description for k in ADULT_GENRE_KEYWORDS):
                return f"genre {description}"
    return None
