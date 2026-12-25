// The debug line under the trailer title: what the playlist was built from and
// why this game is in it, so a bad Tags / For you build is obvious at a glance.

import type { BuildStatus, NetworkStatus, PlaylistInfo, PreloadRow } from "./backend";
import type { TrailerClip } from "./types";
import { SOURCE_OPTIONS } from "./sources";

const sourceLabel = (s: string) => SOURCE_OPTIONS.find((o) => o.data === s)?.label ?? s;

/** "tag:1667" -> "Horror", "wishlist" -> "wishlist". */
export function originLabel(origin: string | undefined, info: PlaylistInfo | null): string | null {
  if (!origin) return null;
  const page = /^(event|sale):(.+)$/.exec(origin);
  if (page) return `${page[1] === "sale" ? "Steam sale" : "Steam event"}: ${page[2]}`;
  if (origin === "wishlisted") return "most wishlisted";
  const m = /^tag:(\d+)$/.exec(origin);
  if (!m) return origin;
  const tag = info?.tags.find((t) => t.tagid === Number(m[1]));
  return tag ? tag.name : `tag ${m[1]}`;
}

/** "2h 5m", "45m", "30s". */
export function formatAge(sec: number): string {
  if (sec < 60) return `${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Summary, position + origin, then cache state. */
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
  } else if (info.source === "wishlist") {
    summary += ` (${info.foryou.wishlist ?? 0} games)`;
  } else if (info.source === "foryou") {
    const w = info.foryou.wishlist ?? 0;
    const b = info.foryou.backlog ?? 0;
    summary += ` (wishlist ${w}, backlog ${b}${info.backlog_sent === 0 ? ", no backlog sent" : ""})`;
  }
  // Candidates are games; some have no trailer or are filtered out, so the
  // trailer count stops short of the game count even when the build is done.
  summary += `: ${info.count} trailers from ${info.candidates} games`;
  // The build is usually done in seconds, before the player opens; say so
  // instead of leaving numbers that look frozen.
  summary += info.building ? `, checking ${info.checked ?? info.count}/${info.candidates}...` : " (done)";

  const from = originLabel(clip?.origin, info);
  const position = `trailer ${total ? index + 1 : 0} of ${total}`;
  const c = info.cache;
  const cache = !c
    ? null
    : (c.list_from_cache && c.list_age_s != null
        ? `cache: game list ${formatAge(c.list_age_s)} old (refreshes after ${formatAge(c.list_ttl_s)})`
        : "cache: game list fetched fresh") +
      // Preloads have their own column (top right); don't repeat them here.
      ` | ${c.tags_cached} tags cached`;
  return [summary, from ? `${position} | from ${from}` : position, ...(cache ? [cache] : [])];
}

/** One line per playlist for the right-hand preload column. */
export function preloadLines(rows: PreloadRow[] | undefined): string[] {
  if (!rows?.length) return ["preload: nothing yet"];
  return rows.map((r) => {
    const name = sourceLabel(r.source);
    const plays = r.uses ? ` (${r.uses} plays)` : "";
    switch (r.state) {
      case "ready":
        return `${name}: ready, ${r.clips ?? 0} trailers from ${r.candidates ?? 0} games${plays}`;
      case "loading":
        return `${name}: loading...${plays}`;
      case "playing":
        return `${name}: playing now${plays}`;
      case "failed":
        return `${name}: failed (${r.reason ?? "unknown"})${plays}`;
      case "skipped":
      case "waiting":
      case "off":
      case "not preloaded":
        return `${name}: ${r.state}${r.reason ? ` (${r.reason})` : ""}${plays}`;
      default:
        return `${name}: ${r.state}${plays}`;
    }
  });
}

/** What the player shows while it has nothing to play yet. */
export function waitingText(
  source: string | undefined,
  loading: boolean,
  status: Pick<BuildStatus, "building" | "count" | "total" | "error" | "retry_in_s" | "network"> | null,
): { spinner: boolean; title: string; detail: string | null } {
  const label = source ? sourceLabel(source) : "";
  const what =
    source === "foryou"
      ? "your For you playlist"
      : source === "wishlist"
        ? "your wishlist playlist"
        : source === "tags"
          ? "trailers for your tags"
          : "trailers";
  if (loading || !status) return { spinner: true, title: "Loading trailers...", detail: null };
  if (status.building) {
    const detail =
      status.total > 0
        ? `${status.count} of ${status.total} games checked so far`
        : source === "foryou"
          ? "Reading your wishlist and library"
          : source === "wishlist"
            ? "Reading your wishlist"
          : "Finding games";
    return { spinner: true, title: `Building ${what}...`, detail };
  }
  if (status.error) {
    // The build failed (often the network not being up yet after boot); the
    // backend retries on its own and the poll picks up the trailers.
    const offline = status.network?.online === false;
    const when = status.retry_in_s ? `Trying again in ${status.retry_in_s}s.` : "Trying again now...";
    return {
      spinner: true,
      title: offline ? "Waiting for the network..." : `Couldn't load ${what} yet.`,
      detail: `${status.error}. ${when}`,
    };
  }
  return {
    spinner: false,
    title: "No trailers available right now.",
    detail: label ? `Source: ${label}. Try another source or refresh the playlist.` : null,
  };
}

/** The network line under the waiting / no trailers screen; ok is null while unknown. */
export function networkLine(network: NetworkStatus | null | undefined): { text: string; ok: boolean | null } {
  if (!network) return { text: "Network: checking...", ok: null };
  return network.online
    ? { text: "Network: connected to Steam", ok: true }
    : { text: `Network: offline, ${network.detail}`, ok: false };
}

/** "Very Positive (92%)", or just the label when Steam gave no percentage. */
export function reviewText(review: { label: string; percent: number | null }): string {
  return review.percent === null ? review.label : `${review.label} (${review.percent}%)`;
}

/** Longest game name the "Up next" line shows before cutting it with "...". */
export const UP_NEXT_MAX_CHARS = 48;

/** "Up next: <next game>" over the player controls; null with fewer than two clips. */
export function upNextText(names: string[], index: number): string | null {
  const total = names.length;
  if (total < 2) return null;
  const at = ((index % total) + total) % total;
  const next = names[(at + 1) % total].trim();
  const cut = next.length > UP_NEXT_MAX_CHARS ? `${next.slice(0, UP_NEXT_MAX_CHARS - 3).trimEnd()}...` : next;
  return `Up next: ${cut}`;
}
