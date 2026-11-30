"""Preload order: the playlists the user plays most are loaded first."""
from __future__ import annotations

from typing import Iterable, Mapping


def order_by_usage(modes: Iterable[str], usage: Mapping[str, int]) -> list[str]:
    """Most-played first; ties (and never-played sources) keep their given order."""
    listed = list(dict.fromkeys(modes))
    rank = {m: i for i, m in enumerate(listed)}
    return sorted(listed, key=lambda m: (-int(usage.get(m, 0) or 0), rank[m]))
