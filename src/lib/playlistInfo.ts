// The debug line under the trailer title: what the playlist was built from and
// why this game is in it, so a bad Tags / For you build is obvious at a glance.

import type { PlaylistInfo } from "./backend";
import type { TrailerClip } from "./types";
import { SOURCE_OPTIONS } from "./sources";

const sourceLabel = (s: string) => SOURCE_OPTIONS.find((o) => o.data === s)?.label ?? s;

/** "tag:1667" -> "Horror", "wishlist" -> "wishlist". */
export function originLabel(origin: string | undefined, info: PlaylistInfo | null): string | null {
  if (!origin) return null;
  const m = /^tag:(\d+)$/.exec(origin);
  if (!m) return origin;
  const tag = info?.tags.find((t) => t.tagid === Number(m[1]));
  return tag ? tag.name : `tag ${m[1]}`;
}

/** Two short lines: playlist summary, then this clip's origin + position. */
export function playlistInfoLines(
  info: PlaylistInfo | null,
  clip: TrailerClip | undefined,
  index: number,
  total: number,
): string[] {
  if (!info) return ["Playlist info loading..."];
  let summary = sourceLabel(info.source);
  if (info.source === "tags") {
    summary += info.tags.length ? `: ${info.tags.map((t) => t.name).join(", ")}` : ": no tags picked";
  } else if (info.source === "foryou") {
    const w = info.foryou.wishlist ?? 0;
    const b = info.foryou.backlog ?? 0;
    summary += ` (wishlist ${w}, backlog ${b}${info.backlog_sent === 0 ? ", no backlog sent" : ""})`;
  }
  summary += ` | ${info.count}/${info.candidates} loaded`;
  if (info.building) summary += ", still loading";
  if (info.from_cache) summary += ", cached list";

  const from = originLabel(clip?.origin, info);
  const position = `trailer ${total ? index + 1 : 0} of ${total}`;
  return [summary, from ? `${position} | from ${from}` : position];
}
